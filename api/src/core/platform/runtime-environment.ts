import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import path from 'node:path';

const REFRESH_INTERVAL_MS = 250;
const MAX_ENV_BYTES = 64 * 1024;
const states = new WeakMap<NodeJS.ProcessEnv, { nextCheckAt: number; file: string; signature?: string }>();

/** Refreshes only routing authority from the launcher-owned dotenv file. */
export function refreshRuntimeEnvironment(environment: NodeJS.ProcessEnv = process.env): void {
  const configuredPath = environment.PLATFORM_ENV_FILE;
  if (!configuredPath) return;
  const file = path.resolve(configuredPath);
  let state = states.get(environment);
  if (!state || state.file !== file) {
    state = { nextCheckAt: 0, file };
    states.set(environment, state);
  }
  const now = Date.now();
  if (now < state.nextCheckAt) return;
  state.nextCheckAt = now + REFRESH_INTERVAL_MS;
  let descriptor: number | undefined;
  try {
    descriptor = openSync(file, 'r');
    const before = fstatSync(descriptor);
    if (!before.isFile() || before.size > MAX_ENV_BYTES) return;
    const signature = `${before.dev}:${before.ino}:${before.mtimeMs}:${before.ctimeMs}:${before.size}`;
    if (signature === state.signature) return;
    const bytes = Buffer.alloc(MAX_ENV_BYTES + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = readSync(descriptor, bytes, length, bytes.length - length, null);
      if (!count) break;
      length += count;
    }
    const after = fstatSync(descriptor);
    if (length > MAX_ENV_BYTES || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs) return;
    const values = new Map<string, string>();
    for (const line of bytes.subarray(0, length).toString('utf8').split(/\r?\n/u)) {
      const match = /^\s*(PLATFORM_URL|MULTISITE)\s*=\s*(.*?)\s*$/u.exec(line);
      if (match) values.set(match[1], match[2].replace(/^(['"])(.*)\1$/u, '$2'));
    }
    // Partial publication cannot clear the previous routing authority.
    if (!values.has('PLATFORM_URL')) return;
    environment.PLATFORM_URL = values.get('PLATFORM_URL')!;
    environment.MULTISITE = values.get('MULTISITE') ?? 'false';
    state.signature = signature;
  } catch {
    // Retry the configured file at the next check; never read another dotenv.
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}
