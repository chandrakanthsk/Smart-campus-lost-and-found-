const express = require('express');
const {
  db,
  generateReportId,
  logAudit,
  recordStatusHistory,
  createNotification,
} = require('../db');
const { requireRole, verifyCsrf, getClientIp } = require('../middleware');
const { cleanText } = require('../security');
const { saveImageDataUrl, resolveUploadPath } = require('../uploads');
const {
  recalculateMatchesForLost,
  recalculateMatchesForFound,
  getMatchingConfig,
} = require('../services/matching');
const {
  ITEM_CATEGORIES,
  CAMPUS_LOCATIONS,
  STORAGE_LOCATIONS,
  LOST_STATUSES,
  FOUND_STATUSES,
} = require('../constants');

const router = express.Router();

// Safe public projection (NEVER leaks private_details, reporter email, or phone)
function publicLost(row, viewer) {
  const isOwner = viewer && row.reporter_id === viewer.id;
  const isAdmin = viewer && viewer.role === 'admin';
  return {
    id: row.id,
    kind: 'lost',
    reportId: row.report_id,
    reporterId: row.reporter_id,
    reporterName: row.reporter_name || row.reporter_label || 'Campus Member',
    itemName: row.item_name,
    category: row.category,
    description: row.description,
    brand: row.brand || '',
    color: row.color || '',
    date: row.date_lost,
    time: row.time_lost || '',
    location: row.custom_location || row.location,
    baseLocation: row.location,
    customLocation: row.custom_location || '',
    imageUrl: row.image_url || '',
    extraInfo: row.extra_info || '',
    status: row.status,
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(isOwner || isAdmin ? { privateDetails: row.private_details || '' } : {}),
    ...(isAdmin ? { moderationReason: row.moderation_reason || '' } : {}),
  };
}

function publicFound(row, viewer) {
  const isOwner = viewer && row.reporter_id === viewer.id;
  const isAdmin = viewer && viewer.role === 'admin';
  return {
    id: row.id,
    kind: 'found',
    reportId: row.report_id,
    reporterId: row.reporter_id,
    reporterName: row.reporter_name || row.reporter_label || 'Campus Security Desk',
    itemName: row.item_name,
    category: row.category,
    description: row.description,
    brand: row.brand || '',
    color: row.color || '',
    date: row.date_found,
    time: row.time_found || '',
    location: row.custom_location || row.location,
    baseLocation: row.location,
    customLocation: row.custom_location || '',
    storageLocation: row.storage_location || '',
    imageUrl: row.image_url || '',
    extraInfo: row.extra_info || '',
    verificationQuestion: row.verification_question || '',
    status: row.status,
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // CONFIDENTIAL: never leak private_details to non-owners/non-admins
    ...(isOwner || isAdmin ? { privateDetails: row.private_details || '' } : {}),
    ...(isAdmin ? { moderationReason: row.moderation_reason || '' } : {}),
  };
}

// GET /api/meta — Shared dropdown constants & matching weights
router.get('/meta', (req, res) => {
  res.json({
    categories: ITEM_CATEGORIES,
    locations: CAMPUS_LOCATIONS,
    storageLocations: STORAGE_LOCATIONS,
    lostStatuses: LOST_STATUSES,
    foundStatuses: FOUND_STATUSES,
    matchingConfig: getMatchingConfig(),
  });
});

// GET /api/uploads/:filename — Safe local upload retrieval
router.get('/uploads/:filename', (req, res) => {
  const filePath = resolveUploadPath(req.params.filename);
  if (!filePath) return res.status(404).json({ error: 'Image not found.' });
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// ==================== LOST ITEMS ====================
router.post('/lost-items', requireRole('student', 'faculty'), verifyCsrf, (req, res) => {
  const itemName = cleanText(req.body?.itemName, 120);
  const category = cleanText(req.body?.category, 60);
  const description = cleanText(req.body?.description, 1000);
  const brand = cleanText(req.body?.brand, 80);
  const color = cleanText(req.body?.color, 40);
  const dateLost = cleanText(req.body?.dateLost, 20);
  const timeLost = cleanText(req.body?.timeLost, 10);
  const location = cleanText(req.body?.location, 120);
  const customLocation = cleanText(req.body?.customLocation, 140);
  const extraInfo = cleanText(req.body?.extraInfo, 600);
  const privateDetails = cleanText(req.body?.privateDetails, 600);

  if (itemName.length < 2) return res.status(400).json({ error: 'Item name is required.' });
  if (!ITEM_CATEGORIES.includes(category)) return res.status(400).json({ error: 'Please choose a valid item category.' });
  if (description.length < 8) return res.status(400).json({ error: 'Please provide a clear description (at least 8 characters).' });
  if (!dateLost) return res.status(400).json({ error: 'Date lost is required.' });
  if (!location && !customLocation) return res.status(400).json({ error: 'Last known campus location is required.' });

  const img = saveImageDataUrl(req.body?.imageDataUrl, 'lost');
  if (!img.ok) return res.status(400).json({ error: img.error });

  const reportId = generateReportId('LST');
  const result = db.prepare(`
    INSERT INTO lost_items (
      report_id, reporter_id, reporter_label, item_name, category, description,
      brand, color, date_lost, time_lost, location, custom_location,
      image_url, extra_info, private_details, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Reported')
  `).run(
    reportId,
    req.user.id,
    req.user.fullName,
    itemName,
    category,
    description,
    brand || null,
    color || null,
    dateLost,
    timeLost || null,
    location || 'Other',
    location === 'Other' || customLocation ? customLocation : null,
    img.url,
    extraInfo || null,
    privateDetails || null
  );

  const itemId = Number(result.lastInsertRowid);
  recordStatusHistory({ entityType: 'lost_item', entityId: itemId, oldStatus: null, newStatus: 'Reported', changedBy: req.user.id, reason: 'Initial submission' });
  logAudit({ actorId: req.user.id, action: 'LOST_ITEM_REPORTED', details: `${reportId}: ${itemName}`, ip: getClientIp(req) });

  createNotification({
    userId: req.user.id,
    type: 'report_submitted',
    title: 'Lost Report Submitted',
    message: `Your lost report "${itemName}" (${reportId}) has been logged and scanned for matches.`,
    linkUrl: '/student/my-reports',
    dedupeKey: `lost_submit:${itemId}`,
  });

  const matches = recalculateMatchesForLost(db, createNotification, itemId);
  const created = db.prepare('SELECT l.*, u.full_name AS reporter_name FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id WHERE l.id = ?').get(itemId);

  res.status(201).json({
    message: `Lost report ${reportId} submitted! ${matches.filter((m) => m.score >= 60).length} potential match(es) detected.`,
    item: publicLost(created, req.user),
    matchCount: matches.filter((m) => m.score >= 60).length,
  });
});

router.patch('/lost-items/:id', requireRole('student', 'faculty', 'admin'), verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lost_items WHERE id = ? AND is_archived = 0').get(id);
  if (!existing) return res.status(404).json({ error: 'Lost report not found.' });
  if (req.user.role !== 'admin' && existing.reporter_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only edit your own reports.' });
  }

  const itemName = cleanText(req.body?.itemName ?? existing.item_name, 120);
  const category = cleanText(req.body?.category ?? existing.category, 60);
  const description = cleanText(req.body?.description ?? existing.description, 1000);
  const brand = cleanText(req.body?.brand ?? existing.brand ?? '', 80);
  const color = cleanText(req.body?.color ?? existing.color ?? '', 40);
  const dateLost = cleanText(req.body?.dateLost ?? existing.date_lost, 20);
  const timeLost = cleanText(req.body?.timeLost ?? existing.time_lost ?? '', 10);
  const location = cleanText(req.body?.location ?? existing.location, 120);
  const customLocation = cleanText(req.body?.customLocation ?? existing.custom_location ?? '', 140);
  const extraInfo = cleanText(req.body?.extraInfo ?? existing.extra_info ?? '', 600);
  const privateDetails = cleanText(req.body?.privateDetails ?? existing.private_details ?? '', 600);
  const status = cleanText(req.body?.status ?? existing.status, 40);

  let imageUrl = existing.image_url;
  if (req.body?.imageDataUrl !== undefined) {
    const img = saveImageDataUrl(req.body.imageDataUrl, 'lost');
    if (!img.ok) return res.status(400).json({ error: img.error });
    imageUrl = img.url;
  }

  const nextStatus = LOST_STATUSES.includes(status) ? status : existing.status;

  db.prepare(`
    UPDATE lost_items SET
      item_name = ?, category = ?, description = ?, brand = ?, color = ?,
      date_lost = ?, time_lost = ?, location = ?, custom_location = ?,
      image_url = ?, extra_info = ?, private_details = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    itemName, category, description, brand || null, color || null,
    dateLost, timeLost || null, location, customLocation || null,
    imageUrl, extraInfo || null, privateDetails || null, nextStatus, id
  );

  if (nextStatus !== existing.status) {
    recordStatusHistory({ entityType: 'lost_item', entityId: id, oldStatus: existing.status, newStatus: nextStatus, changedBy: req.user.id, reason: 'Updated' });
  }

  recalculateMatchesForLost(db, createNotification, id);
  const updated = db.prepare('SELECT l.*, u.full_name AS reporter_name FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id WHERE l.id = ?').get(id);
  res.json({ message: 'Lost report updated & matches recalculated.', item: publicLost(updated, req.user) });
});

// ==================== FOUND ITEMS ====================
router.post('/found-items', requireRole('student', 'faculty'), verifyCsrf, (req, res) => {
  const itemName = cleanText(req.body?.itemName, 120);
  const category = cleanText(req.body?.category, 60);
  const description = cleanText(req.body?.description, 1000);
  const brand = cleanText(req.body?.brand, 80);
  const color = cleanText(req.body?.color, 40);
  const dateFound = cleanText(req.body?.dateFound, 20);
  const timeFound = cleanText(req.body?.timeFound, 10);
  const location = cleanText(req.body?.location, 120);
  const customLocation = cleanText(req.body?.customLocation, 140);
  const storageLocation = cleanText(req.body?.storageLocation, 120) || STORAGE_LOCATIONS[2];
  const extraInfo = cleanText(req.body?.extraInfo, 600);
  const privateDetails = cleanText(req.body?.privateDetails, 600);
  const verificationQuestion = cleanText(req.body?.verificationQuestion, 300);

  if (itemName.length < 2) return res.status(400).json({ error: 'Item name is required.' });
  if (!ITEM_CATEGORIES.includes(category)) return res.status(400).json({ error: 'Please choose a valid item category.' });
  if (description.length < 8) return res.status(400).json({ error: 'Please provide a clear description.' });
  if (!dateFound) return res.status(400).json({ error: 'Date found is required.' });
  if (!location && !customLocation) return res.status(400).json({ error: 'Campus location where found is required.' });

  const img = saveImageDataUrl(req.body?.imageDataUrl, 'found');
  if (!img.ok) return res.status(400).json({ error: img.error });

  const reportId = generateReportId('FND');
  const result = db.prepare(`
    INSERT INTO found_items (
      report_id, reporter_id, reporter_label, item_name, category, description,
      brand, color, date_found, time_found, location, custom_location, storage_location,
      image_url, extra_info, private_details, verification_question, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available')
  `).run(
    reportId,
    req.user.id,
    req.user.fullName,
    itemName,
    category,
    description,
    brand || null,
    color || null,
    dateFound,
    timeFound || null,
    location || 'Other',
    location === 'Other' || customLocation ? customLocation : null,
    storageLocation,
    img.url,
    extraInfo || null,
    privateDetails || null,
    verificationQuestion || null
  );

  const itemId = Number(result.lastInsertRowid);
  recordStatusHistory({ entityType: 'found_item', entityId: itemId, oldStatus: null, newStatus: 'Available', changedBy: req.user.id, reason: 'Initial submission' });
  logAudit({ actorId: req.user.id, action: 'FOUND_ITEM_REPORTED', details: `${reportId}: ${itemName}`, ip: getClientIp(req) });

  createNotification({
    userId: req.user.id,
    type: 'report_submitted',
    title: 'Found Report Submitted',
    message: `Thank you! Your found report "${itemName}" (${reportId}) is now live and scanned against lost reports.`,
    linkUrl: '/student/my-reports',
    dedupeKey: `found_submit:${itemId}`,
  });

  const matches = recalculateMatchesForFound(db, createNotification, itemId);
  const created = db.prepare('SELECT f.*, u.full_name AS reporter_name FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id WHERE f.id = ?').get(itemId);

  res.status(201).json({
    message: `Found report ${reportId} submitted! ${matches.filter((m) => m.score >= 60).length} potential owner match(es) detected.`,
    item: publicFound(created, req.user),
    matchCount: matches.filter((m) => m.score >= 60).length,
  });
});

router.patch('/found-items/:id', requireRole('student', 'faculty', 'admin'), verifyCsrf, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM found_items WHERE id = ? AND is_archived = 0').get(id);
  if (!existing) return res.status(404).json({ error: 'Found report not found.' });
  if (req.user.role !== 'admin' && existing.reporter_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only edit your own reports.' });
  }

  const itemName = cleanText(req.body?.itemName ?? existing.item_name, 120);
  const category = cleanText(req.body?.category ?? existing.category, 60);
  const description = cleanText(req.body?.description ?? existing.description, 1000);
  const brand = cleanText(req.body?.brand ?? existing.brand ?? '', 80);
  const color = cleanText(req.body?.color ?? existing.color ?? '', 40);
  const dateFound = cleanText(req.body?.dateFound ?? existing.date_found, 20);
  const timeFound = cleanText(req.body?.timeFound ?? existing.time_found ?? '', 10);
  const location = cleanText(req.body?.location ?? existing.location, 120);
  const customLocation = cleanText(req.body?.customLocation ?? existing.custom_location ?? '', 140);
  const storageLocation = cleanText(req.body?.storageLocation ?? existing.storage_location, 120);
  const extraInfo = cleanText(req.body?.extraInfo ?? existing.extra_info ?? '', 600);
  const privateDetails = cleanText(req.body?.privateDetails ?? existing.private_details ?? '', 600);
  const verificationQuestion = cleanText(req.body?.verificationQuestion ?? existing.verification_question ?? '', 300);

  let imageUrl = existing.image_url;
  if (req.body?.imageDataUrl !== undefined) {
    const img = saveImageDataUrl(req.body.imageDataUrl, 'found');
    if (!img.ok) return res.status(400).json({ error: img.error });
    imageUrl = img.url;
  }

  db.prepare(`
    UPDATE found_items SET
      item_name = ?, category = ?, description = ?, brand = ?, color = ?,
      date_found = ?, time_found = ?, location = ?, custom_location = ?, storage_location = ?,
      image_url = ?, extra_info = ?, private_details = ?, verification_question = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    itemName, category, description, brand || null, color || null,
    dateFound, timeFound || null, location, customLocation || null, storageLocation,
    imageUrl, extraInfo || null, privateDetails || null, verificationQuestion || null, id
  );

  recalculateMatchesForFound(db, createNotification, id);
  const updated = db.prepare('SELECT f.*, u.full_name AS reporter_name FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id WHERE f.id = ?').get(id);
  res.json({ message: 'Found report updated & matches recalculated.', item: publicFound(updated, req.user) });
});

// ==================== SEARCH & FILTER BROWSE ====================
router.get('/browse', requireRole('student', 'faculty', 'admin'), (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const type = String(req.query.type || 'all').trim().toLowerCase(); // all | lost | found
  const category = String(req.query.category || '').trim();
  const location = String(req.query.location || '').trim();
  const status = String(req.query.status || '').trim();
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo = String(req.query.dateTo || '').trim();
  const sort = String(req.query.sort || 'newest').trim().toLowerCase(); // newest | oldest
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(48, Math.max(4, Number(req.query.limit) || 12));

  let combined = [];

  if (type === 'all' || type === 'lost') {
    const rows = db
      .prepare('SELECT l.*, u.full_name AS reporter_name FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id WHERE l.is_archived = 0')
      .all();
    combined.push(...rows.map((r) => publicLost(r, req.user)));
  }

  if (type === 'all' || type === 'found') {
    const rows = db
      .prepare('SELECT f.*, u.full_name AS reporter_name FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id WHERE f.is_archived = 0')
      .all();
    combined.push(...rows.map((r) => publicFound(r, req.user)));
  }

  if (q) {
    combined = combined.filter((it) => {
      const hay = `${it.reportId} ${it.itemName} ${it.description} ${it.category} ${it.brand} ${it.color} ${it.location}`.toLowerCase();
      return hay.includes(q);
    });
  }
  if (category && category !== 'all') {
    combined = combined.filter((it) => it.category.toLowerCase() === category.toLowerCase());
  }
  if (location && location !== 'all') {
    combined = combined.filter(
      (it) =>
        it.baseLocation.toLowerCase() === location.toLowerCase() ||
        it.location.toLowerCase().includes(location.toLowerCase())
    );
  }
  if (status && status !== 'all') {
    combined = combined.filter((it) => it.status.toLowerCase() === status.toLowerCase());
  }
  if (dateFrom) {
    combined = combined.filter((it) => (it.date || '') >= dateFrom);
  }
  if (dateTo) {
    combined = combined.filter((it) => (it.date || '') <= dateTo);
  }

  combined.sort((a, b) => {
    const ta = `${a.createdAt || ''}-${a.id}`;
    const tb = `${b.createdAt || ''}-${b.id}`;
    return sort === 'oldest' ? ta.localeCompare(tb) : tb.localeCompare(ta);
  });

  const total = combined.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const items = combined.slice((page - 1) * limit, page * limit);

  res.json({ items, total, page, limit, totalPages });
});

// GET /api/items/detail/:kind/:id
router.get('/items/detail/:kind/:id', requireRole('student', 'faculty', 'admin'), (req, res) => {
  const kind = req.params.kind.toLowerCase();
  const id = Number(req.params.id);
  if (kind === 'lost') {
    const row = db.prepare('SELECT l.*, u.full_name AS reporter_name FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id WHERE l.id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Lost report not found.' });
    const history = db.prepare("SELECT old_status, new_status, reason, created_at FROM status_history WHERE entity_type = 'lost_item' AND entity_id = ? ORDER BY id DESC").all(id);
    return res.json({ item: publicLost(row, req.user), history });
  }
  if (kind === 'found') {
    const row = db.prepare('SELECT f.*, u.full_name AS reporter_name FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id WHERE f.id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Found report not found.' });
    const history = db.prepare("SELECT old_status, new_status, reason, created_at FROM status_history WHERE entity_type = 'found_item' AND entity_id = ? ORDER BY id DESC").all(id);
    return res.json({ item: publicFound(row, req.user), history });
  }
  return res.status(400).json({ error: 'Invalid item type.' });
});

// GET /api/my-reports — Current user's lost & found reports
router.get('/my-reports', requireRole('student', 'faculty'), (req, res) => {
  const lost = db
    .prepare('SELECT l.*, u.full_name AS reporter_name FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id WHERE l.reporter_id = ? AND l.is_archived = 0 ORDER BY l.id DESC')
    .all(req.user.id)
    .map((r) => publicLost(r, req.user));
  const found = db
    .prepare('SELECT f.*, u.full_name AS reporter_name FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id WHERE f.reporter_id = ? AND f.is_archived = 0 ORDER BY f.id DESC')
    .all(req.user.id)
    .map((r) => publicFound(r, req.user));
  res.json({ lost, found });
});

// GET /api/matches — Smart Matches relevant to the signed-in user (or all for admin)
router.get('/matches', requireRole('student', 'faculty', 'admin'), (req, res) => {
  const minScore = Number(req.query.minScore ?? 45);
  const tier = String(req.query.tier || '').trim();

  let sql = `
    SELECT
      m.*,
      l.report_id AS lost_report_id, l.reporter_id AS lost_reporter_id, l.item_name AS lost_name,
      l.category AS lost_category, l.description AS lost_desc, l.brand AS lost_brand, l.color AS lost_color,
      l.date_lost, l.location AS lost_location, l.custom_location AS lost_custom_loc,
      l.image_url AS lost_image, l.status AS lost_status,
      f.report_id AS found_report_id, f.reporter_id AS found_reporter_id, f.item_name AS found_name,
      f.category AS found_category, f.description AS found_desc, f.brand AS found_brand, f.color AS found_color,
      f.date_found, f.location AS found_location, f.custom_location AS found_custom_loc,
      f.storage_location AS found_storage, f.image_url AS found_image, f.status AS found_status,
      f.verification_question AS found_question
    FROM item_matches m
    JOIN lost_items l ON l.id = m.lost_item_id AND l.is_archived = 0
    JOIN found_items f ON f.id = m.found_item_id AND f.is_archived = 0
    WHERE m.score >= ?
  `;
  const params = [minScore];

  if (req.user.role !== 'admin') {
    sql += ' AND (l.reporter_id = ? OR f.reporter_id = ?)';
    params.push(req.user.id, req.user.id);
  }
  if (tier && tier !== 'all') {
    sql += ' AND m.tier = ?';
    params.push(tier);
  }

  sql += ' ORDER BY m.score DESC, m.updated_at DESC';
  const rows = db.prepare(sql).all(...params);

  const matches = rows.map((r) => ({
    id: r.id,
    score: r.score,
    tier: r.tier,
    breakdown: JSON.parse(r.breakdown_json || '{}'),
    matchedAttributes: r.matched_attributes ? r.matched_attributes.split(', ').filter(Boolean) : [],
    explanation: r.explanation,
    updatedAt: r.updated_at,
    lostItem: {
      id: r.lost_item_id,
      reportId: r.lost_report_id,
      reporterId: r.lost_reporter_id,
      itemName: r.lost_name,
      category: r.lost_category,
      description: r.lost_desc,
      brand: r.lost_brand || '',
      color: r.lost_color || '',
      date: r.date_lost,
      location: r.lost_custom_loc || r.lost_location,
      imageUrl: r.lost_image || '',
      status: r.lost_status,
    },
    foundItem: {
      id: r.found_item_id,
      reportId: r.found_report_id,
      reporterId: r.found_reporter_id,
      itemName: r.found_name,
      category: r.found_category,
      description: r.found_desc,
      brand: r.found_brand || '',
      color: r.found_color || '',
      date: r.date_found,
      location: r.found_custom_loc || r.found_location,
      storageLocation: r.found_storage || '',
      imageUrl: r.found_image || '',
      status: r.found_status,
      verificationQuestion: r.found_question || '',
    },
  }));

  res.json({ matches, config: getMatchingConfig() });
});

// GET /api/user/dashboard — Real overview stats for Student/Faculty dashboard
router.get('/user/dashboard', requireRole('student', 'faculty'), (req, res) => {
  const uid = req.user.id;
  const stats = {
    myLostReports: db.prepare('SELECT COUNT(*) AS c FROM lost_items WHERE reporter_id = ? AND is_archived = 0').get(uid).c,
    myFoundReports: db.prepare('SELECT COUNT(*) AS c FROM found_items WHERE reporter_id = ? AND is_archived = 0').get(uid).c,
    potentialMatches: db.prepare(`
      SELECT COUNT(*) AS c FROM item_matches m
      JOIN lost_items l ON l.id = m.lost_item_id AND l.is_archived = 0
      JOIN found_items f ON f.id = m.found_item_id AND f.is_archived = 0
      WHERE (l.reporter_id = ? OR f.reporter_id = ?) AND m.score >= 60
    `).get(uid, uid).c,
    pendingClaims: db.prepare("SELECT COUNT(*) AS c FROM ownership_claims WHERE claimant_id = ? AND status IN ('Submitted', 'Under Review', 'Additional Evidence Required')").get(uid).c,
    recoveredItems: db.prepare("SELECT COUNT(*) AS c FROM lost_items WHERE reporter_id = ? AND status = 'Recovered' AND is_archived = 0").get(uid).c,
    unreadNotifications: db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(uid).c,
  };

  const recentLost = db.prepare('SELECT l.*, u.full_name AS reporter_name FROM lost_items l LEFT JOIN users u ON u.id = l.reporter_id WHERE l.is_archived = 0 ORDER BY l.id DESC LIMIT 3').all().map((r) => publicLost(r, req.user));
  const recentFound = db.prepare('SELECT f.*, u.full_name AS reporter_name FROM found_items f LEFT JOIN users u ON u.id = f.reporter_id WHERE f.is_archived = 0 ORDER BY f.id DESC LIMIT 3').all().map((r) => publicFound(r, req.user));
  const recentNotifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 5').all(uid);

  const topMatches = db.prepare(`
    SELECT m.id, m.score, m.tier, m.explanation,
           l.item_name AS lost_name, l.report_id AS lost_report_id,
           f.item_name AS found_name, f.report_id AS found_report_id, f.id AS found_item_id
    FROM item_matches m
    JOIN lost_items l ON l.id = m.lost_item_id AND l.is_archived = 0
    JOIN found_items f ON f.id = m.found_item_id AND f.is_archived = 0
    WHERE (l.reporter_id = ? OR f.reporter_id = ?) AND m.score >= 60
    ORDER BY m.score DESC LIMIT 4
  `).all(uid, uid);

  res.json({ stats, recentReports: [...recentLost, ...recentFound].slice(0, 6), recentNotifications, topMatches });
});

module.exports = router;
