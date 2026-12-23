const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { execFileSync } = require('node:child_process');

const FRONTEND = 'http://localhost:5173';
const BACKEND = 'http://localhost:5000';

class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
    this.csrf = '';
  }
  _save(res) {
    for (const sc of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
      const [pair] = sc.split(';');
      const eq = pair.indexOf('=');
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (!v) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    if (this.cookies.has('relay_csrf')) this.csrf = this.cookies.get('relay_csrf');
  }
  async req(method, url, body, { csrf = true } = {}) {
    const headers = {};
    if (this.cookies.size) headers.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (csrf && !['GET', 'HEAD'].includes(method) && this.csrf) headers['X-CSRF-Token'] = this.csrf;
    const res = await fetch(this.base + url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this._save(res);
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    if (data?.csrfToken) this.csrf = data.csrfToken;
    return { status: res.status, data };
  }
}

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function run() {
  const results = [];
  const check = (name, ok = true) => { assert.ok(ok, name); results.push({ name, status: 'PASS' }); };

  const routes = [
    '/', '/register', '/forgot-password',
    '/student/dashboard', '/student/report-lost', '/student/report-found',
    '/student/browse-items', '/student/matches', '/student/my-reports',
    '/student/my-claims', '/student/notifications', '/student/profile',
    '/admin/login', '/admin/dashboard', '/admin/users', '/admin/lost-items',
    '/admin/found-items', '/admin/matches', '/admin/claims', '/admin/handover',
    '/admin/analytics', '/admin/activity',
  ];
  for (const r of routes) {
    assert.equal((await fetch(FRONTEND + r)).status, 200, `Vite ${r}`);
    assert.equal((await fetch(BACKEND + r)).status, 200, `Express ${r}`);
  }
  check(`Direct URL navigation (${routes.length} routes on 5173 & 5000)`);

  const sfx = crypto.randomBytes(3).toString('hex').toUpperCase();
  const pwd = `Rel@${sfx}9!`;
  const stuEmail = `stu.${sfx.toLowerCase()}@bitsathy.ac.in`;
  const stuId = `7376221CS${sfx}`;
  const facEmail = `fac.${sfx.toLowerCase()}@bitsathy.ac.in`;
  const facId = `FAC${sfx}`;
  const admEmail = `adm.${sfx.toLowerCase()}@bitsathy.ac.in`;
  const admId = `ADM${sfx}`;

  const stu = new Client(FRONTEND);
  const fac = new Client(FRONTEND);
  const adm = new Client(FRONTEND);

  await stu.req('GET', '/api/auth/csrf');
  await fac.req('GET', '/api/auth/csrf');
  await adm.req('GET', '/api/auth/csrf');

  // 1. Public admin registration blocked
  const admBlock = await stu.req('POST', '/api/auth/register', { userType: 'admin', fullName: 'X', email: `x${sfx}@bitsathy.ac.in`, identifier: `X${sfx}`, department: 'Other', mobile: '9876543210', password: pwd, confirmPassword: pwd });
  check('Public admin registration rejected (403)', admBlock.status === 403);

  // 2. Student registration
  const sReg = await stu.req('POST', '/api/auth/register', { userType: 'student', fullName: 'Arun Student', email: stuEmail, identifier: stuId, department: 'Computer Science and Engineering', yearOfStudy: 'Third Year', mobile: '9876543210', password: pwd, confirmPassword: pwd, termsAccepted: true });
  check('Student registration', sReg.status === 201 && sReg.data.user.role === 'student');

  // 3. Faculty registration
  const fReg = await fac.req('POST', '/api/auth/register', { userType: 'faculty', fullName: 'Dr. Priya Faculty', email: facEmail, identifier: facId, department: 'Computer Science and Engineering', mobile: '9123456789', password: pwd, confirmPassword: pwd, termsAccepted: true });
  check('Faculty registration', fReg.status === 201 && fReg.data.user.role === 'faculty');

  // 4. Duplicate registration rejection
  const dupReg = await stu.req('POST', '/api/auth/register', { userType: 'student', fullName: 'Dup', email: stuEmail, identifier: `DUP${sfx}`, department: 'Other', yearOfStudy: 'First Year', mobile: '9876543210', password: pwd, confirmPassword: pwd, termsAccepted: true });
  check('Duplicate email registration rejected (409)', dupReg.status === 409);

  // 5. Invalid login rejection
  const badLogin = await stu.req('POST', '/api/auth/login', { portalRole: 'user', identifier: stuEmail, password: 'WrongPassword1!' });
  check('Invalid login rejected (401)', badLogin.status === 401);

  // 6. Real password recovery + token reset
  const fp = await stu.req('POST', '/api/auth/forgot-password', { identifier: stuEmail });
  assert.equal(fp.status, 200);
  assert.ok(fp.data.devRecoveryUrl);
  const resetToken = new URL(FRONTEND + fp.data.devRecoveryUrl).searchParams.get('token');
  const newPwd = `New@${sfx}8!`;
  const rp = await stu.req('POST', '/api/auth/reset-password', { token: resetToken, password: newPwd, confirmPassword: newPwd });
  check('Real password recovery & token reset', rp.status === 200);

  // 7. Student & Faculty login on common user portal
  const sLog = await stu.req('POST', '/api/auth/login', { portalRole: 'user', identifier: stuEmail, password: newPwd });
  check('Student login with reset password', sLog.status === 200 && sLog.data.redirectTo === '/student/dashboard');
  const fLog = await fac.req('POST', '/api/auth/login', { portalRole: 'user', identifier: facEmail, password: pwd });
  check('Faculty login on common user portal', fLog.status === 200 && fLog.data.redirectTo === '/student/dashboard');

  // 8. Unauthorized admin access prevention
  const sTryAdmin = await stu.req('GET', '/api/admin/overview');
  check('Unauthorized admin access prevented (403)', sTryAdmin.status === 403);

  // 9. Profile update
  const prof = await stu.req('PATCH', '/api/profile', { mobile: '9988776655', department: 'Artificial Intelligence and Data Science' });
  check('Profile update persisted', prof.status === 200 && prof.data.user.mobile === '9988776655');

  // 10. Lost item report + image upload & retrieval
  const today = new Date().toISOString().slice(0, 10);
  const lostRes = await stu.req('POST', '/api/lost-items', {
    itemName: `Casio fx-991EX Calculator ${sfx}`,
    category: 'Calculators',
    description: 'Black scientific calculator lost inside grey sliding cover after math lecture.',
    brand: 'Casio',
    color: 'Black',
    dateLost: today,
    timeLost: '10:00',
    location: 'AS Block (Academic Block)',
    imageDataUrl: TINY_PNG,
    privateDetails: `Secret initials QA-${sfx}`,
  });
  check('Lost item report + image upload', lostRes.status === 201 && lostRes.data.item.imageUrl.startsWith('/api/uploads/'));
  const imgFetch = await fetch(FRONTEND + lostRes.data.item.imageUrl);
  check('Uploaded image retrieval', imgFetch.status === 200);
  const lostId = lostRes.data.item.id;

  // 11. Found item report + automatic intelligent matching + confidential protection
  const foundRes = await fac.req('POST', '/api/found-items', {
    itemName: `Casio fx-991EX Scientific Calculator ${sfx}`,
    category: 'Calculators',
    description: 'Black scientific calculator in grey sliding cover found after math lecture.',
    brand: 'Casio',
    color: 'Black',
    dateFound: today,
    timeFound: '11:30',
    location: 'AS Block (Academic Block)',
    storageLocation: 'Submitted to campus security',
    imageDataUrl: TINY_PNG,
    privateDetails: `TOP_SECRET_ETCH_${sfx}`,
    verificationQuestion: 'What is etched behind the battery door?',
  });
  check('Found item report submission', foundRes.status === 201 && foundRes.data.matchCount >= 1);
  const foundId = foundRes.data.item.id;

  // 12. Confidential details NEVER leaked to other users on browse
  const browseCheck = await stu.req('GET', `/api/browse?q=${encodeURIComponent(sfx)}&type=found&category=Calculators&location=${encodeURIComponent('AS Block')}`);
  assert.equal(browseCheck.status, 200);
  assert.ok(browseCheck.data.items.length >= 1);
  check('Search & multi-filter browse (keyword+type+category+location)', browseCheck.data.items[0].id === foundId);
  check('Confidential verification details protected on browse', !JSON.stringify(browseCheck.data).includes(`TOP_SECRET_ETCH_${sfx}`));

  // 13. Automatic intelligent matching score verification
  const matches = await stu.req('GET', '/api/matches?minScore=60');
  const pair = (matches.data.matches || []).find((m) => m.lostItem.id === lostId && m.foundItem.id === foundId);
  check('Automatic intelligent matching (Strong Match >= 85%)', Boolean(pair && pair.score >= 85 && pair.tier === 'Strong Match'));

  // 14. Ownership claim submission
  const claimRes = await stu.req('POST', '/api/claims', {
    foundItemId: foundId,
    lostItemId: lostId,
    explanation: 'This is my calculator from the 10 AM math class.',
    identifyingMarks: `Etched QA-${sfx}`,
    verificationAnswers: `TOP_SECRET_ETCH_${sfx}`,
    evidenceImageDataUrl: TINY_PNG,
  });
  check('Ownership claim submission', claimRes.status === 201);
  const claimId = claimRes.data.claimId;

  // 15. Notification delivery (student got match + claim submitted notifications)
  const stuNotif = await stu.req('GET', '/api/notifications');
  check('In-app notifications delivered', stuNotif.status === 200 && stuNotif.data.unreadCount >= 2);
  await stu.req('PATCH', '/api/notifications/read-all');

  // 16. Provision Admin via CLI & login
  execFileSync('node', ['scripts/create-admin.js'], {
    cwd: path.join(process.cwd(), 'server'),
    env: { ...process.env, ADMIN_NAME: 'QA Admin', ADMIN_EMAIL: admEmail, ADMIN_USERNAME: admId, ADMIN_PASSWORD: pwd },
    stdio: 'pipe',
  });
  const aLog = await adm.req('POST', '/api/auth/login', { portalRole: 'admin', identifier: admEmail, password: pwd });
  check('Admin login', aLog.status === 200 && aLog.data.redirectTo === '/admin/dashboard');

  // 17. Admin approves claim -> generates private OTP
  const appRes = await adm.req('PATCH', `/api/admin/claims/${claimId}`, { action: 'approve', remarks: 'Verified etched initials.' });
  check('Admin claim approval & OTP generation', appRes.status === 200);

  // Ensure admin list NEVER exposes raw OTP
  const admHandovers = await adm.req('GET', '/api/admin/handovers');
  check('Raw OTP hidden from admin list API', !('otp_encrypted' in admHandovers.data.handovers[0]) && !('collectionOtp' in admHandovers.data.handovers[0]));

  // Claimant sees private 6-digit OTP
  const mineClaims = await stu.req('GET', '/api/claims/mine');
  const myClaim = mineClaims.data.claims.find((c) => c.id === claimId);
  check('Claimant sees private 6-digit collection OTP', Boolean(myClaim && /^\d{6}$/.test(myClaim.collectionOtp)));
  const otp = myClaim.collectionOtp;

  // 18. Expired OTP rejection check
  const db = new DatabaseSync(path.join(process.cwd(), 'server', 'data', 'relay.db'));
  const origExpiry = db.prepare('SELECT expires_at FROM handover_verifications WHERE claim_id = ?').get(claimId).expires_at;
  db.prepare("UPDATE handover_verifications SET expires_at = '2020-01-01 00:00:00' WHERE claim_id = ?").run(claimId);
  const expTry = await adm.req('POST', `/api/admin/handovers/${claimId}/verify`, { otp });
  check('Expired OTP rejected (400)', expTry.status === 400);
  // Restore active status & valid expiry for happy-path handover test
  db.prepare("UPDATE handover_verifications SET status = 'pending', expires_at = ? WHERE claim_id = ?").run(origExpiry, claimId);

  // 19. Successful OTP handover & receipt
  const okHandover = await adm.req('POST', `/api/admin/handovers/${claimId}/verify`, { otp });
  check('OTP handover verification & receipt issued', okHandover.status === 200 && okHandover.data.receiptCode.startsWith('RCP-'));

  // 20. Duplicate handover prevention
  const dupHandover = await adm.req('POST', `/api/admin/handovers/${claimId}/verify`, { otp });
  check('Duplicate handover prevented (409)', dupHandover.status === 409);

  // 21. Inappropriate report removal + analytics + overview stats accuracy
  const spamLost = await stu.req('POST', '/api/lost-items', { itemName: `Spam ${sfx}`, category: 'Other Items', description: 'Temporary test spam entry.', dateLost: today, location: 'Other', customLocation: 'Gate' });
  const delSpam = await adm.req('DELETE', `/api/admin/lost-items/${spamLost.data.item.id}?mode=delete`, { reason: 'Test cleanup' });
  check('Inappropriate report removal', delSpam.status === 200);

  const ov = await adm.req('GET', '/api/admin/overview');
  check('Admin overview real stats & analytics', ov.status === 200 && ov.data.stats.recoveredItems >= 1);
  const an = await adm.req('GET', '/api/admin/analytics');
  check('Admin analytics charts payload', an.status === 200 && Array.isArray(an.data.byCategory));

  // 22. Admin claim rejection test
  const found2 = await fac.req('POST', '/api/found-items', { itemName: `Reject Item ${sfx}`, category: 'Keys', description: 'Single brass key on red ring.', dateFound: today, location: 'Parking Area', storageLocation: 'With the finder' });
  const rejClaim = await stu.req('POST', '/api/claims', { foundItemId: found2.data.item.id, explanation: 'Maybe mine without matching proof.' });
  const rejRes = await adm.req('PATCH', `/api/admin/claims/${rejClaim.data.claimId}`, { action: 'reject', remarks: 'Insufficient proof.' });
  check('Admin claim rejection', rejRes.status === 200);

  // Cleanup QA rows & uploaded temp files
  db.prepare('DELETE FROM ownership_claims WHERE claimant_id IN (SELECT id FROM users WHERE email IN (?, ?))').run(stuEmail, facEmail);
  db.prepare('DELETE FROM lost_items WHERE id = ?').run(lostId);
  db.prepare('DELETE FROM found_items WHERE id IN (?, ?)').run(foundId, found2.data.item.id);
  db.prepare('DELETE FROM users WHERE email IN (?, ?, ?)').run(stuEmail, facEmail, admEmail);
  db.exec('DELETE FROM sessions; DELETE FROM password_reset_requests; DELETE FROM notifications; DELETE FROM audit_logs; DELETE FROM status_history;');

  console.log(JSON.stringify({ total: results.length, passed: results.length, results }));
}

run().catch((err) => {
  console.error('TEST_SUITE_FAILED:', err);
  process.exit(1);
});
