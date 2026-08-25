import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminEntry.tsx', import.meta.url);

test('distinguishes package lifecycle query failures from inactive packages', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /error: profilePackage\.data \? null : profilePackage\.error/);
  assert.match(source, /error: membershipsPackage\.data \? null : membershipsPackage\.error/);
  assert.match(source, /if \(error\)[\s\S]*?<ErrorState[\s\S]*?onRetry=\{onRetry\}/);
  assert.match(source, /if \(enabled\) return workspace\(\);[\s\S]*?<AdminPermissionWorkspace/);
  assert.match(source, /onRetry: \(\) => profilePackage\.refetch\(\)/);
  assert.match(source, /onRetry: \(\) => membershipsPackage\.refetch\(\)/);
});
