import { lstat, readFile, realpath } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseLanguageManifest } from '../src/manifest.ts';
import { GETTEXT_CATALOG_MAX_BYTES, parseGettextPO } from '../../i18n/src/index.ts';

const CATALOG_GENERATION_TIMEOUT_MS = 30_000;

/** Catalog filenames and domains come only from the signed Language manifest. */
export async function generateLanguageCatalogs({ packageRoot, check = false }) {
  const root = await realpath(path.resolve(packageRoot));
  const manifest = parseLanguageManifest(JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8')));
  for (const catalog of manifest.catalogs) {
    for (const entry of [catalog.sourceEntry, catalog.templateEntry, catalog.translationEntry]) {
      const stat = await lstat(path.join(root, entry)).catch((error) => { if (error.code === 'ENOENT') return undefined; throw error; });
      if (stat && (!stat.isFile() || stat.isSymbolicLink() || stat.size > GETTEXT_CATALOG_MAX_BYTES)) throw new Error('The Language catalog file is invalid.');
    }
    const source = await realpath(path.join(root, catalog.sourceEntry));
    if (path.dirname(source) !== root) throw new Error('The Language source catalog escapes its package.');
    const metadata = parseGettextPO(await readFile(source, 'utf8')).headers;
    const project = metadata.get('project-id-version') ?? `${manifest.name} ${manifest.version}`;
    const args = [fileURLToPath(new URL('../../i18n/scripts/generate-gettext.mjs', import.meta.url)), '--po', source, '--pot', path.join(root, catalog.templateEntry), '--mo', path.join(root, catalog.translationEntry), '--locale', manifest.locale, '--project', project];
    if (check) args.push('--check');
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, { stdio: 'inherit', windowsHide: true, timeout: CATALOG_GENERATION_TIMEOUT_MS });
      child.once('error', reject);
      child.once('exit', (code) => code === 0 ? resolve() : reject(new Error('The Language catalog generation failed.')));
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const values = new Map();
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (!['--root', '--check'].includes(key) || values.has(key)) throw new Error('Expected one --root and optional --check.');
    if (key === '--check') values.set(key, true);
    else {
      const root = args[++index];
      if (!root || root.startsWith('--')) throw new Error('--root requires a package path.');
      values.set(key, root);
    }
  }
  if (!values.has('--root')) throw new Error('--root is required.');
  await generateLanguageCatalogs({ packageRoot: values.get('--root'), check: values.has('--check') });
}
