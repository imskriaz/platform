import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import yauzl from 'yauzl';
import { buildLanguageReleaseArtifact, buildThemeReleaseArtifact } from './build-extension-marketplace.mjs';

const root = path.resolve(import.meta.dirname, '../../../');

test('builds deterministic Theme and Language release archives from declared assets only', async () => {
  const directory = await mkdtemp(path.join(root, 'tmp-extension-'));
  try {
    const themeOne = await buildThemeReleaseArtifact({ packageRoot: path.join(root, 'themes/community'), outputPath: path.join(directory, 'theme-one.zip') });
    const themeTwo = await buildThemeReleaseArtifact({ packageRoot: path.join(root, 'themes/community'), outputPath: path.join(directory, 'theme-two.zip') });
    assert.equal(themeOne.sha256, themeTwo.sha256);
    const themeEntries = await zipEntries(await readFile(themeOne.outputPath));
    assert.equal(themeEntries.includes('manifest.json'), true);
    assert.equal(themeEntries.includes('style.css'), true);
    assert.equal(themeEntries.includes('theme.json'), true);
    assert.equal(themeEntries.some((entry) => entry.startsWith('templates/')), true);
    assert.equal(themeEntries.some((entry) => entry.startsWith('src/')), false);

    const language = await buildLanguageReleaseArtifact({ packageRoot: path.join(root, 'languages/bangla'), outputPath: path.join(directory, 'language.zip') });
    const languageEntries = await zipEntries(await readFile(language.outputPath));
    assert.deepEqual(languageEntries.sort(), ['manifest.json', 'platform-bn.mo', 'platform-bn.po', 'platform.pot']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects a data-only Language as a Marketplace archive', async () => {
  await assert.rejects(
    buildLanguageReleaseArtifact({ packageRoot: path.join(root, 'languages/english') }),
    /requires a complete Gettext catalog/u,
  );
});

function zipEntries(content) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(content, { lazyEntries: true, validateEntrySizes: true }, (error, archive) => {
      if (error || !archive) return reject(error ?? new Error('ZIP could not be opened.'));
      const entries = [];
      archive.on('error', reject);
      archive.on('entry', (entry) => { entries.push(entry.fileName); archive.readEntry(); });
      archive.on('end', () => resolve(entries));
      archive.readEntry();
    });
  });
}
