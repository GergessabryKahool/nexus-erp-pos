import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { signingSecret } from '@/lib/security/signing-secret';

const PREFIX = 'enc:v1:';

function derivedKey(purpose: string): Buffer {
  return createHmac('sha256', signingSecret()).update(`nexus:sealed-secret:v1:${purpose}`).digest();
}

/** Encrypts a sensitive credential for at-rest storage in database settings. */
export function sealSecret(plaintext: string, purpose: string): string {
  if (!plaintext) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derivedKey(purpose), iv);
  cipher.setAAD(Buffer.from(purpose, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

/** Decrypts a sealed secret, preserving backwards-compatible reads of legacy plaintext values. */
export function unsealSecret(stored: string, purpose: string): string {
  if (!stored) return '';
  if (!stored.startsWith(PREFIX)) return stored;
  const parts = stored.slice(PREFIX.length).split('.');
  if (parts.length !== 3) throw new Error('Stored encrypted secret format is invalid.');
  const [ivB64, tagB64, cipherB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(cipherB64, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) throw new Error('Stored encrypted secret envelope is invalid.');
  const decipher = createDecipheriv('aes-256-gcm', derivedKey(purpose), iv);
  decipher.setAAD(Buffer.from(purpose, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
