#!/usr/bin/env node
/**
 * Safe Database Backup Verification & Restore Utility
 * Usage:
 *   node scripts/restore-backup.mjs <path-to-dump-or-enc> [--verify-only | --restore]
 *
 * Defaults to --verify-only (non-destructive). Supplying --restore requires
 * TARGET_DATABASE_URL (never touches production accidentally via DATABASE_URL)
 * and confirms archive integrity before running pg_restore.
 */
import { readFile, readdir, writeFile, unlink } from 'node:fs/promises';
import { createDecipheriv, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execFileAsync = promisify(execFile);

function unwrapArchive(raw) {
  if (raw.subarray(0, 5).equals(Buffer.from('ZENC1'))) {
    const secret = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
    if (secret.length < 32) throw new Error('BACKUP_ENCRYPTION_KEY (>= 32 chars) is required to decrypt .dump.enc archives.');
    const key = createHash('sha256').update(secret).digest();
    const iv = raw.subarray(5, 17);
    const tag = raw.subarray(17, 33);
    const body = raw.subarray(33);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return { archive: Buffer.concat([decipher.update(body), decipher.final()]), encrypted: true };
  }
  return { archive: raw, encrypted: false };
}

async function main() {
  const args = process.argv.slice(2);
  const filePath = args.find(arg => !arg.startsWith('--'));
  const doRestore = args.includes('--restore');
  if (!filePath) {
    console.error('Usage: node scripts/restore-backup.mjs <archive.dump|archive.dump.enc> [--verify-only|--restore]');
    process.exit(1);
  }

  const raw = await readFile(filePath);
  const { archive, encrypted } = unwrapArchive(raw);
  if (!archive.subarray(0, 5).equals(Buffer.from('PGDMP'))) {
    throw new Error('Archive header check failed: not a valid PostgreSQL PGDMP custom dump.');
  }

  const sha256 = createHash('sha256').update(archive).digest('hex');
  console.log(JSON.stringify({ verifiedHeader: true, encrypted, archiveBytes: archive.length, sha256 }));

  if (!doRestore) {
    console.log('Dry-run verification completed cleanly (--verify-only). No database changes were made.');
    return;
  }

  const rawTargetUrl = (process.env.TARGET_DATABASE_URL || '').trim();
  if (!rawTargetUrl) {
    throw new Error('Set TARGET_DATABASE_URL explicitly before using --restore to protect active environments.');
  }
  const targetUrl = new URL(rawTargetUrl);
  if (!['postgres:', 'postgresql:'].includes(targetUrl.protocol) || !targetUrl.hostname || !targetUrl.pathname.slice(1)) {
    throw new Error('TARGET_DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
  let pgRestore = process.env.PG_RESTORE_PATH;
  if (!pgRestore && process.platform === 'win32') {
    const root = join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL');
    try {
      const versions = (await readdir(root)).filter(value => /^\d+$/.test(value)).sort((a, b) => Number(b) - Number(a));
      if (versions.length) pgRestore = join(root, versions[0], 'bin', 'pg_restore.exe');
    } catch {
      pgRestore = undefined;
    }
  }
  const pgEnv = {
    ...process.env,
    PGPASSWORD: decodeURIComponent(targetUrl.password),
  };
  for (const name of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey']) {
    const value = targetUrl.searchParams.get(name);
    if (value) pgEnv[`PG${name.toUpperCase()}`] = value;
  }
  const tempArchive = join(tmpdir(), `nexus-restore-${Date.now()}.dump`);
  try {
    await writeFile(tempArchive, archive);
    await execFileAsync(pgRestore || 'pg_restore', [
      '--clean', '--if-exists', '--no-owner', '--no-acl',
      '--host', targetUrl.hostname,
      '--port', targetUrl.port || '5432',
      '--username', decodeURIComponent(targetUrl.username),
      '--dbname', decodeURIComponent(targetUrl.pathname.slice(1)),
      tempArchive,
    ], {
      windowsHide: true,
      timeout: 120_000,
      env: pgEnv,
    });
    console.log('Database restore completed cleanly via pg_restore.');
  } finally {
    await unlink(tempArchive).catch(() => {});
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
