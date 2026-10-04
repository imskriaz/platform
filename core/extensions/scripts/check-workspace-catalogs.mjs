import { access, readFile, realpath } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseLanguageManifest } from '../src/manifest.ts';
import { discoverWorkspaceExtensions } from './workspace-extensions.mjs';

const TIMEOUT_MS = 30_000;
const coverageChecker = fileURLToPath(new URL('../../i18n/scripts/check-catalog-coverage.mjs', import.meta.url));

export async function checkWorkspaceCatalogs({ languageRoot = '.', repositoryRoot } = {}) {
  const packageRoot = await realpath(path.resolve(languageRoot));
  const manifest = parseLanguageManifest(JSON.parse(await readFile(path.join(packageRoot, 'manifest.json'), 'utf8')));
  const repository = repositoryRoot ?? await findRepositoryRoot(packageRoot);
  const workspace = await discoverWorkspaceExtensions(repository);
  const themes = workspace.filter((extension) => extension.family === 'theme');
  const plugins = workspace.filter((extension) => extension.family === 'plugin');
  const sharedRoots = [
    path.join(repository, 'web', 'src'),
    path.join(repository, 'core', 'ui', 'src'),
    path.join(repository, 'core', 'plugin-ui-sdk', 'src'),
    ...themes.flatMap(({ root, manifest: theme }) => roots(root, theme.translation?.sourceRoots ?? ['src'])),
  ];
  for (const catalog of manifest.catalogs) {
    const owner = plugins.find(({ manifest: plugin }) => plugin.translation?.textDomain === catalog.textDomain);
    const rootsToCheck = catalog.textDomain === 'platform' ? sharedRoots : owner ? roots(owner.root, owner.manifest.translation?.sourceRoots) : [];
    if (!rootsToCheck.length) throw new Error(`No workspace source owner found for catalog domain: ${catalog.textDomain}`);
    const args = [coverageChecker, '--catalog', path.join(packageRoot, catalog.templateEntry), ...rootsToCheck.flatMap((root) => ['--root', root])];
    if (owner) args.push('--manifest', path.join(owner.root, 'manifest.json'));
    await run(args);
  }
}

function roots(root, declared = []) {
  if (!declared?.length) return [];
  return declared.map((entry) => {
    const resolved = path.resolve(root, entry);
    if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new Error('Workspace translation source escapes its package.');
    return resolved;
  });
}
async function findRepositoryRoot(start) {
  let current = path.resolve(start);
  while (true) {
    try { await access(path.join(current, 'pnpm-workspace.yaml')); return current; } catch {}
    const parent = path.dirname(current);
    if (parent === current) throw new Error('Workspace repository root could not be found.');
    current = parent;
  }
}
async function run(args) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', windowsHide: true, timeout: TIMEOUT_MS });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error('Workspace catalog coverage failed.')));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2); const values = new Map();
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (!['--root', '--workspace'].includes(key) || values.has(key)) throw new Error('Expected one --root and optional --workspace.');
    const value = args[++i]; if (!value || value.startsWith('--')) throw new Error(`${key} requires a path.`); values.set(key, value);
  }
  await checkWorkspaceCatalogs({ languageRoot: values.get('--root') ?? '.', repositoryRoot: values.get('--workspace') });
}
