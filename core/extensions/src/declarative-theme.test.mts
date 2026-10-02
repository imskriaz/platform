import assert from 'node:assert/strict';
import test from 'node:test';
import { DECLARATIVE_THEME_CLASSES, DECLARATIVE_THEME_SLOTS, parseDeclarativeThemeRuntimeSnapshot, validateDeclarativeThemeAssets } from './declarative-theme.ts';
import type { ThemeManifest } from './manifest.ts';

const manifest: ThemeManifest = {
  key: 'sample', name: 'Sample', summary: 'Sample Theme', author: 'Test', version: '1.0.0',
  hostApi: 1, allowedScopes: ['site'], dependencies: [], slotApiVersion: 4,
  styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates',
  translation: { textDomain: 'sample', sourceRoots: ['templates'] },
};

test('validates and freezes a React-free declarative Theme snapshot', () => {
  const snapshot = validateDeclarativeThemeAssets({
    manifest,
    themeConfig: '{"settings":{"appearanceTools":true}}',
    stylesheet: ':root { --site-primary: #123456; --site-font-body: system-ui; }',
    templates: {
      layout: '<main>@yield(\'content\')</main>',
      page: '@extends(\'layout\') @section(\'content\')@slot(\'content\')@endsection',
    },
    slots: ['content'],
  });
  assert.deepEqual({ ...snapshot.customProperties }, {
    '--site-primary': '#123456',
    '--site-font-body': 'system-ui',
  });
  assert.equal(snapshot.config.settings && typeof snapshot.config.settings === 'object', true);
  assert.equal(Object.isFrozen(snapshot.templates), true);
});

test('rejects non-semantic CSS and incomplete template graphs', () => {
  const valid = { manifest, themeConfig: '{}', templates: { index: '@slot(\'content\')' }, slots: ['content'] } as const;
  assert.throws(() => validateDeclarativeThemeAssets({ ...valid, stylesheet: '.page { color: red; }' }), /only target :root/u);
  assert.throws(() => validateDeclarativeThemeAssets({ ...valid, stylesheet: ':root { --site-color: red; --site-color: blue; }' }), /more than once/u);
  assert.throws(() => validateDeclarativeThemeAssets({ ...valid, stylesheet: ':root { --site-color: red; }', templates: { index: '@include(\'missing\')' } }), /templates are invalid/u);
});

test('runtime-validates the generated HTTP Theme snapshot', () => {
  const input = {
    theme_key: 'sample', version: '1.0.0', slot_api_version: 4,
    configuration: { version: 3 },
    custom_properties: { '--site-primary': '#123456' },
    templates: { index: '@slot(\'content\')', page: '@slot(\'content\')' },
  };
  const snapshot = parseDeclarativeThemeRuntimeSnapshot(input);
  assert.equal(snapshot.key, 'sample');
  assert.throws(() => parseDeclarativeThemeRuntimeSnapshot({
    ...input,
    custom_properties: { '--site-primary': 'url(https://example.test)' },
  }), /custom properties/u);
});

test('publishes bounded trusted slots and semantic classes while rejecting executable or unbuilt styling', () => {
  const valid = { manifest, themeConfig: '{"version":3}', stylesheet: ':root { --site-primary: #123456; }', slots: DECLARATIVE_THEME_SLOTS };
  const templates = { index: `<main class="${DECLARATIVE_THEME_CLASSES.join(' ')}">@slot('brand')@slot('navigation')@slot('body')</main>` };
  assert.ok(validateDeclarativeThemeAssets({ ...valid, templates }));
  for (const source of [
    '<div class="tenant-red">Body</div>', '<div style="color:red">Body</div>',
    '<div onclick="run()">Body</div>', '<script>run()</script>',
    "@slot('unregistered')", "{{ (() => 1)() }}", "{{ unsafe(title) }}",
  ]) {
    assert.throws(() => validateDeclarativeThemeAssets({ ...valid, templates: { index: source } }), /templates are invalid/u, source);
  }
  assert.ok(Object.isFrozen(DECLARATIVE_THEME_SLOTS));
  assert.ok(Object.isFrozen(DECLARATIVE_THEME_CLASSES));
});
