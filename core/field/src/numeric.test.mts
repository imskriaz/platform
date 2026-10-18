import assert from 'node:assert/strict';
import test from 'node:test';
import { compareNumericValues, normalizedDecimal, normalizedInteger } from './numeric.ts';

test('integer normalization preserves exact signed BIGINT values and canonical zero', () => {
  for (const value of ['-9223372036854775808', '9223372036854775807']) assert.equal(normalizedInteger(value), value);
  assert.equal(normalizedInteger('0009007199254740993'), '9007199254740993');
  assert.equal(normalizedInteger('-000'), '0');
  assert.equal(normalizedInteger(42), '42');
  for (const value of [undefined, null, false, '', '1.0', '1e3', '+1', '9223372036854775808', '-9223372036854775809', 9007199254740992, Infinity, '0'.repeat(4001)]) {
    assert.throws(() => normalizedInteger(value), TypeError);
  }
});

test('decimal normalization retains all admitted precision and shared submission bounds', () => {
  const maximum = `${'9'.repeat(26)}.${'9'.repeat(12)}`;
  assert.equal(normalizedDecimal(maximum), maximum);
  assert.equal(normalizedDecimal('1000000000000.000000000001'), '1000000000000.000000000001');
  assert.equal(normalizedDecimal('-0012.3400'), '-12.34');
  assert.equal(normalizedDecimal('-0.000'), '0');
  assert.equal(normalizedDecimal(1e-7), '0.0000001');
  assert.equal(normalizedDecimal(-1e-12), '-0.000000000001');
  assert.equal(normalizedDecimal(1e37), `1${'0'.repeat(37)}`);
  for (const value of [undefined, null, false, '', '.1', '1.', '1e-7', '0.0000000000001', '9'.repeat(39), 1e-13, 1e38, Infinity, NaN, '0'.repeat(4001)]) {
    assert.throws(() => normalizedDecimal(value), TypeError);
  }
});

test('numeric comparison orders exact integers and decimals without IEEE rounding', () => {
  const cases: Array<[unknown, unknown, -1 | 0 | 1]> = [
    ['9007199254740993', '9007199254740992', 1],
    ['-9223372036854775808', '-9223372036854775807', -1],
    ['1000000000000.000000000001', 1000000000000, 1],
    ['-1000000000000.000000000001', '-1000000000000', -1],
    ['0001.2300', '1.23', 0], ['-0.000', 0, 0],
    ['0.001', '0.00099', 1], ['0.1', '0.100000000001', -1],
    ['9.99', '10', -1], ['1.2', '1.19', 1],
    ['+1.25e3', '1250', 0], ['.125e+2', '12.5', 0],
    [1e-7, '0.0000001', 0], ['1e309', '9e308', 1],
    ['1e-99999999999999999999', '0', 1],
  ];
  for (const [left, right, order] of cases) {
    assert.equal(compareNumericValues(left, right), order, `${String(left)} vs ${String(right)}`);
    assert.equal(compareNumericValues(right, left), order === 0 ? 0 : order === -1 ? 1 : -1);
  }
});

test('numeric comparison bounds supplied digits rather than expanding scientific exponents', () => {
  const exponent = '9'.repeat(3900);
  assert.equal(compareNumericValues(`1e${exponent}`, `2e${exponent}`), -1);
  assert.equal(compareNumericValues(`-1e-${exponent}`, `-2e-${exponent}`), 1);
  assert.equal(compareNumericValues(`0e${exponent}`, '-0'), 0);
  assert.equal(compareNumericValues('1'.repeat(4000), '9'.repeat(3999)), 1);
  for (const value of [undefined, null, true, false, [], {}, '', ' ', 'Infinity', Infinity, NaN, '0x10', '1e', '1e+-2', '1.2.3', '1'.repeat(4001)]) {
    assert.equal(compareNumericValues(value, '1'), undefined);
    assert.equal(compareNumericValues('1', value), undefined);
  }
});
