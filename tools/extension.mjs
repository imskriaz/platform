import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstat, open } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildLanguageReleaseArtifact, buildThemeReleaseArtifact } from '../core/extensions/scripts/build-extension-marketplace.mjs';
import { buildPluginReleaseArtifact } from '../core/extensions/scripts/build-plugin-marketplace.mjs';
import { SUPPORTED_THEME_SLOT_API_VERSION, validExtensionKey, validExtensionVersion, parsePluginManifest, parseThemeManifest, parseLanguageManifest } from '@platform/extensions';
import { inspectLanguageArchive, inspectPluginArchive, inspectThemeArchive, MAX_MARKETPLACE_ARTIFACT_BYTES } from '@platform/marketplace-client';
import { createScaffold, scaffoldPlan, scaffoldStatus, recoverScaffold } from './scaffold-target.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const help = `extension <create|check|test|pack|inspect|status|recover> [options]
create --family <plugin|theme|language> --root <new directory> --key <kebab key>
       --name <public name> --author <publisher> [--version <semver>] [--summary <text>]
       Plugin: --license MIT; Language: --locale <bn|en-US> --flag <country emoji>
       Language options: --path-segment <segment> --text-domain <domain> --source-only <true|false>
       --dry-run true prints the complete output plan without creating files.
check|test|pack --family <family> --root <directory> [--entry <Plugin source>]
inspect --family <family> --archive <zip file> (bounded canonical Marketplace inspection)
status --root <directory>; recover --root <directory> --token <status token>
Generated packages: node .platform-tool.mjs <check|test|pack|generate:gettext|check:gettext>.
Scripts resolve this checkout; PLATFORM_REPOSITORY_ROOT overrides it after moving the checkout.
The Plugin example exposes an internal contract, not a browser screen or HTTP endpoint.
Recovery refuses live creators, changed files, unrelated entries and symbolic links.`;

export async function runExtensionTool(arguments_) {
  const [command, ...rest] = arguments_;
  if (command === '--help' || command === '-h' || command === 'help') {
    return Object.freeze({ usage: help });
  }
  const options = parseOptions(rest);
  validateOptions(command, options);
  if (command === 'status') {
    const state = await scaffoldStatus(required(options, 'root'));
    return { root: state.root, partial: state.partial, ...(state.partial ? { active: state.active, token: state.token } : {}) };
  }
  if (command === 'recover') return recoverScaffold(required(options, 'root'), required(options, 'token'));
  const family = requireFamily(options.get('family'));
  if (command === 'create') return createExtension(family, options);
  if (command === 'check') return checkExtension(family, options);
  if (command === 'test') {
    const root = path.resolve(required(options, 'root'));
    checkExtension(family, options);
    execFileSync(process.execPath, ['--test', 'example.test.mts'], { cwd: root, stdio: 'inherit', timeout: 30_000 });
    return Object.freeze({ command: 'test', family, root });
  }
  if (command === 'pack') return packExtension(family, options);
  if (command === 'inspect') return inspectExtension(family, options);
  throw new Error(help);
}

async function createExtension(family, options) {
  const key = required(options, 'key');
  const name = required(options, 'name');
  const author = required(options, 'author');
  const version = options.get('version') ?? '1.0.0';
  if (!validExtensionKey(key) || !validExtensionVersion(version) || !safeLabel(name) || !safeLabel(author)) throw new Error('Extension identity is invalid.');
  const root = path.resolve(required(options, 'root'));
  const identity = { key, name, summary: options.get('summary') ?? `${name} extension.`, author, version, hostApi: 1, allowedScopes: ['site'], dependencies: [] };
  if (family === 'plugin' && options.get('license') !== 'MIT') throw new Error('Plugin scaffolding currently requires the explicit option --license MIT.');
  const files = family === 'plugin' ? scaffoldPlugin(identity) : family === 'theme' ? scaffoldTheme(identity) : scaffoldLanguage(identity, options);
  files.set('.platform-tool.mjs', packageRunner(family));
  files.set('README.md', `${name}\n\nRun node .platform-tool.mjs test${family === 'language' && options.get('source-only') === 'true' ? '. Source-only Languages cannot be packaged until complete catalogs are declared and generated' : ', then node .platform-tool.mjs pack'}.\nSet PLATFORM_REPOSITORY_ROOT to a moved Platform checkout. Commands run offline using its installed tooling.\n${family === 'plugin' ? 'The example is an internal, cancellation-aware Plugin contract; it creates no HTTP endpoint or browser screen.\n' : ''}`);
  const plan = scaffoldPlan(files);
  if (options.get('dry-run') === 'true') return Object.freeze({ command: 'create', family, root, key, version, dryRun: true, files: plan.map(({ name, content }) => ({ name, bytes: content.byteLength })) });
  await createScaffold(root, files);
  return Object.freeze({ command: 'create', family, root, key, version });
}

function checkExtension(family, options) {
  const root = path.resolve(options.get('root') ?? '.');
  const script = path.join(repositoryRoot, 'core/extensions/scripts/check-manifest.mjs');
  const arguments_ = [script, '--family', family, '--manifest', path.join(root, 'manifest.json')];
  if (family === 'plugin') arguments_.push('--entry', options.get('entry') ?? 'src/registration.ts');
  execFileSync(process.execPath, arguments_, { cwd: repositoryRoot, stdio: 'inherit', timeout: 30_000 });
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
  const stat = await lstat(archive);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 4 || stat.size > MAX_MARKETPLACE_ARTIFACT_BYTES) throw new Error('Archive must be a regular file within the Marketplace byte limit.');
  const handle = await open(archive, 'r');
  let content;
  try {
    const current = await handle.stat();
    if (current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size) throw new Error('Archive changed during inspection.');
    content = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < content.length) {
      const { bytesRead } = await handle.read(content, offset, content.length - offset, offset);
      if (!bytesRead) throw new Error('Archive was truncated during inspection.');
      offset += bytesRead;
    }
    const after = await handle.stat();
    if (after.size !== stat.size || after.mtimeMs !== current.mtimeMs) throw new Error('Archive changed during inspection.');
  } finally { await handle.close(); }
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

function scaffoldPlugin(identity) {
  const manifest = parsePluginManifest({ ...identity, serverEntry: 'server.mjs', translation: { textDomain: identity.key, sourceRoots: ['src'] } });
  const registration = `export const registration = Object.freeze({
  registerContracts(scope: { register(value: { id: string; version: number; handle(input: unknown, context: { signal: AbortSignal }): Promise<unknown> }): void }) {
    scope.register({ id: '${identity.key}.health', version: 1, async handle(_input, context) {
      context.signal.throwIfAborted();
      return { ok: true };
    } });
  },
});
`;
  const test = `import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { registration } from './src/registration.ts';
import { platformModule } from './.platform-tool.mjs';
const { PluginContractRegistry } = await platformModule('api/src/core/plugins/contracts.ts');
test('published contract executes and observes cancellation', async () => {
  const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
  const registry = new PluginContractRegistry([manifest], [{ owner: manifest.key, register: registration.registerContracts }]);
  assert.equal(registry.definitions().length, 1);
  assert.deepEqual(await registry.invoke(manifest.key, '${identity.key}.health', 1, {}), { ok: true });
  await assert.rejects(registry.invoke(manifest.key, '${identity.key}.health', 1, {}, { signal: AbortSignal.abort() }), { name: 'AbortError' });
  await assert.rejects(registry.invoke('foreign-consumer', '${identity.key}.health', 1, {}), /dependency/u);
});
`;
  return new Map([['manifest.json', json(manifest)], ['package.json', packageJSON(identity, 'plugin')], ['LICENSE', mitLicense(identity.author)], ['src/registration.ts', registration], ['example.test.mts', test]]);
}

function scaffoldTheme(identity) {
  const manifest = parseThemeManifest({ ...identity, slotApiVersion: SUPPORTED_THEME_SLOT_API_VERSION, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates', translation: { textDomain: identity.key, sourceRoots: ['templates'] } });
  const files = new Map([['manifest.json', json(manifest)], ['package.json', packageJSON(identity, 'theme')], ['theme.json', json({ version: 3 })], ['style.css', ':root { --site-primary: #1f2937; --site-surface: #ffffff; }\n'], ['example.test.mts', `import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { platformModule } from './.platform-tool.mjs';
const { compileTemplateSource } = await platformModule('core/extensions/src/theme-template-parser.ts');
test('the index template uses the public content slot', async () => {
  const source = await readFile(new URL('./templates/index.html', import.meta.url), 'utf8');
  assert.doesNotThrow(() => compileTemplateSource(source));
  assert.match(source, /@slot\\('content'\\)/u);
});
`]]);
  for (const template of ['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found']) {
    files.set(`templates/${template}.html`, `<main data-theme-template="${template}">@slot('content')</main>\n`);
  }
  return files;
}

function scaffoldLanguage(identity, options) {
  const locale = required(options, 'locale');
  const flagEmoji = required(options, 'flag');
  const pathSegment = options.get('path-segment') ?? locale.toLowerCase();
  const sourceOnly = options.get('source-only') === 'true';
  if (sourceOnly && options.has('text-domain')) throw new Error('--text-domain requires a complete Language catalog.');
  const textDomain = options.get('text-domain') ?? identity.key;
  if (`${identity.name} ${identity.version}`.length > 160) throw new Error('The Language project label exceeds the gettext bound.');
  const manifest = parseLanguageManifest(sourceOnly
    ? { ...identity, allowedScopes: ['platform', 'network', 'site'], locale, flagEmoji, pathSegment, catalogs: [] }
    : {
        ...identity,
        allowedScopes: ['platform', 'network', 'site'],
        locale,
        flagEmoji,
        pathSegment,
        catalogs: [{ textDomain, templateEntry: `${textDomain}.pot`, sourceEntry: `${textDomain}-${locale}.po`, translationEntry: `${textDomain}-${locale}.mo` }],
      });
  const files = new Map([['manifest.json', json(manifest)], ['package.json', packageJSON(identity, 'language', !sourceOnly)], ['example.test.mts', `import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { platformModule } from './.platform-tool.mjs';
const { parseLanguageManifest } = await platformModule('core/extensions/src/manifest.ts');
test('the language identity uses the published manifest contract', async () => {
  const manifest = parseLanguageManifest(JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8')));
  assert.equal(manifest.locale, '${locale}');
  assert.equal(manifest.catalogs.length, ${sourceOnly ? 0 : 1});
});
`]]);
  if (!sourceOnly) {
    // The empty one-entry MO is the bootstrap catalog, regenerated by the owning gettext tool after authoring.
    const metadata = `Project-Id-Version: ${identity.name} ${identity.version}\nLanguage: ${locale}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: nplurals=2; plural=(n != 1);\n`;
    const translation = Buffer.from(metadata);
    const mo = Buffer.alloc(46 + translation.length);
    mo.writeUInt32LE(0x950412de, 0); mo.writeUInt32LE(1, 8); mo.writeUInt32LE(28, 12); mo.writeUInt32LE(36, 16);
    mo.writeUInt32LE(44, 32); mo.writeUInt32LE(translation.length, 36); mo.writeUInt32LE(45, 40); translation.copy(mo, 45);
    const templateMetadata = `Project-Id-Version: ${identity.name} ${identity.version}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n`;
    files.set(`${textDomain}-${locale}.po`, poSource(locale, identity));
    files.set(`${textDomain}.pot`, `msgid ""\nmsgstr ""\n${templateMetadata.split('\n').filter(Boolean).map((line) => JSON.stringify(`${line}\n`)).join('\n')}\n\n`);
    files.set(`${textDomain}-${locale}.mo`, mo);
  }
  return files;
}

function packageJSON(identity, family, catalog = false) {
  return json({ name: `@platform/${family}-${identity.key}`, version: identity.version, private: true, type: 'module',
    ...(family === 'language' ? { exports: { '.': './manifest.json' } } : {}),
    scripts: { 'check:manifest': 'node .platform-tool.mjs check',
      ...(family !== 'language' || catalog ? { 'build:marketplace': 'node .platform-tool.mjs pack' } : {}),
      'check:release': family !== 'language' || catalog ? 'node .platform-tool.mjs test && node .platform-tool.mjs pack' : 'node .platform-tool.mjs test', test: 'node .platform-tool.mjs test',
      ...(catalog ? { 'generate:gettext': 'node .platform-tool.mjs generate:gettext', 'check:gettext': 'node .platform-tool.mjs check:gettext' } : {}) } });
}
function packageRunner(family) {
  return `import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const platform = process.env.PLATFORM_REPOSITORY_ROOT ? path.resolve(process.env.PLATFORM_REPOSITORY_ROOT) : fileURLToPath(${JSON.stringify(pathToFileURL(repositoryRoot).href)});
export function platformModule(relative) { return import(pathToFileURL(path.join(platform, relative)).href); }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  if (['generate:gettext', 'check:gettext'].includes(command) && '${family}' === 'language') {
    execFileSync(process.execPath, [path.join(platform, 'core/extensions/scripts/generate-language-catalogs.mjs'), '--root', root, ...(command === 'check:gettext' ? ['--check'] : [])], { cwd: platform, stdio: 'inherit', timeout: 30000 });
  } else {
    if (!['check', 'test', 'pack'].includes(command)) throw new Error('Expected check, test, pack or a supported gettext command.');
    const { runExtensionTool } = await platformModule('tools/extension.mjs');
    const result = await runExtensionTool([command, '--family', '${family}', '--root', root]);
    process.stdout.write(JSON.stringify(result) + '\\n');
  }
}
`;
}
function validateOptions(command, options) {
  const allowed = { create: ['family', 'root', 'key', 'name', 'author', 'summary', 'version', 'license', 'locale', 'flag', 'path-segment', 'source-only', 'text-domain', 'dry-run'],
    check: ['family', 'root', 'entry'], test: ['family', 'root', 'entry'], pack: ['family', 'root', 'entry'], inspect: ['family', 'archive'], status: ['root'], recover: ['root', 'token'] }[command];
  if (!allowed) throw new Error(help);
  for (const [key, value] of options) {
    if (!allowed.includes(key)) throw new Error(`Unknown option --${key}.`);
    if (['dry-run', 'source-only'].includes(key) && !['true', 'false'].includes(value)) throw new Error(`--${key} must be true or false.`);
    if (['locale', 'flag', 'path-segment', 'source-only', 'text-domain'].includes(key) && options.get('family') !== 'language') throw new Error(`--${key} applies only to Language scaffolds.`);
    if (key === 'license' && options.get('family') !== 'plugin') throw new Error('--license applies only to Plugin scaffolds.');
    if (key === 'entry' && options.get('family') !== 'plugin') throw new Error('--entry applies only to Plugins.');
  }
}
function json(value) { return `${JSON.stringify(value, null, 2)}\n`; }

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
function mitLicense(author) { return `MIT License\n\nCopyright (c) ${new Date().getUTCFullYear()} ${author}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n`; }
function poSource(locale, identity) {
  const metadata = [`Project-Id-Version: ${identity.name} ${identity.version}`, `Language: ${locale}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', 'Plural-Forms: nplurals=2; plural=(n != 1);'];
  return `msgid ""\nmsgstr ""\n${metadata.map((line) => JSON.stringify(`${line}\n`)).join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runExtensionTool(process.argv.slice(2));
  process.stdout.write('usage' in result ? `${result.usage}\n` : `${JSON.stringify(result)}\n`);
}
