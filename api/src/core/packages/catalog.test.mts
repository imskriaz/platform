import assert from 'node:assert/strict';
import test from 'node:test';
import { CompiledPackageCatalog, DEFAULT_THEME_KEY, compiledPackageCatalog } from './catalog.ts';

test('exposes immutable core post types and compiled package manifests', () => {
  const catalog = compiledPackageCatalog();

  assert.deepEqual(catalog.types().map(({ key }) => key), ['post', 'page']);
  assert.deepEqual(catalog.languages().map(({ key }) => key), ['english', 'bangla']);
  assert.deepEqual(catalog.themes().map(({ key }) => key), [DEFAULT_THEME_KEY]);
  assert.equal(catalog.defaultTheme().key, DEFAULT_THEME_KEY);
  assert.deepEqual(catalog.manifests().map(({ key }) => key), ['english', 'bangla', DEFAULT_THEME_KEY, 'forms']);
  assert.deepEqual(catalog.roleContributions().map(({ owner }) => owner), ['forms']);
  assert.equal(Object.isFrozen(catalog.types()), true);
  assert.equal(Object.isFrozen(catalog.languages()), true);
  assert.equal(Object.isFrozen(catalog.themes()), true);
  assert.equal(Object.isFrozen(catalog.defaultTheme().theme), true);
});

test('rejects mismatched package discriminants and role ownership', () => {
  const theme = {
    type: 'theme',
    manifest: {
      key: 'default-theme', type: 'theme', name: 'Default', summary: 'Default theme.',
      version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
      theme: { isDefault: true, slotApiVersion: 1 },
    },
  } as const;
  assert.throws(() => new CompiledPackageCatalog([], [
    theme,
    {
      type: 'module',
      manifest: { ...theme.manifest, key: 'broken', type: 'theme' },
    } as never,
  ]), /Compiled module registration.*invalid/u);
  assert.throws(() => new CompiledPackageCatalog([], [
    theme,
    {
      type: 'module',
      manifest: {
        key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0',
        hostApi: 1, allowedScopes: ['site'], dependencies: [],
      },
      roleContribution: { owner: 'other', groups: [], capabilities: [] },
    } as never,
  ]), /must own its role contribution/u);
});
