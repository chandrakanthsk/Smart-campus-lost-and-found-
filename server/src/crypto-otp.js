const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const KEY_PATH = path.join(__dirname, '..', 'data', '.otp_key');

function loadOtpKey() {
  if (process.env.OTP_SECRET && process.env.OTP_SECRET.length >= 16) {
    return crypto.createHash('sha256').update(process.env.OTP_SECRET).digest();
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

const KEY = loadOtpKey();

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(otp) {
  return crypto.createHmac('sha256', KEY).update(String(otp).trim()).digest('hex');
}

function encryptOtp(otp) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(otp), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptOtp(payload) {
  try {
    const [ivHex, tagHex, dataHex] = String(payload || '').split(':');
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

function safeOtpEqual(inputOtp, storedHash) {
  const candidate = hashOtp(inputOtp);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(String(storedHash || ''), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  generateOtp,
  hashOtp,
  encryptOtp,
  decryptOtp,
  safeOtpEqual,
};
