import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runManagedStart } from './managed-start-lifetime.mjs';

test('publishes one artifact but keeps start pending until every registered effect settles', async () => {
  const order: string[] = [];
  let finish!: () => void;
  let context: { waitUntil(work: Promise<void>): void };
  const work = new Promise<void>((resolve) => { finish = resolve; });
  const result = runManagedStart(async (execution) => {
    context = execution; execution.waitUntil(work); return 'artifact';
  }, new AbortController().signal, Date.now() + 1_000, async (value) => {
    assert.equal(value, 'artifact'); order.push('published');
  }).then((value) => { order.push('settled'); return value; });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(order, ['published']);
  assert.throws(() => context.waitUntil(Promise.resolve()), { code: 'invocation.background_invalid' });
  finish(); assert.equal(await result, 'artifact'); assert.deepEqual(order, ['published', 'settled']);
});

test('registration is bounded and rejects malformed work', async () => {
  await assert.rejects(runManagedStart(async (context) => {
    assert.throws(() => context.waitUntil(null as never), { code: 'invocation.background_invalid' });
    for (let index = 0; index < 8; index += 1) context.waitUntil(Promise.resolve());
    context.waitUntil(Promise.resolve()); return null;
  }, new AbortController().signal, Date.now() + 1_000, async () => undefined), { code: 'invocation.background_invalid' });
});

test('background and publication failures propagate after all owned work settles', async () => {
  const failure = new Error('failed');
  for (const publishFails of [false, true]) {
    let completed = false;
    await assert.rejects(runManagedStart(async (context) => {
      context.waitUntil(Promise.reject(failure));
      context.waitUntil(Promise.resolve().then(() => { completed = true; })); return null;
    }, new AbortController().signal, Date.now() + 1_000, async () => { if (publishFails) throw failure; }), failure);
    assert.equal(completed, true);
  }
});

test('plain starts retain their result and background work requires progress support', async () => {
  assert.equal(await runManagedStart(async () => 'done', new AbortController().signal, Date.now() + 1_000), 'done');
  await assert.rejects(runManagedStart(async (context) => {
    context.waitUntil(Promise.resolve()); return 'artifact';
  }, new AbortController().signal, Date.now() + 1_000), { code: 'invocation.progress_unavailable' });
});

test('cancellation and original deadline reject before publication or after background settlement', async () => {
  const controller = new AbortController(); let published = false;
  await assert.rejects(runManagedStart(async (context) => {
    context.waitUntil(Promise.resolve().then(() => { controller.abort(new Error('cancelled')); }));
    return 'artifact';
  }, controller.signal, Date.now() + 1_000, async () => { published = true; }), /cancelled/);
  assert.equal(published, false);
  await assert.rejects(runManagedStart(async () => null, new AbortController().signal, Date.now() - 1, async () => undefined), { code: 'invocation.timeout' });
});
