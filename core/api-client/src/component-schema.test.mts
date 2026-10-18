import assert from 'node:assert/strict';
import test from 'node:test';
import { ContractValidationError, validateContractSchema } from './contract-validation.ts';

const invalid = (value: unknown) => value instanceof ContractValidationError && value.kind === 'request'
  && value.keyword.length <= 80 && value.path.length <= 160;
const layout = { version: 1, theme_key: 'community', theme_version: '1.0.0',
  parts: [{ slot: 'header', template_key: 'header.compact' }],
  responsive: [{ viewport: 'mobile', page_gutter: 12, header_height: 40, content_width: null, navigation_width: null }] };

test('non-HTTP Theme consumers use the generated bounded schema without mutating their draft', () => {
  const draft = structuredClone(layout);
  validateContractSchema('SiteThemeLayout', draft);
  assert.deepEqual(draft, layout);
  for (const bad of [null, { ...layout, extra: true }, { ...layout, version: 2 },
    { ...layout, theme_version: '1'.repeat(51) }, { ...layout, parts: Array(4).fill(layout.parts[0]) },
    { ...layout, responsive: [{ ...layout.responsive[0], page_gutter: 11 }] },
    { ...layout, responsive: [{ ...layout.responsive[0], content_width: '900' }] }]) {
    assert.throws(() => validateContractSchema('SiteThemeLayout', bad), invalid);
  }
});

test('placements accept numeric footer areas and reject foreign, executable and partial data', () => {
  const widget = { placement_id: '00000000-0000-4000-8000-000000000001', widget_key: 'core.important',
    sidebar_id: 'footer.column.4', position: 0, visible: true, source_post_id: null, source_client_id: null };
  validateContractSchema('SiteWidgetPlacement', widget);
  validateContractSchema('SiteNavigationPlacement', { item_key: 'core.home', location_id: 'primary', position: 0, visible: true });
  for (const bad of [{ ...widget, sidebar_id: 'footer..4' }, { ...widget, position: -1 },
    { ...widget, source_post_id: 'foreign' }, { ...widget, visible: 'yes' }, { ...widget, script: 'secret' }]) {
    assert.throws(() => validateContractSchema('SiteWidgetPlacement', bad), invalid);
  }
  assert.throws(() => validateContractSchema('SiteNavigationPlacement', { item_key: 'core.home' }), invalid);
});

test('component validation preserves cancellation and rejects bounded-resource abuse', () => {
  const controller = new AbortController();
  const reason = new Error('cancelled'); controller.abort(reason);
  assert.throws(() => validateContractSchema('SiteThemeLayout', layout, controller.signal), (error) => error === reason);
  const cyclic: { self?: unknown } = {}; cyclic.self = cyclic;
  assert.throws(() => validateContractSchema('SiteThemeLayout', cyclic), invalid);
  assert.throws(() => validateContractSchema('SiteThemeLayout', { ...layout, theme_key: 'x'.repeat(1_000_000) }), invalid);
});
