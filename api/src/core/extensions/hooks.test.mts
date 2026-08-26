import assert from 'node:assert/strict';
import test from 'node:test';
import { Hooks } from './hooks.ts';

type TestActions = {
  saved: [identifier: string, revision: number];
};

type TestFilters = {
  label: { value: string; args: [suffix: string] };
};

test('runs actions by priority and then registration order with their arguments', async () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  const calls: string[] = [];
  hooks.addAction('saved', (identifier, revision) => {
    calls.push(`middle:${identifier}:${revision}`);
  });
  hooks.addAction('saved', async (identifier) => {
    await Promise.resolve();
    calls.push(`first:${identifier}`);
  }, 5);
  hooks.addAction('saved', (identifier) => {
    calls.push(`last:${identifier}`);
  });
  hooks.freeze();

  await hooks.doAction('saved', 'post-1', 3);

  assert.deepEqual(calls, ['first:post-1', 'middle:post-1:3', 'last:post-1']);
});

test('chains typed filter values through synchronous and asynchronous callbacks', async () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  hooks.addFilter('label', (value) => value.toUpperCase(), 5);
  hooks.addFilter('label', async (value, suffix) => {
    await Promise.resolve();
    return `${value}${suffix}`;
  }, 10);
  hooks.freeze();

  assert.equal(await hooks.applyFilters('label', 'alumni', '!'), 'ALUMNI!');
});

test('treats the same callback and priority as a duplicate and removes exact registrations', () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  const action = () => undefined;
  const filter = (value: string) => value;

  assert.equal(hooks.addAction('saved', action, 5), true);
  assert.equal(hooks.addAction('saved', action, 5), false);
  assert.equal(hooks.addAction('saved', action, 10), true);
  assert.equal(hooks.addFilter('label', filter, 5), true);
  assert.equal(hooks.addFilter('label', filter, 5), false);
  assert.equal(hooks.callbackCount, 3);
  assert.equal(hooks.removeAction('saved', action, 7), false);
  assert.equal(hooks.removeAction('saved', action, 5), true);
  assert.equal(hooks.removeAction('saved', action, 5), false);
  assert.equal(hooks.removeFilter('label', filter, 10), false);
  assert.equal(hooks.removeFilter('label', filter, 5), true);
  assert.equal(hooks.removeFilter('label', filter, 5), false);
  assert.equal(hooks.callbackCount, 1);
});

test('propagates action and filter exceptions', async () => {
  const actionHooks = new Hooks<TestActions, TestFilters>();
  actionHooks.addAction('saved', () => {
    throw new Error('action failed');
  });
  actionHooks.freeze();
  await assert.rejects(actionHooks.doAction('saved', 'post-1', 1), /action failed/u);

  const filterHooks = new Hooks<TestActions, TestFilters>();
  filterHooks.addFilter('label', async () => {
    throw new Error('filter failed');
  });
  filterHooks.freeze();
  await assert.rejects(filterHooks.applyFilters('label', 'alumni', '!'), /filter failed/u);
});

test('bounds registrations and freezes the registry before runtime execution', async () => {
  const hooks = new Hooks<TestActions, TestFilters>({ maxCallbacks: 2 });
  const first = () => undefined;
  const second = () => undefined;
  hooks.addAction('saved', first);
  hooks.addAction('saved', second);

  assert.throws(() => hooks.addAction('saved', () => undefined), /cannot exceed 2 callbacks/u);
  await assert.rejects(hooks.doAction('saved', 'post-1', 1), /must be frozen/u);

  hooks.freeze();
  hooks.freeze();
  assert.equal(hooks.isFrozen, true);
  assert.throws(() => hooks.removeAction('saved', first), /is frozen/u);
  await hooks.doAction('saved', 'post-1', 1);
});

test('validates registry limits, hook names, and priorities', () => {
  assert.throws(() => new Hooks({ maxCallbacks: 0 }), /positive safe integer/u);
  assert.throws(() => new Hooks({ callbackTimeoutMs: 60_001 }), /between 1 and 60000/u);

  const hooks = new Hooks<Record<string, readonly unknown[]>, TestFilters>();
  assert.throws(() => hooks.addAction('', () => undefined), /between 1 and 160/u);
  assert.throws(() => hooks.addAction('a'.repeat(161), () => undefined), /between 1 and 160/u);
  assert.throws(() => hooks.addAction('saved', () => undefined, 1.5), /safe integer/u);
});

test('bounds asynchronous callback execution', async () => {
  const hooks = new Hooks<TestActions, TestFilters>({ callbackTimeoutMs: 5 });
  hooks.addAction('saved', async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  hooks.freeze();
  await assert.rejects(
    hooks.doAction('saved', 'post-1', 1),
    /exceeded its execution time limit/u,
  );
});

test('supports WordPress-shaped names and accepted argument limits', async () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  const seen: string[] = [];
  const filter = (value: string) => `${value}!`;
  hooks.add_action('saved', (identifier) => { seen.push(identifier); }, 10, 1);
  hooks.add_filter('label', filter, 10, 1);
  hooks.freeze();

  await hooks.do_action('saved', 'post-1', 3);
  assert.equal(await hooks.apply_filters('label', 'alumni', '?'), 'alumni!');
  assert.equal(await hooks.apply_filters_ref_array('label', ['alumni', '?']), 'alumni!');
  assert.deepEqual(seen, ['post-1']);
  assert.equal(hooks.has_action('saved'), 10);
  assert.equal(hooks.has_filter('label'), 10);
  assert.equal(hooks.has_filter('label', filter), 10);
  assert.equal(hooks.did_action('saved'), 1);
  assert.equal(hooks.doing_action(), false);
  assert.equal(hooks.current_action(), undefined);
});

test('scoped remove-all operations cannot remove another owner\'s callbacks', () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  const core = hooks.scope({ owner: 'core', prefix: 'core.' });
  const pluginHooks = hooks.scope({ owner: 'plugin:forms', prefix: 'forms.' });
  const coreCallback = () => undefined;
  const pluginCallback = () => undefined;
  core.addAction('core.saved' as never, coreCallback as never);
  pluginHooks.addAction('forms.saved' as never, pluginCallback as never);
  pluginHooks.remove_all_actions();
  assert.equal(hooks.callbackCount, 1);
  assert.equal(hooks.hasAction('core.saved' as never), 10);
});
