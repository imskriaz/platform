import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRuntimeCommand } from './runtime-command.ts';

test('bounded runtime commands preserve identity, reject stale/partial/oversize/malformed/missing markers and close files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'platform-command-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const command = join(root, 'shutdown');
  assert.equal(await readRuntimeCommand(undefined, 'current-runtime'), false);
  assert.equal(await readRuntimeCommand(command, undefined), false);
  assert.equal(await readRuntimeCommand(command, 'current-runtime'), false);
  assert.equal(await readRuntimeCommand(root, 'current-runtime'), false);
  for (const value of ['old-runtime', 'current', 'current-runtime'.repeat(100), new Uint8Array([0xff])]) {
    await writeFile(command, value);
    assert.equal(await readRuntimeCommand(command, 'current-runtime'), false);
  }
  await writeFile(command, 'current-runtime\n');
  assert.equal(await readRuntimeCommand(command, 'current-runtime'), true);
  assert.equal(await readRuntimeCommand(command, 'current-runtime'), true);
  assert.equal(await readRuntimeCommand(command, 'x'.repeat(1025)), false);
  const combinedWebIdentity = 'x'.repeat(400);
  await writeFile(command, combinedWebIdentity);
  assert.equal(await readRuntimeCommand(command, combinedWebIdentity), true);
  await rm(command);
  assert.equal(await readRuntimeCommand(command, 'current-runtime'), false);
});
