import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { ZipFile } from 'yazl';
import { DECLARATIVE_THEME_SLOTS, validateDeclarativeThemeAssets } from '../src/declarative-theme.ts';
import { hasLanguageCatalog, MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES, MAX_LANGUAGE_CATALOG_CACHE_BYTES, parseLanguageManifest, parseThemeManifest } from '../src/manifest.ts';
import { GETTEXT_CATALOG_MAX_BYTES, validateGettextCatalogSet } from '../../i18n/src/index.ts';

const fixedTimestamp = new Date('1980-01-01T00:00:00.000Z');
const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);

export async function buildThemeReleaseArtifact({ packageRoot, outputPath }) {
  const root = path.resolve(packageRoot);
  const manifest = parseThemeManifest(JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8')));
  const entries = await collectFiles(root, ['manifest.json', 'style.css', 'theme.json'], ['templates', 'parts', 'patterns', 'styles']);
  validateThemeRelease(entries, manifest);
  return writeArtifact(root, outputPath ?? path.join(root, 'dist', `${manifest.key}-${manifest.version}.zip`), entries, manifest);
}

export async function buildLanguageReleaseArtifact({ packageRoot, outputPath }) {
  const root = path.resolve(packageRoot);
  const manifest = parseLanguageManifest(JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8')));
  if (!hasLanguageCatalog(manifest)) throw new Error('A Marketplace Language release requires a complete Gettext catalog.');
  let totalBytes = 0; let translationBytes = 0;
  for (const catalog of manifest.catalogs) for (const entry of [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry]) {
    const stat = await lstat(path.join(root, entry)).catch(() => undefined);
    if (!stat?.isFile() || stat.isSymbolicLink()) throw new Error(`Language catalog is missing or invalid: ${entry}`);
    const size = stat.size;
    if (size > GETTEXT_CATALOG_MAX_BYTES) throw new Error('The Language catalog exceeds its size limit.');
    totalBytes += size;
    if (entry === catalog.translationEntry) translationBytes += size;
    if (totalBytes > MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES || translationBytes > MAX_LANGUAGE_CATALOG_CACHE_BYTES) throw new Error('The Language catalogs exceed their aggregate size limit.');
  }
  const entries = await collectFiles(root, ['manifest.json', ...manifest.catalogs.flatMap((catalog) => [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry])], [], GETTEXT_CATALOG_MAX_BYTES, MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES);
  if (manifest.catalogs.reduce((sum, catalog) => sum + entries.get(catalog.translationEntry).byteLength, 0) > MAX_LANGUAGE_CATALOG_CACHE_BYTES) throw new Error('The Language catalogs exceed their aggregate size limit.');
  for (const catalog of manifest.catalogs) validateGettextCatalogSet({ manifest: { locale: manifest.locale, ...catalog }, pot: entries.get(catalog.templateEntry).toString('utf8'), po: entries.get(catalog.sourceEntry).toString('utf8'), mo: entries.get(catalog.translationEntry) });
  return writeArtifact(root, outputPath ?? path.join(root, 'dist', `${manifest.key}-${manifest.version}.zip`), entries, manifest);
}

async function writeArtifact(root, outputPath, entries, manifest) {
  const content = await deterministicZip(entries);
  await mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
  await writeFile(path.resolve(outputPath), content, { flag: 'w', mode: 0o640 });
  return Object.freeze({ outputPath: path.resolve(outputPath), bytes: content.byteLength, sha256: createHash('sha256').update(content).digest('hex'), manifest, entries: Object.freeze([...entries.keys()]) });
}

function validateThemeRelease(entries, manifest) {
  const templates = Object.create(null);
  for (const [name, content] of entries) {
    if (!name.startsWith(`${manifest.templatesDirectory}/`) || !name.endsWith('.html')) continue;
    templates[name.slice(manifest.templatesDirectory.length + 1, -5)] = content.toString('utf8');
  }
  if (manifest.dependencies.length === 0) {
    for (const name of REQUIRED_THEME_TEMPLATES) {
      if (!Object.hasOwn(templates, name)) throw new Error(`Root Theme is missing required template ${name}.html.`);
    }
  }
  validateDeclarativeThemeAssets({
    manifest,
    themeConfig: entries.get(manifest.themeConfigEntry).toString('utf8'),
    stylesheet: entries.get(manifest.styleEntry).toString('utf8'),
    templates,
    slots: DECLARATIVE_THEME_SLOTS,
  });
}

async function collectFiles(root, required, directories, maxBytes = Number.POSITIVE_INFINITY, maxTotalBytes = Number.POSITIVE_INFINITY) {
  const rootReal = await realpath(root);
  const names = new Set(required);
  for (const directory of directories) {
    const target = path.join(root, directory);
    if (!(await lstat(target).catch(() => undefined))?.isDirectory()) continue;
    for (const file of await walk(root, target)) names.add(file);
  }
  const entries = new Map();
  let totalBytes = 0;
  for (const name of [...names].sort((left, right) => left.localeCompare(right))) {
    const target = path.resolve(root, name);
    const targetReal = await realpath(target).catch(() => undefined);
    const relative = targetReal ? path.relative(rootReal, targetReal) : '';
    const stat = await lstat(target).catch(() => undefined);
    if (!targetReal || !stat?.isFile() || stat.isSymbolicLink() || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`Extension asset is missing, not a file, or escapes the package root: ${name}`);
    }
    if (stat.size > maxBytes) throw new Error(`Extension asset exceeds its size limit: ${name}`);
    totalBytes += stat.size;
    if (totalBytes > maxTotalBytes) throw new Error('Extension assets exceed their aggregate size limit.');
    entries.set(name.replaceAll(path.sep, '/'), await readFile(target));
  }
  return entries;
}

async function walk(root, directory) {
  const output = [];
  for (const name of (await readdir(directory)).sort((left, right) => left.localeCompare(right))) {
    const target = path.join(directory, name);
    const stat = await lstat(target);
    if (stat.isSymbolicLink()) throw new Error(`Theme asset symlink is not allowed: ${path.relative(root, target)}`);
    if (stat.isDirectory()) output.push(...await walk(root, target));
    else if (stat.isFile()) output.push(path.relative(root, target));
    else throw new Error(`Unsupported extension asset type: ${path.relative(root, target)}`);
  }
  return output;
}

function deterministicZip(entries) {
  return new Promise((resolve, reject) => {
    const zip = new ZipFile();
    const chunks = [];
    zip.outputStream.on('data', (chunk) => chunks.push(chunk));
    zip.outputStream.on('error', reject);
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
    for (const [name, content] of entries) zip.addBuffer(content, name, { mtime: fixedTimestamp, mode: 0o100644, compress: true });
    zip.end();
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const values = new Map();
  for (let index = 2; index < process.argv.length; index += 1) {
    const key = process.argv[index];
    const value = process.argv[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) throw new Error('Expected --family, --root, or --output followed by a value.');
    values.set(key.slice(2), value); index += 1;
  }
  const family = values.get('family');
  if (family !== 'theme' && family !== 'language') throw new Error('--family must be theme or language.');
  const builder = family === 'theme' ? buildThemeReleaseArtifact : buildLanguageReleaseArtifact;
  const artifact = await builder({ packageRoot: values.get('root') ?? '.', outputPath: values.get('output') });
  process.stdout.write(`${JSON.stringify({ ...artifact, manifest: undefined })}\n`);
}
