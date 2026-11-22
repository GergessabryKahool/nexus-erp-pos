export class ServerApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ServerApiError';
  }
}

/** Add filters without losing parameters already present in a report URL. */
export function withQuery(path: string, parameters: URLSearchParams): string {
  const hashIndex = path.indexOf('#');
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : '';
  const resource = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const queryIndex = resource.indexOf('?');
  const pathname = queryIndex >= 0 ? resource.slice(0, queryIndex) : resource;
  const query = new URLSearchParams(queryIndex >= 0 ? resource.slice(queryIndex + 1) : '');
  parameters.forEach((value, key) => query.set(key, value));
  return pathname + (query.size ? `?${query.toString()}` : '') + hash;
}

export async function serverApi<T = unknown>(input: RequestInfo | URL, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  // Let the browser set the multipart boundary for FormData uploads.
  if (!headers.has('Content-Type') && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  const response = await fetch(input, {
    ...init,
    cache: init.cache ?? 'no-store',
    credentials: 'include',
    headers,
  });
  if (response.status === 204 || response.status === 205) return undefined as T;
  let data: unknown;
  try { data = await response.json(); }
  catch (cause) {
    if (response.ok) throw cause;
    data = null;
  }
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    throw new ServerApiError(
      response.status < 500 && typeof message === 'string' && message.trim() && message.length <= 1000
        ? message
        : `Request failed (${response.status})`,
      response.status,
    );
  }
  return data as T;
}
