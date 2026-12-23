const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/;

function hasValidMagicBytes(buf, ext) {
  if (!buf || buf.length < 12) return false;
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'webp') {
    return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

/**
 * Validates and saves a base64 image data URL to disk inside server/uploads.
 * Returns { ok: true, url: '/api/uploads/<filename>' } or { ok: false, error }.
 */
function saveImageDataUrl(raw, prefix = 'img') {
  if (!raw) return { ok: true, url: null };
  if (typeof raw !== 'string') return { ok: false, error: 'Invalid image payload.' };
  // Allow preserving an already-saved upload URL during edit
  if (raw.startsWith('/api/uploads/')) {
    const safeName = path.basename(raw);
    if (fs.existsSync(path.join(UPLOADS_DIR, safeName))) {
      return { ok: true, url: `/api/uploads/${safeName}` };
    }
    return { ok: false, error: 'Referenced image could not be found.' };
  }

  const match = raw.trim().match(DATA_URL_RE);
  if (!match) {
    return { ok: false, error: 'Only PNG, JPG, or WebP images are supported.' };
  }

  const mime = match[1].toLowerCase();
  const ext = ALLOWED_MIME[mime];
  const base64Data = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image file must be smaller than 2 MB.' };
  }
  if (!hasValidMagicBytes(buffer, ext)) {
    return { ok: false, error: 'Uploaded file content does not match a valid image format.' };
  }

  const safePrefix = String(prefix).replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'img';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);

  return { ok: true, url: `/api/uploads/${filename}` };
}

function resolveUploadPath(filename) {
  const safe = path.basename(String(filename || ''));
  if (!safe || safe.includes('..') || !/^[a-zA-Z0-9._-]+$/.test(safe)) return null;
  const full = path.join(UPLOADS_DIR, safe);
  if (!full.startsWith(UPLOADS_DIR)) return null;
  return fs.existsSync(full) ? full : null;
}

module.exports = {
  UPLOADS_DIR,
  MAX_IMAGE_BYTES,
  saveImageDataUrl,
  resolveUploadPath,
};
