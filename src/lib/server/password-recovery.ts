import { createHash, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { query, transaction } from '@/lib/server/db';
import { HttpError } from '@/lib/server/errors';
import { hashPassword } from '@/lib/security/passwords';
import { type PasswordResetInput } from '@/lib/security/auth-input';
import {
  fingerprintResetEmail, generateOtpCode, hashOtpCode, hashPasswordResetToken,
  passwordResetEmailConfigured, sendPasswordResetOtpEmail,
} from '@/lib/security/password-reset';

const INVALID_RECOVERY = 'بيانات الاستعادة غير صحيحة أو منتهية الصلاحية. يرجى طلب كود جديد.';

export async function requestPasswordRecovery(email: string): Promise<void> {
  // Check the same configuration for every email before account lookup, so an
  // unavailable mail provider cannot become an account-existence oracle.
  if (!passwordResetEmailConfigured()) throw new HttpError(503, 'خدمة استعادة كلمة المرور غير متاحة حالياً.');
  const code = generateOtpCode();
  const codeHash = hashOtpCode(code);
  const created = await transaction(async client => {
    const result = await client.query<{ id: string; username: string; email: string }>(
      'SELECT id,username,email FROM users WHERE lower(email)=$1 AND active=true LIMIT 1 FOR UPDATE', [email],
    );
    const user = result.rows[0];
    if (!user) {
      await client.query('INSERT INTO password_reset_requests(email_fingerprint) VALUES($1)', [fingerprintResetEmail(email)]);
      return null;
    }
    await client.query('UPDATE password_reset_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [user.id]);
    await client.query('UPDATE password_reset_requests SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [user.id]);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO password_reset_codes(user_id,email,code_hash,expires_at)
       VALUES($1,$2,$3,now()+interval '15 minutes') RETURNING id`, [user.id, email, codeHash],
    );
    await client.query(
      `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
       VALUES($1,'PASSWORD_RESET_REQUESTED','user',$1,jsonb_build_object('method','email_otp'))`,
      [user.id],
    );
    return { user, codeId: inserted.rows[0].id };
  });
  if (!created) return;
  try {
    await sendPasswordResetOtpEmail(created.user.email, created.user.username, code);
  } catch {
    // Invalidate a code that never arrived and return the same public result as
    // an unknown account. Never log provider bodies, addresses or OTP values.
    await query('UPDATE password_reset_codes SET used_at=now() WHERE id=$1 AND used_at IS NULL', [created.codeId]);
    console.error('Password recovery email delivery failed.');
  }
}

async function lockActiveUser(client: PoolClient, userId: string): Promise<boolean> {
  const result = await client.query('SELECT id FROM users WHERE id=$1 AND active=true FOR UPDATE', [userId]);
  return result.rowCount === 1;
}

async function replacePassword(client: PoolClient, userId: string, password: string, method: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  await client.query(
    'UPDATE users SET password_hash=$2,failed_login_count=0,locked_until=NULL,updated_at=now() WHERE id=$1',
    [userId, passwordHash],
  );
  await client.query('UPDATE password_reset_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [userId]);
  await client.query('UPDATE password_reset_requests SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [userId]);
  await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
  await client.query(
    `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
     VALUES($1,'PASSWORD_RESET','user',$1,jsonb_build_object('method',$2::text))`, [userId, method],
  );
}

async function confirmOtp(input: Extract<PasswordResetInput, { method: 'otp' }>): Promise<boolean> {
  const candidate = await query<{ user_id: string }>(
    `SELECT user_id FROM password_reset_codes WHERE email=$1 AND used_at IS NULL AND expires_at>now()
     ORDER BY created_at DESC,id DESC LIMIT 1`, [input.email],
  );
  const userId = candidate.rows[0]?.user_id;
  if (!userId) return false;
  return transaction(async client => {
    // All recovery paths lock the user before recovery rows, serializing OTP,
    // legacy link, master recovery and new requests without lock inversion.
    if (!await lockActiveUser(client, userId)) return false;
    const result = await client.query<{ id: string; code_hash: string; attempt_count: number }>(
      `SELECT id,code_hash,attempt_count FROM password_reset_codes
       WHERE user_id=$1 AND email=$2 AND used_at IS NULL AND expires_at>now()
       ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE`, [userId, input.email],
    );
    const record = result.rows[0];
    if (!record || record.attempt_count >= 5) return false;
    const expected = Buffer.from(record.code_hash);
    const received = Buffer.from(hashOtpCode(input.code));
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      await client.query(
        `UPDATE password_reset_codes SET attempt_count=attempt_count+1,
         used_at=CASE WHEN attempt_count+1>=5 THEN now() ELSE used_at END WHERE id=$1`, [record.id],
      );
      return false;
    }
    await replacePassword(client, userId, input.password, 'email_otp');
    return true;
  });
}

async function confirmToken(input: Extract<PasswordResetInput, { method: 'token' }>): Promise<boolean> {
  const tokenHash = hashPasswordResetToken(input.token);
  const candidate = await query<{ user_id: string }>(
    'SELECT user_id FROM password_reset_requests WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now()', [tokenHash],
  );
  const userId = candidate.rows[0]?.user_id;
  if (!userId) return false;
  return transaction(async client => {
    if (!await lockActiveUser(client, userId)) return false;
    const token = await client.query(
      `SELECT id FROM password_reset_requests WHERE token_hash=$1 AND user_id=$2
       AND used_at IS NULL AND expires_at>now() FOR UPDATE`, [tokenHash, userId],
    );
    if (token.rowCount !== 1) return false;
    await replacePassword(client, userId, input.password, 'email_link');
    return true;
  });
}

async function confirmMaster(input: Extract<PasswordResetInput, { method: 'master' }>): Promise<boolean> {
  // A shared emergency credential must never have a packaged/database default.
  const configuredKey = process.env.MASTER_RECOVERY_KEY?.trim();
  if (!configuredKey || configuredKey.length < 32 || configuredKey.length > 512 || /replace|placeholder/iu.test(configuredKey)) {
    throw new HttpError(503, 'استعادة المالك غير مهيأة. استخدم كود التحقق عبر البريد الإلكتروني.');
  }
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!timingSafeEqual(digest(configuredKey), digest(input.recoveryKey))) return false;
  const result = await query<{ id: string }>(
    'SELECT id FROM users WHERE (lower(username)=$1 OR lower(email)=$1) AND active=true LIMIT 1', [input.identifier],
  );
  const userId = result.rows[0]?.id;
  if (!userId) return false;
  return transaction(async client => {
    if (!await lockActiveUser(client, userId)) return false;
    await replacePassword(client, userId, input.password, 'master_recovery_key');
    return true;
  });
}

export async function confirmPasswordRecovery(input: PasswordResetInput): Promise<void> {
  const changed = input.method === 'otp' ? await confirmOtp(input)
    : input.method === 'token' ? await confirmToken(input) : await confirmMaster(input);
  if (!changed) {
    await query(
      `INSERT INTO audit_logs(action,entity_type,after_data) VALUES('PASSWORD_RESET_FAILED','user',jsonb_build_object('method',$1::text))`,
      [input.method],
    ).catch(() => {});
    throw new HttpError(400, INVALID_RECOVERY);
  }
}
