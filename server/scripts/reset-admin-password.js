require('dotenv').config();
const readline = require('node:readline');
const { db, logAudit } = require('../src/db');
const {
  hashPassword,
  validatePasswordPolicy,
  normalizeEmail,
  normalizeIdentifier,
} = require('../src/security');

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
      if (!muted) {
        origWrite.call(rl, str);
      } else if (str.includes('\r') || str.includes('\n')) {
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

async function main() {
  const isEnvMode = Boolean(process.env.ADMIN_PASSWORD);

  let target = process.env.ADMIN_IDENTIFIER || process.env.ADMIN_USERNAME || process.env.ADMIN_EMAIL || 'admin';
  let newPassword = process.env.ADMIN_PASSWORD || '';
  let confirmPassword = process.env.ADMIN_PASSWORD_CONFIRM || newPassword;

  if (!isEnvMode) {
    console.log('\n=== CampFound Administrator Password Reset ===\n');
    const entered = await ask('Enter Admin Username or Email (admin): ');
    if (entered) target = entered;
    newPassword = await askHidden('Enter New Admin Password: ');
    confirmPassword = await askHidden('Confirm New Admin Password: ');
  }

  const admin = db
    .prepare("SELECT id, email, identifier, role FROM users WHERE role = 'admin' AND (email = ? OR identifier = ?) LIMIT 1")
    .get(normalizeEmail(target), normalizeIdentifier(target));

  if (!admin) {
    throw new Error(`No administrator account found matching "${target}". Run create-admin first.`);
  }
  if (newPassword !== confirmPassword) {
    throw new Error('Passwords do not match.');
  }
  const pwdErr = validatePasswordPolicy(newPassword);
  if (pwdErr) throw new Error(pwdErr);

  const newHash = await hashPassword(newPassword);
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE users SET password_hash = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?")
      .run(newHash, admin.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(admin.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit({
    actorId: admin.id,
    action: 'ADMIN_PASSWORD_RESET_CLI',
    details: `Administrator password reset via CLI for ${admin.email}`,
    ip: 'cli',
  });

  console.log(`\nAdministrator password reset successfully for ${admin.email} (${admin.identifier.toLowerCase()}).`);
  console.log('All existing sessions for this administrator have been signed out.\n');
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});
