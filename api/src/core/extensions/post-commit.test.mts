import assert from 'node:assert/strict';
import test from 'node:test';
import { runPostCommitAction } from './post-commit.ts';

test('post-commit action completes when the hook succeeds', async () => {
  let calls = 0;
  await runPostCommitAction(async () => { calls += 1; });
  assert.equal(calls, 1);
});

test('post-commit hook failure is swallowed with a fixed argument-free diagnostic', async () => {
  const errors: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    await runPostCommitAction(async () => { throw new Error('private hook detail'); });
  } finally {
    console.error = original;
  }
  assert.deepEqual(errors, [['Post-commit hook failed after durable mutation.']]);
});

test('missing optional hook is a successful no-op', async () => {
  await runPostCommitAction(() => undefined);
});
