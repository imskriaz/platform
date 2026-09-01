import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadDeclarativeThemeAssets } from './declarative-theme.ts';
import type { DeclarativeThemeManifest } from './declarative-theme.ts';

const manifest: DeclarativeThemeManifest = {
  key: 'sample', name: 'Sample', summary: 'Sample Theme', author: 'Test', version: '1.0.0',
  hostApi: 1, allowedScopes: ['site'], dependencies: [], slotApiVersion: 4,
  styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates',
  translation: { textDomain: 'sample', sourceRoots: ['templates'] },
};

test('loads bounded Theme data, semantic stylesheet, and shared templates', () => {
  const assets = loadDeclarativeThemeAssets({
    manifest,
    themeConfig: '{"settings":{"appearanceTools":true}}',
    stylesheet: ':root { --site-primary: #123456; }',
    templates: { layout: '<main>@yield(\'content\')</main>', page: '@extends(\'layout\') @section(\'content\')<h1>{{ title }}</h1>@endsection' },
  });
  assert.equal(assets.config.settings && typeof assets.config.settings === 'object', true);
  assert.deepEqual(assets.templates.names(), ['layout', 'page']);
  assert.match(renderToStaticMarkup(assets.templates.render('page', { data: { title: 'Hello' } }) as Parameters<typeof renderToStaticMarkup>[0]), /Hello/u);
});

test('rejects executable or non-semantic Theme CSS', () => {
  assert.throws(() => loadDeclarativeThemeAssets({ manifest, themeConfig: '{}', stylesheet: '@import url(https://example.test/x.css);', templates: { index: '<p>ok</p>' } }), /forbidden/u);
  assert.throws(() => loadDeclarativeThemeAssets({ manifest, themeConfig: '{}', stylesheet: '.card { color: red; }', templates: { index: '<p>ok</p>' } }), /only target :root/u);
});

test('rejects malformed or oversized declarative Theme data', () => {
  const stylesheet = ':root { --site-primary: #123456; }';
  assert.throws(() => loadDeclarativeThemeAssets({ manifest, themeConfig: '{"__proto__":{}}', stylesheet, templates: { index: '<p>ok</p>' } }), /invalid property/u);
  assert.throws(() => loadDeclarativeThemeAssets({ manifest, themeConfig: '{}', stylesheet, templates: { index: 'x'.repeat(64 * 1024 + 1) } }), /templates are invalid/u);
  assert.throws(() => loadDeclarativeThemeAssets({ manifest, themeConfig: JSON.stringify({ title: 'ব'.repeat(50_001) }), stylesheet, templates: { index: '<p>ok</p>' } }), /size limit/u);
});
