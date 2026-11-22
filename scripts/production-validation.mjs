import { BlockList, isIP } from 'node:net';

// Syntax/configuration checks do not prove DNS ownership or provider availability.
export function isPlaceholder(value) {
  return typeof value !== 'string' || !value.trim()
    || /(?:replace[-_\s]*with|change[-_\s]*me|\byour[-_]|\burl[-_]encoded[-_]|example\.(?:com|org|net))/i.test(value);
}

const reservedAddresses = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
]) reservedAddresses.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
  ['::', 128], ['::1', 128], ['fe80::', 10],
  ['fec0::', 10], ['ff00::', 8], ['2001:db8::', 32]
]) reservedAddresses.addSubnet(address, prefix, 'ipv6');

const privateAddresses = new BlockList();
for (const [address, prefix] of [
  ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10]
]) privateAddresses.addSubnet(address, prefix, 'ipv4');
privateAddresses.addSubnet('fc00::', 7, 'ipv6');

function validHost(hostname, allowPrivateAddresses) {
  const host = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  const family = isIP(host);
  if (family) {
    // Reject mapped literals explicitly: BlockList also maps ordinary IPv4
    // addresses internally, so adding the mapped subnet would reject all IPv4.
    if (host.startsWith('::ffff:')) return false;
    const type = family === 4 ? 'ipv4' : 'ipv6';
    return !reservedAddresses.check(host, type)
      && (allowPrivateAddresses || !privateAddresses.check(host, type));
  }
  if (!host.includes('.') || isPlaceholder(host)
    || /(?:^|\.)(?:example\.(?:com|org|net)|example|test|invalid|local|localhost|home\.arpa)$/.test(host)) return false;
  return host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function parseHttpsUrl(value, allowPrivateAddresses) {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u0020\u007f]/.test(value.trim())) throw new Error('Invalid HTTPS URL.');
  const raw = value.trim();
  if (raw.includes('\\')) throw new Error('Invalid HTTPS URL.');
  const url = new URL(raw);
  const authority = /^https:\/\/([^/?#]*)/i.exec(raw)?.[1];
  if (url.protocol !== 'https:' || !authority || authority.includes('@')
    || url.username || url.password || !validHost(url.hostname, allowPrivateAddresses)) throw new Error('Invalid HTTPS URL.');
  return { url, raw };
}

export function parseProductionOrigin(value) {
  try {
    const { url, raw } = parseHttpsUrl(value, false);
    const suffix = raw.replace(/^https:\/\/[^/?#]*/i, '');
    if (url.pathname !== '/' || (suffix !== '' && suffix !== '/')) throw new Error();
    return url;
  } catch {
    // Do not echo supplied URL credentials in a deployment log.
    throw new Error('Set APP_BASE_URL to the live public HTTPS origin, without credentials, path, query or fragment.');
  }
}

export function isValidCustomerMessageEndpoint(value) {
  try {
    // A trusted deployment may use a private HTTPS adapter. Loopback/link-local,
    // documentation, placeholder and reserved hosts remain invalid.
    const { raw } = parseHttpsUrl(value, true);
    return !raw.includes('#');
  } catch {
    return false;
  }
}

export function hasSafeHsts(value) {
  if (typeof value !== 'string' || /[\r\n\u0000]/.test(value)) return false;
  // RFC 6797 section 6.1 permits quoted/escaped values and semicolons inside
  // quoted values, but forbids duplicate case-insensitive directive names.
  const directives = [];
  let current = '', quoted = false, escaped = false;
  for (const character of value) {
    if (escaped) { current += character; escaped = false; continue; }
    if (quoted && character === '\\') { current += character; escaped = true; continue; }
    if (character === '"') quoted = !quoted;
    if (character === ';' && !quoted) { directives.push(current); current = ''; }
    else current += character;
  }
  if (quoted || escaped) return false;
  directives.push(current);
  const seen = new Set();
  let maxAge;
  for (const directive of directives) {
    if (!directive.trim()) continue;
    const match = /^\s*([!#$%&'*+\-.^_\x60|~0-9A-Za-z]+)(?:\s*=\s*([!#$%&'*+\-.^_\x60|~0-9A-Za-z]+|"(?:[\t\x20-\x21\x23-\x5b\x5d-\x7e\x80-\xff]|\\[\t\x20-\x7e\x80-\xff])*"))?\s*$/.exec(directive);
    if (!match) return false;
    const name = match[1].toLowerCase();
    if (seen.has(name)) return false;
    seen.add(name);
    if (name === 'includesubdomains' && match[2] !== undefined) return false;
    if (name === 'max-age') {
      const raw = match[2];
      if (!raw) return false;
      const seconds = raw.startsWith('"') ? raw.slice(1, -1).replace(/\\(.)/g, '$1') : raw;
      if (!/^\d+$/.test(seconds)) return false;
      maxAge = BigInt(seconds);
    }
  }
  return maxAge !== undefined && maxAge >= 31_536_000n;
}
