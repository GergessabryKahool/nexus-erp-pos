import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { signingSecret } from '@/lib/security/signing-secret';

export interface IdempotencyResultContext { actorId: string; requestKey: string; operation: string }
export interface EncryptedIdempotencyResult {
  type: 'encrypted-idempotency-result';
  v: 1;
  iv: string;
  tag: string;
  ciphertext: string;
}

const MAX_BYTES = 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key = () => createHmac('sha256', signingSecret()).update('nexus:idempotency-result:aes-256-gcm:v1').digest();

function contextBytes(context: IdempotencyResultContext): Buffer {
  if (!uuid.test(context.actorId) || !uuid.test(context.requestKey) || !/^[a-z][a-z0-9-]{0,63}$/.test(context.operation)) throw new Error('Invalid saved operation context.');
  return Buffer.from(JSON.stringify([1, context.actorId.toLowerCase(), context.requestKey.toLowerCase(), context.operation]), 'utf8');
}

export function encryptIdempotencyResult(value: unknown, context: IdempotencyResultContext): EncryptedIdempotencyResult {
  const encoded = JSON.stringify(value);
  if (encoded === undefined || Buffer.byteLength(encoded, 'utf8') > MAX_BYTES) throw new Error('Saved operation result is invalid.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(contextBytes(context));
  const ciphertext = Buffer.concat([cipher.update(encoded, 'utf8'), cipher.final()]);
  return { type: 'encrypted-idempotency-result', v: 1, iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), ciphertext: ciphertext.toString('base64url') };
}

function decode(value: unknown, length?: number): Buffer {
  if (typeof value !== 'string' || value.length > MAX_BYTES * 2 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid protected result.');
  const result = Buffer.from(value, 'base64url');
  if ((length !== undefined && result.length !== length) || result.length > MAX_BYTES || result.toString('base64url') !== value) throw new Error('Invalid protected result.');
  return result;
}

export function decryptIdempotencyResult(value: unknown, context: IdempotencyResultContext): unknown {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid protected result.');
    const envelope = value as Record<string, unknown>;
    if (Object.keys(envelope).length !== 5 || envelope.type !== 'encrypted-idempotency-result' || envelope.v !== 1) throw new Error('Invalid protected result.');
    const decipher = createDecipheriv('aes-256-gcm', key(), decode(envelope.iv, 12));
    decipher.setAAD(contextBytes(context));
    decipher.setAuthTag(decode(envelope.tag, 16));
    return JSON.parse(Buffer.concat([decipher.update(decode(envelope.ciphertext)), decipher.final()]).toString('utf8')) as unknown;
  } catch {
    throw new Error('Saved operation result cannot be read.');
  }
}

const ENCRYPTED_OPERATIONS = new Set(['gift-issue', 'online-order-save']);

export function storeIdempotencyResult(value: unknown, context: IdempotencyResultContext): unknown {
  return ENCRYPTED_OPERATIONS.has(context.operation) ? encryptIdempotencyResult(value, context) : value;
}

export function readIdempotencyResult(value: unknown, context: IdempotencyResultContext): unknown {
  if (context.operation === 'gift-issue') return decryptIdempotencyResult(value, context);
  if (ENCRYPTED_OPERATIONS.has(context.operation)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && (value as Record<string, unknown>).type === 'encrypted-idempotency-result') {
      return decryptIdempotencyResult(value, context);
    }
  }
  return value;
}
