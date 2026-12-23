require('dotenv').config();
const readline = require('node:readline');
const { db, logAudit } = require('../src/db');
const {
  hashPassword,
  validatePasswordPolicy,
  isValidEmail,
  isValidIdentifier,
  normalizeEmail,
  normalizeIdentifier,
  cleanText,
} = require('../src/security');

const DEFAULT_ADMIN_NAME = 'Campus Administrator';
const DEFAULT_ADMIN_USERNAME = 'admin';
const DEFAULT_ADMIN_EMAIL = 'admin@campfound.local';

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

  let fullName = process.env.ADMIN_NAME || DEFAULT_ADMIN_NAME;
  let email = process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL;
  let username = process.env.ADMIN_USERNAME || DEFAULT_ADMIN_USERNAME;
  let password = process.env.ADMIN_PASSWORD || '';
  let confirmPassword = process.env.ADMIN_PASSWORD_CONFIRM || password;

  if (!isEnvMode) {
    console.log('\n=== CampFound Secure Administrator Setup ===\n');
    console.log(`Default Name  : ${DEFAULT_ADMIN_NAME}`);
    console.log(`Default Email : ${DEFAULT_ADMIN_EMAIL}\n`);

    const enteredUser = await ask(`Enter Admin Username (${DEFAULT_ADMIN_USERNAME}): `);
    if (enteredUser) username = enteredUser;

    const enteredEmail = await ask(`Enter Admin Email (${DEFAULT_ADMIN_EMAIL}): `);
    if (enteredEmail) email = enteredEmail;

    password = await askHidden('Enter Admin Password: ');
    confirmPassword = await askHidden('Confirm Admin Password: ');
  }

  const normEmail = normalizeEmail(email);
  const normId = normalizeIdentifier(username);
  const safeName = cleanText(fullName, 120);

  if (safeName.length < 2) throw new Error('Admin name must be at least 2 characters.');
  if (!isValidEmail(normEmail)) throw new Error('Please enter a valid admin email address.');
  if (!isValidIdentifier(normId)) throw new Error('Username must be 3–32 alphanumeric characters.');

  if (password !== confirmPassword) {
    throw new Error('Passwords do not match.');
  }

  const pwdErr = validatePasswordPolicy(password);
  if (pwdErr) throw new Error(pwdErr);

  // Prevent duplicate administrator accounts on repeated runs
  const existing = db
    .prepare('SELECT id, email, identifier, role FROM users WHERE email = ? OR identifier = ?')
    .get(normEmail, normId);
  if (existing) {
    console.log(
      `\nAn account already exists for ${existing.email} (${existing.identifier}, role: ${existing.role}).`
    );
    if (existing.role === 'admin') {
      console.log('To reset this administrator password securely, run:');
      console.log('  npm.cmd --prefix server run reset-admin-password\n');
    }
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const res = db
    .prepare(`
      INSERT INTO users (
        role, full_name, email, identifier, department, designation,
        password_hash, is_active, verification_status
      ) VALUES ('admin', ?, ?, ?, 'Administration', 'System Administrator', ?, 1, 'Verified')
    `)
    .run(safeName, normEmail, normId, passwordHash);

  logAudit({
    actorId: Number(res.lastInsertRowid),
    action: 'ADMIN_CREATED_CLI',
    details: `Administrator account created (${normEmail} / ${username.toLowerCase()})`,
    ip: 'cli',
  });

  console.log('\nAdministrator account created successfully.');
  console.log(`  Name     : ${safeName}`);
  console.log(`  Username : ${username.toLowerCase()}`);
  console.log(`  Email    : ${normEmail}`);
  console.log('  Role     : admin');
  console.log('  Status   : Active (Verified)\n');
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});
