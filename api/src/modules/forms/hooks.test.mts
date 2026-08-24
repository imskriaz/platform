import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormsHooks } from './hooks.ts';

test('executes module filters in priority order and freezes after boot', async () => {
  const calls: string[] = [];
  const hooks = createFormsHooks([
    (registry) => {
      registry.addFilter('forms.submission.beforeValidate', (input) => {
        calls.push('late');
        return { ...input, answers: [...input.answers, { field_key: 'late', occurrence_path: [], value: true }] };
      }, 20);
      registry.addFilter('forms.submission.beforeValidate', (input) => {
        calls.push('early');
        return input;
      }, 5);
    },
  ]);

  const result = await hooks.applyFilters(
    'forms.submission.beforeValidate',
    { revision: 'A'.repeat(43), answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }] },
    { tenant: {} as never, actor: {} as never, slug: 'example' },
  );
  assert.deepEqual(calls, ['early', 'late']);
  assert.equal(result.answers.length, 2);
  assert.equal(hooks.isFrozen, true);
  assert.throws(
    () => hooks.addFilter('forms.submission.beforeValidate', (input) => input),
    /frozen/u,
  );
});

test('rejects module callbacks outside the module namespace', () => {
  assert.throws(() => createFormsHooks([
    (registry) => registry.addAction('core.posts.public.list' as never, (() => undefined) as never),
  ]), /outside the forms\./u);
});
