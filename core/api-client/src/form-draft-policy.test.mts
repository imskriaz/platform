import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormDraftToken, formDraftExpiry, formDraftPolicy } from './form-draft-policy.ts';

test('resume tokens retain their original expiry after storage cleanup and reboot', () => {
  const created = Date.UTC(2026, 9, 5);
  const token = createFormDraftToken(created);
  assert.equal(token.length, 50);
  assert.equal(formDraftExpiry(token, created), created + formDraftPolicy.lifetimeMs);
  assert.equal(formDraftExpiry(token, created + formDraftPolicy.lifetimeMs - 1), created + formDraftPolicy.lifetimeMs);
  assert.equal(formDraftExpiry(token, created + formDraftPolicy.lifetimeMs), null);
});

test('rejects malformed and future resume identities without generating replacement identity', () => {
  const now = Date.UTC(2026, 9, 5);
  assert.equal(formDraftExpiry(crypto.randomUUID(), now), null);
  assert.equal(formDraftExpiry(createFormDraftToken(now + formDraftPolicy.futureSkewMs + 1), now), null);
  assert.equal(formDraftExpiry(createFormDraftToken(now).toUpperCase(), now), null);
  assert.equal(formDraftExpiry(null, now), null);
  assert.throws(() => createFormDraftToken(NaN));
});
