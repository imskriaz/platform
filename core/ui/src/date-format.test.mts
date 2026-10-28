import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMediumDate, formatMediumDateTime } from './date-format.ts';

test('date formatters return the configured fallback for invalid values', () => {
  assert.equal(formatMediumDate('not-a-date'), 'Unavailable');
  assert.equal(formatMediumDateTime('not-a-date'), 'Unavailable');
});

test('date formatters render valid ISO timestamps', () => {
  assert.notEqual(formatMediumDate('2026-01-02T03:04:05.000Z'), 'Unavailable');
  assert.notEqual(formatMediumDateTime('2026-01-02T03:04:05.000Z'), 'Unavailable');
});

test('date formatters use an invariant locale and timezone for SSR output', () => {
  const value = '2026-01-02T03:04:05.000Z';
  assert.equal(formatMediumDate(value), 'Jan 2, 2026');
  assert.equal(formatMediumDateTime(value), 'Jan 2, 2026, 3:04 AM');
  assert.equal(formatMediumDate(value, 'Unavailable', 'en-GB'), '2 Jan 2026');
});
