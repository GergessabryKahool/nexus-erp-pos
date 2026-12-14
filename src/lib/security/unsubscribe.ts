import { createHmac, timingSafeEqual } from 'node:crypto';
import { signingSecret } from './signing-secret';

const sign = (value: string) => createHmac('sha256', signingSecret()).update(`unsubscribe:${value}`).digest('base64url');

export function unsubscribeToken(customerId: string) {
  const value = Buffer.from(customerId).toString('base64url');
  return `${value}.${sign(value)}`;
}

export function readUnsubscribeToken(token: string) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 256) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = Buffer.from(sign(parts[0]));
  const actual = Buffer.from(parts[1]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  const id = Buffer.from(parts[0], 'base64url').toString();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
