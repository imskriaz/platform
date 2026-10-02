import assert from 'node:assert/strict';
import test from 'node:test';
import { Hooks } from './hooks.ts';

type TestActions = {
  saved: [identifier: string, revision: number];
  published: [identifier: string];
  'forms.saved': readonly [];
};

type TestFilters = {
  label: { value: string; args: [suffix: string] };
  title: { value: string; args: readonly [] };
  'forms.label': { value: string; args: readonly [] };
};

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test('aggregate invocation budget is shared across nested callbacks and resets for independent requests', async () => {
  const hooks = new Hooks<TestActions, TestFilters>({ maxInvocations: 2, invocationTimeoutMs: 100 });
  const consumed: boolean[] = [];
  const deadlines: number[] = [];
  hooks.addAction('published', (_id, context) => { deadlines.push(context.invocation.deadlineAt); consumed.push(context.invocation.consume()); });
  hooks.addAction('saved', async (id, _revision, context) => {
    deadlines.push(context.invocation.deadlineAt); consumed.push(context.invocation.consume());
    await hooks.doAction('published', id); consumed.push(context.invocation.consume());
  });
  hooks.freeze();
  await hooks.doAction('saved', '1', 1);
  await hooks.doAction('saved', '1', 2);
  assert.deepEqual(consumed, [true, true, false, true, true, false]);
  assert.equal(deadlines[0], deadlines[1]); assert.equal(deadlines[2], deadlines[3]);
});

test('invocation deadline rejects further budget admission and validates configured ceilings', async () => {
  assert.throws(() => new Hooks({ maxInvocations: 1001 }), /between/u);
  assert.throws(() => new Hooks({ invocationTimeoutMs: 0 }), /between/u);
  const hooks = new Hooks<TestActions, TestFilters>({ invocationTimeoutMs: 1 });
  let consume: (() => boolean) | undefined;
  hooks.addAction('published', (_id, context) => { consume = context.invocation.consume; }); hooks.freeze();
  await hooks.doAction('published', '1');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(consume!(), false);
});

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

test('aborts asynchronous callback execution when its deadline expires', async () => {
  const hooks = new Hooks<TestActions, TestFilters>({ callbackTimeoutMs: 10 });
  const completed = deferred();
  const observations: string[] = [];
  hooks.addAction('saved', async (_identifier, _revision, context) => {
    observations.push(`started:${hooks.current_action() ?? 'none'}`);
    await new Promise<void>((resolve) => context.signal.addEventListener('abort', () => {
      observations.push(`aborted:${hooks.current_action() ?? 'none'}`);
      resolve();
    }, { once: true }));
    completed.resolve();
  });
  hooks.freeze();
  await assert.rejects(
    hooks.doAction('saved', 'post-1', 1),
    /exceeded its execution time limit/u,
  );
  assert.equal(hooks.current_action(), undefined);
  await completed.promise;
  assert.deepEqual(observations, ['started:saved', 'aborted:saved']);
  assert.equal(hooks.current_action(), undefined);
});

test('drain aborts active callbacks and permanently rejects new work', async () => {
  const hooks = new Hooks<TestActions, TestFilters>({ callbackTimeoutMs: 1_000 });
  const entered = deferred();
  hooks.addAction('saved', async (_identifier, _revision, context) => {
    entered.resolve();
    await new Promise<void>((resolve) => context.signal.addEventListener('abort', () => resolve(), { once: true }));
  });
  hooks.freeze();

  const active = hooks.doAction('saved', 'post-1', 1);
  await entered.promise;
  await hooks.drain(100);
  await active;
  await assert.rejects(hooks.doAction('saved', 'post-2', 2), /is draining/u);
});

test('isolates current action across concurrent invocations', async () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  const savedEntered = deferred();
  const publishedEntered = deferred();
  const release = deferred();
  const observations: string[] = [];
  hooks.addAction('saved', async () => {
    observations.push(`saved:before:${hooks.current_action() ?? 'none'}`);
    savedEntered.resolve();
    await release.promise;
    observations.push(`saved:after:${hooks.current_action() ?? 'none'}`);
  });
  hooks.addAction('published', async () => {
    observations.push(`published:before:${hooks.current_action() ?? 'none'}`);
    publishedEntered.resolve();
    await release.promise;
    observations.push(`published:after:${hooks.current_action() ?? 'none'}`);
  });
  hooks.freeze();

  const saved = hooks.doAction('saved', 'post-1', 1);
  const published = hooks.doAction('published', 'post-2');
  await Promise.all([savedEntered.promise, publishedEntered.promise]);
  assert.equal(hooks.current_action(), undefined);
  release.resolve();
  await Promise.all([saved, published]);

  assert.deepEqual(observations, [
    'saved:before:saved',
    'published:before:published',
    'saved:after:saved',
    'published:after:published',
  ]);
});

test('isolates current filter across concurrent invocations', async () => {
  const hooks = new Hooks<TestActions, TestFilters>();
  const labelEntered = deferred();
  const titleEntered = deferred();
  const release = deferred();
  const observations: string[] = [];
  hooks.addFilter('label', async (value) => {
    observations.push(`label:before:${hooks.current_filter() ?? 'none'}`);
    labelEntered.resolve();
    await release.promise;
    observations.push(`label:after:${hooks.current_filter() ?? 'none'}`);
    return value;
  });
  hooks.addFilter('title', async (value) => {
    observations.push(`title:before:${hooks.current_filter() ?? 'none'}`);
    titleEntered.resolve();
    await release.promise;
    observations.push(`title:after:${hooks.current_filter() ?? 'none'}`);
    return value;
  });
  hooks.freeze();

  const label = hooks.applyFilters('label', 'label', '!');
  const title = hooks.applyFilters('title', 'title');
  await Promise.all([labelEntered.promise, titleEntered.promise]);
  assert.equal(hooks.current_filter(), undefined);
  release.resolve();
  assert.deepEqual(await Promise.all([label, title]), ['label', 'title']);
  assert.deepEqual(observations, [
    'label:before:label',
    'title:before:title',
    'label:after:label',
    'title:after:title',
  ]);
});

test('supports familiar hook names and accepted argument limits', async () => {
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

test('exposes bounded per-owner callback counts, failures, and timings without arguments', async () => {
  const hooks = new Hooks<TestActions, TestFilters>({ callbackTimeoutMs: 50 });
  const plugin = hooks.scope({ owner: 'plugin:forms', prefix: 'forms.', names: ['forms.saved', 'forms.label'] });
  plugin.addAction('forms.saved' as never, () => undefined);
  plugin.addFilter('forms.label' as never, (value: string) => `${value}!` as never);
  hooks.addAction('saved', () => { throw new Error('expected'); });
  hooks.freeze();
  await plugin.doAction('forms.saved');
  assert.equal(await plugin.applyFilters('forms.label', 'ok'), 'ok!');
  await assert.rejects(hooks.doAction('saved', 'post-1', 1), /expected/u);
  const metrics = hooks.metrics();
  assert.deepEqual(metrics.map(({ owner }) => owner), ['core', 'plugin:forms']);
  assert.deepEqual(metrics.find(({ owner }) => owner === 'plugin:forms'), {
    owner: 'plugin:forms', callbackCount: 2, actionCount: 1, filterCount: 1, failureCount: 0,
    totalDurationMs: metrics.find(({ owner }) => owner === 'plugin:forms')?.totalDurationMs,
  });
  assert.equal(metrics.find(({ owner }) => owner === 'core')?.failureCount, 1);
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
