import assert from 'node:assert/strict';
import test from 'node:test';
import { parseThemeLayout, emptyThemeLayout, themePartChoices, THEME_WIDGET_AREA_ID_PATTERN } from './theme-layout.ts';

const responsive = { viewport: 'mobile', page_gutter: 12, header_height: 40, content_width: null, navigation_width: null };
const layout = { version: 1, theme_key: 'example', theme_version: '1.0.0', parts: [{ slot: 'header', template_key: 'header.compact' }], responsive: [responsive] };

test('round trips bounded Theme choices and preserves an unavailable registered part key', () => {
  assert.deepEqual(parseThemeLayout(layout), layout);
  assert.deepEqual(parseThemeLayout(emptyThemeLayout()), emptyThemeLayout());
  assert.deepEqual(themePartChoices(['footer.stacked', 'header.compact', 'header.script()', 'header'], 'header'), ['header.compact']);
  assert.ok(THEME_WIDGET_AREA_ID_PATTERN.test('footer.column.4'));
  assert.ok(!THEME_WIDGET_AREA_ID_PATTERN.test('footer..4'));
});
test('rejects wrong identity, unknown fields, unsafe parts, duplicate slots/viewports and layout limits', () => {
  for (const value of [null, { ...layout, version: 2 }, { ...layout, theme_key: null }, { ...layout, script: 'evil' },
    { ...layout, theme_version: '1' }, { ...layout, parts: [{ slot: 'header', template_key: 'footer.stacked' }] },
    { ...layout, parts: [...layout.parts, ...layout.parts] }, { ...layout, responsive: [responsive, responsive] },
    { ...layout, responsive: [{ ...responsive, page_gutter: 11 }] }, { ...layout, responsive: [{ ...responsive, page_gutter: 65 }] },
    { ...layout, responsive: [{ ...responsive, header_height: NaN }] }, { ...layout, responsive: [{ ...responsive, content_width: '640' }] },
    { ...layout, responsive: [{ ...responsive, css: 'position:fixed' }] }, { ...layout, responsive: [{ ...responsive, viewport: 'watch' }] },
    { ...layout, responsive: [responsive, responsive, responsive, responsive] }, { ...layout, parts: [] as unknown, responsive: 'evil' },
  ]) assert.throws(() => parseThemeLayout(value));
});
