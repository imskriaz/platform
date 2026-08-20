import assert from 'node:assert/strict';
import test from 'node:test';
import {
  crossSiteLoginURL,
  trustedBrowserHandoffURL,
} from './siteApplicationURL.ts';

test('builds a target-local login URL for a cross-Site handoff', () => {
  assert.equal(
    crossSiteLoginURL(
      'https://myn.tecnaa.org/community',
      'https://myn.atebd.com',
      '/admin',
    ),
    'https://myn.tecnaa.org/community/login?source_url=https%3A%2F%2Fmyn.atebd.com&next=%2Fadmin',
  );
});

test('accepts only the exact Site login route and requested handoff step', () => {
  const authorize =
    'https://myn.atebd.com/login?handoff=authorize&target_url=https%3A%2F%2Fmyn.tecnaa.org&state=x&code_challenge=y';
  assert.equal(
    trustedBrowserHandoffURL(authorize, 'https://myn.atebd.com', 'authorize'),
    authorize,
  );
  assert.equal(
    trustedBrowserHandoffURL(authorize, 'https://myn.atebd.com', 'exchange'),
    undefined,
  );
  assert.equal(
    trustedBrowserHandoffURL(
      'https://myn.atebd.com/login?handoff=authorize&target_url=https%3A%2F%2Fmyn.tecnaa.org&state=x',
      'https://myn.atebd.com',
      'authorize',
    ),
    undefined,
  );
  assert.equal(
    trustedBrowserHandoffURL(
      'https://myn.atebd.com.evil.example/login?handoff=authorize',
      'https://myn.atebd.com',
      'authorize',
    ),
    undefined,
  );
  assert.equal(
    trustedBrowserHandoffURL(
      'https://myn.atebd.com/auth/callback?handoff=authorize',
      'https://myn.atebd.com',
      'authorize',
    ),
    undefined,
  );
});
