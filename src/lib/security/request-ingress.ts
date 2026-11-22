export const MAX_INGRESS_BODY_BYTES = 16 * 1024 * 1024;

type BodyFailure = { status: 400 | 408; error: string };

/** Drain the middleware clone before Next hands the original body to a route.
 * Node middleware does not await Next's clone finalizer. A bounded drain both
 * preserves fragmented uploads and enforces a deadline before route dispatch. */
export async function checkIngressBody(
  request: Request,
  maxBytes = MAX_INGRESS_BODY_BYTES,
  timeoutMs = request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data') ? 60_000 : 30_000,
): Promise<BodyFailure | null> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new Error('Invalid body boundary.');
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/u.test(length) || Number(length) > maxBytes)) return { status: 400, error: 'Request body exceeds the allowed size.' };
  if (!request.body) return null;
  const reader = request.body.getReader();
  let interrupt!: (reason: BodyFailure) => void;
  const interruption = new Promise<BodyFailure>(resolve => { interrupt = resolve; });
  const abort = () => interrupt({ status: 408, error: 'Request body was interrupted. Please retry.' });
  const timer = setTimeout(() => interrupt({ status: 408, error: 'Request body took too long. Please retry.' }), timeoutMs);
  request.signal.addEventListener('abort', abort, { once: true });
  if (request.signal.aborted) abort();
  let finished = false;
  let size = 0;
  try {
    for (;;) {
      const part = await Promise.race([interruption, reader.read()]);
      if ('status' in part) return part;
      if (part.done) { finished = true; return null; }
      size += part.value.byteLength;
      if (size > maxBytes) return { status: 400, error: 'Request body exceeds the allowed size.' };
    }
  } catch {
    return { status: 400, error: 'Request body was interrupted. Please retry.' };
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', abort);
    // Cancellation itself may wait on an unfinished network sender. Never let
    // it delay the timeout response or retain the middleware task indefinitely.
    if (!finished) void reader.cancel().catch(() => {});
    try { reader.releaseLock(); } catch { /* A pending cancellation can settle later. */ }
  }
}
