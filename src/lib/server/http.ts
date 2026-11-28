import { NextResponse } from 'next/server';
import { AuthenticationError, AuthorizationError } from '@/lib/server/auth';
import { LicenseConfigurationError, LicenseRequiredError } from '@/lib/security/license';
import { trustedForwardedValue } from '@/lib/security/trusted-client-address';
import { HttpError } from '@/lib/server/errors';
export { ConflictError, HttpError, ValidationError } from '@/lib/server/errors';

export function jsonError(error: unknown) {
  if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
  if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
  if (error instanceof LicenseRequiredError) return NextResponse.json({ error: error.message }, { status: 403 });
  if (error instanceof LicenseConfigurationError) return NextResponse.json({ error: error.message }, { status: 503 });
  if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
    return NextResponse.json({ error: error.message.slice(11) }, { status: 400 });
  }
  if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON request.' }, { status: 400 });
  const code = (error as { code?: string } | null)?.code;
  if (code === '23505') return NextResponse.json({ error: 'A record with this reference already exists.' }, { status: 409 });
  if (['22P02', '22007', '22008', '23502', '23503', '23514'].includes(code || '')) return NextResponse.json({ error: 'Invalid value or related record. Check the submitted fields.' }, { status: 400 });
  // PostgreSQL messages, arbitrary thrown values, SQL and stack traces may contain secrets.
  console.error('Request failed', { name: error instanceof Error ? error.name : 'Unknown', code: typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : undefined });
  return NextResponse.json({ error: 'The operation could not be completed.' }, { status: 500 });
}

export function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`VALIDATION:${label} is required.`);
  return value.trim();
}

export function positiveNumber(value: unknown, label: string): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') throw new Error(`VALIDATION:${label} must be a number.`);
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(`VALIDATION:${label} must be greater than zero.`);
  return number;
}

/** All mutation endpoints accept a JSON object, never null, arrays or scalar values. */
export async function readJsonBodyText(request: Request, maxBytes = 3 * 1024 * 1024, timeoutMs = 30_000): Promise<string> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 12 * 1024 * 1024) throw new Error('Invalid JSON body limit configuration.');
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json' && !contentType?.endsWith('+json')) {
    throw new Error('VALIDATION:Content-Type must be application/json.');
  }
  const sizeMessage = maxBytes === 3 * 1024 * 1024 ? 'Request body exceeds the 3 MB limit.' : 'Request body exceeds the allowed size.';
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
    throw new Error(`VALIDATION:${sizeMessage}`);
  }
  if (!request.body) throw new Error('VALIDATION:Request body is required.');
  const reader = requestBodyReader(request, timeoutMs);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(`VALIDATION:${sizeMessage}`);
      }
      chunks.push(value);
    }
  } finally {
    reader.close();
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks.map(chunk => Buffer.from(chunk))));
  } catch (error) {
    if (error instanceof TypeError) throw new SyntaxError('Invalid JSON request.');
    throw error;
  }
}

export function parseJsonObjectText(raw: string): Record<string, unknown> {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) throw new SyntaxError('Invalid JSON request.');
    throw error;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Request body must be a JSON object.');
  return body as Record<string, unknown>;
}

export async function readJsonObject(request: Request, maxBytes = 3 * 1024 * 1024, timeoutMs = 30_000): Promise<Record<string, unknown>> {
  return parseJsonObjectText(await readJsonBodyText(request, maxBytes, timeoutMs));
}

/** Reads multipart form data through a byte-counting stream before invoking the multipart parser. */
export async function readLimitedFormData(request: Request, maxBytes: number, timeoutMs = 60_000): Promise<FormData> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid upload body limit configuration.');
  const contentType = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data\s*;\s*boundary=/i.test(contentType)) throw new Error('VALIDATION:Content-Type must be multipart/form-data.');
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) throw new Error('VALIDATION:Uploaded content exceeds the allowed size.');
  if (!request.body) throw new Error('VALIDATION:Upload content is required.');
  const reader = requestBodyReader(request, timeoutMs);
  let size = 0;
  const bounded = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) { controller.close(); return; }
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          controller.error(new Error('VALIDATION:Uploaded content exceeds the allowed size.'));
          return;
        }
        controller.enqueue(value);
      } catch (error) { controller.error(error); }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  const boundedRequest = new Request(request.url, {
    method: request.method,
    headers: { 'content-type': contentType },
    body: bounded,
    duplex: 'half',
  } as RequestInit & { duplex: 'half' });
  try { return await boundedRequest.formData(); }
  catch (error) {
    if (error instanceof HttpError || error instanceof Error && error.message.startsWith('VALIDATION:')) throw error;
    throw new Error('VALIDATION:Upload form is invalid.');
  } finally { reader.close(); }
}

/** Byte caps alone cannot stop a slow sender that never finishes its body. */
function requestBodyReader(request: Request, timeoutMs: number) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) throw new Error('Invalid request body timeout configuration.');
  const reader = request.body!.getReader();
  let finished = false;
  let rejectInterrupted!: (error: HttpError) => void;
  const interrupted = new Promise<never>((_resolve, reject) => { rejectInterrupted = reject; });
  // An already-aborted caller can reject before the parser starts reading.
  void interrupted.catch(() => {});
  const interrupt = (message: string) => {
    rejectInterrupted(new HttpError(408, message));
    void reader.cancel().catch(() => {});
  };
  const abort = () => interrupt('Request body was interrupted. Please retry.');
  const timer = setTimeout(() => interrupt('Request body took too long. Please retry.'), timeoutMs);
  request.signal.addEventListener('abort', abort, { once: true });
  if (request.signal.aborted) abort();
  return {
    async read() {
      // Put interruption first so an already-aborted stream cannot become an empty body.
      const result = await Promise.race([interrupted, reader.read()]);
      if (result.done) finished = true;
      return result;
    },
    cancel: (reason?: unknown) => reader.cancel(reason),
    close() {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', abort);
      if (!finished) void reader.cancel().catch(() => {});
      try { reader.releaseLock(); } catch { /* Cancellation may still be settling. */ }
    },
  };
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host) throw new Error('VALIDATION:Invalid cross-site request.');
  let originUrl: URL;
  try { originUrl = new URL(origin); } catch { throw new Error('VALIDATION:Invalid cross-site request.'); }
  const requestUrl = new URL(request.url);
  const forwardedProto = trustedForwardedValue(request.headers.get('x-forwarded-proto'), process.env.TRUSTED_PROXY_HOPS)?.toLowerCase() ?? null;
  const expectedProtocol = forwardedProto === 'http' || forwardedProto === 'https' ? `${forwardedProto}:` : requestUrl.protocol;
  const forwardedHost = trustedForwardedValue(request.headers.get('x-forwarded-host'), process.env.TRUSTED_PROXY_HOPS);
  const rawExpectedHost = (forwardedHost || host).trim();
  let expectedHostUrl: URL;
  try { expectedHostUrl = new URL(`${expectedProtocol}//${rawExpectedHost}`); } catch { throw new Error('VALIDATION:Invalid cross-site request.'); }
  if (expectedHostUrl.username || expectedHostUrl.password || expectedHostUrl.pathname !== '/' || expectedHostUrl.search || expectedHostUrl.hash) {
    throw new Error('VALIDATION:Invalid cross-site request.');
  }
  if (!['http:', 'https:'].includes(originUrl.protocol) || originUrl.username || originUrl.password ||
      originUrl.pathname !== '/' || originUrl.search || originUrl.hash ||
      originUrl.host !== expectedHostUrl.host || originUrl.protocol !== expectedProtocol ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new Error('VALIDATION:Invalid cross-site request.');
  }
}

export function requiredUuid(value: unknown, label: string): string {
  const text = requiredString(value, label);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) throw new Error(`VALIDATION:${label} is invalid.`);
  return text;
}
