import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./views.ts', import.meta.url), 'utf8');

test('public Marketplace surfaces identify community packages as independently published', () => {
  assert.match(source, /Community packages are independently published\./u);
  assert.match(source, /Review does not mean AlumniCommons or an external service endorses a package\./u);
  assert.match(source, /Independently published by/u);
  assert.match(source, /Marketplace review is not an endorsement\./u);
});
