import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey, formCreationCommandExpiry, formCreationCommandPolicy } from './form-creation-command.ts';

const now = 1_791_158_400_000;

test('Form creation and duplication UUIDv7 identities retain immutable time and independent randomness', () => {
  const keys = Array.from({ length: 256 }, () => createFormCreationCommandKey(now));
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) {
    assert.match(key, /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u);
    assert.equal(Number.parseInt(key.slice(0, 13).replace('-', ''), 16), now);
    assert.equal(formCreationCommandExpiry(key, now), now + formCreationCommandPolicy.lifetimeMs);
  }
});

test('creation and duplication retries, reloads and pruning cannot extend a command deadline', () => {
  const key = createFormCreationCommandKey(now);
  const deadline = now + formCreationCommandPolicy.lifetimeMs;
  for (const clock of [now, now + 1, now + 3_600_000, deadline - 1]) {
    assert.equal(formCreationCommandExpiry(key, clock), deadline);
  }
  for (const clock of [deadline, deadline + 1, deadline + formCreationCommandPolicy.lifetimeMs]) {
    assert.equal(formCreationCommandExpiry(key, clock), null);
  }
});

test('future skew is bounded and malformed identities or clocks never authorize replay', () => {
  const policy = formCreationCommandPolicy;
  assert.equal(formCreationCommandExpiry(createFormCreationCommandKey(now + policy.futureSkewMs), now), now + policy.futureSkewMs + policy.lifetimeMs);
  assert.equal(formCreationCommandExpiry(createFormCreationCommandKey(now + policy.futureSkewMs + 1), now), null);
  const key = createFormCreationCommandKey(now);
  for (const input of [null, {}, '', crypto.randomUUID(), key.toUpperCase(), `${key}x`, ` ${key}`, key.slice(0, 14) + '6' + key.slice(15), key.slice(0, 19) + '0' + key.slice(20)]) {
    assert.equal(formCreationCommandExpiry(input, now), null);
  }
  for (const clock of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 48, Number.MAX_SAFE_INTEGER]) {
    assert.equal(formCreationCommandExpiry(key, clock), null);
    assert.throws(() => createFormCreationCommandKey(clock));
  }
  assert.equal(formCreationCommandExpiry(createFormCreationCommandKey(0), 0), policy.lifetimeMs);
  assert.equal(formCreationCommandExpiry(createFormCreationCommandKey(2 ** 48 - 1), 2 ** 48 - 1), 2 ** 48 - 1 + policy.lifetimeMs);
  assert.equal(Object.isFrozen(policy), true);
  assert.equal(policy.requestTimeoutMs, 30_000);
});
