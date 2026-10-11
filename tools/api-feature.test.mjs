import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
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
  assert.ok(plan.files.some(({ name }) => name === '.gitignore'));
  await assert.rejects(access(root), { code: 'ENOENT' });
  assert.match((await runApiFeatureTool(['help'])).usage, /check\|check-types\|test/u);
});

test('generated API reference uses real contract, HTTP, service and repository boundaries', async (t) => {
  const root = await target(t);
  await runApiFeatureTool(['create', '--family', 'admin-terms', '--root', root]);
  const source = await readFile(path.join(root, 'feature.mts'), 'utf8');
  for (const operation of adminTermOperationIds) assert.ok(source.includes(`${operation}Operation`));
  assert.match(source, /generated\/openapi\.ts/u);
  assert.equal(await readFile(path.join(root, '.gitignore'), 'utf8'), '.platform-types.tsbuildinfo\n.platform-types.tsbuildinfo.*.tmp\n');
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
  await runApiFeatureTool(['check-types', '--root', root]);
  assert.ok((await readFile(path.join(root, '.platform-types.tsbuildinfo'), 'utf8')).length > 0);
  await assert.rejects(runApiFeatureTool(['create', '--family', 'admin-terms', '--root', root]), { code: 'EEXIST' });
  assert.equal(await readFile(path.join(root, 'feature.mts'), 'utf8'), source);
});

test('incremental reference checks invalidate source, imports, options, roots and disposable cache', async (t) => {
  const root = await target(t);
  await runApiFeatureTool(['create', '--family', 'admin-terms', '--root', root]);
  const platform = path.join(path.dirname(root), 'platform');
  await mkdir(path.join(platform, 'api/src'), { recursive: true });
  await writeFile(path.join(platform, 'package.json'), '{"type":"module"}');
  await symlink(path.resolve('node_modules'), path.join(platform, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const authority = JSON.parse(await readFile(new URL('../api/tsconfig.json', import.meta.url), 'utf8'));
  const config = path.join(platform, 'api/tsconfig.json');
  await writeFile(config, JSON.stringify(authority));
  const dependency = path.join(platform, 'api/src/value.ts');
  await writeFile(dependency, 'export const value = 1;');
  const feature = path.join(root, 'feature.mts');
  const valid = "import { value } from '#platform/api/src/value.ts'; export const checked: number = value;";
  await writeFile(feature, valid);
  for (const file of ['fixture.mts', 'common.test.mts', 'example.test.mts']) await writeFile(path.join(root, file), 'export {};');
  const env = { ...process.env, PLATFORM_REPOSITORY_ROOT: platform };
  delete env.NODE_TEST_CONTEXT;
  const check = (directory = root, environment = env) => execFileSync(process.execPath, ['.platform-tool.mjs', 'check-types'], {
    cwd: directory, env: environment, encoding: 'utf8', stdio: 'pipe', timeout: 60_000,
  });
  const fails = (code, directory = root, environment = env) => assert.throws(() => check(directory, environment), (error) => {
    assert.notEqual(error.status, 0);
    assert.match(error.stderr, new RegExp(code, 'u'));
    return true;
  });
  const cache = path.join(root, '.platform-types.tsbuildinfo');
  check();
  const warm = await readFile(cache, 'utf8');
  check();
  assert.equal(await readFile(cache, 'utf8'), warm);
  await writeFile(feature, `${valid}\nconst error: number = 'wrong';`);
  fails('TS2322'); fails('TS2322');
  assert.equal(await readFile(cache, 'utf8'), warm, 'failed diagnostics must not publish cache state');
  await writeFile(feature, valid);
  check();
  await writeFile(dependency, "export const value = 'wrong';");
  fails('TS2322');
  await writeFile(dependency, 'export const value = 1;');
  check();
  await rm(path.join(root, 'fixture.mts'));
  fails('TS6053');
  await writeFile(path.join(root, 'fixture.mts'), 'export {};');
  await writeFile(feature, `${valid}\nexport function identity(value) { return value; }`);
  authority.compilerOptions.noImplicitAny = false;
  await writeFile(config, JSON.stringify(authority));
  check();
  authority.compilerOptions.noImplicitAny = true;
  await writeFile(config, JSON.stringify(authority));
  fails('TS7006');
  await writeFile(feature, valid);
  authority.compilerOptions.strict = 'invalid';
  await writeFile(config, JSON.stringify(authority));
  fails('TS5024');
  authority.compilerOptions.strict = true;
  await writeFile(config, JSON.stringify(authority));
  await writeFile(cache, '{"truncated":');
  check();
  const oldVersion = JSON.parse(await readFile(cache, 'utf8'));
  oldVersion.version = '0.0.0';
  await writeFile(cache, JSON.stringify(oldVersion));
  check();
  await rm(cache);
  check();
  await rm(cache);
  await mkdir(cache);
  fails('EISDIR|EPERM|EACCES');
  assert.equal((await readdir(root)).filter((file) => file.endsWith('.tmp')).length, 0);
  await rm(cache, { recursive: true });
  check();
  const beforeStorageFailure = await readFile(cache, 'utf8');
  const fault = path.join(path.dirname(root), 'storage-full.mjs');
  await writeFile(fault, `import fs from 'node:fs';
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
const write = fs.writeFileSync;
const open = fs.openSync;
const remove = fs.rmSync;
const close = fs.closeSync;
const rename = fs.renameSync;
let descriptor;
let closeFailed = false;
const mode = process.env.CODEX_CACHE_FAULT;
if (mode === 'collision') crypto.randomUUID = () => 'foreign';
fs.openSync = (file, ...args) => {
  const result = open(file, ...args);
  if (String(file).includes('.platform-types.tsbuildinfo.') && String(file).endsWith('.tmp')) descriptor = result;
  return result;
};
fs.writeFileSync = (file, content, options) => {
  if (file === descriptor && ['storage', 'cleanup'].includes(mode)) {
    write(file, 'partial', options);
    throw Object.assign(new Error('ENOSPC injected cache storage failure'), { code: 'ENOSPC' });
  }
  return write(file, content, options);
};
fs.rmSync = (file, ...args) => {
  if (mode === 'cleanup' && String(file).endsWith('.tmp')) throw new Error('EPERM injected cleanup failure');
  return remove(file, ...args);
};
fs.closeSync = (file) => {
  if (mode === 'close' && file === descriptor && !closeFailed) { closeFailed = true; throw new Error('EIO injected close failure'); }
  return close(file);
};
fs.renameSync = (source, ...args) => {
  if (mode === 'rename' && String(source).endsWith('.tmp')) throw new Error('EPERM injected rename failure');
  return rename(source, ...args);
};
syncBuiltinESMExports();`);
  await writeFile(feature, `${valid}\nexport const changed = true;`);
  for (const [mode, error] of [['storage', /ENOSPC/u], ['close', /EIO/u], ['rename', /EPERM/u], ['cleanup', /ENOSPC.*cache cleanup: EPERM/u], ['collision', /EEXIST/u]]) {
    const foreign = cache + '.foreign.tmp';
    if (mode === 'collision') await writeFile(foreign, 'foreign bytes');
    assert.throws(() => execFileSync(process.execPath, ['--import', pathToFileURL(fault).href, '.platform-tool.mjs', 'check-types'], {
      cwd: root, env: { ...env, CODEX_CACHE_FAULT: mode }, encoding: 'utf8', stdio: 'pipe', timeout: 60_000,
    }), error);
    assert.equal(await readFile(cache, 'utf8'), beforeStorageFailure);
    if (mode === 'collision') {
      assert.equal(await readFile(foreign, 'utf8'), 'foreign bytes');
      await rm(foreign);
    }
    const temporaryFiles = (await readdir(root)).filter((file) => file.endsWith('.tmp'));
    assert.equal(temporaryFiles.length, mode === 'cleanup' ? 1 : 0);
    for (const file of temporaryFiles) await rm(path.join(root, file));
  }
  check();
  const moved = path.join(path.dirname(root), 'moved-reference');
  await cp(root, moved, { recursive: true });
  check(moved);
  const otherPlatform = path.join(path.dirname(root), 'other-platform');
  await mkdir(path.join(otherPlatform, 'api/src'), { recursive: true });
  await writeFile(path.join(otherPlatform, 'package.json'), '{"type":"module"}');
  await writeFile(path.join(otherPlatform, 'api/tsconfig.json'), JSON.stringify(authority));
  await writeFile(path.join(otherPlatform, 'api/src/value.ts'), "export const value = 'different checkout';");
  await symlink(path.resolve('node_modules'), path.join(otherPlatform, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  fails('TS2322', moved, { ...env, PLATFORM_REPOSITORY_ROOT: otherPlatform });
  const run = promisify(execFile);
  await rm(cache);
  await Promise.all([0, 1].map(() => run(process.execPath, ['.platform-tool.mjs', 'check-types'], {
    cwd: root, env, encoding: 'utf8', timeout: 60_000,
  })));
  check();
  assert.ok(JSON.parse(await readFile(cache, 'utf8')).version);
  assert.equal((await readdir(root)).filter((file) => file.endsWith('.tmp')).length, 0);
});
