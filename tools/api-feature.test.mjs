import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runApiFeatureTool, adminTermOperationIds } from './api-feature.mjs';

async function target(t) {
  const parent = await mkdtemp(path.join(tmpdir(), 'platform-api-reference-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  return path.join(parent, 'reference');
}

test('API preflight rejects unsupported options and dry-run does not reserve a target', async (t) => {
  const root = await target(t);
  for (const args of [[], ['--family', 'invented'], ['--family', 'admin-terms', '--dry-run', 'yes'], ['--family', 'admin-terms', '--permission', 'invented']]) {
    await assert.rejects(runApiFeatureTool(['create', '--root', root, ...args]));
    await assert.rejects(access(root), { code: 'ENOENT' });
  }
  const plan = await runApiFeatureTool(['create', '--family', 'admin-terms', '--root', root, '--dry-run', 'true']);
  assert.equal(plan.dryRun, true);
  assert.ok(plan.files.some(({ name }) => name === 'feature.mts'));
  assert.ok(plan.files.some(({ name }) => name === 'common.test.mts'));
  await assert.rejects(access(root), { code: 'ENOENT' });
});

test('generated API reference uses real contract, HTTP, service and repository boundaries', async (t) => {
  const root = await target(t);
  await runApiFeatureTool(['create', '--family', 'admin-terms', '--root', root]);
  const source = await readFile(path.join(root, 'feature.mts'), 'utf8');
  for (const operation of adminTermOperationIds) assert.ok(source.includes(`${operation}Operation`));
  assert.match(source, /generated\/openapi\.ts/u);
  const commandEnvironment = { ...process.env };
  delete commandEnvironment.NODE_TEST_CONTEXT;
  const commonOutput = execFileSync(process.execPath, ['--test', '--test-reporter=tap', 'common.test.mts'], {
    cwd: root, env: commandEnvironment, stdio: 'pipe', encoding: 'utf8', timeout: 90_000,
  });
  assert.match(commonOutput, /common: CRUD persistence, pagination and conflicts/u);
  assert.match(commonOutput, /common: malformed bodies and queries preserve the row/u);
  assert.match(commonOutput, /common: authentication, scope and dependency recovery/u);
  assert.match(commonOutput, /# tests 3\b/u);
  assert.match(commonOutput, /# fail 0\b/u);
  for (const command of ['check', 'check-types', 'test']) {
    const output = execFileSync(process.execPath, ['.platform-tool.mjs', command], {
      cwd: root, env: commandEnvironment, stdio: 'pipe', encoding: 'utf8', timeout: 90_000,
    });
    if (command === 'check') assert.match(output, /AdminTerms reference imports current contracts and owner implementations/u);
    if (command === 'test') {
      assert.match(output, /(?:# |ℹ )tests 6\b/u);
      assert.match(output, /(?:# |ℹ )fail 0\b/u);
    }
  }
  await assert.rejects(runApiFeatureTool(['create', '--family', 'admin-terms', '--root', root]), { code: 'EEXIST' });
  assert.equal(await readFile(path.join(root, 'feature.mts'), 'utf8'), source);
});
