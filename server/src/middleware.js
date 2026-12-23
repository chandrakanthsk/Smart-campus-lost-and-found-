const { db, toPublicUser } = require('./db');
const { randomToken, sha256Hex, safeEqual } = require('./security');

const SESSION_COOKIE = 'relay_session';
const CSRF_COOKIE = 'relay_csrf';
const IS_PROD = process.env.NODE_ENV === 'production';

function getSessionCookieOptions(rememberMe = false) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/',
    maxAge: rememberMe ? 1000 * 60 * 60 * 24 * 14 : 1000 * 60 * 60 * 8,
  };
}

function getCsrfCookieOptions() {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/',
    maxAge: 1000 * 60 * 60 * 24,
  };
}

function issueCsrfCookie(res, token = randomToken(24)) {
  res.cookie(CSRF_COOKIE, token, getCsrfCookieOptions());
  return token;
}

function attachCsrfToken(req, res, next) {
  const existing = req.cookies?.[CSRF_COOKIE];
  if (existing && typeof existing === 'string' && existing.length >= 32) {
    req.csrfCookieToken = existing;
  } else {
    req.csrfCookieToken = issueCsrfCookie(res);
  }
  next();
}

function loadSession(req, res, next) {
  req.user = null;
  req.session = null;

  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (!rawToken || typeof rawToken !== 'string') return next();

  const tokenHash = sha256Hex(rawToken);
  const row = db
    .prepare(`
      SELECT
        s.id AS session_id,
        s.csrf_token AS session_csrf,
        s.remember_me,
        s.expires_at,
        u.id,
        u.role,
        u.full_name,
        u.email,
        u.identifier,
        u.mobile,
        u.department,
        u.year_of_study,
        u.section,
        u.designation,
        u.profile_image,
        u.is_active,
        u.last_login,
        u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `)
    .get(tokenHash);

  if (!row) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return next();
  }

  const isExpired = new Date(row.expires_at.replace(' ', 'T') + 'Z').getTime() <= Date.now();
  if (isExpired || !row.is_active) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(tokenHash);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return next();
  }

  req.session = {
    id: row.session_id,
    csrfToken: row.session_csrf,
    rememberMe: Boolean(row.remember_me),
    expiresAt: row.expires_at,
  };
  req.user = toPublicUser(row);
  next();
}

function verifyCsrf(req, res, next) {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return next();

  const headerToken = req.get('X-CSRF-Token') || '';
  const expectedToken = req.session?.csrfToken || req.csrfCookieToken || '';

  if (!headerToken || !expectedToken || !safeEqual(headerToken, expectedToken)) {
    return res.status(403).json({
      error: 'Invalid or missing security token (CSRF). Please refresh and try again.',
      code: 'CSRF_INVALID',
    });
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
      code: 'AUTH_REQUIRED',
    });
  }
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required. Please sign in to continue.',
        code: 'AUTH_REQUIRED',
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Access denied. You do not have permission to access this resource.',
        code: 'FORBIDDEN_ROLE',
      });
    }
    next();
  };
}

function getClientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .split(',')[0]
    .trim()
    .slice(0, 64);
}

module.exports = {
  SESSION_COOKIE,
  CSRF_COOKIE,
  getSessionCookieOptions,
  issueCsrfCookie,
  attachCsrfToken,
  loadSession,
  verifyCsrf,
  requireAuth,
  requireRole,
  getClientIp,
};
