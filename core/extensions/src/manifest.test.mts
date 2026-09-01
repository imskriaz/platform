import assert from 'node:assert/strict';
import test from 'node:test';
import { compareExtensionVersions, extensionVersionChannel, newestExtensionRelease, parseLanguageManifest, parsePluginManifest, validateExtensionDependencyGraph, validateExtensionIdentity, validateThemeManifest } from './manifest.ts';
const manifest = (key: string, dependencies: readonly { key: string; version: string }[] = []) => ({ key, name: key, summary: 'Extension', author: 'Platform Core Team', version: '1.0.0', hostApi: 1, allowedScopes: ['site'] as const, dependencies, translation: { textDomain: key, sourceRoots: ['src'] as const } });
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
  const language = { ...identity, locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bn', textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' };
  assert.doesNotThrow(() => parseLanguageManifest(language));
  assert.throws(() => parseLanguageManifest({ ...language, sourceEntry: 'other-bn.po' }), /invalid/u);
  assert.throws(() => parseLanguageManifest({ ...language, translationEntry: 'other-bn.mo' }), /invalid/u);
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
