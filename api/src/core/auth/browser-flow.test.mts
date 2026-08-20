import assert from 'node:assert/strict';
import test from 'node:test';
import { generateToken } from './crypto.ts';
import {
  InvalidBrowserFlowError,
} from './errors.ts';
import {
  exactSiteURL,
  parseHandoffCode,
  pkceChallenge,
  safeReturnPath,
  signBrowserFlow,
  verifyBrowserFlow,
} from './browser-flow.ts';

test('signs a bound and expiring browser flow', () => {
  const key = Buffer.from('0123456789abcdef0123456789abcdef');
  const state = generateToken();
  const verifier = generateToken();
  const signed = signBrowserFlow({
    version: 1,
    expiresAt: 1_800_000_300,
    state,
    verifier,
    returnPath: '/admin?view=sites',
    sourceURL: 'http://my.ateb.localhost:3000',
    targetURL: 'http://alumnicommons.localhost:3000',
    targetOrigin: 'http://alumnicommons.localhost:3000',
    networkId: '3',
    siteId: '31',
  }, key);

  const flow = verifyBrowserFlow(signed, key, 1_800_000_000_000);
  assert.equal(flow.state, state);
  assert.equal(flow.verifier, verifier);
  assert.equal(flow.returnPath, '/admin?view=sites');
  assert.throws(() => verifyBrowserFlow(`${signed}x`, key, 1_800_000_000_000), InvalidBrowserFlowError);
  assert.throws(() => verifyBrowserFlow(signed, key, 1_800_000_301_000), InvalidBrowserFlowError);
});

test('validates exact Site URLs, return paths, PKCE, and handoff codes', () => {
  assert.equal(exactSiteURL('http://my.ateb.localhost:3000').origin, 'http://my.ateb.localhost:3000');
  assert.equal(safeReturnPath('/admin?view=sites'), '/admin?view=sites');
  for (const value of ['https://evil.example', '//evil.example', '/\\evil', '/%2f%2fevil', '/../private']) {
    assert.throws(() => safeReturnPath(value), InvalidBrowserFlowError);
  }
  const secret = generateToken();
  assert.equal(pkceChallenge(secret).length, 43);
  assert.deepEqual(parseHandoffCode(`17.${secret}`), { id: '17', secret });
  assert.throws(() => parseHandoffCode(`0.${secret}`), InvalidBrowserFlowError);
});
