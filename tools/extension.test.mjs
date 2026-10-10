import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdir, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runExtensionTool } from './extension.mjs';
import { MAX_MARKETPLACE_ARTIFACT_BYTES } from '@platform/marketplace-client';

test('scaffolds, checks, packs, and inspects one declarative Theme', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-extension-tool-'));
  const root = path.join(directory, 'sample-theme');
  try {
    const created = await runExtensionTool(['create', '--family', 'theme', '--root', root, '--key', 'sample-theme', '--name', 'Sample Theme', '--author', 'Test Author']);
    assert.equal(created.key, 'sample-theme');
    await assert.doesNotReject(runExtensionTool(['check', '--family', 'theme', '--root', root]));
    const packed = await runExtensionTool(['pack', '--family', 'theme', '--root', root]);
    assert.match(packed.outputPath, /sample-theme-1\.0\.0\.zip$/u);
    const inspected = await runExtensionTool(['inspect', '--family', 'theme', '--archive', packed.outputPath]);
    assert.equal(inspected.manifest.key, 'sample-theme');
    assert.match(inspected.sha256, /^[a-f0-9]{64}$/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('generated package scripts execute supported examples from an external directory', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-generated-package-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const family of ['plugin', 'theme', 'language']) {
    const root = path.join(directory, `external-${family}`);
    await runExtensionTool(['create', '--family', family, '--root', root, '--key', `external-${family}`, '--name', 'External Package', '--author', 'Developer',
      ...(family === 'plugin' ? ['--license', 'MIT'] : family === 'language' ? ['--locale', 'bn', '--flag', '🇧🇩'] : [])]);
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.test, 'node .platform-tool.mjs test');
    assert.equal(pkg.devDependencies, undefined);
    execFileSync(process.execPath, ['.platform-tool.mjs', 'test'], { cwd: root, timeout: 60_000, stdio: 'pipe' });
    if (family === 'language') execFileSync(process.execPath, ['.platform-tool.mjs', 'check:gettext'], { cwd: root, timeout: 30_000, stdio: 'pipe' });
    const packed = JSON.parse(execFileSync(process.execPath, ['.platform-tool.mjs', 'pack'], { cwd: root, timeout: 30_000, encoding: 'utf8' }).trim());
    assert.equal((await runExtensionTool(['inspect', '--family', family, '--archive', packed.outputPath])).manifest.key, `external-${family}`);
  }
});

test('every malformed create option fails before reserving the target; dry-run stays read-only', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-extension-preflight-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = path.join(directory, 'language');
  const base = ['create', '--family', 'language', '--root', root, '--key', 'language', '--name', 'Quoted "Name"', '--author', 'Author', '--locale', 'bn', '--flag', '🇧🇩'];
  for (const extra of [['--unknown', 'x'], ['--source-only', 'yes'], ['--text-domain', '../escape'], ['--path-segment', '../escape'], ['--summary', ''], ['--flag', 'invalid']]) {
    await assert.rejects(runExtensionTool([...base, ...extra]));
    await assert.rejects(access(root), { code: 'ENOENT' });
  }
  const plan = await runExtensionTool([...base, '--dry-run', 'true']);
  assert.equal(plan.dryRun, true);
  assert.ok(plan.files.some(({ name }) => name === 'language-bn.mo'));
  await assert.rejects(access(root), { code: 'ENOENT' });
  await runExtensionTool(base);
  await runExtensionTool(['check', '--family', 'language', '--root', root]);
});

test('archive inspection rejects oversized and non-file inputs before reading their content', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-archive-bound-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archive = path.join(directory, 'oversize.zip');
  const handle = await open(archive, 'wx');
  try { await handle.truncate(MAX_MARKETPLACE_ARTIFACT_BYTES + 1); } finally { await handle.close(); }
  await assert.rejects(runExtensionTool(['inspect', '--family', 'plugin', '--archive', archive]), /byte limit/u);
  await assert.rejects(runExtensionTool(['inspect', '--family', 'theme', '--archive', directory]), /regular file/u);
});

test('rejects invalid identities and refuses to overwrite an existing scaffold', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-extension-tool-'));
  const root = path.join(directory, 'sample-language');
  try {
    await assert.rejects(runExtensionTool(['create', '--family', 'language', '--root', root, '--key', 'Invalid', '--name', 'Invalid', '--author', 'Test', '--locale', 'bn', '--flag', '🇧🇩']), /identity is invalid/u);
    await runExtensionTool(['create', '--family', 'language', '--root', root, '--key', 'sample-language', '--name', 'Sample Language', '--author', 'Test', '--locale', 'bn', '--flag', '🇧🇩', '--source-only', 'true']);
    await assert.rejects(runExtensionTool(['create', '--family', 'language', '--root', root, '--key', 'sample-language', '--name', 'Sample Language', '--author', 'Test', '--locale', 'bn', '--flag', '🇧🇩']), /EEXIST/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('failed scaffolds clean only owned targets and can be retried', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-extension-tool-'));
  const root = path.join(directory, 'sample-plugin');
  const args = ['create', '--family', 'plugin', '--root', root, '--key', 'sample-plugin', '--name', 'Sample Plugin', '--author', 'Test'];
  try {
    await assert.rejects(runExtensionTool(args), /--license MIT/u);
    await assert.rejects(access(root), { code: 'ENOENT' });
    await runExtensionTool([...args, '--license', 'MIT']);
    const manifest = await readFile(path.join(root, 'manifest.json'), 'utf8');
    await assert.rejects(runExtensionTool([...args, '--license', 'MIT']), { code: 'EEXIST' });
    assert.equal(await readFile(path.join(root, 'manifest.json'), 'utf8'), manifest);

    const failed = path.join(directory, 'failed-language');
    await assert.rejects(runExtensionTool(['create', '--family', 'language', '--root', failed, '--key', 'failed-language', '--name', 'Failed Language', '--author', 'Test', '--locale', 'invalid_locale', '--flag', '🇧🇩']));
    await assert.rejects(access(failed), { code: 'ENOENT' });

    const existing = path.join(directory, 'existing');
    await mkdir(existing);
    await writeFile(path.join(existing, 'owned.txt'), 'preserve');
    await assert.rejects(runExtensionTool([...args.slice(0, 4), existing, ...args.slice(5), '--license', 'MIT']), { code: 'EEXIST' });
    assert.equal(await readFile(path.join(existing, 'owned.txt'), 'utf8'), 'preserve');
    assert.deepEqual((await readdir(directory)).sort(), ['existing', 'sample-plugin']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('concurrent scaffold creators cannot overwrite each other', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-extension-tool-'));
  const root = path.join(directory, 'concurrent-plugin');
  const args = ['create', '--family', 'plugin', '--root', root, '--key', 'concurrent-plugin', '--name', 'Concurrent Plugin', '--author', 'Test', '--license', 'MIT'];
  try {
    const results = await Promise.allSettled([runExtensionTool(args), runExtensionTool(args)]);
    assert.equal(results.filter((value) => value.status === 'fulfilled').length, 1);
    const rejected = results.find((value) => value.status === 'rejected');
    assert.equal(rejected.reason.code, 'EEXIST');
    assert.equal(JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8')).key, 'concurrent-plugin');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('scaffolds and packs a complete catalog Language by default', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-extension-tool-'));
  const root = path.join(directory, 'catalog-language');
  try {
    await runExtensionTool(['create', '--family', 'language', '--root', root, '--key', 'catalog-language', '--name', 'Catalog Language', '--author', 'Test', '--locale', 'bn', '--flag', '🇧🇩']);
    await runExtensionTool(['check', '--family', 'language', '--root', root]);
    const packed = await runExtensionTool(['pack', '--family', 'language', '--root', root]);
    const inspected = await runExtensionTool(['inspect', '--family', 'language', '--archive', packed.outputPath]);
    assert.deepEqual(inspected.manifest.catalogs, [{ textDomain: 'catalog-language', templateEntry: 'catalog-language.pot',
      sourceEntry: 'catalog-language-bn.po', translationEntry: 'catalog-language-bn.mo' }]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
