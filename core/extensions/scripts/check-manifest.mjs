import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { DECLARATIVE_THEME_SLOTS, validateDeclarativeThemeAssets } from '../src/declarative-theme.ts';
import { hasLanguageCatalog, MAX_LANGUAGE_CATALOG_CACHE_BYTES, parseLanguageManifest, parsePluginManifest, parseThemeManifest } from '../src/manifest.ts';
import { GETTEXT_CATALOG_MAX_BYTES, validateGettextCatalogSet } from '../../i18n/src/index.ts';

const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);
const THEME_TEMPLATE_FILE = /^([a-z][a-z0-9.-]{0,63})\.html$/u;

const values = parseArguments(process.argv.slice(2));
const family = values.get('family');
if (!['plugin', 'theme', 'language'].includes(family ?? '')) throw new Error('--family must be plugin, theme, or language.');
const manifestPath = path.resolve(values.get('manifest') ?? 'manifest.json');
const root = path.dirname(manifestPath);
const input = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const parsed = family === 'plugin' ? parsePluginManifest(input) : family === 'theme' ? parseThemeManifest(input) : parseLanguageManifest(input);

await validatePackageVersion(parsed.version);
if ('translation' in parsed && parsed.translation) await validateTranslationRoots(parsed.translation.sourceRoots);
if (family === 'plugin') await validatePluginPackage(values.get('entry') ?? 'src/registration.ts');
if (family === 'theme') await validateThemePackage(parsed);
if (family === 'language') await validateLanguagePackage(parsed);
process.stdout.write(`${family} ${parsed.key}@${parsed.version} is valid.\n`);

async function validatePackageVersion(version) {
  const packageJSON = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  if (packageJSON.version !== version) throw new Error(`package.json version ${JSON.stringify(packageJSON.version)} does not match manifest version ${JSON.stringify(version)}.`);
}

async function validateTranslationRoots(sourceRoots) {
  for (const sourceRoot of sourceRoots) {
    const target = path.resolve(root, sourceRoot);
    const rootReal = await fs.realpath(root);
    const targetReal = await fs.realpath(target).catch(() => undefined);
    const relativeToRoot = targetReal ? path.relative(rootReal, targetReal) : '';
    const stat = await fs.lstat(target).catch(() => undefined);
    if (!targetReal || !stat?.isDirectory() || stat.isSymbolicLink()
      || relativeToRoot === '..' || relativeToRoot.startsWith(`..${path.sep}`) || path.isAbsolute(relativeToRoot)) {
      throw new Error(`Translation source root is missing or escapes the extension root: ${sourceRoot}`);
    }
  }
}

async function validatePluginPackage(entry) {
  await requireFile(entry);
  await requireFile('LICENSE');
}

async function validateThemePackage(theme) {
  await requireFile(theme.styleEntry);
  await requireFile(theme.themeConfigEntry);
  const templatesPath = path.join(root, theme.templatesDirectory);
  const entries = await fs.readdir(templatesPath, { withFileTypes: true }).catch(() => []);
  const templates = Object.create(null);
  for (const entry of entries) {
    const match = entry.isFile() ? THEME_TEMPLATE_FILE.exec(entry.name) : undefined;
    if (!match) throw new Error(`Theme template entry is invalid: ${entry.name}`);
    templates[match[1]] = await fs.readFile(path.join(templatesPath, entry.name), 'utf8');
  }
  if (theme.dependencies.length === 0) {
    for (const name of REQUIRED_THEME_TEMPLATES) {
      if (!Object.hasOwn(templates, name)) throw new Error(`Root Theme is missing required template ${name}.html.`);
    }
  }
  validateDeclarativeThemeAssets({
    manifest: theme,
    themeConfig: await fs.readFile(path.join(root, theme.themeConfigEntry), 'utf8'),
    stylesheet: await fs.readFile(path.join(root, theme.styleEntry), 'utf8'),
    templates,
    slots: DECLARATIVE_THEME_SLOTS,
  });
}

async function validateLanguagePackage(language) {
  if (!hasLanguageCatalog(language)) return;
  let bytes = 0;
  for (const catalog of language.catalogs) {
    for (const entry of [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry]) {
      await requireFile(entry);
      if ((await fs.stat(path.join(root, entry))).size > GETTEXT_CATALOG_MAX_BYTES) throw new Error('The Language catalog exceeds its size limit.');
    }
    bytes += (await fs.stat(path.join(root, catalog.translationEntry))).size;
    if (bytes > MAX_LANGUAGE_CATALOG_CACHE_BYTES) throw new Error('The Language catalogs exceed their aggregate size limit.');
    validateGettextCatalogSet({ manifest: { locale: language.locale, ...catalog }, pot: await fs.readFile(path.join(root, catalog.templateEntry), 'utf8'), po: await fs.readFile(path.join(root, catalog.sourceEntry), 'utf8'), mo: await fs.readFile(path.join(root, catalog.translationEntry)) });
  }
}
async function requireFile(relative) {
  // Resolve both the manifest root and asset through the filesystem so a
  // symlink cannot make a seemingly-confined required asset escape the
  // extension directory. Marketplace validation applies the same boundary.
  const rootReal = await fs.realpath(root).catch(() => undefined);
  const target = path.resolve(root, relative);
  const targetReal = await fs.realpath(target).catch(() => undefined);
  const relativeToRoot = rootReal && targetReal ? path.relative(rootReal, targetReal) : '';
  const outside = !rootReal || !targetReal || relativeToRoot === '..' || relativeToRoot.startsWith(`..${path.sep}`) || path.isAbsolute(relativeToRoot);
  const stat = await fs.lstat(target).catch(() => undefined);
  if (outside || !stat?.isFile() || stat.isSymbolicLink()) {
    throw new Error(`Required ${family} asset is missing or escapes the extension root: ${relative}`);
  }
}

function parseArguments(arguments_) {
  const output = new Map();
  for (let index = 0; index < arguments_.length; index += 1) {
    const key = arguments_[index];
    const value = arguments_[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) throw new Error('Expected --family, --manifest, or --entry followed by a value.');
    const name = key.slice(2);
    if (!['family', 'manifest', 'entry'].includes(name) || output.has(name)) throw new Error(`Unknown or duplicate option ${key}.`);
    output.set(name, value);
    index += 1;
  }
  return output;
}
