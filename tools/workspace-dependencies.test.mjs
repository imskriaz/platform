import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('workspace dependencies use one hoisted install for developer extensions', async () => {
  const workspace = await readFile(path.join(repositoryRoot, 'pnpm-workspace.yaml'), 'utf8');
  assert.match(workspace, /^nodeLinker: hoisted$/mu);
  assert.match(workspace, /^sharedWorkspaceLockfile: true$/mu);
  assert.match(workspace, /^preferWorkspacePackages: true$/mu);
  assert.match(workspace, /^  - ['"]plugins\/\*['"]$/mu);
});
