import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { parseLanguageManifest, parsePluginManifest, parseThemeManifest } from '../src/manifest.ts';

const FAMILIES = Object.freeze({ plugin: 'plugins', theme: 'themes', language: 'languages' });
const MAX_ENTRIES = 256;
const MAX_MANIFEST_BYTES = 1024 * 1024;

function workspaceRoot(repositoryRoot) {
  return path.resolve(repositoryRoot ?? path.join(import.meta.dirname, '../../../'));
}

/** Discover installed workspace extensions using the canonical manifest parsers. */
export async function discoverWorkspaceExtensions(repositoryRoot) {
  const root = workspaceRoot(repositoryRoot);
  const result = [];
  for (const [family, directory] of Object.entries(FAMILIES)) {
    const parent = path.join(root, directory);
    const parentStat = await lstat(parent).catch(() => undefined);
    if (!parentStat?.isDirectory() || parentStat.isSymbolicLink()) throw new Error(`Workspace extension directory is missing or invalid: ${directory}`);
    const entries = (await readdir(parent, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    if (entries.length > MAX_ENTRIES) throw new Error(`Workspace ${family} directory exceeds its entry limit.`);
    const seen = new Set();
    for (const entry of entries) {
      if (entry.isSymbolicLink()) throw new Error(`Workspace ${family} package must not be a symbolic link: ${entry.name}`);
      if (!entry.isDirectory()) continue;
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(entry.name)) throw new Error(`Workspace ${family} package name is invalid: ${entry.name}`);
      const packageRoot = path.join(parent, entry.name);
      const packageReal = await realpath(packageRoot).catch(() => undefined);
      if (!packageReal || !packageReal.startsWith(`${path.resolve(parent)}${path.sep}`)) throw new Error(`Workspace ${family} path escapes repository: ${entry.name}`);
      const manifestPath = path.join(packageRoot, 'manifest.json');
      const manifestStat = await lstat(manifestPath).catch(() => undefined);
      if (!manifestStat?.isFile() || manifestStat.isSymbolicLink() || manifestStat.size > MAX_MANIFEST_BYTES) throw new Error(`Workspace ${family} manifest is missing or invalid: ${entry.name}`);
      let source;
      try { source = JSON.parse(await readFile(manifestPath, 'utf8')); } catch { throw new Error(`Workspace ${family} manifest is malformed: ${entry.name}`); }
      let manifest;
      try { manifest = family === 'plugin' ? parsePluginManifest(source) : family === 'theme' ? parseThemeManifest(source) : parseLanguageManifest(source); } catch { throw new Error(`Workspace ${family} manifest is invalid: ${entry.name}`); }
      if (seen.has(manifest.key)) throw new Error(`Duplicate ${family} manifest key: ${manifest.key}`);
      seen.add(manifest.key);
      result.push(Object.freeze({ family, key: manifest.key, root: packageReal, packageRoot: packageReal, manifest }));
    }
  }
  return Object.freeze(result);
}

export async function resolveWorkspaceExtension(family, key, repositoryRoot) {
  if (!Object.hasOwn(FAMILIES, family) || typeof key !== 'string' || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(key)) throw new Error('Invalid workspace extension identity.');
  const found = (await discoverWorkspaceExtensions(repositoryRoot)).find((extension) => extension.family === family && extension.key === key);
  if (!found) throw new Error(`Workspace ${family} is not installed: ${key}`);
  return found.root;
}

export { FAMILIES as WORKSPACE_EXTENSION_FAMILIES };
