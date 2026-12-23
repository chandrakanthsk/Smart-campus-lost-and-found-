require('dotenv').config();
const readline = require('node:readline');
const { db, logAdminAudit, logAudit } = require('../src/db');
const { hashPassword, isValidEmail, normalizeEmail } = require('../src/security');
const {
  generateInvitationCode,
  hashInviteCode,
  validateAdminPassword,
} = require('../src/invite-crypto');

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    let muted = false;
    const origWrite = rl._writeToOutput;
    rl._writeToOutput = function writeMuted(str) {
      if (!muted || str.includes('\r') || str.includes('\n')) {
        origWrite.call(rl, str);
      } else {
        origWrite.call(rl, '*');
      }
    };
    process.stdout.write(question);
    muted = true;
    rl.question('', (answer) => {
      muted = false;
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

function refreshExpiredInvites() {
  db.prepare("UPDATE admin_invitations SET status = 'Expired' WHERE status = 'Active' AND datetime(expires_at) <= datetime('now')").run();
}

async function cmdInvite() {
  let email = process.env.INVITE_EMAIL || '';
  let hoursRaw = process.env.INVITE_HOURS || '';

  if (!email) {
    email = await ask('Authorized Admin Email: ');
  }
  if (!hoursRaw && !process.env.INVITE_EMAIL) {
    hoursRaw = await ask('Invitation Expiration Time in hours (24): ');
  }

  const normEmail = normalizeEmail(email);
  if (!isValidEmail(normEmail)) throw new Error('Please enter a valid email address.');

  const hours = Math.max(1, Math.min(720, Number(hoursRaw || 24)));
  if (!Number.isFinite(hours)) throw new Error('Invalid expiration hours.');

  // Reject if email already belongs to an existing user account
  const existingUser = db.prepare('SELECT id, role FROM users WHERE email = ?').get(normEmail);
  if (existingUser) {
    throw new Error(`An account (${existingUser.role}) already exists for ${normEmail}.`);
  }

  refreshExpiredInvites();

  const code = generateInvitationCode();
  const codeHash = hashInviteCode(code);
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  db.prepare(`
    INSERT INTO admin_invitations (authorized_email, secret_code_hash, expires_at, status, created_by)
    VALUES (?, ?, ?, 'Active', 'publisher-cli')
  `).run(normEmail, codeHash, expiresAt);

  logAdminAudit({
    adminId: null,
    action: 'INVITATION_GENERATED',
    details: `One-time invitation issued for ${normEmail} (${hours}h)`,
    status: 'success',
  });

  console.log('\n========================================');
  console.log('   CAMPFOUND ADMIN INVITATION');
  console.log('========================================\n');
  console.log(`Authorized Email: ${normEmail}`);
  console.log(`Secret Code: ${code}`);
  console.log(`Validity: ${hours} Hour${hours === 1 ? '' : 's'} (expires ${expiresAt} UTC)`);
  console.log('Usage Limit: One Time');
  console.log('Status: Active\n');
  console.log('IMPORTANT: Copy and share this code privately NOW.');
  console.log('Only a keyed cryptographic hash is stored in the database.');
  console.log('This code will NEVER be displayed again.');
  console.log('========================================\n');
}

function cmdInvites() {
  refreshExpiredInvites();
  const rows = db.prepare(`
    SELECT id, authorized_email, status, created_at, expires_at, used_at, revoked_at, activated_admin_id
    FROM admin_invitations
    ORDER BY id DESC
  `).all();

  if (!rows.length) {
    console.log('\nNo admin invitations found.\n');
    return;
  }
  console.log('\n=== CampFound Admin Invitations ===');
  for (const r of rows) {
    console.log(`#${r.id} | ${r.authorized_email} | ${r.status} | Expires: ${r.expires_at} UTC${r.used_at ? ` | Used: ${r.used_at}` : ''}${r.revoked_at ? ` | Revoked: ${r.revoked_at}` : ''}`);
  }
  console.log('');
}

async function cmdRevoke() {
  let target = process.env.INVITE_TARGET || process.argv[3] || '';
  if (!target) {
    cmdInvites();
    target = await ask('Enter Invitation ID or Authorized Email to revoke: ');
  }
  if (!target) throw new Error('Invitation ID or email is required.');

  const isNumeric = /^\d+$/.test(target);
  const res = isNumeric
    ? db.prepare("UPDATE admin_invitations SET status = 'Revoked', revoked_at = datetime('now') WHERE id = ? AND status = 'Active'").run(Number(target))
    : db.prepare("UPDATE admin_invitations SET status = 'Revoked', revoked_at = datetime('now') WHERE authorized_email = ? AND status = 'Active'").run(normalizeEmail(target));

  if (res.changes === 0) {
    throw new Error(`No active invitation found matching "${target}".`);
  }

  // Also kill any unconsumed activation sessions linked to revoked invitations
  db.exec(`
    DELETE FROM admin_activation_sessions
    WHERE invitation_id IN (SELECT id FROM admin_invitations WHERE status = 'Revoked')
  `);

  logAdminAudit({ adminId: null, action: 'INVITATION_REVOKED', details: `Revoked invitation: ${target}`, status: 'success' });
  console.log(`\nRevoked ${res.changes} active invitation(s) matching "${target}".\n`);
}

function cmdListAdmins() {
  const rows = db.prepare(`
    SELECT id, full_name, email, identifier, is_active, created_at, last_login, invitation_id
    FROM users WHERE role = 'admin' ORDER BY id ASC
  `).all();

  if (!rows.length) {
    console.log('\nNo administrators registered yet. Run: npm.cmd run admin:invite\n');
    return;
  }
  console.log('\n=== Registered CampFound Administrators ===');
  for (const r of rows) {
    console.log(`#${r.id} | ${r.full_name} | ${r.email} | ${r.is_active ? 'Active' : 'Deactivated'} | Invite #${r.invitation_id ?? 'CLI'} | Last Login: ${r.last_login || 'Never'}`);
  }
  console.log('');
}

async function setAdminActive(active) {
  let target = process.env.ADMIN_TARGET || process.argv[3] || '';
  if (!target) {
    cmdListAdmins();
    target = await ask(`Enter Admin ID or Email to ${active ? 'reactivate' : 'deactivate'}: `);
  }
  if (!target) throw new Error('Admin ID or email is required.');

  const isNumeric = /^\d+$/.test(target);
  const admin = isNumeric
    ? db.prepare("SELECT id, email FROM users WHERE role = 'admin' AND id = ?").get(Number(target))
    : db.prepare("SELECT id, email FROM users WHERE role = 'admin' AND email = ?").get(normalizeEmail(target));
  if (!admin) throw new Error(`Administrator "${target}" not found.`);

  db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(active ? 1 : 0, admin.id);
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(admin.id);

  logAdminAudit({
    adminId: admin.id,
    action: active ? 'ADMIN_REACTIVATED' : 'ADMIN_DEACTIVATED',
    details: `${admin.email} ${active ? 'reactivated' : 'deactivated'} by publisher`,
    status: 'success',
  });
  console.log(`\nAdministrator ${admin.email} is now ${active ? 'Active' : 'Deactivated'}.\n`);
}

async function cmdReset() {
  let target = process.env.ADMIN_EMAIL || process.env.ADMIN_TARGET || process.argv[3] || '';
  let newPwd = process.env.ADMIN_PASSWORD || '';
  let confirmPwd = process.env.ADMIN_PASSWORD_CONFIRM || newPwd;

  if (!target) {
    cmdListAdmins();
    target = await ask('Enter Admin Email or Username to reset password: ');
  }
  const admin = db.prepare("SELECT id, email, identifier FROM users WHERE role = 'admin' AND (email = ? OR identifier = ?)").get(
    normalizeEmail(target),
    String(target).trim().toUpperCase()
  );
  if (!admin) throw new Error(`No administrator found matching "${target}".`);

  if (!newPwd) {
    newPwd = await askHidden('Enter New Admin Password (min 12 chars): ');
    confirmPwd = await askHidden('Confirm New Admin Password: ');
  }
  if (newPwd !== confirmPwd) throw new Error('Passwords do not match.');
  const err = validateAdminPassword(newPwd);
  if (err) throw new Error(err);

  const hash = await hashPassword(newPwd);
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(hash, admin.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(admin.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  logAdminAudit({ adminId: admin.id, action: 'ADMIN_PASSWORD_RESET', details: `Password reset by publisher for ${admin.email}`, status: 'success' });
  logAudit({ actorId: admin.id, action: 'ADMIN_PASSWORD_RESET_CLI', details: `Password reset for ${admin.email}`, ip: 'cli' });
  console.log(`\nPassword reset successfully for ${admin.email}. All previous sessions signed out.\n`);
}

async function main() {
  const action = String(process.argv[2] || '').toLowerCase();
  switch (action) {
    case 'invite': await cmdInvite(); break;
    case 'invites': cmdInvites(); break;
    case 'revoke': await cmdRevoke(); break;
    case 'list': cmdListAdmins(); break;
    case 'deactivate': await setAdminActive(false); break;
    case 'reactivate': await setAdminActive(true); break;
    case 'reset': await cmdReset(); break;
    default:
      console.log('\nCampFound Publisher Admin Management CLI');
      console.log('Usage: node scripts/manage-admin.js <command>');
      console.log('  invite      Generate a one-time secret invitation code');
      console.log('  invites     List all invitations (codes are never shown)');
      console.log('  revoke      Revoke an active invitation');
      console.log('  list        List all registered administrators');
      console.log('  deactivate  Deactivate an administrator account');
      console.log('  reactivate  Reactivate an administrator account');
      console.log('  reset       Reset an administrator password securely\n');
      process.exit(action ? 1 : 0);
  }
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});
