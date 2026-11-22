import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { newPasswordValue } from '@/lib/security/password-policy';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  newPasswordValue(password);
  const salt = randomBytes(16).toString('base64url');
  const derived = await scrypt(password, salt, KEY_LENGTH) as Buffer;
  return `scrypt$${salt}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (password.length > 256) return false;
  const [algorithm, salt, expected] = stored.split('$');
  if (algorithm !== 'scrypt' || !salt || !expected) return false;
  const candidate = await scrypt(password, salt, KEY_LENGTH) as Buffer;
  const expectedBuffer = Buffer.from(expected, 'base64url');
  return expectedBuffer.length === candidate.length && timingSafeEqual(expectedBuffer, candidate);
}

// Keep the unknown-user path on the same password-hash work as a real account.
const dummyPasswordHash = hashPassword(randomBytes(32).toString('base64url'));
export async function verifyPasswordOrDummy(password: string, stored: string | undefined): Promise<boolean> {
  return verifyPassword(password, stored || await dummyPasswordHash);
}
