import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./PackagesWorkspace.tsx', import.meta.url), 'utf8');

test('uses a compact WordPress-style package and description table', () => {
  assert.match(source, /header: 'Package'/u);
  assert.match(source, /header: 'Description'/u);
  assert.match(source, /effectiveStateLabel\(item\).*sourceLabel\(item, scopeType\)/su);
  assert.match(source, /Version \{item\.version \|\| 'unavailable'\}/u);
  assert.doesNotMatch(source, /header: 'State'/u);
  assert.doesNotMatch(source, /header: 'Applied from'/u);
  assert.doesNotMatch(source, /<div className="min-h-6"/u);
});
