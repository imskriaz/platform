import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { BLOCK_STYLE_OPTIONS, parseBlockStyle, validateBlockStyleSupports } from './block-style.ts';
import { parseBlockMetadata } from './block-metadata.ts';

test('semantic style choices and three device overrides clone without admitting CSS', () => {
  const source = { align: 'center', padding: 'section', typography: 'heading', color: 'primary', background: 'surface', border: 'standard', radius: 'card', shadow: 'card', responsive: { mobile: { align: 'start', padding: 'none' }, tablet: { gap: 'gutter' } } };
  const parsed = parseBlockStyle(source); assert.deepEqual(parsed, source);
  source.responsive.mobile.padding = 'component'; assert.equal(parsed.responsive?.mobile?.padding, 'none');
  assert.deepEqual(parseBlockStyle(vm.runInNewContext('({ align:"wide", responsive:{ desktop:{ margin:"card" } } })')), { align: 'wide', responsive: { desktop: { margin: 'card' } } });
  const metadata = parseBlockMetadata({ name: 'Stored', lock: { move: true, remove: false }, visibility: { mobile: true, tablet: false, desktop: true }, style: parsed });
  assert.deepEqual(metadata.style, parsed);
  assert.equal(Object.isFrozen(BLOCK_STYLE_OPTIONS), true);
  for (const options of Object.values(BLOCK_STYLE_OPTIONS)) assert.equal(Object.isFrozen(options), true);
  for (const [key, options] of Object.entries(BLOCK_STYLE_OPTIONS)) for (const option of options) assert.deepEqual(parseBlockStyle({ [key]: option }), { [key]: option });
});

test('malformed, partial, executable, foreign and nested responsive styles reject without running accessors', () => {
  let calls = 0;
  const accessor = Object.defineProperty({}, 'align', { enumerable: true, get() { calls++; return 'start'; } });
  for (const style of [undefined, null, [], true, new Date(), { css: 'width:100vw' }, { align: 'left' }, { padding: -1 }, { color: 'red' }, { align: undefined }, { responsive: null }, { responsive: { other: {} } }, { responsive: { mobile: { responsive: {} } } }, { responsive: { mobile: [] } }, accessor, Object.create({ align: 'start' }), { shadow: 'url(javascript:alert(1))' }]) assert.throws(() => parseBlockStyle(style), /style is invalid/u);
  assert.equal(calls, 0);
});

test('capability validation owns base and per-device supported controls', () => {
  assert.deepEqual(validateBlockStyleSupports({}, []), {});
  assert.deepEqual(validateBlockStyleSupports({ align: 'center' }, ['align']), { align: 'center' });
  assert.deepEqual(validateBlockStyleSupports({ padding: 'card', gap: 'section' }, ['spacing']), { padding: 'card', gap: 'section' });
  assert.deepEqual(validateBlockStyleSupports({ color: 'accent' }, ['style']), { color: 'accent' });
  for (const [style, supports] of [[{ align: 'center' }, []], [{ padding: 'card' }, ['align']], [{ color: 'accent' }, ['spacing']], [{ responsive: { mobile: { align: 'start' } } }, ['align']], [{ responsive: { mobile: { align: 'start' } } }, ['responsive']]] as const) assert.throws(() => validateBlockStyleSupports(style, supports), /does not support/u);
});
