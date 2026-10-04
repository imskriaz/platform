import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormDuplicationCommandKey, formDuplicationCommandExpiry, formDuplicationCommandPolicy } from './form-duplication-command.ts';

const now = 1_791_158_400_000;

test('native UUIDv7 identities retain their creation time and independent random bits', () => {
  const keys = Array.from({ length: 256 }, () => createFormDuplicationCommandKey(now));
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) {
    assert.match(key, /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u);
    assert.equal(Number.parseInt(key.slice(0, 13).replace('-', ''), 16), now);
    assert.equal(formDuplicationCommandExpiry(key, now), now + formDuplicationCommandPolicy.lifetimeMs);
  }
});

test('retry, reload and metadata pruning cannot extend a command deadline', () => {
  const key = createFormDuplicationCommandKey(now);
  const deadline = now + formDuplicationCommandPolicy.lifetimeMs;
  for (const clock of [now, now + 1, now + 3_600_000, deadline - 1]) {
    assert.equal(formDuplicationCommandExpiry(key, clock), deadline);
  }
  for (const clock of [deadline, deadline + 1, deadline + formDuplicationCommandPolicy.lifetimeMs]) {
    assert.equal(formDuplicationCommandExpiry(key, clock), null);
  }
});

test('future skew is bounded and malformed identities or clocks never authorize replay', () => {
  const policy = formDuplicationCommandPolicy;
  assert.equal(formDuplicationCommandExpiry(createFormDuplicationCommandKey(now + policy.futureSkewMs), now), now + policy.futureSkewMs + policy.lifetimeMs);
  assert.equal(formDuplicationCommandExpiry(createFormDuplicationCommandKey(now + policy.futureSkewMs + 1), now), null);
  const key = createFormDuplicationCommandKey(now);
  for (const input of [null, {}, '', crypto.randomUUID(), key.toUpperCase(), `${key}x`, ` ${key}`, key.slice(0, 14) + '6' + key.slice(15), key.slice(0, 19) + '0' + key.slice(20)]) {
    assert.equal(formDuplicationCommandExpiry(input, now), null);
  }
  for (const clock of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 48, Number.MAX_SAFE_INTEGER]) {
    assert.equal(formDuplicationCommandExpiry(key, clock), null);
    assert.throws(() => createFormDuplicationCommandKey(clock));
  }
  assert.equal(formDuplicationCommandExpiry(createFormDuplicationCommandKey(0), 0), policy.lifetimeMs);
  assert.equal(formDuplicationCommandExpiry(createFormDuplicationCommandKey(2 ** 48 - 1), 2 ** 48 - 1), 2 ** 48 - 1 + policy.lifetimeMs);
  assert.equal(Object.isFrozen(policy), true);
  assert.equal(policy.requestTimeoutMs, 30_000);
});
