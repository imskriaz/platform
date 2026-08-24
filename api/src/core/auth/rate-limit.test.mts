import assert from 'node:assert/strict';
import test from 'node:test';
import { PasswordAttemptLimiter, passwordRequestClientKey } from './rate-limit.ts';

test('bounds password attempts by both Site and request client without storing unbounded history', () => {
  let now = 1_000;
  const limiter = new PasswordAttemptLimiter(3, 1_000, 2, 5_000, { now: () => now });

  assert.equal(limiter.consume('31', '192.0.2.1').allowed, true);
  assert.equal(limiter.consume('31', '192.0.2.1').allowed, true);
  assert.deepEqual(limiter.consume('31', '192.0.2.1'), { allowed: false, retryAfterSeconds: 5 });
  assert.equal(limiter.consume('31', '192.0.2.2').allowed, false);

  now += 1_001;
  assert.equal(limiter.consume('31', '192.0.2.2').allowed, true);
  assert.equal(limiter.consume('32', '192.0.2.1').allowed, true);
});

test('uses only bounded syntactically valid forwarding addresses as the client partition', () => {
  assert.equal(passwordRequestClientKey(new Request('https://example.test', {
    headers: { 'x-forwarded-for': '192.0.2.10, 10.0.0.1' },
  })), '192.0.2.10');
  assert.equal(passwordRequestClientKey(new Request('https://example.test', {
    headers: { 'x-forwarded-for': 'attacker-controlled', 'x-real-ip': '2001:db8::1' },
  })), '2001:db8::1');
  assert.equal(passwordRequestClientKey(new Request('https://example.test')), 'unattributed');
});
