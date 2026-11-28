import { createHmac, timingSafeEqual } from 'node:crypto';

export type WalletWebhookAuthorization = 'authorized' | 'unavailable' | 'unauthorized';
export const WALLET_WEBHOOK_MAX_SKEW_SECONDS = 300;

export function hasConfiguredWalletWebhookSecret(configuredSecret: string | undefined): boolean {
  const expected = configuredSecret?.trim();
  return Boolean(expected && expected.length >= 32 && expected.length <= 512);
}

export function signWalletWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSeconds: number | string,
): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestampSeconds}.${rawBody}`).digest('hex')}`;
}

export function authorizeWalletWebhook(
  headers: Headers,
  configuredSecret: string | undefined,
  rawBody: string,
  nowMs = Date.now(),
): WalletWebhookAuthorization {
  const expected = configuredSecret?.trim();
  if (!expected || expected.length < 32 || expected.length > 512) return 'unavailable';
  const timestampHeader = headers.get('x-webhook-timestamp')?.trim();
  const signatureHeader = headers.get('x-webhook-signature')?.trim();
  if (!timestampHeader || !signatureHeader || !/^\d{1,12}$/.test(timestampHeader)) return 'unauthorized';
  const timestampSeconds = Number(timestampHeader);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > WALLET_WEBHOOK_MAX_SKEW_SECONDS) {
    return 'unauthorized';
  }
  if (!/^sha256=[0-9a-f]{64}$/i.test(signatureHeader)) return 'unauthorized';
  const expectedSignature = signWalletWebhookPayload(rawBody, expected, timestampHeader);
  const left = Buffer.from(expectedSignature.toLowerCase(), 'utf8');
  const right = Buffer.from(signatureHeader.toLowerCase(), 'utf8');
  return left.length === right.length && timingSafeEqual(left, right) ? 'authorized' : 'unauthorized';
}
