import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, dirname, sep } from 'node:path';

try {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--output-path' || !args[1]) throw new Error('Usage: npm run license:instance-secret -- --output-path <secure-file-outside-project>');
  const path = resolve(args[1]);
  const project = resolve(process.cwd());
  const fromProject = relative(project, path);
  const pathIsInsideProject = fromProject === ''
    || (!isAbsolute(fromProject) && fromProject !== '..' && !fromProject.startsWith(`..${sep}`));
  if (pathIsInsideProject) throw new Error('Store the installation secret outside the application project directory.');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, randomBytes(48).toString('base64url'), { flag: 'wx', mode: 0o600 });
  console.log(`Installation secret written to: ${path}`);
  console.log('Keep this value private, stable for this installation, and available to every app instance sharing its database.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Installation secret could not be created.');
  process.exitCode = 1;
}
