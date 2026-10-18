import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { ThemeWidgetArea } from '@platform/ui';
import type { SiteExtensionRegistry, ThemeAreaNodes, ThemeExtensionContext, ThemeSurface } from '@platform/ui/site-theme';
import { configuredWidgetRegistry } from '../lib/sitePresentation.ts';
import { resolveSiteThemeFallback } from '../themes/registry.ts';

const site = { siteName: 'Footer Site', networkName: 'Footer Network' };
const locations = ['footer.column.1', 'footer.column.2', 'footer.column.3', 'footer.column.4', 'header.primary', 'public.footer'];

// Execute the actual producer with its real widget renderer; no browser state is involved.
async function areaProducer(registry: SiteExtensionRegistry, surface: ThemeSurface, present = true) {
  const source = await readFile(new URL('./SiteChrome.tsx', import.meta.url), 'utf8');
  const parsed = ts.createSourceFile('SiteChrome.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let initializer: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(parsed) === 'layoutAreas') initializer = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(parsed); assert.ok(initializer);
  const compiled = ts.transpileModule(`function readAreas(){return ${initializer.getText(parsed)};}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const context = vm.createContext({ React, ThemeWidgetArea, site: present ? site : undefined, surface,
    pathname: '/kept-page', siteHref: (path: string) => `/scope${path}`, widgetRegistry: registry,
    theme: { widgetAreas: locations.map(id => ({ id, label: id })) }, useMemo: (read: () => unknown) => read() });
  vm.runInContext(compiled, context);
  return vm.runInContext('readAreas()', context) as ThemeAreaNodes;
}

function registryWith(widgets: SiteExtensionRegistry['widgets'], regions: SiteExtensionRegistry['regions'] = () => []): SiteExtensionRegistry {
  return { widgets, regions, adminMenus: () => [], shortcode: () => undefined, shortcodeTags: () => [], navigation: () => [], connections: () => [] };
}

test('empty, hidden, and unavailable widgets do not create Theme area wrappers', async () => {
  for (const surface of ['public', 'member'] as const) {
    const empty = registryWith(() => []);
    assert.deepEqual(Object.keys(await areaProducer(empty, surface)), []);
    assert.deepEqual(Object.keys(await areaProducer(empty, surface, false)), []);
    const configured = configuredWidgetRegistry(empty, [{ placement_id: 'missing', widget_key: 'plugin.missing', sidebar_id: 'footer.column.1', position: 0, visible: true, source_post_id: null, source_client_id: null }]);
    assert.deepEqual(Object.keys(await areaProducer(configured, surface)), []);
    const hidden = configuredWidgetRegistry(registryWith(() => [{ key: 'core.test', sidebarId: 'footer.column.1', render: () => 'Hidden' }]),
      [{ placement_id: 'hidden', widget_key: 'core.test', sidebar_id: 'footer.column.1', position: 0, visible: false, source_post_id: null, source_client_id: null }]);
    assert.deepEqual(Object.keys(await areaProducer(hidden, surface)), []);
  }
});

test('populated widget areas and sidebar hooks preserve their context and render order', async () => {
  for (const surface of ['public', 'member'] as const) {
    const seen: ThemeExtensionContext[] = [];
    const widget = { key: 'core.test', sidebarId: 'footer.column.2', render: ({ context }: { context: ThemeExtensionContext }) => { seen.push(context); return React.createElement('p', null, 'Visible widget'); } };
    const registry = registryWith(id => id === widget.sidebarId ? [widget] : []);
    const areas = await areaProducer(registry, surface);
    assert.deepEqual(Object.keys(areas), ['footer.column.2']);
    assert.match(renderToStaticMarkup(React.createElement(React.Fragment, null, areas['footer.column.2'])), /data-widget-area="footer.column.2".*Visible widget/u);
    assert.equal(seen.length, 1); assert.equal(seen[0]!.surface, surface); assert.equal(seen[0]!.site, site);
    assert.equal(seen[0]!.path, '/kept-page'); assert.equal(seen[0]!.siteHref?.('/next'), '/scope/next');
    for (const region of ['dynamic_sidebar_before', 'dynamic_sidebar_after'] as const) {
      const hooked = registryWith(registry.widgets, key => key === region ? [{ key: 'core.hook', region, render: () => React.createElement('span', null, 'Sidebar hook') }] : []);
      const hookedAreas = await areaProducer(hooked, surface);
      assert.deepEqual(Object.keys(hookedAreas), locations);
      assert.match(renderToStaticMarkup(React.createElement(React.Fragment, null, hookedAreas['footer.column.1'])), /Sidebar hook/u);
    }
  }
});

test('both Theme footers omit empty grids and preserve populated column positions, slots, credits, and privacy', () => {
  for (const key of ['twentytwentyfive', 'community']) {
    const theme = resolveSiteThemeFallback(key);
    for (const surface of ['public', 'member'] as const) {
      for (const areas of [undefined, {}, { 'footer.column.1': null, 'footer.column.2': false, 'footer.column.3': [] }]) {
        const empty = renderToStaticMarkup(React.createElement(theme.Footer, { site, surface, areas }));
        assert.doesNotMatch(empty, /grid-cols-1/u);
        assert.match(empty, /Footer Site/u);
        assert.match(empty, /mt-auto/u);
      }
      const populated = renderToStaticMarkup(React.createElement(theme.Footer, { site, surface,
        areas: { 'footer.column.2': React.createElement('p', null, 'Second column'), 'header.primary': 'Not footer' },
        widgets: React.createElement('p', null, 'Legacy footer slot'), privacyLink: React.createElement('a', { href: '/privacy' }, 'Privacy') }));
      assert.match(populated, /grid-cols-1/u); assert.match(populated, /Second column/u);
      assert.match(populated, /Legacy footer slot/u); assert.match(populated, /href="\/privacy"/u);
      assert.doesNotMatch(populated, /Not footer/u);
      assert.equal((populated.match(/Second column/gu) ?? []).length, 1);
      const fourth = renderToStaticMarkup(React.createElement(theme.Footer, { site, surface,
        areas: { 'footer.column.4': React.createElement('p', null, 'Fourth column') } }));
      assert.match(fourth, /lg:grid-cols-4"><div><\/div><div><\/div><div><\/div><div><p>Fourth column<\/p><\/div>/u);
    }
  }
});
