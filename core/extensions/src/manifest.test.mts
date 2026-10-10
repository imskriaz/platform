import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { compareExtensionVersions, extensionVersionChannel, newestExtensionRelease, parseLanguageManifest, parsePluginManifest, validExtensionVersion, validLanguageFlagEmoji, validLanguageLocale, validateExtensionDependencyGraph, validateExtensionIdentity, validateThemeManifest } from './manifest.ts';
const manifest = (key: string, dependencies: readonly { key: string; version: string }[] = []) => ({ key, name: key, summary: 'Extension', author: 'Platform Core Team', version: '1.0.0', hostApi: 1, allowedScopes: ['site'] as const, dependencies, translation: { textDomain: key, sourceRoots: ['src'] as const } });

test('Language authoring and manifests share exact locale and regional flag validation', () => {
  for (const locale of ['bn', 'bn-BD', 'eng']) assert.equal(validLanguageLocale(locale), true);
  for (const locale of [null, 4, '', 'bn_BD', 'BN-bd', 'bangla', 'bn\n']) assert.equal(validLanguageLocale(locale), false);
  for (const flag of ['🇧🇩', '🇺🇸']) assert.equal(validLanguageFlagEmoji(flag), true);
  for (const flag of [null, 4, '', 'ab', '🏳️', '🇧', '🇧🇩🇧', ' 🇧🇩', '🇧🇩\n']) assert.equal(validLanguageFlagEmoji(flag), false);
});

test('extension versions consume the entire canonical semver without whitespace normalization', () => {
  for (const value of ['0.0.0', '1.0.0', '12.34.56', '1.0.0-beta.1', '1.0.0-RC.1']) assert.equal(validExtensionVersion(value), true);
  for (const value of [undefined, null, 1, '', '01.0.0', '1.0', '1.0.0+build', '1.0.0-01', '1.0.0'.repeat(11),
    ...[' ', '\t', '\n', '\r', '\r\n', '\u2028', '\u2029'].flatMap((space) => [space + '1.0.0', '1.0.0' + space])]) {
    assert.equal(validExtensionVersion(value), false);
  }
});

test('independently packaged PostTypes require owning translation/scope and a complete declared publishing capability', () => {
  const source = JSON.parse(readFileSync(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url),'utf8'));
  const parsed = parsePluginManifest(source);
  assert.equal(parsed.contributions?.postTypes[0]?.key,'text-analysis.note');
  assert.equal(parsed.contributions?.roles[0]?.key,'text-analysis.reviewer');
  assert.deepEqual(parsePluginManifest(parsed),parsed);
  for (const change of [ {translation:undefined}, {allowedScopes:['network']}, {runtime:{...source.runtime,capabilities:source.runtime.capabilities.filter((capability:{key:string})=>capability.key!=='text-analysis.notes')}} ]) assert.throws(()=>parsePluginManifest({...source,...change}),/invalid/u);
});

test('revalidates a frozen packaged Plugin without replacing caller declarations', () => {
  const source = JSON.parse(readFileSync(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8'));
  const original = { application: source.application, runtime: source.runtime, ui: source.ui,
    blocks: source.blocks, persistence: source.persistence };
  const compiled = parsePluginManifest(source);
  for (const [key, declaration] of Object.entries(original)) assert.equal(source[key], declaration);
  assert.equal(Object.isFrozen(compiled), true);
  const revalidated = parsePluginManifest(compiled);
  assert.deepEqual(revalidated, compiled);
  assert.notEqual(revalidated, compiled);
  assert.equal(Object.isFrozen(revalidated), true);
});
test('validates framework identity and dependency graphs', () => { const one = validateExtensionIdentity(manifest('one'), 'Plugin'); const two = validateExtensionIdentity(manifest('two', [{ key: 'one', version: '1.0.0' }]), 'Plugin'); validateExtensionDependencyGraph([one, two], 'Plugin'); assert.throws(() => validateExtensionDependencyGraph([manifest('one', [{ key: 'one', version: '1.0.0' }])], 'Theme'), /cycle/u); });
test('fails closed for malformed runtime identity objects', () => {
  assert.throws(() => validateExtensionIdentity({ ...manifest('broken'), dependencies: null } as never, 'Plugin'), /invalid/u);
  assert.throws(() => validateExtensionDependencyGraph([{ ...manifest('broken'), allowedScopes: null } as never], 'Theme'), /invalid/u);
});
test('selects one newest valid release for every extension family', () => {
  assert.deepEqual(newestExtensionRelease([{ version: '2.0.0', releaseId: '2' }, { version: '2.1.0-beta.1', releaseId: '3' }]), { version: '2.1.0-beta.1', releaseId: '3' });
  assert.deepEqual(newestExtensionRelease([{ version: '2.0.0', releaseId: '2' }, { version: 'latest', releaseId: '3' }]), { version: '2.0.0', releaseId: '2' });
});
test('validates the Core-owned Theme manifest contract', () => {
  const theme = { ...manifest('community'), slotApiVersion: 4, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates' };
  assert.equal(validateThemeManifest(theme), theme);
  assert.throws(() => validateThemeManifest({ ...theme, slotApiVersion: 0 }), /invalid/u);
  assert.throws(() => validateThemeManifest({ ...theme, slotApiVersion: 5 }), /invalid/u);
});
test('accepts omitted optional translation declarations and deeply freezes present declarations', () => {
  const plugin = parsePluginManifest({ ...manifest('plain-plugin'), translation: undefined, serverEntry: 'server.mjs' });
  assert.equal(plugin.translation, undefined);
  const translated = parsePluginManifest({ ...manifest('translated-plugin'), serverEntry: 'server.mjs' });
  assert.equal(Object.isFrozen(translated.translation), true);
  assert.equal(Object.isFrozen(translated.translation?.sourceRoots), true);
});
test('rejects unsafe translation declarations', () => {
  const theme = { ...manifest('community'), slotApiVersion: 4, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates' };
  assert.throws(() => validateThemeManifest({ ...theme, translation: { textDomain: 'bad domain', sourceRoots: ['src'] } }), /invalid/u);
  assert.throws(() => validateThemeManifest({ ...theme, translation: { textDomain: 'community', sourceRoots: ['../src'] } }), /invalid/u);
  assert.throws(() => validateThemeManifest({ ...theme, translation: { textDomain: 'community', sourceRoots: [] } }), /invalid/u);
  assert.throws(() => validateThemeManifest({ ...theme, translation: { textDomain: 'community', sourceRoots: ['src'], executable: true } }), /invalid/u);
});
test('uses one bounded extension key and binds Language filenames to the text domain', () => {
  assert.throws(() => parsePluginManifest({ ...manifest(`a-${'b'.repeat(63)}`), serverEntry: 'server.mjs' }), /invalid/u);
  const { translation: _translation, ...identity } = manifest('bangla');
  const language = { ...identity, locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bn', catalogs: [{ textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' }] };
  assert.doesNotThrow(() => parseLanguageManifest(language));
  assert.throws(() => parseLanguageManifest({ ...language, catalogs: [{ ...language.catalogs[0], sourceEntry: 'other-bn.po' }] }), /invalid/u);
  assert.throws(() => parseLanguageManifest({ ...language, catalogs: [{ ...language.catalogs[0], translationEntry: 'other-bn.mo' }] }), /invalid/u);
});
test('orders stable and prerelease versions with semantic version precedence', () => {
  assert.equal(compareExtensionVersions('1.0.0', '1.0.0-beta.2'), 1);
  assert.equal(compareExtensionVersions('1.0.0-beta.10', '1.0.0-beta.2'), 1);
  assert.equal(compareExtensionVersions('2.0.0-beta.1', '1.9.9'), 1);
  assert.equal(compareExtensionVersions('1.0.0-beta', '1.0.0-beta'), 0);
  assert.equal(extensionVersionChannel('1.0.0'), 'stable');
  assert.equal(extensionVersionChannel('1.0.0-beta.1'), 'beta');
  assert.throws(() => compareExtensionVersions('latest', '1.0.0'), /invalid/u);
  for (const invalid of ['1.0.0-', '1.0.0-beta..1', '1.0.0-01', '1.0.0+build.1']) {
    assert.throws(() => extensionVersionChannel(invalid), /invalid/u);
  }
});

test('Language owner catalogs are unique, bounded, immutable and replace the old single-catalog contract', () => {
  const { translation: _translation, ...identity } = manifest('language-test');
  const catalog = (textDomain: string) => ({ textDomain, templateEntry: `${textDomain}.pot`, sourceEntry: `${textDomain}-bn.po`, translationEntry: `${textDomain}-bn.mo` });
  const language = { ...identity, locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bn', catalogs: [catalog('platform'), catalog('text-analysis')] };
  const parsed = parseLanguageManifest(language);
  assert.equal(Object.isFrozen(parsed.catalogs), true);
  assert.equal(Object.isFrozen(parsed.catalogs[1]), true);
  assert.deepEqual(parseLanguageManifest(parsed), parsed);
  assert.throws(() => parseLanguageManifest({ ...language, catalogs: [catalog('platform'), catalog('platform')] }), /invalid/u);
  assert.throws(() => parseLanguageManifest({ ...language, catalogs: [catalog('owner_name')] }), /invalid/u);
  assert.throws(() => parseLanguageManifest({ ...language, catalogs: Array.from({ length: 33 }, (_, index) => catalog(`owner-${index}`)) }), /invalid/u);
  assert.throws(() => parseLanguageManifest({ ...language, textDomain: 'platform' }), /invalid/u);
  assert.throws(() => parseLanguageManifest({ ...language, catalogs: [{ ...catalog('platform'), sourceEntry: '../platform-bn.po' }] }), /invalid/u);
});
