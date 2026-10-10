import { closeSync, fstatSync, lstatSync, openSync, readSync, type Stats } from 'node:fs';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { parseAbsoluteSiteURL } from '../tenancy/site-url.ts';

const REFRESH_INTERVAL_MS = 250;
export const MAX_ENV_BYTES = 64 * 1024;
export const routingEnvironmentKeys = Object.freeze(['PLATFORM_URL', 'MULTISITE'] as const);
const states = new WeakMap<NodeJS.ProcessEnv, { nextCheckAt: number; file: string; ownership: string; signature?: string }>();

export class EnvironmentFileError extends Error {
  constructor() { super('The environment file is unreadable, changed, or invalid; preserve it and retry after a complete publication.'); }
}

/** Node owns dotenv quoting, multiline values, export prefixes and comments. */
export function parseEnvironmentFile(content: string): Record<string, string> {
  if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_ENV_BYTES || content.includes('\0')) throw new EnvironmentFileError();
  try {
    return Object.fromEntries(Object.entries(parseEnv(content)).filter((entry): entry is [string, string] =>
      /^[A-Za-z_][A-Za-z0-9_]*$/u.test(entry[0]) && typeof entry[1] === 'string'));
  } catch { throw new EnvironmentFileError(); }
}

function sameFile(actual: Stats, expected: Stats): boolean {
  return actual.isFile() && !actual.isSymbolicLink() && actual.dev === expected.dev && actual.ino === expected.ino
    && actual.size === expected.size && actual.mtimeMs === expected.mtimeMs && actual.ctimeMs === expected.ctimeMs;
}

/** No unbounded read, symlink following, torn snapshot, or source text in errors. */
export function readEnvironmentFile(file: string, { optional = false } = {}): { values: Record<string, string>; signature: string } | undefined {
  let descriptor: number | undefined;
  try {
    const before = lstatSync(file);
    if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_ENV_BYTES) throw new EnvironmentFileError();
    descriptor = openSync(file, 'r');
    if (!sameFile(fstatSync(descriptor), before)) throw new EnvironmentFileError();
    const bytes = Buffer.alloc(before.size);
    let length = 0;
    while (length < bytes.length) {
      const count = readSync(descriptor, bytes, length, bytes.length - length, length);
      if (!count) throw new EnvironmentFileError();
      length += count;
    }
    if (!sameFile(fstatSync(descriptor), before) || !sameFile(lstatSync(file), before)) throw new EnvironmentFileError();
    const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { values: parseEnvironmentFile(content), signature: `${before.dev}:${before.ino}:${before.mtimeMs}:${before.ctimeMs}:${before.size}` };
  } catch (error) {
    if (optional && (error as NodeJS.ErrnoException).code === 'ENOENT' && descriptor === undefined) return undefined;
    throw new EnvironmentFileError();
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

/** Only the launcher's explicitly file-owned routing keys may refresh. */
export function refreshRuntimeEnvironment(environment: NodeJS.ProcessEnv = process.env): void {
  const configuredPath = environment.PLATFORM_ENV_FILE;
  const ownership = environment.PLATFORM_ENV_REFRESH_KEYS;
  if (!configuredPath || !ownership) { states.delete(environment); return; }
  const keys = ownership.split(',');
  if (new Set(keys).size !== keys.length || keys.some((key) => !(routingEnvironmentKeys as readonly string[]).includes(key))) return;
  const file = path.resolve(configuredPath);
  let state = states.get(environment);
  if (!state || state.file !== file || state.ownership !== ownership) {
    state = { nextCheckAt: 0, file, ownership };
    states.set(environment, state);
  }
  const now = Date.now();
  if (now < state.nextCheckAt) return;
  state.nextCheckAt = now + REFRESH_INTERVAL_MS;
  try {
    const snapshot = readEnvironmentFile(file);
    if (!snapshot || snapshot.signature === state.signature) return;
    if (keys.some((key) => !Object.hasOwn(snapshot.values, key))) return;
    if (keys.includes('PLATFORM_URL')) {
      const raw = snapshot.values.PLATFORM_URL;
      const parsed = parseAbsoluteSiteURL(raw);
      if (parsed.url !== raw || parsed.pathPrefix !== '/') return;
    }
    if (keys.includes('MULTISITE') && !['true', 'false'].includes(snapshot.values.MULTISITE)) return;
    for (const key of keys) environment[key] = snapshot.values[key];
    state.signature = snapshot.signature;
  } catch {
    // Last authority survives absence, malformed/partial publication and read failure.
    // Retry this configured file at the next bounded check; never search another dotenv.
  }
}
