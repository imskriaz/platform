import assert from 'node:assert/strict';
import test from 'node:test';
import { compiledPackageCatalog } from './catalog.ts';

test('exposes immutable core post types and compiled language manifests', () => {
  const catalog = compiledPackageCatalog();

  assert.deepEqual(catalog.types().map(({ key }) => key), ['post', 'page']);
  assert.deepEqual(catalog.languages().map(({ key }) => key), ['english', 'bangla']);
  assert.equal(Object.isFrozen(catalog.types()), true);
  assert.equal(Object.isFrozen(catalog.languages()), true);
});
