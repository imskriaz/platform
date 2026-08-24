import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMediumDate, formatMediumDateTime } from './dateFormat.ts';

test('date formatters return the configured fallback for invalid values', () => {
  assert.equal(formatMediumDate('not-a-date'), 'Unavailable');
  assert.equal(formatMediumDateTime('not-a-date'), 'Unavailable');
});

test('date formatters render valid ISO timestamps', () => {
  assert.notEqual(formatMediumDate('2026-01-02T03:04:05.000Z'), 'Unavailable');
  assert.notEqual(formatMediumDateTime('2026-01-02T03:04:05.000Z'), 'Unavailable');
});
