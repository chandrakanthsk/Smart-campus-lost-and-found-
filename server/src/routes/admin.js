const express = require('express');
const crypto = require('node:crypto');
const {
  db,
  logAudit,
  recordStatusHistory,
  createNotification,
  toPublicUser,
} = require('../db');
const { requireRole, verifyCsrf, getClientIp } = require('../middleware');
const { cleanText } = require('../security');
const { hashPassword, verifyPassword, validatePasswordPolicy } = require('../security');
const { generateOtp, hashOtp, encryptOtp, safeOtpEqual } = require('../crypto-otp');
const { LOST_STATUSES, FOUND_STATUSES } = require('../constants');

const router = express.Router();

// Protect every route in this router strictly for admins
router.use(requireRole('admin'));

// GET /api/admin/overview — 10 Real Database KPI Cards
router.get('/overview', (req, res) => {
  const totalUsers = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role IN ('student', 'faculty')").get().c;
  const totalLostReports = db.prepare('SELECT COUNT(*) AS c FROM lost_items WHERE is_archived = 0').get().c;
  const totalFoundReports = db.prepare('SELECT COUNT(*) AS c FROM found_items WHERE is_archived = 0').get().c;
  const potentialMatches = db.prepare(`
    SELECT COUNT(*) AS c FROM item_matches m
    JOIN lost_items l ON l.id = m.lost_item_id AND l.is_archived = 0
    JOIN found_items f ON f.id = m.found_item_id AND f.is_archived = 0
    WHERE m.score >= 60
  `).get().c;
  const pendingClaims = db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status IN ('Submitted', 'Under Review', 'Additional Evidence Required')").get().c;
  const approvedClaims = db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status IN ('Approved', 'Ready for Collection', 'Successfully Returned')").get().c;
  const rejectedClaims = db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status = 'Rejected'").get().c;
  const recoveredItems = db.prepare("SELECT COUNT(*) AS c FROM found_items WHERE status = 'Returned' AND is_archived = 0").get().c;
  const unclaimedItems = db.prepare("SELECT COUNT(*) AS c FROM found_items WHERE status IN ('Available', 'Potential Match Found') AND is_archived = 0").get().c;
  const recoveryRate = totalFoundReports > 0 ? Math.round((recoveredItems / totalFoundReports) * 1000) / 10 : 0;

  const recentLogs = db.prepare(`
    SELECT a.id, a.action, a.details, a.ip_address, a.created_at, u.full_name AS actor_name, u.role AS actor_role
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
    ORDER BY a.id DESC LIMIT 15
  `).all();

  res.json({
    stats: {
      totalUsers,
      totalLostReports,
      totalFoundReports,
      potentialMatches,
      pendingClaims,
      approvedClaims,
      rejectedClaims,
      recoveredItems,
      unclaimedItems,
      recoveryRate,
    },
    recentLogs,
  });
});

// ==================== A. USER MANAGEMENT ====================
router.get('/users', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const role = String(req.query.role || 'all').trim().toLowerCase();

  let rows = db.prepare(`
    SELECT
      u.id, u.role, u.full_name, u.email, u.identifier, u.mobile, u.department,
      u.year_of_study, u.section, u.designation, u.profile_image, u.is_active, u.last_login, u.created_at,
      (SELECT COUNT(*) FROM lost_items l WHERE l.reporter_id = u.id) AS lost_count,
      (SELECT COUNT(*) FROM found_items f WHERE f.reporter_id = u.id) AS found_count,
      (SELECT COUNT(*) FROM ownership_claims c WHERE c.claimant_id = u.id) AS claim_count
    FROM users u
    ORDER BY u.id DESC
  `).all();

  if (role !== 'all') rows = rows.filter((r) => r.role === role);
  if (q) {
    rows = rows.filter((r) => `${r.full_name} ${r.email} ${r.identifier} ${r.department || ''}`.toLowerCase().includes(q));
  }

  res.json({
    users: rows.map((r) => ({
      ...toPublicUser(r),
      lostCount: r.lost_count,
      foundCount: r.found_count,
      claimCount: r.claim_count,
    })),
  });
});

router.patch('/users/:id/status', verifyCsrf, (req, res) => {
  const targetId = Number(req.params.id);
  const isActive = Boolean(req.body?.isActive);
  if (targetId === req.user.id && !isActive) {
    return res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
  }
  const target = db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(targetId);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(isActive ? 1 : 0, targetId);
  if (!isActive) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);

  logAudit({ actorId: req.user.id, action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', details: `${target.role} ${target.email}`, ip: getClientIp(req) });
  res.json({ message: `User account ${isActive ? 'activated' : 'deactivated'}.` });
});

// ==================== B. LOST REPORT MANAGEMENT ====================
router.get('/lost-items', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || 'all').trim();
  const includeArchived = req.query.archived === '1';

  let rows = db.prepare(`
    SELECT l.*, u.full_name AS reporter_name, u.email AS reporter_email
    FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id
    ${includeArchived ? '' : 'WHERE l.is_archived = 0'}
    ORDER BY l.id DESC
  `).all();

  if (status !== 'all') rows = rows.filter((r) => r.status === status);
  if (q) rows = rows.filter((r) => `${r.report_id} ${r.item_name} ${r.category} ${r.location} ${r.description}`.toLowerCase().includes(q));

  res.json({ items: rows });
});

router.patch('/lost-items/:id/status', verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const status = cleanText(req.body?.status, 40);
  const reason = cleanText(req.body?.reason, 240);
  if (!LOST_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid lost item status.' });

  const item = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Lost report not found.' });

  db.prepare("UPDATE lost_items SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
  recordStatusHistory({ entityType: 'lost_item', entityId: id, oldStatus: item.status, newStatus: status, changedBy: req.user.id, reason });
  logAudit({ actorId: req.user.id, action: 'LOST_STATUS_UPDATED', details: `${item.report_id} -> ${status}`, ip: getClientIp(req) });
  res.json({ message: `Status updated to ${status}.` });
});

router.delete('/lost-items/:id', verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const reason = cleanText(req.body?.reason, 240) || 'Archived by administrator';
  const mode = req.query.mode === 'delete' ? 'delete' : 'archive';
  const item = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Lost report not found.' });

  if (mode === 'delete') {
    db.prepare('DELETE FROM lost_items WHERE id = ?').run(id);
    logAudit({ actorId: req.user.id, action: 'LOST_ITEM_DELETED', details: `${item.report_id}: ${reason}`, ip: getClientIp(req) });
    return res.json({ message: 'Lost report removed permanently.' });
  }
  db.prepare("UPDATE lost_items SET is_archived = 1, moderation_reason = ?, status = 'Closed', updated_at = datetime('now') WHERE id = ?").run(reason, id);
  recordStatusHistory({ entityType: 'lost_item', entityId: id, oldStatus: item.status, newStatus: 'Closed', changedBy: req.user.id, reason });
  logAudit({ actorId: req.user.id, action: 'LOST_ITEM_ARCHIVED', details: `${item.report_id}: ${reason}`, ip: getClientIp(req) });
  res.json({ message: 'Lost report archived.' });
});

// ==================== C. FOUND REPORT MANAGEMENT ====================
router.get('/found-items', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || 'all').trim();
  const includeArchived = req.query.archived === '1';

  let rows = db.prepare(`
    SELECT f.*, u.full_name AS reporter_name, u.email AS reporter_email
    FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id
    ${includeArchived ? '' : 'WHERE f.is_archived = 0'}
    ORDER BY f.id DESC
  `).all();

  if (status !== 'all') rows = rows.filter((r) => r.status === status);
  if (q) rows = rows.filter((r) => `${r.report_id} ${r.item_name} ${r.category} ${r.location} ${r.description}`.toLowerCase().includes(q));

  res.json({ items: rows });
});

router.patch('/found-items/:id/status', verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const status = cleanText(req.body?.status, 40);
  const storageLocation = req.body?.storageLocation ? cleanText(req.body.storageLocation, 120) : null;
  const reason = cleanText(req.body?.reason, 240);
  if (!FOUND_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid found item status.' });

  const item = db.prepare('SELECT * FROM found_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Found report not found.' });

  db.prepare(`
    UPDATE found_items SET status = ?, storage_location = COALESCE(?, storage_location), updated_at = datetime('now') WHERE id = ?
  `).run(status, storageLocation, id);
  recordStatusHistory({ entityType: 'found_item', entityId: id, oldStatus: item.status, newStatus: status, changedBy: req.user.id, reason });
  logAudit({ actorId: req.user.id, action: 'FOUND_STATUS_UPDATED', details: `${item.report_id} -> ${status}`, ip: getClientIp(req) });
  res.json({ message: `Found report updated to ${status}.` });
});

router.delete('/found-items/:id', verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const reason = cleanText(req.body?.reason, 240) || 'Archived by administrator';
  const mode = req.query.mode === 'delete' ? 'delete' : 'archive';
  const item = db.prepare('SELECT * FROM found_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Found report not found.' });

  if (mode === 'delete') {
    db.prepare('DELETE FROM found_items WHERE id = ?').run(id);
    logAudit({ actorId: req.user.id, action: 'FOUND_ITEM_DELETED', details: `${item.report_id}: ${reason}`, ip: getClientIp(req) });
    return res.json({ message: 'Found report removed permanently.' });
  }
  db.prepare("UPDATE found_items SET is_archived = 1, moderation_reason = ?, updated_at = datetime('now') WHERE id = ?").run(reason, id);
  logAudit({ actorId: req.user.id, action: 'FOUND_ITEM_ARCHIVED', details: `${item.report_id}: ${reason}`, ip: getClientIp(req) });
  res.json({ message: 'Found report archived.' });
});

// ==================== D. CLAIM VERIFICATION ====================
router.get('/claims', (req, res) => {
  const rows = db.prepare(`
    SELECT
      c.*,
      u.full_name AS claimant_name, u.email AS claimant_email, u.identifier AS claimant_identifier,
      u.role AS claimant_role, u.department AS claimant_dept, u.mobile AS claimant_mobile,
      (SELECT COUNT(*) FROM ownership_claims h WHERE h.claimant_id = c.claimant_id) AS claimant_total_claims,
      f.report_id AS found_report_id, f.item_name AS found_name, f.category AS found_category,
      f.location AS found_location, f.storage_location AS found_storage, f.image_url AS found_image,
      f.private_details AS found_private_details, f.verification_question AS found_question, f.status AS found_status,
      l.report_id AS lost_report_id, l.item_name AS lost_name, l.private_details AS lost_private_details, l.image_url AS lost_image,
      hv.status AS handover_status, hv.expires_at AS otp_expires_at, hv.attempts AS otp_attempts, hv.receipt_code, hv.verified_at AS handover_verified_at
    FROM ownership_claims c
    JOIN users u ON u.id = c.claimant_id
    JOIN found_items f ON f.id = c.found_item_id
    LEFT JOIN lost_items l ON l.id = c.lost_item_id
    LEFT JOIN handover_verifications hv ON hv.claim_id = c.id
    ORDER BY
      CASE WHEN c.status IN ('Submitted', 'Under Review', 'Additional Evidence Required') THEN 0 ELSE 1 END,
      c.id DESC
  `).all();

  // Note: NEVER expose raw OTP values in admin list responses!
  res.json({ claims: rows });
});

router.patch('/claims/:id', verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const action = String(req.body?.action || '').trim().toLowerCase(); // approve | reject | request_evidence | review
  const remarks = cleanText(req.body?.remarks, 500);

  const claim = db.prepare(`
    SELECT c.*, f.item_name AS found_name, f.report_id AS found_report_id, f.status AS found_status
    FROM ownership_claims c JOIN found_items f ON f.id = c.found_item_id
    WHERE c.id = ?
  `).get(id);
  if (!claim) return res.status(404).json({ error: 'Claim not found.' });

  if (claim.status === 'Successfully Returned') {
    return res.status(400).json({ error: 'This item has already been returned.' });
  }

  if (action === 'approve') {
    // Prevent duplicate approved claim on same item
    const existingApproved = db.prepare(`
      SELECT id, claim_code FROM ownership_claims
      WHERE found_item_id = ? AND id != ? AND status IN ('Approved', 'Ready for Collection', 'Successfully Returned')
    `).get(claim.found_item_id, id);
    if (existingApproved) {
      return res.status(409).json({
        error: `Another claim (${existingApproved.claim_code}) is already approved for this item.`,
      });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);

    db.exec('BEGIN');
    try {
      db.prepare(`
        UPDATE ownership_claims
        SET status = 'Ready for Collection', admin_remarks = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(remarks || 'Ownership verified. Proceed for physical collection with your OTP.', req.user.id, id);

      db.prepare(`
        INSERT INTO handover_verifications (claim_id, found_item_id, claimant_id, otp_hash, otp_encrypted, expires_at, attempts, max_attempts, status)
        VALUES (?, ?, ?, ?, ?, ?, 0, 5, 'pending')
        ON CONFLICT(claim_id) DO UPDATE SET
          otp_hash = excluded.otp_hash,
          otp_encrypted = excluded.otp_encrypted,
          expires_at = excluded.expires_at,
          attempts = 0,
          status = 'pending',
          updated_at = datetime('now')
      `).run(id, claim.found_item_id, claim.claimant_id, hashOtp(otp), encryptOtp(otp), expiresAt);

      db.prepare("UPDATE found_items SET status = 'Ready for Collection', updated_at = datetime('now') WHERE id = ?").run(claim.found_item_id);
      recordStatusHistory({ entityType: 'claim', entityId: id, oldStatus: claim.status, newStatus: 'Ready for Collection', changedBy: req.user.id, reason: remarks || 'Claim approved & OTP generated' });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    createNotification({
      userId: claim.claimant_id,
      type: 'claim_approved',
      title: 'Claim Approved — Ready for Collection!',
      message: `Your claim ${claim.claim_code} for "${claim.found_name}" is approved! View your private 6-digit collection OTP in My Claims.`,
      linkUrl: '/student/my-claims',
      dedupeKey: `claim_approved:${id}`,
    });
    logAudit({ actorId: req.user.id, action: 'CLAIM_APPROVED', details: `${claim.claim_code} approved; OTP issued`, ip: getClientIp(req) });
    return res.json({ message: 'Claim approved! A secure 6-digit collection OTP has been made available privately to the claimant.' });
  }

  if (action === 'reject') {
    db.prepare(`
      UPDATE ownership_claims
      SET status = 'Rejected', admin_remarks = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(remarks || 'Claim could not be verified.', req.user.id, id);
    db.prepare("UPDATE handover_verifications SET status = 'cancelled', updated_at = datetime('now') WHERE claim_id = ?").run(id);
    recordStatusHistory({ entityType: 'claim', entityId: id, oldStatus: claim.status, newStatus: 'Rejected', changedBy: req.user.id, reason: remarks });
    createNotification({
      userId: claim.claimant_id,
      type: 'claim_rejected',
      title: 'Claim Rejected',
      message: `Your claim ${claim.claim_code} for "${claim.found_name}" was rejected. ${remarks || ''}`,
      linkUrl: '/student/my-claims',
    });
    logAudit({ actorId: req.user.id, action: 'CLAIM_REJECTED', details: `${claim.claim_code} rejected`, ip: getClientIp(req) });
    return res.json({ message: 'Claim rejected.' });
  }

  if (action === 'request_evidence') {
    db.prepare(`
      UPDATE ownership_claims
      SET status = 'Additional Evidence Required', admin_remarks = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(remarks || 'Please provide additional ownership proof.', req.user.id, id);
    recordStatusHistory({ entityType: 'claim', entityId: id, oldStatus: claim.status, newStatus: 'Additional Evidence Required', changedBy: req.user.id, reason: remarks });
    createNotification({
      userId: claim.claimant_id,
      type: 'evidence_required',
      title: 'Additional Evidence Requested',
      message: `Admin requested more proof for claim ${claim.claim_code}: ${remarks || 'Check My Claims.'}`,
      linkUrl: '/student/my-claims',
    });
    logAudit({ actorId: req.user.id, action: 'CLAIM_EVIDENCE_REQUESTED', details: `${claim.claim_code}`, ip: getClientIp(req) });
    return res.json({ message: 'Requested additional evidence from claimant.' });
  }

  return res.status(400).json({ error: 'Invalid claim action.' });
});

// ==================== E. SECURE OTP HANDOVER ====================
router.get('/handovers', (req, res) => {
  const rows = db.prepare(`
    SELECT
      h.id, h.claim_id, h.found_item_id, h.claimant_id, h.expires_at, h.attempts, h.max_attempts,
      h.status, h.verified_at, h.receipt_code, h.verified_by,
      c.claim_code, c.status AS claim_status,
      u.full_name AS claimant_name, u.identifier AS claimant_identifier, u.email AS claimant_email,
      f.report_id AS found_report_id, f.item_name AS found_name, f.storage_location,
      adm.full_name AS verified_by_name
    FROM handover_verifications h
    JOIN ownership_claims c ON c.id = h.claim_id
    JOIN users u ON u.id = h.claimant_id
    JOIN found_items f ON f.id = h.found_item_id
    LEFT JOIN users adm ON adm.id = h.verified_by
    ORDER BY CASE WHEN h.status = 'pending' THEN 0 ELSE 1 END, h.id DESC
  `).all();
  res.json({ handovers: rows });
});

router.post('/handovers/:claimId/verify', verifyCsrf, (req, res) => {
  const claimId = Number(req.params.claimId);
  const inputOtp = String(req.body?.otp || '').trim();
  if (!/^\d{6}$/.test(inputOtp)) {
    return res.status(400).json({ error: 'Please enter the 6-digit numeric collection OTP.' });
  }

  const hv = db.prepare(`
    SELECT h.*, c.claim_code, c.lost_item_id, f.item_name AS found_name, f.report_id AS found_report_id, f.reporter_id AS finder_id
    FROM handover_verifications h
    JOIN ownership_claims c ON c.id = h.claim_id
    JOIN found_items f ON f.id = h.found_item_id
    WHERE h.claim_id = ?
  `).get(claimId);

  if (!hv) return res.status(404).json({ error: 'No OTP handover record found for this claim.' });
  if (hv.status === 'verified') return res.status(409).json({ error: 'This item has already been handed over. Duplicate handover blocked.' });
  if (hv.status === 'locked') return res.status(423).json({ error: 'OTP locked due to too many invalid attempts.' });
  if (hv.status !== 'pending') return res.status(400).json({ error: `Handover cannot proceed (status: ${hv.status}).` });

  const expMs = new Date(hv.expires_at.replace(' ', 'T') + 'Z').getTime();
  if (expMs <= Date.now()) {
    db.prepare("UPDATE handover_verifications SET status = 'expired', updated_at = datetime('now') WHERE id = ?").run(hv.id);
    return res.status(400).json({ error: 'Collection OTP has expired. Re-approve the claim to issue a fresh OTP.' });
  }

  if (!safeOtpEqual(inputOtp, hv.otp_hash)) {
    const attempts = hv.attempts + 1;
    const locked = attempts >= hv.max_attempts;
    db.prepare("UPDATE handover_verifications SET attempts = ?, status = ?, updated_at = datetime('now') WHERE id = ?")
      .run(attempts, locked ? 'locked' : 'pending', hv.id);
    logAudit({ actorId: req.user.id, action: 'OTP_VERIFY_FAILED', details: `Claim ${hv.claim_code} attempt ${attempts}/${hv.max_attempts}`, ip: getClientIp(req) });
    return res.status(400).json({
      error: locked
        ? 'OTP locked after maximum incorrect attempts.'
        : `Incorrect OTP. ${hv.max_attempts - attempts} attempt(s) remaining.`,
    });
  }

  const receiptCode = `RCP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  // Atomic transaction for physical return & closing competing claims
  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE handover_verifications
      SET status = 'verified', verified_by = ?, verified_at = datetime('now'), receipt_code = ?, otp_encrypted = '', updated_at = datetime('now')
      WHERE id = ?
    `).run(req.user.id, receiptCode, hv.id);

    db.prepare(`
      UPDATE ownership_claims SET status = 'Successfully Returned', updated_at = datetime('now') WHERE id = ?
    `).run(claimId);

    // Close competing pending claims for the same found item
    const competing = db.prepare(`
      SELECT id, claimant_id, claim_code FROM ownership_claims
      WHERE found_item_id = ? AND id != ? AND status IN ('Submitted', 'Under Review', 'Additional Evidence Required')
    `).all(hv.found_item_id, claimId);

    for (const comp of competing) {
      db.prepare("UPDATE ownership_claims SET status = 'Rejected', admin_remarks = 'Item returned to verified owner.', updated_at = datetime('now') WHERE id = ?").run(comp.id);
      createNotification({
        userId: comp.claimant_id,
        type: 'claim_rejected',
        title: 'Claim Closed',
        message: `Claim ${comp.claim_code} was closed because the item was returned to its verified owner.`,
        linkUrl: '/student/my-claims',
      });
    }

    db.prepare("UPDATE found_items SET status = 'Returned', updated_at = datetime('now') WHERE id = ?").run(hv.found_item_id);
    if (hv.lost_item_id) {
      db.prepare("UPDATE lost_items SET status = 'Recovered', updated_at = datetime('now') WHERE id = ?").run(hv.lost_item_id);
      recordStatusHistory({ entityType: 'lost_item', entityId: hv.lost_item_id, oldStatus: 'Claim Under Review', newStatus: 'Recovered', changedBy: req.user.id, reason: `Handover receipt ${receiptCode}` });
    }

    recordStatusHistory({ entityType: 'found_item', entityId: hv.found_item_id, oldStatus: 'Ready for Collection', newStatus: 'Returned', changedBy: req.user.id, reason: `Handover receipt ${receiptCode}` });
    recordStatusHistory({ entityType: 'claim', entityId: claimId, oldStatus: 'Ready for Collection', newStatus: 'Successfully Returned', changedBy: req.user.id, reason: `OTP verified (${receiptCode})` });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  createNotification({
    userId: hv.claimant_id,
    type: 'item_returned',
    title: 'Item Successfully Returned!',
    message: `Handover verified for "${hv.found_name}". Receipt: ${receiptCode}.`,
    linkUrl: '/student/my-claims',
    dedupeKey: `returned:${claimId}`,
  });
  if (hv.finder_id && hv.finder_id !== hv.claimant_id) {
    createNotification({
      userId: hv.finder_id,
      type: 'item_returned',
      title: 'Found Item Reunited!',
      message: `Thank you! "${hv.found_name}" (${hv.found_report_id}) has been safely returned to its verified owner.`,
      linkUrl: '/student/my-reports',
    });
  }

  logAudit({ actorId: req.user.id, action: 'HANDOVER_VERIFIED', details: `Claim ${hv.claim_code} · Receipt ${receiptCode}`, ip: getClientIp(req) });
  res.json({ message: `Handover verified! Receipt ${receiptCode} issued.`, receiptCode });
});

// ==================== G. ANALYTICS ====================
router.get('/analytics', (req, res) => {
  const lostCount = db.prepare('SELECT COUNT(*) AS c FROM lost_items WHERE is_archived = 0').get().c;
  const foundCount = db.prepare('SELECT COUNT(*) AS c FROM found_items WHERE is_archived = 0').get().c;
  const recoveredCount = db.prepare("SELECT COUNT(*) AS c FROM found_items WHERE status = 'Returned' AND is_archived = 0").get().c;
  const unclaimedCount = Math.max(0, foundCount - recoveredCount);

  const byCategory = db.prepare(`
    SELECT category, COUNT(*) AS count FROM lost_items WHERE is_archived = 0
    GROUP BY category ORDER BY count DESC LIMIT 8
  `).all();

  const byLocation = db.prepare(`
    SELECT loc AS location, COUNT(*) AS count FROM (
      SELECT COALESCE(custom_location, location) AS loc FROM lost_items WHERE is_archived = 0
      UNION ALL
      SELECT COALESCE(custom_location, location) AS loc FROM found_items WHERE is_archived = 0
    ) GROUP BY loc ORDER BY count DESC LIMIT 8
  `).all();

  const monthlyMap = new Map();
  for (const r of db.prepare("SELECT substr(date_lost, 1, 7) AS ym, COUNT(*) AS c FROM lost_items WHERE is_archived = 0 GROUP BY ym").all()) {
    if (!r.ym) continue;
    monthlyMap.set(r.ym, { month: r.ym, lost: r.c, found: 0 });
  }
  for (const r of db.prepare("SELECT substr(date_found, 1, 7) AS ym, COUNT(*) AS c FROM found_items WHERE is_archived = 0 GROUP BY ym").all()) {
    if (!r.ym) continue;
    const prev = monthlyMap.get(r.ym) || { month: r.ym, lost: 0, found: 0 };
    prev.found = r.c;
    monthlyMap.set(r.ym, prev);
  }
  const monthlyReports = [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month));

  const claimStats = [
    { name: 'Pending', value: db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status IN ('Submitted', 'Under Review', 'Additional Evidence Required')").get().c },
    { name: 'Approved', value: db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status IN ('Approved', 'Ready for Collection')").get().c },
    { name: 'Returned', value: db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status = 'Successfully Returned'").get().c },
    { name: 'Rejected', value: db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE status = 'Rejected'").get().c },
  ];

  // Average recovery time in hours between found_item creation and handover verification
  const avgRow = db.prepare(`
    SELECT AVG((julianday(h.verified_at) - julianday(f.created_at)) * 24.0) AS avg_hours
    FROM handover_verifications h JOIN found_items f ON f.id = h.found_item_id
    WHERE h.status = 'verified' AND h.verified_at IS NOT NULL
  `).get();

  res.json({
    lostVsFound: [
      { name: 'Lost Reports', value: lostCount },
      { name: 'Found Reports', value: foundCount },
    ],
    recoveredVsUnclaimed: [
      { name: 'Recovered', value: recoveredCount },
      { name: 'Unclaimed', value: unclaimedCount },
    ],
    byCategory,
    byLocation,
    monthlyReports,
    claimStats,
    avgRecoveryHours: avgRow && avgRow.avg_hours !== null ? Math.max(0.1, Math.round(avgRow.avg_hours * 10) / 10) : 0,
  });
});

// ==================== H. ACTIVITY & STATUS HISTORY ====================
router.get('/activity', (req, res) => {
  const logs = db.prepare(`
    SELECT a.id, a.action, a.details, a.ip_address, a.created_at, u.full_name AS actor_name, u.role AS actor_role
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
    ORDER BY a.id DESC LIMIT 100
  `).all();
  const history = db.prepare(`
    SELECT h.*, u.full_name AS changed_by_name
    FROM status_history h LEFT JOIN users u ON u.id = h.changed_by
    ORDER BY h.id DESC LIMIT 100
  `).all();
  res.json({ logs, history });
});

// ==================== I. ADMIN CHANGE PASSWORD ====================
router.post('/change-password', verifyCsrf, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!currentPassword) {
    return res.status(400).json({ error: 'Current password is required.' });
  }
  const pwdErr = validatePasswordPolicy(newPassword);
  if (pwdErr) {
    return res.status(400).json({ error: pwdErr });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'New passwords do not match.' });
  }

  const adminRow = db.prepare('SELECT id, email, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!adminRow) return res.status(404).json({ error: 'Administrator account not found.' });

  const currentOk = await verifyPassword(currentPassword, adminRow.password_hash);
  if (!currentOk) {
    logAudit({ actorId: req.user.id, action: 'ADMIN_PASSWORD_CHANGE_FAILED', details: 'Incorrect current password', ip: getClientIp(req) });
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const samePwd = await verifyPassword(newPassword, adminRow.password_hash);
  if (samePwd) {
    return res.status(400).json({ error: 'New password must be different from your current password.' });
  }

  const newHash = await hashPassword(newPassword);
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
      .run(newHash, req.user.id);
    // Keep current session valid, revoke any other old sessions
    if (req.session?.id) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(req.user.id, req.session.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit({ actorId: req.user.id, action: 'ADMIN_PASSWORD_CHANGED', details: 'Administrator updated password in Settings', ip: getClientIp(req) });
  res.json({ message: 'Administrator password updated successfully.' });
});

module.exports = router;
