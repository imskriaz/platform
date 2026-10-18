import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('clears stale resource data before a request identity change loads', async () => {
  const source = await readFile(new URL('./useAdminResource.ts', import.meta.url), 'utf8');
  const loading = source.indexOf('setLoading(true)');
  const clear = source.indexOf('setData(null)', loading);
  const load = source.indexOf('load(controller.signal).then', loading);
  assert.ok(loading >= 0 && clear > loading && load > clear);
});
