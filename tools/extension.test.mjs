import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runExtensionTool } from './extension.mjs';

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
