import { generateKeyPairSync } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, dirname, sep, join } from 'node:path';

function options(args) {
  const result = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!key?.startsWith('--') || !args[i + 1] || result[key]) throw new Error('Use --private-key-path and --public-key-path with file paths.');
    result[key] = args[i + 1];
  }
  return result;
}

try {
  const args = process.argv.length <= 2
    ? (() => {
      const outputDir = join(process.env.LOCALAPPDATA || process.env.USERPROFILE || process.cwd(), 'NexusErpPos');
      return { '--private-key-path': join(outputDir, 'license-private.pem'), '--public-key-path': join(outputDir, 'license-public.pem') };
    })()
    : options(process.argv.slice(2));
  if (!args['--private-key-path'] || !args['--public-key-path']) throw new Error('Run `npm run license:keygen` for the guided default paths, or provide both --private-key-path and --public-key-path.');
  const privatePath = resolve(args['--private-key-path']);
  const publicPath = resolve(args['--public-key-path']);
  const project = resolve(process.cwd());
  const privateRelative = relative(project, privatePath);
  const privatePathIsInsideProject = privateRelative === ''
    || (!isAbsolute(privateRelative) && privateRelative !== '..' && !privateRelative.startsWith(`..${sep}`));
  if (privatePathIsInsideProject) {
    throw new Error('The private key must be written outside the application project directory.');
  }
  if (privatePath === publicPath) throw new Error('Use separate files for the private and public keys.');
  await mkdir(dirname(privatePath), { recursive: true });
  await mkdir(dirname(publicPath), { recursive: true });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  await writeFile(privatePath, privateKey, { flag: 'wx', mode: 0o600 });
  try { await writeFile(publicPath, publicKey, { flag: 'wx' }); }
  catch (error) { await (await import('node:fs/promises')).unlink(privatePath).catch(() => {}); throw error; }
  console.log(`Public key written to: ${publicPath}`);
  console.log(`Private key stored outside the app at: ${privatePath}`);
  console.log('Keep the private key offline and do not copy it to the application server.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'License key generation failed.');
  process.exitCode = 1;
}
