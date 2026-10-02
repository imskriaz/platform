import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverRuntimeAssets } from './server-runtime-assets.ts';
import { serverRuntimeAssetSources, writeServerRuntimeAssets } from './server-runtime-assets.mjs';

const commandReference = "'../../../../core/extensions/src/plugin-command-identity.mjs'";
const supervisorURL = new URL('../../api/src/core/plugins/supervisor.ts', import.meta.url);

test('deployment emits self-contained worker imports and unchanged canonical policy/identity modules', () => {
  const emitted = serverRuntimeAssetSources();
  assert.deepEqual(emitted.map(({ fileName }) => fileName), [
    'isolated-plugin-worker.mjs', 'plugin-sql-policy.mjs', 'plugin-command-identity.mjs',
  ]);
  const sources = new Map(emitted.map(({ fileName, source }) => [fileName, source]));
  assert.equal(sources.get('plugin-sql-policy.mjs'), readFileSync(new URL('../../api/src/core/plugins/plugin-sql-policy.mjs', import.meta.url), 'utf8'));
  assert.equal(sources.get('plugin-command-identity.mjs'), readFileSync(new URL('../../core/extensions/src/plugin-command-identity.mjs', import.meta.url), 'utf8'));
  const originalWorker = readFileSync(new URL('../../api/src/core/plugins/isolated-plugin-worker.mjs', import.meta.url), 'utf8');
  assert.equal(sources.get('isolated-plugin-worker.mjs'), originalWorker.replace(commandReference, "'./plugin-command-identity.mjs'"));
  assert.match(sources.get('isolated-plugin-worker.mjs'), /from '\.\/plugin-sql-policy\.mjs'/u);
  assert.doesNotMatch(sources.get('isolated-plugin-worker.mjs'), /\.\.\/\.\.\/.*core\/extensions/u);
});

test('sealed runtime files retain canonical bytes in the actual deployment directory', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-server-assets-'));
  try {
    writeServerRuntimeAssets(directory);
    for (const { fileName, source } of serverRuntimeAssetSources()) {
      assert.equal(readFileSync(path.join(directory, fileName), 'utf8'), source);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('supervisor keeps exact local permission paths and fails closed on changed command source references', () => {
  const plugin = serverRuntimeAssets();
  const id = fileURLToPath(supervisorURL);
  const original = readFileSync(supervisorURL, 'utf8');
  const result = plugin.transform(original, id);
  assert.equal(result.code, original.replace(commandReference, "'./plugin-command-identity.mjs'"));
  for (const permission of ['WORKER_PATH', 'SQL_POLICY_PATH', 'COMMAND_IDENTITY_PATH']) {
    assert.ok(result.code.includes('`--allow-fs-read=${' + permission + '}`'));
  }
  assert.equal(plugin.transform(original, id + '.unrelated'), undefined);
  assert.throws(() => plugin.transform(original.replace(commandReference, "'./unexpected.mjs'"), id), /one declared source reference/u);
  assert.throws(() => plugin.transform(original + '\n' + commandReference, id), /one declared source reference/u);
});
