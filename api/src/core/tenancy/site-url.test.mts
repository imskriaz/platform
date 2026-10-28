import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidSiteURLError, normalizeSiteURL, parseAbsoluteSiteURL } from './site-url.ts';

test('derives routing fields from canonical Site URLs', () => {
  assert.deepEqual(parseAbsoluteSiteURL('http://my.ateb.localhost:3000/community'), {
    url: 'http://my.ateb.localhost:3000/community',
    origin: 'http://my.ateb.localhost:3000',
    pathPrefix: '/community',
    scheme: 'http',
    hostname: 'my.ateb.localhost',
    authority: 'my.ateb.localhost:3000',
  });
  assert.deepEqual(parseAbsoluteSiteURL('https://[2001:db8::1]:8443'), {
    url: 'https://[2001:db8::1]:8443',
    origin: 'https://[2001:db8::1]:8443',
    pathPrefix: '/',
    scheme: 'https',
    hostname: '2001:db8::1',
    authority: '[2001:db8::1]:8443',
  });
});

test('permits HTTP only for bounded development addresses', () => {
  for (const value of [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://10.2.3.4',
    'http://[fd00::1]:8080',
  ]) assert.doesNotThrow(() => parseAbsoluteSiteURL(value));

  for (const value of [
    'http://example.com',
    'https://user@example.com',
    'https://example.com/path?query=1',
    'https://example.com/../private',
    'https://example.com/%2e%2e/private',
    'localhost:3000',
  ]) assert.throws(() => parseAbsoluteSiteURL(value), InvalidSiteURLError);
});

test('normalizes scheme-less administrator input without weakening stored URL parsing', () => {
  assert.equal(normalizeSiteURL('localhost:3000').url, 'http://localhost:3000');
  assert.equal(normalizeSiteURL('[::1]:3000').url, 'http://[::1]:3000');
  assert.equal(normalizeSiteURL('[fd00::1]:3000').url, 'http://[fd00::1]:3000');
  assert.equal(normalizeSiteURL('[2001:db8::1]:3000').url, 'https://[2001:db8::1]:3000');
  assert.equal(normalizeSiteURL('www.example.com').url, 'https://www.example.com');
  assert.throws(() => parseAbsoluteSiteURL('localhost:3000'), InvalidSiteURLError);
});

test('rejects URL forms and paths that cannot be stored or resolved under the database contract', () => {
  for (const value of ['https:example.com', 'https:/example.com', 'https:///example.com',
    'https://example.com/a b', 'https://example.com/a<b', 'https://example.com/a`b',
    'https://example.com/team@work', 'https://[::ffff:127.0.0.1]',
    `https://example.com/${'a'.repeat(2_048)}`]) {
    assert.throws(() => parseAbsoluteSiteURL(value), InvalidSiteURLError, value);
  }
  assert.equal(parseAbsoluteSiteURL(`https://example.com/${'a'.repeat(2_047)}`).pathPrefix.length, 2_048);
});
