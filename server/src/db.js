const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword, normalizeEmail, normalizeIdentifier, cleanText } = require('./security');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'relay.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Preserve existing tables & create new normalized CampFound CD01 tables non-destructively.
// Preserve existing tables & create new normalized CampFound CD01 tables non-destructively.
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'admin')),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    identifier TEXT NOT NULL UNIQUE,
    mobile TEXT,
    department TEXT,
    year_of_study TEXT,
    section TEXT,
    designation TEXT,
    profile_image TEXT,
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    last_login TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    csrf_token TEXT NOT NULL,
    remember_me INTEGER NOT NULL DEFAULT 0,
    ip_address TEXT,
    user_agent TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS password_reset_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    email TEXT NOT NULL,
    role TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    used_at TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  -- Legacy tables preserved intact for backward compatibility
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER,
    reporter_label TEXT,
    type TEXT NOT NULL CHECK (type IN ('lost', 'found')),
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL,
    date_reported TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'matched', 'recovered', 'closed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    claimant_id INTEGER NOT NULL,
    proof_notes TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    verified_by INTEGER,
    admin_note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
    FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
  );

  -- ==================== NEW CampFound CD01 TABLES ====================
  CREATE TABLE IF NOT EXISTS lost_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id TEXT NOT NULL UNIQUE,
    reporter_id INTEGER,
    reporter_label TEXT,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    brand TEXT,
    color TEXT,
    date_lost TEXT NOT NULL,
    time_lost TEXT,
    location TEXT NOT NULL,
    custom_location TEXT,
    image_url TEXT,
    extra_info TEXT,
    private_details TEXT,
    status TEXT NOT NULL DEFAULT 'Reported',
    is_archived INTEGER NOT NULL DEFAULT 0,
    moderation_reason TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_lost_items_status ON lost_items(status);
  CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category);
  CREATE INDEX IF NOT EXISTS idx_lost_items_reporter ON lost_items(reporter_id);

  CREATE TABLE IF NOT EXISTS found_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id TEXT NOT NULL UNIQUE,
    reporter_id INTEGER,
    reporter_label TEXT,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    brand TEXT,
    color TEXT,
    date_found TEXT NOT NULL,
    time_found TEXT,
    location TEXT NOT NULL,
    custom_location TEXT,
    storage_location TEXT NOT NULL DEFAULT 'Submitted to campus security',
    image_url TEXT,
    extra_info TEXT,
    private_details TEXT,
    verification_question TEXT,
    status TEXT NOT NULL DEFAULT 'Available',
    is_archived INTEGER NOT NULL DEFAULT 0,
    moderation_reason TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_found_items_status ON found_items(status);
  CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category);
  CREATE INDEX IF NOT EXISTS idx_found_items_reporter ON found_items(reporter_id);

  CREATE TABLE IF NOT EXISTS item_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lost_item_id INTEGER NOT NULL,
    found_item_id INTEGER NOT NULL,
    score REAL NOT NULL,
    tier TEXT NOT NULL,
    breakdown_json TEXT NOT NULL,
    matched_attributes TEXT,
    explanation TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (lost_item_id, found_item_id),
    FOREIGN KEY (lost_item_id) REFERENCES lost_items(id) ON DELETE CASCADE,
    FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_matches_score ON item_matches(score DESC);

  CREATE TABLE IF NOT EXISTS ownership_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    claim_code TEXT NOT NULL UNIQUE,
    found_item_id INTEGER NOT NULL,
    lost_item_id INTEGER,
    claimant_id INTEGER NOT NULL,
    explanation TEXT NOT NULL,
    identifying_marks TEXT,
    verification_answers TEXT,
    evidence_image_url TEXT,
    comments TEXT,
    extra_evidence_note TEXT,
    match_score REAL,
    status TEXT NOT NULL DEFAULT 'Submitted',
    admin_remarks TEXT,
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE,
    FOREIGN KEY (lost_item_id) REFERENCES lost_items(id) ON DELETE SET NULL,
    FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_oclaims_found ON ownership_claims(found_item_id);
  CREATE INDEX IF NOT EXISTS idx_oclaims_claimant ON ownership_claims(claimant_id);
  CREATE INDEX IF NOT EXISTS idx_oclaims_status ON ownership_claims(status);

  CREATE TABLE IF NOT EXISTS handover_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    claim_id INTEGER NOT NULL UNIQUE,
    found_item_id INTEGER NOT NULL,
    claimant_id INTEGER NOT NULL,
    otp_hash TEXT NOT NULL,
    otp_encrypted TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'locked', 'expired', 'cancelled')),
    verified_by INTEGER,
    verified_at TEXT,
    receipt_code TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (claim_id) REFERENCES ownership_claims(id) ON DELETE CASCADE,
    FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE,
    FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link_url TEXT,
    dedupe_key TEXT UNIQUE,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, id DESC);

  CREATE TABLE IF NOT EXISTS status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by INTEGER,
    reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_status_hist_entity ON status_history(entity_type, entity_id);

  -- ==================== NEW CampFound CD01 TABLES ====================
  CREATE TABLE IF NOT EXISTS lost_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id TEXT NOT NULL UNIQUE,
    reporter_id INTEGER,
    reporter_label TEXT,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    brand TEXT,
    color TEXT,
    date_lost TEXT NOT NULL,
    time_lost TEXT,
    location TEXT NOT NULL,
    custom_location TEXT,
    image_url TEXT,
    extra_info TEXT,
    private_details TEXT,
    status TEXT NOT NULL DEFAULT 'Reported',
    is_archived INTEGER NOT NULL DEFAULT 0,
    moderation_reason TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_lost_items_status ON lost_items(status);
  CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category);
  CREATE INDEX IF NOT EXISTS idx_lost_items_reporter ON lost_items(reporter_id);

  CREATE TABLE IF NOT EXISTS found_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id TEXT NOT NULL UNIQUE,
    reporter_id INTEGER,
    reporter_label TEXT,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    brand TEXT,
    color TEXT,
    date_found TEXT NOT NULL,
    time_found TEXT,
    location TEXT NOT NULL,
    custom_location TEXT,
    storage_location TEXT NOT NULL DEFAULT 'Submitted to campus security',
    image_url TEXT,
    extra_info TEXT,
    private_details TEXT,
    verification_question TEXT,
    status TEXT NOT NULL DEFAULT 'Available',
    is_archived INTEGER NOT NULL DEFAULT 0,
    moderation_reason TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_found_items_status ON found_items(status);
  CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category);
  CREATE INDEX IF NOT EXISTS idx_found_items_reporter ON found_items(reporter_id);

  CREATE TABLE IF NOT EXISTS item_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lost_item_id INTEGER NOT NULL,
    found_item_id INTEGER NOT NULL,
    score REAL NOT NULL,
    tier TEXT NOT NULL,
    breakdown_json TEXT NOT NULL,
    matched_attributes TEXT,
    explanation TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (lost_item_id, found_item_id),
    FOREIGN KEY (lost_item_id) REFERENCES lost_items(id) ON DELETE CASCADE,
    FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_matches_score ON item_matches(score DESC);

  CREATE TABLE IF NOT EXISTS ownership_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    claim_code TEXT NOT NULL UNIQUE,
    found_item_id INTEGER NOT NULL,
    lost_item_id INTEGER,
    claimant_id INTEGER NOT NULL,
    explanation TEXT NOT NULL,
    identifying_marks TEXT,
    verification_answers TEXT,
    evidence_image_url TEXT,
    comments TEXT,
    extra_evidence_note TEXT,
    match_score REAL,
    status TEXT NOT NULL DEFAULT 'Submitted',
    admin_remarks TEXT,
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE,
    FOREIGN KEY (lost_item_id) REFERENCES lost_items(id) ON DELETE SET NULL,
    FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_oclaims_found ON ownership_claims(found_item_id);
  CREATE INDEX IF NOT EXISTS idx_oclaims_claimant ON ownership_claims(claimant_id);
  CREATE INDEX IF NOT EXISTS idx_oclaims_status ON ownership_claims(status);

  CREATE TABLE IF NOT EXISTS handover_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    claim_id INTEGER NOT NULL UNIQUE,
    found_item_id INTEGER NOT NULL,
    claimant_id INTEGER NOT NULL,
    otp_hash TEXT NOT NULL,
    otp_encrypted TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'locked', 'expired', 'cancelled')),
    verified_by INTEGER,
    verified_at TEXT,
    receipt_code TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (claim_id) REFERENCES ownership_claims(id) ON DELETE CASCADE,
    FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE,
    FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link_url TEXT,
    dedupe_key TEXT UNIQUE,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, id DESC);

  CREATE TABLE IF NOT EXISTS status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by INTEGER,
    reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_status_hist_entity ON status_history(entity_type, entity_id);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
  );

  -- ==================== PUBLISHER-CONTROLLED ADMIN INVITATIONS ====================
  CREATE TABLE IF NOT EXISTS admin_invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    authorized_email TEXT NOT NULL,
    secret_code_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    used_at TEXT,
    revoked_at TEXT,
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Used', 'Expired', 'Revoked')),
    created_by TEXT NOT NULL DEFAULT 'publisher-cli',
    activated_admin_id INTEGER,
    FOREIGN KEY (activated_admin_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_admin_inv_email ON admin_invitations(authorized_email);
  CREATE INDEX IF NOT EXISTS idx_admin_inv_status ON admin_invitations(status);

  CREATE TABLE IF NOT EXISTS admin_activation_sessions (
    id TEXT PRIMARY KEY,
    invitation_id INTEGER NOT NULL,
    authorized_email TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (invitation_id) REFERENCES admin_invitations(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_act_sess_exp ON admin_activation_sessions(expires_at);

  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    action TEXT NOT NULL,
    details TEXT,
    timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    status TEXT NOT NULL DEFAULT 'success',
    FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL
  );
`);

// Safe non-destructive column migrations for existing databases
function ensureColumn(table, column, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def};`);
  }
}

ensureColumn('users', 'profile_image', 'TEXT');
ensureColumn('users', 'last_login', 'TEXT');
ensureColumn('users', 'verification_status', "TEXT NOT NULL DEFAULT 'Verified'");
ensureColumn('users', 'invitation_id', 'INTEGER');
ensureColumn('password_reset_requests', 'used_at', 'TEXT');

function generateReportId(prefix) {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${d}-${rand}`;
}

// Safely copy any legacy rows from `items` into `lost_items` / `found_items` only once
function migrateLegacyItemsIfNeeded() {
  const lostCount = db.prepare('SELECT COUNT(*) AS c FROM lost_items').get().c;
  const foundCount = db.prepare('SELECT COUNT(*) AS c FROM found_items').get().c;
  if (lostCount > 0 || foundCount > 0) return;

  const legacy = db.prepare('SELECT * FROM items ORDER BY id ASC').all();
  if (!legacy.length) return;

  const catMap = {
    'ID Card': 'ID Cards',
    Bag: 'Bags',
    Academic: 'Calculators',
    Electronics: 'Electronics',
  };

  for (const row of legacy) {
    const category = catMap[row.category] || row.category || 'Other Items';
    if (row.type === 'lost') {
      const reportId = `LST-LEGACY-${String(row.id).padStart(4, '0')}`;
      db.prepare(`
        INSERT OR IGNORE INTO lost_items
          (report_id, reporter_id, reporter_label, item_name, category, description, date_lost, location, status, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        reportId,
        row.reporter_id,
        row.reporter_label || 'Campus Desk',
        row.title,
        category,
        row.description,
        row.date_reported,
        row.location,
        row.status === 'recovered' ? 'Recovered' : 'Reported'
      );
    } else {
      const reportId = `FND-LEGACY-${String(row.id).padStart(4, '0')}`;
      db.prepare(`
        INSERT OR IGNORE INTO found_items
          (report_id, reporter_id, reporter_label, item_name, category, description, date_found, location, storage_location, status, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Submitted to campus security', ?, 1)
      `).run(
        reportId,
        row.reporter_id,
        row.reporter_label || 'Campus Security Desk',
        row.title,
        category,
        row.description,
        row.date_reported,
        row.location,
        row.status === 'recovered' ? 'Returned' : 'Available'
      );
    }
  }
}

migrateLegacyItemsIfNeeded();

async function bootstrapAdminFromEnv() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const username = process.env.SEED_ADMIN_USERNAME;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME || 'Campus Administrator';
  if (!email || !username || !password) return;

  const normEmail = normalizeEmail(email);
  const normId = normalizeIdentifier(username);
  const existing = db.prepare('SELECT id FROM users WHERE email = ? OR identifier = ?').get(normEmail, normId);
  if (existing) return;

  const passwordHash = await hashPassword(password);
  db.prepare(`
    INSERT INTO users (role, full_name, email, identifier, department, designation, password_hash, is_active)
    VALUES ('admin', ?, ?, ?, 'Administration', 'System Administrator', ?, 1)
  `).run(cleanText(name, 120), normEmail, normId, passwordHash);

  logAudit({ actorId: null, action: 'ADMIN_BOOTSTRAPPED', details: `Admin created via env: ${normEmail}`, ip: 'system' });
}

function logAudit({ actorId = null, action, details = '', ip = '' }) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (actor_id, action, details, ip_address)
      VALUES (?, ?, ?, ?)
    `).run(actorId, cleanText(action, 64), cleanText(details, 400), cleanText(ip, 64));
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

function recordStatusHistory({ entityType, entityId, oldStatus = null, newStatus, changedBy = null, reason = '' }) {
  try {
    db.prepare(`
      INSERT INTO status_history (entity_type, entity_id, old_status, new_status, changed_by, reason)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(entityType, entityId, oldStatus, newStatus, changedBy, cleanText(reason, 300));
  } catch (err) {
    console.error('Status history error:', err.message);
  }
}

function createNotification({ userId, type, title, message, linkUrl = '/student/notifications', dedupeKey = null }) {
  if (!userId) return;
  try {
    db.prepare(`
      INSERT OR IGNORE INTO notifications (user_id, type, title, message, link_url, dedupe_key)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, cleanText(type, 40), cleanText(title, 120), cleanText(message, 400), cleanText(linkUrl, 160), dedupeKey);
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}

function notifyAdmins({ type, title, message, linkUrl = '/admin/claims', dedupeKeyPrefix = null }) {
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all();
  for (const a of admins) {
    createNotification({
      userId: a.id,
      type,
      title,
      message,
      linkUrl,
      dedupeKey: dedupeKeyPrefix ? `${dedupeKeyPrefix}:admin:${a.id}` : null,
    });
  }
}

function logAdminAudit({ adminId = null, action, details = '', status = 'success' }) {
  try {
    db.prepare(`
      INSERT INTO admin_audit_logs (admin_id, action, details, status)
      VALUES (?, ?, ?, ?)
    `).run(adminId, cleanText(action, 80), cleanText(details, 300), cleanText(status, 24));
  } catch (err) {
    console.error('Admin audit log error:', err.message);
  }
}

function purgeExpiredSessions() {
  try {
    db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();
    db.prepare("DELETE FROM password_reset_requests WHERE datetime(expires_at) <= datetime('now')").run();
    db.prepare("DELETE FROM admin_activation_sessions WHERE datetime(expires_at) <= datetime('now')").run();
    db.prepare("UPDATE admin_invitations SET status = 'Expired' WHERE status = 'Active' AND datetime(expires_at) <= datetime('now')").run();
  } catch (err) {
    console.error('Session cleanup error:', err.message);
  }
}

function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    role: row.role,
    fullName: row.full_name,
    email: row.email,
    identifier: row.identifier,
    mobile: row.mobile || '',
    department: row.department || '',
    yearOfStudy: row.year_of_study || '',
    section: row.section || '',
    designation: row.designation || '',
    profileImage: row.profile_image || '',
    isActive: Boolean(row.is_active),
    verificationStatus: row.verification_status || 'Verified',
    lastLogin: row.last_login || null,
    createdAt: row.created_at,
  };
}

module.exports = {
  db,
  DB_PATH,
  generateReportId,
  bootstrapAdminFromEnv,
  logAudit,
  logAdminAudit,
  recordStatusHistory,
  createNotification,
  notifyAdmins,
  purgeExpiredSessions,
  toPublicUser,
};
