import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { buildLanguageReleaseArtifact, buildThemeReleaseArtifact } from '../core/extensions/scripts/build-extension-marketplace.mjs';
import { buildPluginReleaseArtifact } from '../core/extensions/scripts/build-plugin-marketplace.mjs';
import { SUPPORTED_THEME_SLOT_API_VERSION, validExtensionKey, validExtensionVersion } from '@platform/extensions';
import { inspectLanguageArchive, inspectPluginArchive, inspectThemeArchive } from '@platform/marketplace-client';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function runExtensionTool(arguments_) {
  const [command, ...rest] = arguments_;
  if (command === '--help' || command === '-h' || command === 'help') {
    return Object.freeze({ usage: 'extension <create|check|pack|inspect> --family <plugin|theme|language> [options]' });
  }
  const options = parseOptions(rest);
  const family = requireFamily(options.get('family'));
  if (command === 'create') return createExtension(family, options);
  if (command === 'check') return checkExtension(family, options);
  if (command === 'pack') return packExtension(family, options);
  if (command === 'inspect') return inspectExtension(family, options);
  throw new Error('Usage: extension <create|check|pack|inspect> --family <plugin|theme|language> [options].');
}

async function createExtension(family, options) {
  const key = required(options, 'key');
  const name = required(options, 'name');
  const author = required(options, 'author');
  const version = options.get('version') ?? '1.0.0';
  if (!validExtensionKey(key) || !validExtensionVersion(version) || !safeLabel(name) || !safeLabel(author)) throw new Error('Extension identity is invalid.');
  const root = path.resolve(required(options, 'root'));
  await mkdir(root);
  const identity = { key, name, summary: options.get('summary') ?? `${name} extension.`, author, version, hostApi: 1, allowedScopes: ['site'], dependencies: [] };
  if (family === 'plugin') await scaffoldPlugin(root, identity, options);
  else if (family === 'theme') await scaffoldTheme(root, identity);
  else await scaffoldLanguage(root, identity, options);
  return Object.freeze({ command: 'create', family, root, key, version });
}

function checkExtension(family, options) {
  const root = path.resolve(options.get('root') ?? '.');
  const script = path.join(repositoryRoot, 'core/extensions/scripts/check-manifest.mjs');
  const arguments_ = [script, '--family', family, '--manifest', path.join(root, 'manifest.json')];
  if (family === 'plugin') arguments_.push('--entry', options.get('entry') ?? 'src/registration.ts');
  execFileSync(process.execPath, arguments_, { cwd: repositoryRoot, stdio: 'inherit' });
  return Object.freeze({ command: 'check', family, root });
}

async function packExtension(family, options) {
  const root = path.resolve(options.get('root') ?? '.');
  if (family === 'plugin') return buildPluginReleaseArtifact({ packageRoot: root, entryPoint: options.get('entry') ?? 'src/registration.ts' });
  if (family === 'theme') return buildThemeReleaseArtifact({ packageRoot: root });
  return buildLanguageReleaseArtifact({ packageRoot: root });
}

async function inspectExtension(family, options) {
  const archive = path.resolve(required(options, 'archive'));
  const content = await readFile(archive);
  const inspect = family === 'plugin' ? inspectPluginArchive : family === 'theme' ? inspectThemeArchive : inspectLanguageArchive;
  const manifest = await inspect(content);
  return Object.freeze({
    command: 'inspect',
    family,
    archive,
    bytes: content.byteLength,
    sha256: createHash('sha256').update(content).digest('hex'),
    manifest,
  });
}

async function scaffoldPlugin(root, identity, options) {
  if (options.get('license') !== 'MIT') throw new Error('Plugin scaffolding currently requires the explicit option --license MIT.');
  await mkdir(path.join(root, 'src'));
  await Promise.all([
    writeJSON(path.join(root, 'manifest.json'), { ...identity, serverEntry: 'server.mjs', translation: { textDomain: identity.key, sourceRoots: ['src'] } }),
    writeJSON(path.join(root, 'package.json'), {
      name: `@platform/plugin-${identity.key}`, version: identity.version, private: true, type: 'module',
      scripts: {
        'check:manifest': 'node ../../core/extensions/scripts/check-manifest.mjs --family plugin --manifest manifest.json --entry src/registration.ts',
        'build:marketplace': 'node ../../core/extensions/scripts/build-plugin-marketplace.mjs --root . --entry src/registration.ts',
        'check:release': 'pnpm check:manifest && pnpm build:marketplace',
        test: 'pnpm check:manifest',
      },
      devDependencies: { esbuild: '0.28.2' },
    }),
    writeFile(path.join(root, 'LICENSE'), mitLicense(identity.author), { flag: 'wx' }),
    writeFile(path.join(root, 'src/registration.ts'), `export const registration = Object.freeze({\n  registerContracts(scope: { register(value: { id: string; version: number; handle(input: unknown): Promise<unknown> }): void }) {\n    scope.register({ id: '${identity.key}.health', version: 1, async handle() { return { ok: true }; } });\n  },\n});\n`, { flag: 'wx' }),
  ]);
}

async function scaffoldTheme(root, identity) {
  const templatesRoot = path.join(root, 'templates');
  await mkdir(templatesRoot);
  const templates = ['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'];
  await Promise.all([
    writeJSON(path.join(root, 'manifest.json'), { ...identity, slotApiVersion: SUPPORTED_THEME_SLOT_API_VERSION, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates', translation: { textDomain: identity.key, sourceRoots: ['templates'] } }),
    writeJSON(path.join(root, 'package.json'), {
      name: `@platform/theme-${identity.key}`, version: identity.version, private: true, type: 'module',
      scripts: {
        'check:theme-assets': 'node ../../core/extensions/scripts/check-manifest.mjs --family theme --manifest manifest.json',
        'build:marketplace': 'node ../../core/extensions/scripts/build-extension-marketplace.mjs --family theme --root .',
        'check:release': 'pnpm check:theme-assets && pnpm build:marketplace',
        test: 'pnpm check:theme-assets',
      },
    }),
    writeJSON(path.join(root, 'theme.json'), { version: 3 }),
    writeFile(path.join(root, 'style.css'), ':root { --site-primary: #1f2937; --site-surface: #ffffff; }\n', { flag: 'wx' }),
    ...templates.map((template) => writeFile(path.join(templatesRoot, `${template}.html`), `<main data-theme-template="${template}">@slot('content')</main>\n`, { flag: 'wx' })),
  ]);
}

async function scaffoldLanguage(root, identity, options) {
  const locale = required(options, 'locale');
  const flagEmoji = required(options, 'flag');
  const pathSegment = options.get('path-segment') ?? locale.toLowerCase();
  const sourceOnly = options.get('source-only') === 'true';
  const textDomain = options.get('text-domain') ?? identity.key;
  const manifest = sourceOnly
    ? { ...identity, allowedScopes: ['platform', 'network', 'site'], locale, flagEmoji, pathSegment }
    : {
        ...identity,
        allowedScopes: ['platform', 'network', 'site'],
        locale,
        flagEmoji,
        pathSegment,
        textDomain,
        templateEntry: `${textDomain}.pot`,
        sourceEntry: `${textDomain}-${locale}.po`,
        translationEntry: `${textDomain}-${locale}.mo`,
      };
  const scripts = sourceOnly
    ? {
        'check:manifest': 'node ../../core/extensions/scripts/check-manifest.mjs --family language --manifest manifest.json',
        'check:release': 'pnpm check:manifest',
        test: 'pnpm check:manifest',
      }
    : {
        'generate:gettext': `node ../../core/i18n/scripts/generate-gettext.mjs --po ${textDomain}-${locale}.po --pot ${textDomain}.pot --mo ${textDomain}-${locale}.mo --locale ${locale}`,
        'check:gettext': `node ../../core/i18n/scripts/generate-gettext.mjs --po ${textDomain}-${locale}.po --pot ${textDomain}.pot --mo ${textDomain}-${locale}.mo --locale ${locale} --check`,
        'check:manifest': 'node ../../core/extensions/scripts/check-manifest.mjs --family language --manifest manifest.json',
        'build:marketplace': 'node ../../core/extensions/scripts/build-extension-marketplace.mjs --family language --root .',
        'check:release': 'pnpm check:gettext && pnpm check:manifest && pnpm build:marketplace',
        test: 'pnpm check:gettext && pnpm check:manifest',
      };
  await Promise.all([
    writeJSON(path.join(root, 'manifest.json'), manifest),
    writeJSON(path.join(root, 'package.json'), {
      name: `@platform/language-${identity.key}`, version: identity.version, private: true, type: 'module', exports: { '.': './manifest.json' },
      scripts,
    }),
    ...(sourceOnly ? [] : [writeFile(path.join(root, `${textDomain}-${locale}.po`), poSource(locale, identity), { flag: 'wx' })]),
  ]);
  if (!sourceOnly) {
    execFileSync(process.execPath, [
      path.join(repositoryRoot, 'core/i18n/scripts/generate-gettext.mjs'),
      '--po', path.join(root, `${textDomain}-${locale}.po`),
      '--pot', path.join(root, `${textDomain}.pot`),
      '--mo', path.join(root, `${textDomain}-${locale}.mo`),
      '--locale', locale,
      '--project', `${identity.name} ${identity.version}`,
    ], { cwd: repositoryRoot, stdio: 'inherit' });
  }
}

function parseOptions(arguments_) {
  const values = new Map();
  for (let index = 0; index < arguments_.length; index += 1) {
    const key = arguments_[index];
    const value = arguments_[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--') || values.has(key.slice(2))) throw new Error('Every option must be a unique --name value pair.');
    values.set(key.slice(2), value);
    index += 1;
  }
  return values;
}
function requireFamily(value) { if (!['plugin', 'theme', 'language'].includes(value ?? '')) throw new Error('--family must be plugin, theme, or language.'); return value; }
function required(options, name) { const value = options.get(name); if (!value) throw new Error(`--${name} is required.`); return value; }
function safeLabel(value) { return typeof value === 'string' && value.trim() === value && value.length >= 1 && value.length <= 160 && !/[\u0000-\u001F\u007F]/u.test(value); }
function writeJSON(filename, value) { return writeFile(filename, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' }); }
function mitLicense(author) { return `MIT License\n\nCopyright (c) ${new Date().getUTCFullYear()} ${author}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n`; }
function poSource(locale, identity) { return `msgid ""\nmsgstr ""\n"Project-Id-Version: ${identity.name} ${identity.version}\\n"\n"Language: ${locale}\\n"\n"MIME-Version: 1.0\\n"\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Content-Transfer-Encoding: 8bit\\n"\n"Plural-Forms: nplurals=2; plural=(n != 1);\\n"\n`; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runExtensionTool(process.argv.slice(2));
  process.stdout.write('usage' in result ? `${result.usage}\n` : `${JSON.stringify(result)}\n`);
}
