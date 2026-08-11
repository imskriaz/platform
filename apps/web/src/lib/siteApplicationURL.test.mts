import assert from 'node:assert/strict';
import test from 'node:test';
import { siteApplicationURL } from './siteApplicationURL.ts';

test('appends an application path to canonical domain, local, IPv4, and IPv6 URLs', () => {
  const cases = [
    ['https://myn.atebd.com/', 'https://myn.atebd.com/admin'],
    ['https://community.example.com/alumni', 'https://community.example.com/alumni/admin'],
    ['http://localhost:30/', 'http://localhost:30/admin'],
    ['http://192.168.1.10:8080/', 'http://192.168.1.10:8080/admin'],
    ['http://[fd00::1]:8080/community', 'http://[fd00::1]:8080/community/admin'],
  ];

  for (const [siteURL, expected] of cases) {
    assert.equal(siteApplicationURL(siteURL, '/admin'), expected);
  }
});

test('rejects unsafe Site URLs and application paths', () => {
  for (const siteURL of [
    'javascript:alert(1)',
    'https://user:secret@example.com/',
    'https://example.com/?next=x',
  ]) {
    assert.throws(() => siteApplicationURL(siteURL, '/admin'), /Site URL is invalid/);
  }
  assert.throws(
    () => siteApplicationURL('https://example.com/', '//attacker.example'),
    /Site URL is invalid/,
  );
});
