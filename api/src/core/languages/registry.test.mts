import assert from 'node:assert/strict';
import test from 'node:test';
import { compiledLanguageRegistry } from './registry.ts';

test('loads the compiled Bangla catalog from its installed Language package', async () => {
  const catalog = await compiledLanguageRegistry().catalog('bn');

  assert.equal(catalog?.locale, 'bn');
  assert.equal(catalog?.messages.Dashboard, 'ড্যাশবোর্ড');
});
