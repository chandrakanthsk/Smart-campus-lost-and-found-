const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, logAudit, toPublicUser } = require('../db');
const {
  SESSION_COOKIE,
  getSessionCookieOptions,
  issueCsrfCookie,
  verifyCsrf,
  getClientIp,
} = require('../middleware');
const {
  randomToken,
  sha256Hex,
  hashPassword,
  verifyPassword,
  dummyPasswordCheck,
  validatePasswordPolicy,
  isValidEmail,
  isValidMobile,
  isValidIdentifier,
  normalizeEmail,
  normalizeIdentifier,
  cleanText,
} = require('../security');
const { saveImageDataUrl } = require('../uploads');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes.', code: 'RATE_LIMITED' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many registration attempts. Please try again later.', code: 'RATE_LIMITED' },
});

const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again later.', code: 'RATE_LIMITED' },
});

const failedAttempts = new Map();
const MAX_FAILURES = 6;
const LOCK_MS = 10 * 60 * 1000;

function checkLockout(key) {
  const rec = failedAttempts.get(key);
  if (!rec) return null;
  if (rec.lockedUntil && rec.lockedUntil > Date.now()) {
    return `Account temporarily locked. Try again in ${Math.ceil((rec.lockedUntil - Date.now()) / 60000)} min.`;
  }
  if (rec.lockedUntil && rec.lockedUntil <= Date.now()) failedAttempts.delete(key);
  return null;
}

function recordFailure(key) {
  const now = Date.now();
  const rec = failedAttempts.get(key) || { count: 0, firstAt: now, lockedUntil: 0 };
  if (now - rec.firstAt > LOCK_MS) {
    rec.count = 0;
    rec.firstAt = now;
  }
  rec.count += 1;
  if (rec.count >= MAX_FAILURES) rec.lockedUntil = now + LOCK_MS;
  failedAttempts.set(key, rec);
}

function isAllowedEmailDomain(email) {
  const configured = String(process.env.ALLOWED_EMAIL_DOMAIN || '').trim();
  if (!configured) return true;
  const domains = configured.split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  if (!domains.length) return true;
  const host = String(email.split('@')[1] || '').toLowerCase();
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

function createSession(res, req, userId, rememberMe = false) {
  const rawToken = randomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const newCsrf = randomToken(24);
  const ttlHours = rememberMe ? 24 * 14 : 8;
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);

  db.prepare(`
    INSERT INTO sessions (id, user_id, csrf_token, remember_me, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(tokenHash, userId, newCsrf, rememberMe ? 1 : 0, getClientIp(req), cleanText(req.get('User-Agent') || '', 240), expiresAt);

  res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(rememberMe));
  issueCsrfCookie(res, newCsrf);
  return newCsrf;
}

// GET /api/auth/csrf
router.get('/csrf', (req, res) => {
  res.json({ csrfToken: req.session?.csrfToken || req.csrfCookieToken || issueCsrfCookie(res) });
});

// GET /api/auth/config (public non-sensitive config for UI validation hint)
router.get('/config', (req, res) => {
  res.json({
    allowedEmailDomain: String(process.env.ALLOWED_EMAIL_DOMAIN || '').trim() || null,
    institution: 'Bannari Amman Institute of Technology',
  });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  res.json({
    user: req.user || null,
    csrfToken: req.session?.csrfToken || req.csrfCookieToken || issueCsrfCookie(res),
  });
});

// POST /api/auth/login — common 'user' portal accepts both student & faculty; 'admin' portal accepts ONLY admin
router.post('/login', loginLimiter, verifyCsrf, async (req, res) => {
  const ip = getClientIp(req);
  const portalRole = String(req.body?.portalRole || 'user').trim().toLowerCase();
  const rawIdentifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!['user', 'student', 'admin'].includes(portalRole)) {
    return res.status(400).json({ error: 'Invalid login portal.' });
  }
  if (!rawIdentifier) {
    return res.status(400).json({ error: 'Email address or ID is required.', field: 'identifier' });
  }
  if (!password) {
    return res.status(400).json({ error: 'Password is required.', field: 'password' });
  }

  const lookupEmail = normalizeEmail(rawIdentifier);
  const lookupId = normalizeIdentifier(rawIdentifier);
  const lockKey = `${portalRole}:${lookupEmail}`;
  const locked = checkLockout(lockKey);
  if (locked) return res.status(429).json({ error: locked, code: 'ACCOUNT_LOCKED' });

  const user = db
    .prepare('SELECT * FROM users WHERE email = ? OR identifier = ? LIMIT 1')
    .get(lookupEmail, lookupId);

  const invalidMsg =
    portalRole === 'admin'
      ? 'Invalid username or password'
      : 'Invalid credentials. Please check your email/ID and password.';

  if (!user) {
    await dummyPasswordCheck(password);
    recordFailure(lockKey);
    logAudit({ actorId: null, action: 'LOGIN_FAILED', details: `Unknown account on ${portalRole} login (${rawIdentifier.slice(0, 48)})`, ip });
    return res.status(401).json({ error: invalidMsg, code: 'INVALID_CREDENTIALS' });
  }

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    recordFailure(lockKey);
    logAudit({ actorId: user.id, action: 'LOGIN_FAILED', details: `Wrong password on ${portalRole} login`, ip });
    return res.status(401).json({ error: invalidMsg, code: 'INVALID_CREDENTIALS' });
  }

  if (!user.is_active) {
    logAudit({ actorId: user.id, action: 'LOGIN_BLOCKED_INACTIVE', details: 'Deactivated account attempted login', ip });
    return res.status(403).json({ error: 'This account has been deactivated. Please contact the administrator.', code: 'ACCOUNT_INACTIVE' });
  }

  if (portalRole === 'admin' && user.role !== 'admin') {
    logAudit({ actorId: user.id, action: 'ADMIN_PORTAL_ACCESS_DENIED', details: `${user.role} blocked from admin login`, ip });
    return res.status(403).json({ error: 'This account is not authorized for administrator access.', code: 'ROLE_MISMATCH' });
  }

  if ((portalRole === 'user' || portalRole === 'student') && !['student', 'faculty'].includes(user.role)) {
    logAudit({ actorId: user.id, action: 'PORTAL_ROLE_MISMATCH', details: 'Admin account attempted common user login', ip });
    return res.status(403).json({ error: 'Administrator accounts must sign in through the Administrator Login link.', code: 'ROLE_MISMATCH' });
  }

  failedAttempts.delete(lockKey);
  if (req.session?.id) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);

  db.prepare("UPDATE users SET last_login = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(user.id);
  const refreshed = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const csrfToken = createSession(res, req, user.id, rememberMe);

  logAudit({ actorId: user.id, action: 'LOGIN_SUCCESS', details: `Authenticated as ${user.role}`, ip });

  const successMessage =
    user.role === 'admin' ? 'Admin Login Successful' : `Welcome back, ${user.full_name}!`;

  return res.json({
    message: successMessage,
    user: toPublicUser(refreshed),
    csrfToken,
    redirectTo: user.role === 'admin' ? '/admin/dashboard' : '/student/dashboard',
  });
});

// POST /api/auth/register — Allows Student OR Faculty ONLY (NEVER admin)
router.post('/register', registerLimiter, verifyCsrf, async (req, res) => {
  const ip = getClientIp(req);
  const rawRole = String(req.body?.userType || req.body?.role || 'student').trim().toLowerCase();

  // Strictly block public admin registration
  if (rawRole === 'admin') {
    logAudit({ actorId: null, action: 'ADMIN_REGISTRATION_BLOCKED', details: 'Attempted public admin registration', ip });
    return res.status(403).json({ error: 'Administrator accounts cannot be self-registered.', code: 'ADMIN_SELF_REGISTER_FORBIDDEN' });
  }

  const role = rawRole === 'faculty' ? 'faculty' : 'student';
  const fullName = cleanText(req.body?.fullName, 120);
  const identifierRaw = String(req.body?.identifier || req.body?.registerNumber || req.body?.facultyId || '').trim();
  const identifier = normalizeIdentifier(identifierRaw);
  const email = normalizeEmail(req.body?.email);
  const mobile = cleanText(req.body?.mobile || req.body?.phone, 20);
  const department = cleanText(req.body?.department, 100);
  const yearOfStudy = role === 'student' ? cleanText(req.body?.yearOfStudy, 40) : '';
  const section = role === 'student' ? cleanText(req.body?.section || 'A', 12).toUpperCase() : '';
  const designation = role === 'faculty' ? cleanText(req.body?.designation || 'Faculty Member', 80) : '';
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');
  const termsAccepted = req.body?.termsAccepted !== undefined ? Boolean(req.body.termsAccepted) : true;

  const imgResult = saveImageDataUrl(req.body?.profileImage, 'avatar');

  const errors = {};
  if (fullName.length < 2) errors.fullName = 'Please enter your full name.';
  if (!isValidIdentifier(identifierRaw)) {
    errors.identifier = role === 'student'
      ? 'Enter a valid register number (3–32 characters).'
      : 'Enter a valid faculty ID (3–32 characters).';
  }
  if (!isValidEmail(email)) errors.email = 'Please enter a valid college email address.';
  else if (!isAllowedEmailDomain(email)) {
    errors.email = `Please use your institutional email (${process.env.ALLOWED_EMAIL_DOMAIN}).`;
  }
  if (!isValidMobile(mobile)) errors.mobile = 'Please enter a valid 10–15 digit phone number.';
  if (!department) errors.department = 'Please select your department.';
  if (role === 'student' && !yearOfStudy) errors.yearOfStudy = 'Please select your year of study.';
  if (!imgResult.ok) errors.profileImage = imgResult.error;

  const pwdErr = validatePasswordPolicy(password);
  if (pwdErr) errors.password = pwdErr;
  if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  if (!termsAccepted) errors.termsAccepted = 'Please accept the Terms and Privacy Policy.';

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ error: Object.values(errors)[0], fieldErrors: errors });
  }

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({
      error: 'An account with this college email already exists.',
      fieldErrors: { email: 'Email is already registered.' },
      code: 'DUPLICATE_EMAIL',
    });
  }
  if (db.prepare('SELECT id FROM users WHERE identifier = ?').get(identifier)) {
    return res.status(409).json({
      error: `An account with this ${role === 'student' ? 'register number' : 'faculty ID'} already exists.`,
      fieldErrors: { identifier: 'ID is already registered.' },
      code: 'DUPLICATE_IDENTIFIER',
    });
  }

  const passwordHash = await hashPassword(password);
  const result = db.prepare(`
    INSERT INTO users (
      role, full_name, email, identifier, mobile, department,
      year_of_study, section, designation, profile_image, password_hash, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    role,
    fullName,
    email,
    identifier,
    mobile,
    department,
    yearOfStudy || null,
    section || null,
    designation || null,
    imgResult.url,
    passwordHash
  );

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  logAudit({ actorId: created.id, action: 'REGISTER_SUCCESS', details: `Registered ${role}: ${identifier}`, ip });

  return res.status(201).json({
    message: `${role === 'student' ? 'Student' : 'Faculty'} account created successfully!`,
    user: toPublicUser(created),
  });
});

// POST /api/auth/forgot-password — Generates real expiring hashed recovery token in DB
router.post('/forgot-password', forgotLimiter, verifyCsrf, (req, res) => {
  const ip = getClientIp(req);
  const rawIdentifier = String(req.body?.identifier || '').trim();
  if (!rawIdentifier) {
    return res.status(400).json({ error: 'Please enter your registered college email or ID.' });
  }

  const user = db
    .prepare('SELECT id, email, role FROM users WHERE (email = ? OR identifier = ?) LIMIT 1')
    .get(normalizeEmail(rawIdentifier), normalizeIdentifier(rawIdentifier));

  let devRecoveryUrl = null;
  if (user && user.role !== 'admin') {
    const rawReset = randomToken(28);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    db.prepare(`
      INSERT INTO password_reset_requests (user_id, email, role, token_hash, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(user.id, user.email, user.role, sha256Hex(rawReset), expiresAt);

    logAudit({ actorId: user.id, action: 'PASSWORD_RESET_REQUESTED', details: `Recovery token issued for ${user.role}`, ip });
    if (process.env.NODE_ENV !== 'production') {
      devRecoveryUrl = `/forgot-password?token=${rawReset}`;
    }
  }

  return res.json({
    message: 'If a matching active account exists, password recovery instructions have been generated.',
    ...(devRecoveryUrl ? { devRecoveryUrl } : {}),
  });
});

// POST /api/auth/reset-password — Actually consumes token & updates password hash in DB
router.post('/reset-password', forgotLimiter, verifyCsrf, async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!token) return res.status(400).json({ error: 'Recovery token is required.' });
  const pwdErr = validatePasswordPolicy(password);
  if (pwdErr) return res.status(400).json({ error: pwdErr });
  if (password !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });

  const row = db
    .prepare('SELECT * FROM password_reset_requests WHERE token_hash = ? AND used_at IS NULL LIMIT 1')
    .get(sha256Hex(token));

  if (!row) return res.status(400).json({ error: 'Invalid or already used recovery token.' });

  const exp = new Date(row.expires_at.replace(' ', 'T') + 'Z').getTime();
  if (exp <= Date.now()) return res.status(400).json({ error: 'Recovery link has expired. Request a new one.' });

  const newHash = await hashPassword(password);
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(newHash, row.user_id);
    db.prepare("UPDATE password_reset_requests SET used_at = datetime('now') WHERE id = ?").run(row.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit({ actorId: row.user_id, action: 'PASSWORD_RESET_COMPLETED', details: 'Password updated via recovery token', ip: getClientIp(req) });
  return res.json({ message: 'Password updated successfully! Please sign in with your new password.' });
});

// POST /api/auth/logout
router.post('/logout', verifyCsrf, (req, res) => {
  if (req.session?.id) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);
  if (req.user) logAudit({ actorId: req.user.id, action: 'LOGOUT', details: `${req.user.role} signed out`, ip: getClientIp(req) });
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ message: 'You have been signed out safely.', csrfToken: issueCsrfCookie(res) });
});

module.exports = router;
