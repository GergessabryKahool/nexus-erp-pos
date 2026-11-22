import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { join } from 'node:path';

function options(args) {
  const result = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!key?.startsWith('--') || !args[i + 1] || result[key]) throw new Error('Provide each option once with a value.');
    result[key] = args[i + 1];
  }
  return result;
}

try {
  let args = options(process.argv.slice(2));
  if (process.argv.length <= 2) {
    const localAppData = process.env.LOCALAPPDATA || process.env.USERPROFILE || process.cwd();
    const defaultKeyPath = join(localAppData, 'NexusErpPos', 'license-private.pem');
    const prompt = createInterface({ input: stdin, output: stdout });
    try {
      console.log('Guided license code issuance. The private key must stay on this trusted computer.');
      const keyPath = (await prompt.question(`Private key path [${defaultKeyPath}]: `)).trim() || defaultKeyPath;
      const fingerprint = (await prompt.question('Installation fingerprint (copy it from Backend): ')).trim();
      const daysText = (await prompt.question('License duration in days [365]: ')).trim() || '365';
      args = { '--private-key-path': keyPath, '--fingerprint': fingerprint, '--days': daysText };
    } finally { prompt.close(); }
  }
  const keyPath = args['--private-key-path'];
  const fingerprint = args['--fingerprint']?.toLowerCase();
  const expiration = args['--expires-at'];
  const days = args['--days'] === undefined ? null : Number(args['--days']);
  if (!keyPath || !/^[0-9a-f]{64}$/.test(fingerprint || '') || Boolean(expiration) === (days !== null)) {
    throw new Error('Use guided mode with `npm run license:issue`, or provide --private-key-path and --fingerprint with either --days or --expires-at.');
  }
  if (days !== null && (!Number.isSafeInteger(days) || days < 1 || days > 3650)) throw new Error('License duration must be a whole number from 1 to 3650 days.');
  const expiresAt = days === null ? Date.parse(expiration) : Date.now() + days * 24 * 60 * 60_000;
  if (!Number.isFinite(expiresAt) || (expiration && new Date(expiresAt).toISOString() !== expiration)) throw new Error('Expiration must be a valid exact UTC ISO timestamp.');
  const privateKey = createPrivateKey(await readFile(keyPath, 'utf8'));
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('The signing key must be Ed25519.');
  const issuedAt = Math.floor(Date.now() / 1000);
  const claims = {
    version: 1,
    product: 'nexus-erp-pos',
    licenseId: randomUUID(),
    instanceFingerprint: fingerprint,
    issuedAt,
    expiresAt: Math.floor(expiresAt / 1000),
  };
  if (claims.expiresAt <= issuedAt) throw new Error('Expiration must be in the future.');
  const payload = Buffer.from(JSON.stringify(claims));
  const signature = sign(null, payload, privateKey);
  console.log(`${payload.toString('base64url')}.${signature.toString('base64url')}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'License code could not be issued.');
  process.exitCode = 1;
}
