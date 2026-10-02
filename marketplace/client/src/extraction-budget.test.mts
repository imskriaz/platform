import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES, MAX_EXTENSION_RUNTIME_RELEASES } from '@platform/extensions';
import { createArchiveExtractionBudget, ArchiveExtractionLimitError } from './extraction-budget.ts';
import { MarketplaceArtifactError } from './errors.ts';

test('expanded reservations enforce an exact whole-plan ceiling without double charging a retry', () => {
  const budget = createArchiveExtractionBudget(100);
  budget.reserveExpandedBytes('plugin:sample@1:hash', 60);
  budget.reserveExpandedBytes('plugin:sample@1:hash', 60);
  budget.reserveExpandedBytes('theme:sample@1:hash', 40);
  assert.throws(() => budget.reserveExpandedBytes('language:sample@1:hash', 1), ArchiveExtractionLimitError);
  assert.throws(() => budget.reserveExpandedBytes('plugin:sample@1:hash', 61), MarketplaceArtifactError);
  assert.ok(Object.isFrozen(budget));
});

test('rejected reservations consume no capacity and a smaller distinct release can recover', () => {
  const budget = createArchiveExtractionBudget(100);
  assert.throws(() => budget.reserveExpandedBytes('excessive', 101), ArchiveExtractionLimitError);
  budget.reserveExpandedBytes('accepted', 100);
});

test('malformed counts and excessive release cardinality fail before changing the budget', () => {
  for (const value of [0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER]) assert.throws(() => createArchiveExtractionBudget(value), TypeError);
  const budget = createArchiveExtractionBudget(MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES * MAX_EXTENSION_RUNTIME_RELEASES);
  for (const value of [0, -1, NaN, Infinity, 1.5, MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES + 1]) assert.throws(() => budget.reserveExpandedBytes('malformed', value), MarketplaceArtifactError);
  assert.throws(() => budget.reserveExpandedBytes('', 1), MarketplaceArtifactError);
  assert.throws(() => budget.reserveExpandedBytes('x'.repeat(513), 1), MarketplaceArtifactError);
  for (let index = 0; index < MAX_EXTENSION_RUNTIME_RELEASES; index += 1) budget.reserveExpandedBytes(`release-${index}`, 1);
  assert.throws(() => budget.reserveExpandedBytes('one-too-many', 1), ArchiveExtractionLimitError);
  budget.reserveExpandedBytes('release-0', 1);
});
