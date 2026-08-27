import assert from 'node:assert/strict';
import test from 'node:test';
import type { SiteDesignSystemInput } from '@platform/api-client';
import { DESIGN_SYSTEM_KEYS, designValueKind, normalizeDesignSystem, parseDesignValue, sourceMap } from './design-system.ts';
import { testSiteDesignSystem } from '../../testing/site-design-system.mts';

const completeStyle = { ...testSiteDesignSystem } satisfies SiteDesignSystemInput;

test('normalizes the complete primary Site style contract', () => {
  assert.deepEqual(normalizeDesignSystem(completeStyle, true), completeStyle);
  assert.equal(Object.keys(completeStyle).length, DESIGN_SYSTEM_KEYS.length);
});

test('allows a secondary Site to inherit individual values and rejects invalid values', () => {
  const inherited = { ...completeStyle, primary_color: null, page_gutter: null };
  assert.equal(normalizeDesignSystem(inherited, false).primary_color, null);
  assert.throws(() => normalizeDesignSystem(inherited, true), /cannot be empty/u);
  assert.throws(() => normalizeDesignSystem({ ...completeStyle, accent_color: 'teal' }, true), /color is invalid/u);
  assert.throws(() => normalizeDesignSystem({ ...completeStyle, content_width: 100 }, true), /outside the supported range/u);
});

test('uses typed setting values and reports per-field sources', () => {
  assert.equal(designValueKind('page_gutter'), 'integer');
  assert.equal(designValueKind('heading_scale'), 'decimal');
  assert.equal(designValueKind('primary_color'), 'text');
  assert.equal(parseDesignValue('page_gutter', '32'), 32);
  assert.equal(sourceMap(new Set(['primary_color'])).primary_color, 'custom');
  assert.equal(sourceMap(new Set(['primary_color'])).secondary_color, 'default');
});
