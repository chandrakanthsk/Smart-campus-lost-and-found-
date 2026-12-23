const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const KEY_PATH = path.join(__dirname, '..', 'data', '.invite_key');
// Unambiguous base32 alphabet (no 0/O/1/I/L confusion)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function loadInviteKey() {
  if (process.env.INVITE_SECRET && process.env.INVITE_SECRET.length >= 16) {
    return crypto.createHash('sha256').update(process.env.INVITE_SECRET).digest();
  }
  fs.mkdirSync(path.dirname(KEY_PATH), { recursive: true });
  if (fs.existsSync(KEY_PATH)) {
    const hex = fs.readFileSync(KEY_PATH, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, 'hex');
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(KEY_PATH, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

const INVITE_KEY = loadInviteKey();

/**
 * Generates a cryptographically secure one-time invitation code.
 * 30 chars from a 31-symbol alphabet = ~148 bits of entropy (> 128 bits required).
 * Format: CAMP-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX
 */
function generateInvitationCode() {
  const groups = [];
  for (let g = 0; g < 5; g += 1) {
    let part = '';
    for (let i = 0; i < 6; i += 1) {
      part += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
    }
    groups.push(part);
  }
  return `CAMP-${groups.join('-')}`;
}

function normalizeInviteCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function hashInviteCode(rawCode) {
  const normalized = normalizeInviteCode(rawCode);
  return crypto.createHmac('sha256', INVITE_KEY).update(normalized).digest('hex');
}

function safeInviteEqual(rawCode, storedHash) {
  const candidate = hashInviteCode(rawCode);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(String(storedHash || ''), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const COMMON_COMPROMISED_PASSWORDS = new Set([
  'password1234', 'password12345', 'password123456', '123456789012',
  'qwertyuiop12', 'admin1234567', 'admin@123456', 'welcome12345',
  'letmein12345', 'campfound123', 'administrator', 'iloveyou1234',
  'passw0rd1234', 'changeme1234', 'abc123456789', '111111111111',
  '000000000000', 'p@ssword1234', 'adminpassword', 'rootpassword',
]);

/**
 * Admin password policy:
 * - Minimum 12 characters
 * - Allows long passphrases (up to 160 chars)
 * - Rejects commonly compromised / trivial repeated passwords
 */
function validateAdminPassword(password) {
  if (typeof password !== 'string' || !password) return 'Password is required.';
  if (password.length < 12) return 'Admin password must be at least 12 characters long (passphrases are encouraged).';
  if (password.length > 160) return 'Admin password must be at most 160 characters long.';
  const lower = password.toLowerCase().trim();
  if (COMMON_COMPROMISED_PASSWORDS.has(lower)) {
    return 'This password is too common or compromised. Please choose a stronger passphrase.';
  }
  if (/^(.)\1+$/.test(lower)) {
    return 'Password cannot consist of a single repeated character.';
  }
  return null;
}

module.exports = {
  generateInvitationCode,
  normalizeInviteCode,
  hashInviteCode,
  safeInviteEqual,
  validateAdminPassword,
};
