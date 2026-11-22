export function trustedProxyHopCount(trustedHopsValue: string | undefined): number | null {
  if (!trustedHopsValue || !/^\d+$/.test(trustedHopsValue)) return null;
  const trustedHops = Number(trustedHopsValue);
  if (!Number.isSafeInteger(trustedHops) || trustedHops < 1 || trustedHops > 10) return null;
  return trustedHops;
}

/**
 * Extract the value appended by the outermost trusted reverse proxy hop.
 * Returns null whenever TRUSTED_PROXY_HOPS is unset/invalid or the header has
 * fewer entries than the configured hop depth.
 */
export function trustedForwardedValue(headerValue: string | null, trustedHopsValue: string | undefined): string | null {
  if (!headerValue || headerValue.length > 4096) return null;
  const trustedHops = trustedProxyHopCount(trustedHopsValue);
  if (!trustedHops) return null;
  const values = headerValue.split(',').map(value => value.trim()).filter(Boolean);
  const index = values.length - trustedHops;
  if (index < 0) return null;
  return values[index] || null;
}

/**
 * Resolve a client address only from a forwarded chain whose proxy depth is
 * configured by the operator. The number is the count of trusted proxy hops
 * between the client and this application. Proxies must append their peer
 * address to X-Forwarded-For or overwrite it with a verified client address.
 */
export function trustedClientAddress(forwardedFor: string | null, trustedHopsValue: string | undefined): string | null {
  const address = trustedForwardedValue(forwardedFor, trustedHopsValue);
  if (!address || address.length > 64 || !/^[0-9a-fA-F:.]+$/.test(address)) return null;
  if (!address.includes(':')) {
    const octets = address.split('.');
    if (octets.length !== 4 || octets.some(octet => !/^(?:0|[1-9]\d{0,2})$/u.test(octet) || Number(octet) > 255)) return null;
  } else {
    // URL's IPv6 parser rejects malformed compression, overlong groups and bad
    // embedded IPv4 values without pulling Node-only APIs into Edge middleware.
    try {
      const normalized = new URL(`http://[${address}]/`).hostname;
      return normalized.slice(1, -1);
    } catch { return null; }
  }
  return address.toLowerCase();
}
