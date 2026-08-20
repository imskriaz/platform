import assert from 'node:assert/strict';
import test from 'node:test';
import { requestCookie, sessionCredential } from './credentials.ts';

test('reads bearer credentials before the host-only session cookie', () => {
  const request = new Request('http://localhost', {
    headers: {
      authorization: `Bearer ${'A'.repeat(43)}`,
      cookie: `other=value; alumnicommons_session=${'B'.repeat(43)}`,
    },
  });
  assert.equal(sessionCredential(request), 'A'.repeat(43));
  assert.equal(requestCookie(request, 'alumnicommons_session'), 'B'.repeat(43));
});

test('does not accept unrelated authorization schemes or cookie names', () => {
  const request = new Request('http://localhost', {
    headers: { authorization: 'Basic value', cookie: 'session=value' },
  });
  assert.equal(sessionCredential(request), '');
});
