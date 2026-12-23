const crypto = require('node:crypto');

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    if (typeof password !== 'string' || typeof storedHash !== 'string') {
      return resolve(false);
    }
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      return resolve(false);
    }
    const [, salt, hashHex] = parts;
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) return resolve(false);
      const expected = Buffer.from(hashHex, 'hex');
      if (expected.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(expected, derivedKey));
    });
  });
}

// Random per-process decoy hash to equalize timing when a user does not exist.
const DECOY_SALT = crypto.randomBytes(16).toString('hex');
const DECOY_HASH = `scrypt$${DECOY_SALT}$${crypto.randomBytes(SCRYPT_KEYLEN).toString('hex')}`;

async function dummyPasswordCheck(password) {
  await verifyPassword(String(password || ''), DECOY_HASH);
}

function validatePasswordPolicy(password) {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (password.length > 128) return 'Password must be at most 128 characters long.';
  if (!/[a-z]/.test(password)) return 'Password must include a lowercase letter.';
  if (!/[A-Z]/.test(password)) return 'Password must include an uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include a number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include a special character.';
  return null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_REGEX = /^\+?[0-9\s-]{10,15}$/;
const IDENTIFIER_REGEX = /^[A-Za-z0-9._/-]{3,32}$/;

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 160 && EMAIL_REGEX.test(email.trim());
}

function isValidMobile(mobile) {
  if (typeof mobile !== 'string') return false;
  const digits = mobile.replace(/\D/g, '');
  return MOBILE_REGEX.test(mobile.trim()) && digits.length >= 10 && digits.length <= 15;
}

function isValidIdentifier(id) {
  return typeof id === 'string' && IDENTIFIER_REGEX.test(id.trim());
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizeIdentifier(id) {
  return String(id || '').trim().toUpperCase();
}

function cleanText(value, maxLen = 200) {
  return String(value || '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

module.exports = {
  randomToken,
  sha256Hex,
  safeEqual,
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
};
