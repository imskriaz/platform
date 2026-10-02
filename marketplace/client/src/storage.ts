import path from 'node:path';
import { realpath, lstat, stat } from 'node:fs/promises';

export const STORAGE_ROOT_NAMES = Object.freeze(['ASSET_STORAGE_ROOT', 'EXTENSION_STORAGE_ROOT', 'MARKETPLACE_STORAGE_ROOT'] as const);
export type StorageRootName = (typeof STORAGE_ROOT_NAMES)[number];
export type StorageRoots = Readonly<Record<StorageRootName, string>>;

/** Paths are startup configuration. Never resolve a missing or relative value
 * against the process working directory or substitute another authority. */
export function validatedStorageRoot(name: StorageRootName | 'Artifact storage', raw: string | undefined): string {
  if (!raw || !raw.trim()) throw new Error(`${name} is required.`);
  if (raw !== raw.trim() || raw.includes('\0') || !path.isAbsolute(raw)) throw new Error(`${name} must be an absolute directory.`);
  const resolved = path.resolve(raw);
  if (resolved === path.parse(resolved).root) throw new Error(`${name} must not be a filesystem root.`);
  return resolved;
}

function contains(parent: string, child: string): boolean {
  const normalizedParent = process.platform === 'win32' ? parent.toLowerCase() : parent;
  const normalizedChild = process.platform === 'win32' ? child.toLowerCase() : child;
  const relative = path.relative(normalizedParent, normalizedChild);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

/** Pure validation cannot establish physical separation through symlinks or
 * junctions. Destructive retention must verify real paths before deletion. */
export function validateStorageRoots(environment: Readonly<NodeJS.ProcessEnv>): StorageRoots {
  const roots = Object.fromEntries(STORAGE_ROOT_NAMES.map((name) => [name, validatedStorageRoot(name, environment[name])])) as Record<StorageRootName, string>;
  for (let index = 0; index < STORAGE_ROOT_NAMES.length; index += 1) {
    const name = STORAGE_ROOT_NAMES[index]!;
    for (const other of STORAGE_ROOT_NAMES.slice(index + 1)) {
      if (contains(roots[name], roots[other]) || contains(roots[other], roots[name])) {
        throw new Error(`${name} and ${other} must use separate directories without nesting.`);
      }
    }
  }
  return Object.freeze(roots);
}

/** Resolve through the nearest existing ancestor so first startup can validate
 * empty configured roots without creating directories or following a dangling
 * junction as if it were a missing ordinary directory. */
export async function physicalStorageRoot(name: StorageRootName, raw: string | undefined): Promise<string> {
  let current = validatedStorageRoot(name, raw);
  const pending: string[] = [];
  while (true) {
    try {
      const actual = await realpath(current);
      if (!(await stat(actual)).isDirectory()) throw new Error(`${name} is unavailable.`);
      return validatedStorageRoot(name, path.join(actual, ...pending));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${name} is unavailable.`);
      try {
        const details = await lstat(current);
        if (details.isSymbolicLink()) throw new Error(`${name} contains an unavailable storage alias.`);
      } catch (detailsError) {
        if ((detailsError as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${name} is unavailable.`);
      }
      const parent = path.dirname(current);
      if (parent === current) throw new Error(`${name} is unavailable.`);
      pending.unshift(path.basename(current));
      current = parent;
    }
  }
}

export async function validatePhysicalStorageRoots(environment: Readonly<NodeJS.ProcessEnv>): Promise<StorageRoots> {
  const configured = validateStorageRoots(environment);
  const results = await Promise.allSettled(STORAGE_ROOT_NAMES.map(async (name) => [name, await physicalStorageRoot(name, configured[name])] as const));
  const entries: (readonly [StorageRootName, string])[] = [];
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
    entries.push(result.value);
  }
  return validateStorageRoots(Object.fromEntries(entries));
}
