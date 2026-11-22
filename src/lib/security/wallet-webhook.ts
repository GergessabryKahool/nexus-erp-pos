import { timingSafeEqual } from 'node:crypto';

export type WalletWebhookAuthorization = 'authorized' | 'unavailable' | 'unauthorized';

export function authorizeWalletWebhook(headers: Headers, configuredSecret: string | undefined): WalletWebhookAuthorization {
  const expected = configuredSecret?.trim();
  if (!expected || expected.length < 32 || expected.length > 512) return 'unavailable';
  const authorization = headers.get('authorization')?.trim();
  const custom = headers.get('x-webhook-secret')?.trim();
  if (authorization && custom) return 'unauthorized';
  const bearer = authorization?.match(/^Bearer ([^\s]{1,512})$/)?.[1];
  const supplied = bearer ?? (!authorization ? custom : undefined);
  if (!supplied || supplied.length > 512) return 'unauthorized';
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(supplied, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right) ? 'authorized' : 'unauthorized';
}
