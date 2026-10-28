import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
const sources = async (directory) => (await Promise.all((await readdir(directory, { withFileTypes: true })).map(async (entry) => {
  const location = path.join(directory, entry.name);
  return entry.isDirectory() ? sources(location) : /\.(?:ts|tsx|mts|mjs)$/u.test(entry.name) ? [location] : [];
}))).flat();
const production = (file) => !/\.(?:test|fixture)\.(?:ts|tsx|mts|mjs)$/u.test(file);

test('Forms has one compiled package identity and no old implementation trees', async () => {
  const [manifest, descriptor] = await Promise.all(['manifest.json', 'package.json'].map(async (name) => JSON.parse(await readFile(path.join(repository, 'plugins/forms', name), 'utf8'))));
  assert.equal(manifest.key, 'forms');
  assert.equal(descriptor.name, '@platform/forms');
  assert.equal(manifest.version, descriptor.version);
  assert.equal(manifest.translation.textDomain, 'forms');
  for (const entry of Object.values(descriptor.exports).filter((entry) => !entry.includes('*'))) {
    assert.ok((await stat(path.join(repository, 'plugins/forms', entry))).isFile(), `Missing public entry ${entry}`);
  }
  for (const previous of ['api/src/plugins/forms', 'web/src/features/forms']) {
    await assert.rejects(stat(path.join(repository, previous)), { code: 'ENOENT' }, `Old Forms implementation remains: ${previous}`);
  }
});

test('Forms uses public host contracts and reusable Core never imports Forms business behavior', async () => {
  const pluginRoot = path.join(repository, 'plugins/forms/src');
  const host = JSON.parse(await readFile(path.join(repository, 'api/package.json'), 'utf8'));
  for (const file of (await sources(pluginRoot)).filter(production)) {
    const source = await readFile(file, 'utf8');
    for (const [, dependency] of source.matchAll(/(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/gu)) {
      assert.ok(!dependency.startsWith('@/'), `Private browser dependency in ${file}: ${dependency}`);
      if (dependency.startsWith('.')) {
        const relative = path.relative(path.dirname(pluginRoot), path.resolve(path.dirname(file), dependency));
        assert.ok(relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative), `Private dependency in ${file}: ${dependency}`);
      }
      if (dependency.startsWith('@platform/api/')) assert.ok(Object.hasOwn(host.exports, `./${dependency.slice('@platform/api/'.length)}`), `Unpublished host dependency: ${dependency}`);
    }
  }
  for (const file of (await sources(path.join(repository, 'core'))).filter(production)) {
    assert.doesNotMatch(await readFile(file, 'utf8'), /(?:@platform\/forms|(?:plugins|features)\/forms)/u, `Core imports Forms business behavior: ${file}`);
  }
  for (const directory of ['api/src/core/field', 'api/src/core/channels', 'api/src/core/tenancy']) {
    for (const file of (await sources(path.join(repository, directory))).filter(production)) {
      assert.doesNotMatch(await readFile(file, 'utf8'), /(?:@platform\/forms|(?:plugins|features)\/forms)/u, `Core primitive imports Forms: ${file}`);
    }
  }
});
