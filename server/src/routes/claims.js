const express = require('express');
const crypto = require('node:crypto');
const {
  db,
  logAudit,
  recordStatusHistory,
  createNotification,
  notifyAdmins,
  toPublicUser,
} = require('../db');
const { requireRole, verifyCsrf, getClientIp } = require('../middleware');
const { cleanText, isValidMobile } = require('../security');
const { saveImageDataUrl } = require('../uploads');
const { decryptOtp } = require('../crypto-otp');

const router = express.Router();

// POST /api/claims — Submit ownership claim for a found item
router.post('/claims', requireRole('student', 'faculty'), verifyCsrf, (req, res) => {
  const foundItemId = Number(req.body?.foundItemId);
  const lostItemId = req.body?.lostItemId ? Number(req.body.lostItemId) : null;
  const explanation = cleanText(req.body?.explanation, 1000);
  const identifyingMarks = cleanText(req.body?.identifyingMarks, 600);
  const verificationAnswers = cleanText(req.body?.verificationAnswers, 800);
  const comments = cleanText(req.body?.comments, 500);

  if (!Number.isInteger(foundItemId) || foundItemId <= 0) {
    return res.status(400).json({ error: 'Valid found item reference is required.' });
  }
  if (explanation.length < 10) {
    return res.status(400).json({ error: 'Please explain why this item belongs to you (at least 10 characters).' });
  }

  const found = db.prepare('SELECT * FROM found_items WHERE id = ? AND is_archived = 0').get(foundItemId);
  if (!found) return res.status(404).json({ error: 'Found item not found.' });
  if (found.status === 'Returned') {
    return res.status(400).json({ error: 'This item has already been returned to its owner.' });
  }

  const dup = db
    .prepare("SELECT id FROM ownership_claims WHERE found_item_id = ? AND claimant_id = ? AND status NOT IN ('Rejected')")
    .get(foundItemId, req.user.id);
  if (dup) {
    return res.status(409).json({ error: 'You already have an active claim for this item.' });
  }

  let matchScore = null;
  if (lostItemId) {
    const m = db.prepare('SELECT score FROM item_matches WHERE lost_item_id = ? AND found_item_id = ?').get(lostItemId, foundItemId);
    if (m) matchScore = m.score;
  } else {
    const best = db.prepare(`
      SELECT m.score, m.lost_item_id FROM item_matches m
      JOIN lost_items l ON l.id = m.lost_item_id
      WHERE m.found_item_id = ? AND l.reporter_id = ?
      ORDER BY m.score DESC LIMIT 1
    `).get(foundItemId, req.user.id);
    if (best) matchScore = best.score;
  }

  const img = saveImageDataUrl(req.body?.evidenceImageDataUrl, 'proof');
  if (!img.ok) return res.status(400).json({ error: img.error });

  const claimCode = `CLM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const result = db.prepare(`
    INSERT INTO ownership_claims (
      claim_code, found_item_id, lost_item_id, claimant_id, explanation,
      identifying_marks, verification_answers, evidence_image_url, comments, match_score, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted')
  `).run(
    claimCode,
    foundItemId,
    lostItemId || null,
    req.user.id,
    explanation,
    identifyingMarks || null,
    verificationAnswers || null,
    img.url,
    comments || null,
    matchScore
  );

  const claimId = Number(result.lastInsertRowid);
  db.prepare("UPDATE found_items SET status = 'Claim Pending', updated_at = datetime('now') WHERE id = ? AND status IN ('Available', 'Potential Match Found')").run(foundItemId);
  if (lostItemId) {
    db.prepare("UPDATE lost_items SET status = 'Claim Under Review', updated_at = datetime('now') WHERE id = ? AND reporter_id = ?").run(lostItemId, req.user.id);
  }

  recordStatusHistory({ entityType: 'claim', entityId: claimId, oldStatus: null, newStatus: 'Submitted', changedBy: req.user.id, reason: 'Claim submitted' });
  logAudit({ actorId: req.user.id, action: 'CLAIM_SUBMITTED', details: `${claimCode} for ${found.report_id}`, ip: getClientIp(req) });

  createNotification({
    userId: req.user.id,
    type: 'claim_submitted',
    title: 'Ownership Claim Submitted',
    message: `Your claim ${claimCode} for "${found.item_name}" (${found.report_id}) is awaiting admin review.`,
    linkUrl: '/student/my-claims',
    dedupeKey: `claim_submit:${claimId}`,
  });

  if (found.reporter_id && found.reporter_id !== req.user.id) {
    createNotification({
      userId: found.reporter_id,
      type: 'new_claim',
      title: 'New Claim on Found Item',
      message: `A campus member submitted ownership claim ${claimCode} for "${found.item_name}".`,
      linkUrl: '/student/my-reports',
      dedupeKey: `claim_finder:${claimId}`,
    });
  }

  notifyAdmins({
    type: 'new_claim',
    title: 'Pending Ownership Claim',
    message: `${req.user.fullName} submitted claim ${claimCode} for "${found.item_name}".`,
    linkUrl: '/admin/claims',
    dedupeKeyPrefix: `claim_admin:${claimId}`,
  });

  res.status(201).json({
    message: `Claim ${claimCode} submitted for administrator verification.`,
    claimId,
    claimCode,
  });
});

// PATCH /api/claims/:id/evidence — Submit additional evidence when requested by admin
router.patch('/claims/:id/evidence', requireRole('student', 'faculty'), verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const claim = db.prepare('SELECT * FROM ownership_claims WHERE id = ? AND claimant_id = ?').get(id, req.user.id);
  if (!claim) return res.status(404).json({ error: 'Claim not found.' });
  if (claim.status !== 'Additional Evidence Required') {
    return res.status(400).json({ error: 'This claim is not currently awaiting additional evidence.' });
  }

  const note = cleanText(req.body?.extraEvidenceNote, 800);
  if (note.length < 5) return res.status(400).json({ error: 'Please provide additional evidence details.' });

  let evidenceUrl = claim.evidence_image_url;
  if (req.body?.evidenceImageDataUrl) {
    const img = saveImageDataUrl(req.body.evidenceImageDataUrl, 'proof');
    if (!img.ok) return res.status(400).json({ error: img.error });
    evidenceUrl = img.url;
  }

  db.prepare(`
    UPDATE ownership_claims SET extra_evidence_note = ?, evidence_image_url = ?, status = 'Under Review', updated_at = datetime('now')
    WHERE id = ?
  `).run(note, evidenceUrl, id);

  recordStatusHistory({ entityType: 'claim', entityId: id, oldStatus: claim.status, newStatus: 'Under Review', changedBy: req.user.id, reason: 'Additional evidence provided' });
  notifyAdmins({
    type: 'evidence_submitted',
    title: 'Additional Evidence Submitted',
    message: `Claimant updated evidence for ${claim.claim_code}.`,
    linkUrl: '/admin/claims',
  });

  res.json({ message: 'Additional evidence submitted and returned to review.' });
});

// GET /api/claims/mine — Claimant sees own claims + PRIVATE OTP ONLY when approved & pending handover
router.get('/claims/mine', requireRole('student', 'faculty'), (req, res) => {
  const rows = db.prepare(`
    SELECT
      c.*,
      f.report_id AS found_report_id, f.item_name AS found_name, f.location AS found_location,
      f.storage_location AS found_storage, f.image_url AS found_image, f.status AS found_status,
      l.report_id AS lost_report_id, l.item_name AS lost_name,
      h.otp_encrypted, h.expires_at AS otp_expires_at, h.status AS handover_status,
      h.verified_at AS handover_verified_at, h.receipt_code
    FROM ownership_claims c
    JOIN found_items f ON f.id = c.found_item_id
    LEFT JOIN lost_items l ON l.id = c.lost_item_id
    LEFT JOIN handover_verifications h ON h.claim_id = c.id
    WHERE c.claimant_id = ?
    ORDER BY c.id DESC
  `).all(req.user.id);

  const claims = rows.map((r) => {
    const canShowOtp =
      r.handover_status === 'pending' &&
      ['Approved', 'Ready for Collection'].includes(r.status) &&
      r.otp_encrypted;
    return {
      id: r.id,
      claimCode: r.claim_code,
      foundItemId: r.found_item_id,
      foundReportId: r.found_report_id,
      foundName: r.found_name,
      foundLocation: r.found_location,
      foundStorage: r.found_storage,
      foundImage: r.found_image || '',
      foundStatus: r.found_status,
      lostReportId: r.lost_report_id || null,
      lostName: r.lost_name || null,
      explanation: r.explanation,
      identifyingMarks: r.identifying_marks || '',
      verificationAnswers: r.verification_answers || '',
      evidenceImageUrl: r.evidence_image_url || '',
      comments: r.comments || '',
      extraEvidenceNote: r.extra_evidence_note || '',
      matchScore: r.match_score,
      status: r.status,
      adminRemarks: r.admin_remarks || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      // OTP exposed STRICTLY to the owning authenticated claimant
      collectionOtp: canShowOtp ? decryptOtp(r.otp_encrypted) : null,
      otpExpiresAt: r.otp_expires_at || null,
      handoverStatus: r.handover_status || null,
      handoverVerifiedAt: r.handover_verified_at || null,
      receiptCode: r.receipt_code || null,
    };
  });

  res.json({ claims });
});

// ==================== NOTIFICATIONS ====================
router.get('/notifications', requireRole('student', 'faculty', 'admin'), (req, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60')
    .all(req.user.id);
  const unreadCount = db
    .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).c;
  res.json({ notifications: rows, unreadCount });
});

router.patch('/notifications/:id/read', requireRole('student', 'faculty', 'admin'), verifyCsrf, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  const unreadCount = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user.id).c;
  res.json({ unreadCount });
});

router.patch('/notifications/read-all', requireRole('student', 'faculty', 'admin'), verifyCsrf, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ unreadCount: 0 });
});

// ==================== PROFILE UPDATE ====================
router.patch('/profile', requireRole('student', 'faculty'), verifyCsrf, (req, res) => {
  const fullName = cleanText(req.body?.fullName, 120);
  const mobile = cleanText(req.body?.mobile, 20);
  const department = cleanText(req.body?.department, 100);
  const yearOfStudy = req.user.role === 'student' ? cleanText(req.body?.yearOfStudy, 40) : null;
  const section = req.user.role === 'student' ? cleanText(req.body?.section, 12).toUpperCase() : null;
  const designation = req.user.role === 'faculty' ? cleanText(req.body?.designation, 80) : null;

  if (mobile && !isValidMobile(mobile)) {
    return res.status(400).json({ error: 'Please enter a valid 10–15 digit mobile number.' });
  }

  let profileImage = undefined;
  if (req.body?.profileImage !== undefined) {
    if (req.body.profileImage === '') {
      profileImage = null;
    } else {
      const img = saveImageDataUrl(req.body.profileImage, 'avatar');
      if (!img.ok) return res.status(400).json({ error: img.error });
      profileImage = img.url;
    }
  }

  db.prepare(`
    UPDATE users SET
      full_name = COALESCE(NULLIF(?, ''), full_name),
      mobile = COALESCE(NULLIF(?, ''), mobile),
      department = COALESCE(NULLIF(?, ''), department),
      year_of_study = COALESCE(NULLIF(?, ''), year_of_study),
      section = COALESCE(NULLIF(?, ''), section),
      designation = COALESCE(NULLIF(?, ''), designation),
      profile_image = CASE WHEN ? THEN ? ELSE profile_image END,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    fullName, mobile, department, yearOfStudy, section, designation,
    profileImage !== undefined ? 1 : 0,
    profileImage !== undefined ? profileImage : null,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  logAudit({ actorId: req.user.id, action: 'PROFILE_UPDATED', details: 'Updated contact profile', ip: getClientIp(req) });
  res.json({ message: 'Profile updated successfully.', user: toPublicUser(updated) });
});

module.exports = router;
