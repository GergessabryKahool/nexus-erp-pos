import pg from 'pg';
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

async function hashPassword(password) {
  if (!password || password.length < 8) {
    throw new Error('كلمة المرور يجب ألا تقل عن 8 أحرف.');
  }
  const salt = randomBytes(16).toString('base64url');
  const derived = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt}$${derived.toString('base64url')}`;
}

const args = process.argv.slice(2);
const username = args[0]?.trim();
const newPassword = args[1]?.trim();

if (!username || !newPassword) {
  console.log('الاستخدام:');
  console.log('node scripts/set-user-password.mjs <اسم_المستخدم> <كلمة_المرور_الجديدة>');
  process.exit(1);
}

const client = new pg.Client(process.env.DATABASE_URL);
await client.connect();

try {
  const hash = await hashPassword(newPassword);
  const result = await client.query(
    `UPDATE users 
     SET password_hash = $1, failed_login_count = 0, locked_until = NULL, updated_at = now() 
     WHERE lower(username) = lower($2) 
     RETURNING id, username, display_name, email`,
    [hash, username]
  );

  if (result.rowCount === 0) {
    console.error(`❌ لم يتم العثور على مستخدم باسم: "${username}"`);
  } else {
    const u = result.rows[0];
    console.log(`✅ تم تحديث كلمة المرور بنجاح للمستخدم:`);
    console.log(`- اسم المستخدم: ${u.username}`);
    console.log(`- الاسم المعروض: ${u.display_name}`);
    console.log(`- الإيميل: ${u.email || 'لا يوجد'}`);
    console.log(`- كلمة المرور الجديدة: ${newPassword}`);
  }
} finally {
  await client.end();
}
