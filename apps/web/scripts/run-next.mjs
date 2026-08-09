import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');
const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const port = process.env.WEB_PORT || '3000';
const host = process.env.WEB_HOST || '127.0.0.1';

const child = spawn(
  process.execPath,
  [nextBin, mode, '-p', port, '-H', host],
  { stdio: 'inherit', env: process.env },
);

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
