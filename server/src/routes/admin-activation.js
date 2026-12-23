const express = require('express');
const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');
const { db, logAdminAudit, logAudit } = require('../db');
const { verifyCsrf, getClientIp } = require('../middleware');
const {
  randomToken,
  sha256Hex,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  cleanText,
} = require('../security');
const {
  hashInviteCode,
  safeInviteEqual,
  validateAdminPassword,
} = require('../invite-crypto');

const router = express.Router();

const ACTIVATION_COOKIE = 'cf_admin_act';
const GENERIC_INVALID_MSG = 'Invalid Admin Secret Code';
const DEMO_INVITE_SOURCE = 'demo-env-bootstrap';

function isDemoBootstrapAllowed() {
  if (process.env.NODE_ENV === 'production') return false;
  const demoCode = String(process.env.DEMO_INITIAL_ADMIN_CODE || '').trim();
  if (!demoCode) return false;
  const adminCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get().cnt;
  if (adminCount > 0) return false;
  const usedDemo = db
    .prepare("SELECT COUNT(*) AS cnt FROM admin_invitations WHERE created_by = ? AND status = 'Used'")
    .get(DEMO_INVITE_SOURCE).cnt;
  return usedDemo === 0;
}

function getIsProd() {
  return process.env.NODE_ENV === 'production';
}

const MAX_FAILS = 5;
const COOLDOWN_MS = 15 * 60 * 1000;

// Per-email cooldown after repeated failed verification attempts
const verifyFailures = new Map();
// Track when an IP hit express-rate-limit so GET /cooldown can report it across refreshes
const ipRateLimitUntil = new Map();

function formatRemaining(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m`;
  return `${secs}s`;
}

function getCooldownState(key, now = Date.now()) {
  const rec = verifyFailures.get(key);
  if (!rec) {
    return { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };
  }

  // Cooldown has expired: remove record completely so failed count resets to 0
  if (rec.until > 0 && rec.until <= now) {
    verifyFailures.delete(key);
    return { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };
  }

  // Failure window expired without hitting cooldown: reset stale counter
  if (rec.until === 0 && now - rec.firstAt > COOLDOWN_MS) {
    verifyFailures.delete(key);
    return { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };
  }

  if (rec.until > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rec.until - now) / 1000));
    return {
      active: true,
      retryAfterSeconds,
      cooldownUntil: new Date(rec.until).toISOString(),
      untilMs: rec.until,
    };
  }

  return { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };
}

function getIpRateLimitState(ip, now = Date.now()) {
  const untilMs = ipRateLimitUntil.get(ip) || 0;
  if (!untilMs) return { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };
  if (untilMs <= now) {
    ipRateLimitUntil.delete(ip);
    return { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };
  }
  const retryAfterSeconds = Math.max(1, Math.ceil((untilMs - now) / 1000));
  return {
    active: true,
    retryAfterSeconds,
    cooldownUntil: new Date(untilMs).toISOString(),
    untilMs,
  };
}

function isCoolingDown(key) {
  return getCooldownState(key).active;
}

function recordVerifyFailure(key, now = Date.now()) {
  const existing = verifyFailures.get(key);
  let rec;
  if (!existing || (existing.until > 0 && existing.until <= now) || now - existing.firstAt > COOLDOWN_MS) {
    // Clean reset after cooldown expiry or rolling window expiry
    rec = { count: 0, firstAt: now, until: 0 };
  } else {
    rec = existing;
  }

  rec.count += 1;
  if (rec.count >= MAX_FAILS) {
    rec.until = now + COOLDOWN_MS;
  }
  verifyFailures.set(key, rec);
  return getCooldownState(key, now);
}

function sendCooldownResponse(res, state, code = 'COOLDOWN') {
  const retryAfterSeconds = Math.max(1, state.retryAfterSeconds);
  res.setHeader('Retry-After', String(retryAfterSeconds));
  const prefix = code === 'RATE_LIMITED' ? 'Too many verification attempts.' : 'Too many invalid attempts.';
  return res.status(429).json({
    error: `${prefix} Please wait ${formatRemaining(retryAfterSeconds)} before trying again.`,
    code,
    retryAfterSeconds,
    cooldownUntil: state.cooldownUntil,
  });
}

const verifyLimiter = rateLimit({
  windowMs: COOLDOWN_MS,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const ip = getClientIp(req);
    const resetMs = req.rateLimit?.resetTime
      ? new Date(req.rateLimit.resetTime).getTime()
      : Date.now() + COOLDOWN_MS;
    const untilMs = Math.max(resetMs, Date.now() + 1000);
    ipRateLimitUntil.set(ip, untilMs);
    const retryAfterSeconds = Math.max(1, Math.ceil((untilMs - Date.now()) / 1000));
    return sendCooldownResponse(
      res,
      { retryAfterSeconds, cooldownUntil: new Date(untilMs).toISOString() },
      'RATE_LIMITED'
    );
  },
});

function getActivationSession(req) {
  const raw = req.cookies?.[ACTIVATION_COOKIE];
  if (!raw || typeof raw !== 'string') return null;

  const row = db
    .prepare('SELECT * FROM admin_activation_sessions WHERE id = ? AND consumed_at IS NULL LIMIT 1')
    .get(sha256Hex(raw));
  if (!row) return null;

  const expMs = new Date(row.expires_at.replace(' ', 'T') + 'Z').getTime();
  if (expMs <= Date.now()) {
    db.prepare('DELETE FROM admin_activation_sessions WHERE id = ?').run(row.id);
    return null;
  }
  return row;
}

// GET /api/admin-activation/cooldown?email=... — Read-only remaining cooldown status
// Intentionally NOT rate-limited by verifyLimiter so UI refreshes don't consume attempts.
router.get('/cooldown', (req, res) => {
  const ip = getClientIp(req);
  const email = normalizeEmail(req.query?.email || '');
  const now = Date.now();

  const ipState = getIpRateLimitState(ip, now);
  const emailState = isValidEmail(email)
    ? getCooldownState(`${ip}:${email}`, now)
    : { active: false, retryAfterSeconds: 0, cooldownUntil: null, untilMs: 0 };

  if (ipState.active && ipState.untilMs >= emailState.untilMs) {
    return res.json({
      coolingDown: true,
      code: 'RATE_LIMITED',
      retryAfterSeconds: ipState.retryAfterSeconds,
      cooldownUntil: ipState.cooldownUntil,
    });
  }

  if (emailState.active) {
    return res.json({
      coolingDown: true,
      code: 'COOLDOWN',
      retryAfterSeconds: emailState.retryAfterSeconds,
      cooldownUntil: emailState.cooldownUntil,
    });
  }

  return res.json({
    coolingDown: false,
    code: null,
    retryAfterSeconds: 0,
    cooldownUntil: null,
  });
});

// POST /api/admin-activation/verify — STEP 1: Identity & Secret Code Verification
router.post('/verify', verifyLimiter, verifyCsrf, (req, res) => {
  const ip = getClientIp(req);
  const email = normalizeEmail(req.body?.email);
  const secretCode = String(req.body?.secretCode || '').trim();

  if (!isValidEmail(email) || !secretCode) {
    return res.status(400).json({ error: GENERIC_INVALID_MSG });
  }

  const cooldownKey = `${ip}:${email}`;
  const cooldown = getCooldownState(cooldownKey);
  if (cooldown.active) {
    return sendCooldownResponse(res, cooldown, 'COOLDOWN');
  }

  // Mark any overdue active invitations expired
  db.prepare("UPDATE admin_invitations SET status = 'Expired' WHERE status = 'Active' AND datetime(expires_at) <= datetime('now')").run();

  // Reject if email already exists (student, faculty, OR admin)
  const existingUser = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
  if (existingUser) {
    const failState = recordVerifyFailure(cooldownKey);
    logAdminAudit({ adminId: null, action: 'INVITE_VERIFY_FAILED', details: `Email conflict (${existingUser.role})`, status: 'denied' });
    if (failState.active) {
      return sendCooldownResponse(res, failState, 'COOLDOWN');
    }
    return res.status(401).json({ error: GENERIC_INVALID_MSG });
  }

  // Fetch all active invitations matching this exact authorized email
  const candidates = db
    .prepare("SELECT * FROM admin_invitations WHERE authorized_email = ? AND status = 'Active'")
    .all(email);

  let matched = null;
  for (const inv of candidates) {
    const expMs = new Date(inv.expires_at.replace(' ', 'T') + 'Z').getTime();
    if (expMs <= Date.now()) continue;
    if (inv.used_at || inv.revoked_at) continue;
    if (safeInviteEqual(secretCode, inv.secret_code_hash)) {
      matched = inv;
      break;
    }
  }

  // Local dev / hackathon demo ONLY: env-configured single-use initial admin code
  if (!matched && isDemoBootstrapAllowed()) {
    const demoHash = hashInviteCode(process.env.DEMO_INITIAL_ADMIN_CODE);
    if (safeInviteEqual(secretCode, demoHash)) {
      const expiresAtDemo = new Date(Date.now() + 24 * 3600 * 1000)
        .toISOString()
        .replace('T', ' ')
        .slice(0, 19);
      // Issue a single-use HMAC-hashed invitation bound to this email (never stores plaintext)
      const ins = db.prepare(`
        INSERT INTO admin_invitations (authorized_email, secret_code_hash, expires_at, status, created_by)
        VALUES (?, ?, ?, 'Active', ?)
      `).run(email, demoHash, expiresAtDemo, DEMO_INVITE_SOURCE);
      matched = db.prepare('SELECT * FROM admin_invitations WHERE id = ?').get(Number(ins.lastInsertRowid));
    }
  }

  if (!matched) {
    const failState = recordVerifyFailure(cooldownKey);
    logAdminAudit({ adminId: null, action: 'INVITE_VERIFY_FAILED', details: `Invalid/expired code for ${email}`, status: 'denied' });
    if (failState.active) {
      return sendCooldownResponse(res, failState, 'COOLDOWN');
    }
    return res.status(401).json({ error: GENERIC_INVALID_MSG });
  }

  verifyFailures.delete(cooldownKey);
  ipRateLimitUntil.delete(ip);

  // Create short-lived 10-minute server-controlled activation session bound to email + invitation
  const rawSessionToken = randomToken(32);
  const sessionHash = sha256Hex(rawSessionToken);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);

  db.prepare(`
    INSERT INTO admin_activation_sessions (id, invitation_id, authorized_email, expires_at, ip_address)
    VALUES (?, ?, ?, ?, ?)
  `).run(sessionHash, matched.id, matched.authorized_email, expiresAt, ip);

  res.cookie(ACTIVATION_COOKIE, rawSessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getIsProd(),
    path: '/',
    maxAge: 10 * 60 * 1000,
  });

  logAdminAudit({
    adminId: null,
    action: 'INVITE_VERIFIED',
    details: `Invitation #${matched.id} verified for ${matched.authorized_email}`,
    status: 'success',
  });

  return res.json({
    verified: true,
    authorizedEmail: matched.authorized_email,
    expiresAt,
  });
});

// GET /api/admin-activation/session — Check whether Step 2 is authorized
router.get('/session', (req, res) => {
  const session = getActivationSession(req);
  if (!session) return res.json({ active: false });

  const inv = db.prepare('SELECT id, status, expires_at FROM admin_invitations WHERE id = ?').get(session.invitation_id);
  if (!inv || inv.status !== 'Active') {
    res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
    return res.json({ active: false });
  }

  return res.json({
    active: true,
    authorizedEmail: session.authorized_email,
    expiresAt: session.expires_at,
  });
});

// POST /api/admin-activation/complete — STEP 2: Atomic Admin Creation & Invitation Consumption
router.post('/complete', verifyCsrf, async (req, res) => {
  const ip = getClientIp(req);
  const session = getActivationSession(req);
  if (!session) {
    return res.status(403).json({
      error: 'Verification session missing or expired. Please verify your invitation code first.',
      code: 'ACTIVATION_SESSION_REQUIRED',
    });
  }

  const fullName = cleanText(req.body?.fullName, 120);
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (fullName.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  }
  const pwdErr = validateAdminPassword(password);
  if (pwdErr) {
    return res.status(400).json({ error: pwdErr });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  // NEVER trust email or role from request body; always use session.authorized_email + 'admin'
  const authorizedEmail = session.authorized_email;
  const passwordHash = await hashPassword(password);
  const identifier = `ADM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  // Atomic transaction to prevent simultaneous double-use of the same invitation
  db.exec('BEGIN IMMEDIATE');
  let createdAdminId = null;
  try {
    // Revalidate invitation inside the atomic write lock
    const inv = db
      .prepare("SELECT * FROM admin_invitations WHERE id = ? AND status = 'Active' AND used_at IS NULL AND revoked_at IS NULL AND datetime(expires_at) > datetime('now')")
      .get(session.invitation_id);

    if (!inv || inv.authorized_email !== authorizedEmail) {
      db.exec('ROLLBACK');
      res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
      return res.status(409).json({ error: GENERIC_INVALID_MSG });
    }

    // Revalidate dev-only single-use initial code constraint inside atomic lock
    if (inv.created_by === DEMO_INVITE_SOURCE) {
      if (getIsProd()) {
        db.exec('ROLLBACK');
        res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
        return res.status(403).json({ error: GENERIC_INVALID_MSG });
      }
      const adminCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get().cnt;
      const usedDemo = db
        .prepare("SELECT COUNT(*) AS cnt FROM admin_invitations WHERE created_by = ? AND status = 'Used'")
        .get(DEMO_INVITE_SOURCE).cnt;
      if (adminCount > 0 || usedDemo > 0) {
        db.exec('ROLLBACK');
        res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
        return res.status(409).json({ error: 'The initial setup code has already been used and is now disabled.' });
      }
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(authorizedEmail);
    if (existing) {
      db.exec('ROLLBACK');
      res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Consume invitation conditionally first
    const invUpdate = db.prepare(`
      UPDATE admin_invitations
      SET status = 'Used', used_at = datetime('now')
      WHERE id = ? AND status = 'Active' AND used_at IS NULL
    `).run(inv.id);

    if (invUpdate.changes !== 1) {
      db.exec('ROLLBACK');
      res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
      return res.status(409).json({ error: 'This invitation code has already been used.' });
    }

    const insertRes = db.prepare(`
      INSERT INTO users (
        role, full_name, email, identifier, department, designation,
        password_hash, is_active, verification_status, invitation_id
      ) VALUES ('admin', ?, ?, ?, 'Administration', 'System Administrator', ?, 1, 'Verified', ?)
    `).run(fullName, authorizedEmail, identifier, passwordHash, inv.id);

    createdAdminId = Number(insertRes.lastInsertRowid);

    db.prepare('UPDATE admin_invitations SET activated_admin_id = ? WHERE id = ?').run(createdAdminId, inv.id);
    db.prepare("UPDATE admin_activation_sessions SET consumed_at = datetime('now') WHERE invitation_id = ?").run(inv.id);

    // Automatically revoke any other unused demo bootstrap invitations once the first admin exists
    if (inv.created_by === DEMO_INVITE_SOURCE) {
      db.prepare(`
        UPDATE admin_invitations
        SET status = 'Revoked', revoked_at = datetime('now')
        WHERE created_by = ? AND status = 'Active' AND id != ?
      `).run(DEMO_INVITE_SOURCE, inv.id);
      db.prepare(`
        DELETE FROM admin_activation_sessions
        WHERE invitation_id IN (SELECT id FROM admin_invitations WHERE created_by = ? AND status = 'Revoked')
      `).run(DEMO_INVITE_SOURCE);
    }

    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'This invitation has already been used or email is already registered.' });
    }
    throw err;
  }

  res.clearCookie(ACTIVATION_COOKIE, { path: '/' });

  logAdminAudit({
    adminId: createdAdminId,
    action: 'ADMIN_ACCOUNT_ACTIVATED',
    details: `Activated admin account for ${authorizedEmail} via invitation #${session.invitation_id}`,
    status: 'success',
  });
  logAudit({
    actorId: createdAdminId,
    action: 'ADMIN_ACTIVATED',
    details: `Publisher-invited admin activated (${authorizedEmail})`,
    ip,
  });

  return res.status(201).json({
    message: 'Administrator Account Activated',
    email: authorizedEmail,
  });
});

// POST /api/admin-activation/cancel
router.post('/cancel', verifyCsrf, (req, res) => {
  const session = getActivationSession(req);
  if (session) {
    db.prepare('DELETE FROM admin_activation_sessions WHERE id = ?').run(session.id);
  }
  res.clearCookie(ACTIVATION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

router._cooldown = {
  MAX_FAILS,
  COOLDOWN_MS,
  getCooldownState,
  recordVerifyFailure,
  formatRemaining,
  verifyFailures,
  isDemoBootstrapAllowed,
};

module.exports = router;
