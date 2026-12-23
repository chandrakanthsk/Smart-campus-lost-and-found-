const express = require('express');
const { db, logAudit, toPublicUser } = require('../db');
const { requireAuth, requireRole, verifyCsrf, getClientIp } = require('../middleware');
const { cleanText, isValidMobile } = require('../security');

const router = express.Router();

// GET /api/items — Students & Admins view lost & found reports
router.get('/items', requireRole('student', 'admin'), (req, res) => {
  const typeFilter = String(req.query.type || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || '').trim().toLowerCase();

  let sql = `
    SELECT
      i.*,
      COALESCE(u.full_name, i.reporter_label, 'Campus Desk') AS reporter_name,
      COALESCE(u.role, 'desk') AS reporter_role,
      (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'pending') AS pending_claims
    FROM items i
    LEFT JOIN users u ON u.id = i.reporter_id
    WHERE 1=1
  `;
  const params = [];

  if (['lost', 'found'].includes(typeFilter)) {
    sql += ' AND i.type = ?';
    params.push(typeFilter);
  }
  if (['open', 'matched', 'recovered', 'closed'].includes(statusFilter)) {
    sql += ' AND i.status = ?';
    params.push(statusFilter);
  }

  sql += ' ORDER BY i.id DESC';
  const items = db.prepare(sql).all(...params);
  res.json({ items });
});

// POST /api/items — Students report a lost or found item
router.post('/items', requireRole('student'), verifyCsrf, (req, res) => {
  const type = String(req.body?.type || '').trim().toLowerCase();
  const title = cleanText(req.body?.title, 100);
  const category = cleanText(req.body?.category, 60);
  const location = cleanText(req.body?.location, 120);
  const description = cleanText(req.body?.description, 500);
  const dateReported =
    cleanText(req.body?.dateReported, 20) || new Date().toISOString().slice(0, 10);

  if (!['lost', 'found'].includes(type)) {
    return res.status(400).json({ error: 'Report type must be lost or found.' });
  }
  if (title.length < 3 || !category || !location || description.length < 8) {
    return res.status(400).json({
      error: 'Please fill in title, category, location, and a brief description.',
    });
  }

  const result = db
    .prepare(`
      INSERT INTO items (reporter_id, reporter_label, type, title, category, location, description, date_reported, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
    `)
    .run(req.user.id, req.user.fullName, type, title, category, location, description, dateReported);

  const item = db
    .prepare(`
      SELECT i.*, COALESCE(u.full_name, i.reporter_label, 'Campus Desk') AS reporter_name,
             COALESCE(u.role, 'desk') AS reporter_role, 0 AS pending_claims
      FROM items i LEFT JOIN users u ON u.id = i.reporter_id
      WHERE i.id = ?
    `)
    .get(result.lastInsertRowid);

  logAudit({
    actorId: req.user.id,
    action: 'ITEM_REPORTED',
    details: `Reported ${type} item: ${title}`,
    ip: getClientIp(req),
  });

  res.status(201).json({ message: `${type === 'lost' ? 'Lost' : 'Found'} item reported!`, item });
});

// GET /api/claims/mine — View current student's claims
router.get('/claims/mine', requireRole('student'), (req, res) => {
  const claims = db
    .prepare(`
      SELECT
        c.*,
        i.title AS item_title,
        i.type AS item_type,
        i.location AS item_location,
        i.status AS item_status
      FROM claims c
      JOIN items i ON i.id = c.item_id
      WHERE c.claimant_id = ?
      ORDER BY c.id DESC
    `)
    .all(req.user.id);
  res.json({ claims });
});

// POST /api/claims — Students submit a claim on an item
router.post('/claims', requireRole('student'), verifyCsrf, (req, res) => {
  const itemId = Number(req.body?.itemId);
  const proofNotes = cleanText(req.body?.proofNotes, 500);

  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'Invalid item reference.' });
  }
  if (proofNotes.length < 8) {
    return res.status(400).json({ error: 'Please describe identifying details to verify your claim.' });
  }

  const item = db.prepare('SELECT id, title, status FROM items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (item.status === 'recovered' || item.status === 'closed') {
    return res.status(400).json({ error: 'This item is no longer open for claims.' });
  }

  const existing = db
    .prepare("SELECT id FROM claims WHERE item_id = ? AND claimant_id = ? AND status = 'pending'")
    .get(itemId, req.user.id);
  if (existing) {
    return res.status(409).json({ error: 'You already have a pending claim for this item.' });
  }

  const result = db
    .prepare('INSERT INTO claims (item_id, claimant_id, proof_notes, status) VALUES (?, ?, ?, ?)')
    .run(itemId, req.user.id, proofNotes, 'pending');

  logAudit({
    actorId: req.user.id,
    action: 'CLAIM_SUBMITTED',
    details: `Submitted claim #${result.lastInsertRowid} for item "${item.title}"`,
    ip: getClientIp(req),
  });

  res.status(201).json({
    message: 'Claim submitted! Campus administration will review your verification details.',
    claimId: Number(result.lastInsertRowid),
  });
});

// PATCH /api/profile — Students update contact info
router.patch('/profile', requireRole('student'), verifyCsrf, (req, res) => {
  const mobile = cleanText(req.body?.mobile, 20);
  const department = cleanText(req.body?.department, 100);
  const section = req.user.role === 'student' ? cleanText(req.body?.section, 20).toUpperCase() : null;
  const designation = req.user.role === 'faculty' ? cleanText(req.body?.designation, 80) : null;

  if (mobile && !isValidMobile(mobile)) {
    return res.status(400).json({ error: 'Please enter a valid mobile number.' });
  }

  db.prepare(`
    UPDATE users
    SET mobile = COALESCE(NULLIF(?, ''), mobile),
        department = COALESCE(NULLIF(?, ''), department),
        section = COALESCE(?, section),
        designation = COALESCE(?, designation),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(mobile, department, section, designation, req.user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ message: 'Profile updated.', user: toPublicUser(updated) });
});

// ========================
// ADMIN-ONLY ENDPOINTS
// ========================
router.get('/admin/overview', requireRole('admin'), (req, res) => {
  const stats = {
    totalUsers: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    students: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").get().c,
    faculty: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'faculty'").get().c,
    admins: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get().c,
    totalItems: db.prepare('SELECT COUNT(*) AS c FROM items').get().c,
    openItems: db.prepare("SELECT COUNT(*) AS c FROM items WHERE status = 'open'").get().c,
    recoveredItems: db.prepare("SELECT COUNT(*) AS c FROM items WHERE status = 'recovered'").get().c,
    pendingClaims: db.prepare("SELECT COUNT(*) AS c FROM claims WHERE status = 'pending'").get().c,
  };

  const recentLogs = db
    .prepare(`
      SELECT a.id, a.action, a.details, a.ip_address, a.created_at, u.full_name AS actor_name, u.role AS actor_role
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.id DESC
      LIMIT 25
    `)
    .all();

  res.json({ stats, recentLogs });
});

router.get('/admin/users', requireRole('admin'), (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, role, full_name, email, identifier, mobile, department, year_of_study, section, designation, profile_image, is_active, last_login, created_at
      FROM users
      ORDER BY id DESC
    `)
    .all();
  res.json({ users: rows.map(toPublicUser) });
});

router.patch('/admin/users/:id/status', requireRole('admin'), verifyCsrf, (req, res) => {
  const targetId = Number(req.params.id);
  const isActive = Boolean(req.body?.isActive);

  if (!Number.isInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }
  if (targetId === req.user.id && !isActive) {
    return res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
  }

  const target = db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(targetId);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    isActive ? 1 : 0,
    targetId
  );

  if (!isActive) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
  }

  logAudit({
    actorId: req.user.id,
    action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    details: `${isActive ? 'Activated' : 'Deactivated'} ${target.role} account (${target.email})`,
    ip: getClientIp(req),
  });

  res.json({ message: `User account ${isActive ? 'activated' : 'deactivated'}.` });
});

router.get('/admin/claims', requireRole('admin'), (req, res) => {
  const claims = db
    .prepare(`
      SELECT
        c.*,
        i.title AS item_title,
        i.type AS item_type,
        i.location AS item_location,
        i.status AS item_status,
        u.full_name AS claimant_name,
        u.email AS claimant_email,
        u.identifier AS claimant_identifier,
        u.role AS claimant_role
      FROM claims c
      JOIN items i ON i.id = c.item_id
      JOIN users u ON u.id = c.claimant_id
      ORDER BY CASE WHEN c.status = 'pending' THEN 0 ELSE 1 END, c.id DESC
    `)
    .all();
  res.json({ claims });
});

router.patch('/admin/claims/:id', requireRole('admin'), verifyCsrf, (req, res) => {
  const claimId = Number(req.params.id);
  const decision = String(req.body?.status || '').trim().toLowerCase();
  const adminNote = cleanText(req.body?.adminNote, 240);

  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be approved or rejected.' });
  }

  const claim = db.prepare('SELECT id, item_id FROM claims WHERE id = ?').get(claimId);
  if (!claim) return res.status(404).json({ error: 'Claim not found.' });

  db.prepare(`
    UPDATE claims
    SET status = ?, verified_by = ?, admin_note = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(decision, req.user.id, adminNote || null, claimId);

  if (decision === 'approved') {
    db.prepare("UPDATE items SET status = 'recovered' WHERE id = ?").run(claim.item_id);
  }

  logAudit({
    actorId: req.user.id,
    action: decision === 'approved' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED',
    details: `Claim #${claimId} marked ${decision}`,
    ip: getClientIp(req),
  });

  res.json({ message: `Claim #${claimId} ${decision}.` });
});

router.patch('/admin/items/:id/status', requireRole('admin'), verifyCsrf, (req, res) => {
  const itemId = Number(req.params.id);
  const status = String(req.body?.status || '').trim().toLowerCase();
  if (!['open', 'matched', 'recovered', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }

  const existing = db.prepare('SELECT id, title FROM items WHERE id = ?').get(itemId);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  db.prepare('UPDATE items SET status = ? WHERE id = ?').run(status, itemId);
  logAudit({
    actorId: req.user.id,
    action: 'ITEM_STATUS_UPDATED',
    details: `Item "${existing.title}" marked ${status}`,
    ip: getClientIp(req),
  });

  res.json({ message: `Item status updated to ${status}.` });
});

router.delete('/admin/items/:id', requireRole('admin'), verifyCsrf, (req, res) => {
  const itemId = Number(req.params.id);
  const existing = db.prepare('SELECT id, title FROM items WHERE id = ?').get(itemId);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  db.prepare('DELETE FROM items WHERE id = ?').run(itemId);
  logAudit({
    actorId: req.user.id,
    action: 'ITEM_REMOVED',
    details: `Removed report "${existing.title}" (#${itemId})`,
    ip: getClientIp(req),
  });

  res.json({ message: 'Report removed.' });
});

module.exports = router;
