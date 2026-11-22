import { createHash, timingSafeEqual } from 'node:crypto';

/** Both digests have equal length, regardless of the submitted credential. */
export function webhookAuthenticated(headers: Headers, configured: string | undefined): boolean {
  if (!configured || configured.length < 32) return false;
  const authorization = headers.get('authorization');
  const header = headers.get('x-webhook-secret');
  const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
  if (authorization && !bearer || bearer && header && bearer !== header) return false;
  const supplied = bearer ?? header;
  if (!supplied || supplied.length > 512) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(supplied),digest(configured));
}
