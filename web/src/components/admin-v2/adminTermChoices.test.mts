import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminTerm } from '@platform/api-client';
import { mergeTermChoices, resolveTagNames, selectedTermReferences } from './adminTermChoices.ts';

const term = (id: string, change: Partial<AdminTerm> = {}): AdminTerm => ({ id, network_id: '1', inherited: false,
  translation_group_id: id, taxonomy: 'category', locale: 'en', name: `Category ${id}`, slug: `category-${id}`,
  status: 'active', sort_order: 0, post_count: 0, created_at: '2026-10-11T00:00:00Z', updated_at: '2026-10-11T00:00:00Z',
  revision: 'a'.repeat(43), ...change });

test('paged choices retain a selected detail and created term outside the page without accepting wrong locale, family or disabled defaults', () => {
  const retained = [term('101'), term('102', { locale: 'bn' }), term('103', { taxonomy: 'tag' })];
  const page = [term('1'), term('101', { name: 'Current name' })];
  const choices = mergeTermChoices('category', 'en', page, retained, term('201'));
  assert.deepEqual(choices.map(item => item.id), ['101', '201', '1']);
  assert.equal(choices[0].name, 'Current name');
  assert.equal(retained[0].name, 'Category 101');
  assert.deepEqual(mergeTermChoices('category', 'en', [], [], term('202', { status: 'inactive' }), true), []);
  assert.deepEqual(mergeTermChoices('category', 'en', [], [], term('203', { taxonomy: 'tag' }), true), []);
  assert.deepEqual(mergeTermChoices('category', 'en', [], [], term('204', { locale: 'bn' }), true), []);
  assert.equal(mergeTermChoices('category', 'en', [], [], term('205', { locale: 'bn', translation_missing: true })).length, 1);
});

test('existing selected tag names deduplicate without writes and a first-write failure consumes no draft', async () => {
  let writes = 0;
  const existing = term('1', { taxonomy: 'tag', name: 'Known' });
  const resolved = await resolveTagNames(' known ,Known,known ', ['1'], [existing], async () => {
    writes++; throw new Error('Unexpected write');
  }, () => true);
  assert.deepEqual(resolved.ids, ['1']); assert.equal(resolved.remaining, ''); assert.equal(writes, 0);
  const failed = await resolveTagNames('Missing, Later', ['1'], [existing], async () => {
    writes++; throw new Error('Unavailable');
  }, () => true);
  assert.deepEqual(failed.ids, ['1']); assert.equal(failed.remaining, 'Missing, Later'); assert.ok(failed.error);
  assert.equal(writes, 1);
});

test('assigned snapshots remain visible and removable outside the current page but never become new choice records', () => {
  const snapshot = { id: '201', name: 'Assigned outside page', slug: 'assigned' };
  const choices = [term('1')];
  assert.deepEqual(selectedTermReferences(['201', '1', '201'], [snapshot], choices), [snapshot, choices[0]]);
  assert.deepEqual(selectedTermReferences(['1'], [snapshot], choices), choices);
  assert.deepEqual(choices.map(item => item.id), ['1']);
  assert.deepEqual(selectedTermReferences(['404'], [], []), []);
});

test('partial tag failure preserves successful selections and retries only unfinished names', async () => {
  const calls: string[] = [];
  const created: AdminTerm[] = [];
  const failure = new Error('provider failed');
  const first = await resolveTagNames('One, Two, Three', [], [], async name => {
    calls.push(name); if (name === 'Two') throw failure;
    const result = term('101', { taxonomy: 'tag', name }); created.push(result); return result;
  }, () => true);
  assert.deepEqual(first, { ids: ['101'], remaining: 'Two, Three', error: failure });
  const retry = await resolveTagNames(first.remaining, first.ids, created, async name => {
    calls.push(name); return term(String(102 + calls.length), { taxonomy: 'tag', name });
  }, () => true);
  assert.equal(retry.ids.length, 3); assert.equal(retry.remaining, ''); assert.equal(retry.error, undefined);
  assert.deepEqual(calls, ['One', 'Two', 'Two', 'Three']);
});

test('tag batches bound writes at selection capacity and stop after a scope change without consuming the remaining draft', async () => {
  const initial = Array.from({ length: 99 }, (_, index) => String(index + 1));
  let writes = 0;
  const full = await resolveTagNames('Last, Excess', initial, [], async name => {
    writes++; return term('100', { name });
  }, () => true);
  assert.equal(full.ids.length, 100); assert.equal(full.remaining, 'Excess'); assert.equal(writes, 1);
  let active = true;
  const changed = await resolveTagNames('Old scope, Next', [], [], async name => {
    writes++; active = false; return term('101', { name });
  }, () => active);
  assert.deepEqual(changed.ids, []); assert.equal(changed.remaining, 'Old scope, Next'); assert.equal(writes, 2);
  const names = Array.from({ length: 21 }, (_, index) => `Tag${index}`);
  let sequence = 0;
  const bounded = await resolveTagNames(names.join(','), [], [], async name => term(String(++sequence), { name }), () => true);
  assert.equal(sequence, 20); assert.equal(bounded.remaining, 'Tag20');
});
