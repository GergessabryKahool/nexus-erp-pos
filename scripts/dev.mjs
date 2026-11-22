import { spawn } from 'node:child_process';

const environment = { ...process.env, NEXT_OUTPUT_DIR: '.next-dev' };
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', ...process.argv.slice(2)], {
  cwd: process.cwd(), env: environment, stdio: 'inherit', shell: false
});
child.on('exit', code => process.exit(code ?? 1));
