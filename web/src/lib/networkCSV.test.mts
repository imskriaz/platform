import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNetworkCSV } from './networkCSV.ts';

test('exports the visible Network list fields as deterministic CSV', () => {
  assert.equal(
    buildNetworkCSV([
      {
        name: 'Alumni, "North"',
        domain: 'north.example.com',
        path: '/alumni',
        siteCount: 2,
        memberCount: 14,
      },
    ]),
    '"Network Title","Domain","Path","Sites","Members"\r\n' +
      '"Alumni, ""North""","north.example.com","/alumni","2","14"\r\n',
  );
});

test('neutralizes spreadsheet formulas in exported text', () => {
  const csv = buildNetworkCSV([
    { name: '=1+1', domain: '+example.com', path: '-path', siteCount: 0, memberCount: 0 },
  ]);

  assert.match(csv, /"'=1\+1","'\+example\.com","'-path"/);
});
