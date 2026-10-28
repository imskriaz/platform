import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import yauzl from 'yauzl';
import { buildLanguageReleaseArtifact, buildThemeReleaseArtifact } from './build-extension-marketplace.mjs';
import { resolveWorkspaceExtension } from './workspace-extensions.mjs';

const root = path.resolve(import.meta.dirname, '../../../');

test('builds deterministic Theme and Language release archives from declared assets only', async () => {
  const directory = await mkdtemp(path.join(root, 'tmp-extension-'));
  try {
    const community = await resolveWorkspaceExtension('theme', 'community', root);
    const themeOne = await buildThemeReleaseArtifact({ packageRoot: community, outputPath: path.join(directory, 'theme-one.zip') });
    const themeTwo = await buildThemeReleaseArtifact({ packageRoot: community, outputPath: path.join(directory, 'theme-two.zip') });
    assert.equal(themeOne.sha256, themeTwo.sha256);
    const themeEntries = await zipEntries(await readFile(themeOne.outputPath));
    assert.equal(themeEntries.includes('manifest.json'), true);
    assert.equal(themeEntries.includes('style.css'), true);
    assert.equal(themeEntries.includes('theme.json'), true);
    assert.equal(themeEntries.some((entry) => entry.startsWith('templates/')), true);
    assert.equal(themeEntries.some((entry) => entry.startsWith('src/')), false);

    const bangla = await resolveWorkspaceExtension('language', 'bangla', root);
    const language = await buildLanguageReleaseArtifact({ packageRoot: bangla, outputPath: path.join(directory, 'language.zip') });
    const languageEntries = await zipEntries(await readFile(language.outputPath));
    assert.deepEqual(languageEntries.sort(), ['forms-bn.mo', 'forms-bn.po', 'forms.pot', 'manifest.json', 'platform-bn.mo', 'platform-bn.po', 'platform.pot', 'text-analysis-bn.mo', 'text-analysis-bn.po', 'text-analysis.pot']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects a data-only Language as a Marketplace archive', async () => {
  await assert.rejects(
    resolveWorkspaceExtension('language', 'english', root).then((packageRoot) => buildLanguageReleaseArtifact({ packageRoot })),
    /requires a complete Gettext catalog/u,
  );
});

test('both compiled Theme archives ship the canonical alternative template bytes', async () => {
  const directory = await mkdtemp(path.join(root, 'tmp-theme-parts-'));
  try {
    for (const key of ['community', 'twentytwentyfive']) {
      const packageRoot = await resolveWorkspaceExtension('theme', key, root);
      const artifact = await buildThemeReleaseArtifact({ packageRoot, outputPath: path.join(directory, `${key}.zip`) });
      const contents = await zipEntries(await readFile(artifact.outputPath), true);
      for (const name of ['header.compact', 'footer.stacked', 'navigation.stacked']) {
        const entry = `templates/${name}.html`;
        assert.deepEqual(contents.get(entry), await readFile(path.join(packageRoot, entry)));
      }
      assert.equal(contents.has('template-parts.json'), false);
      assert.equal([...contents.keys()].some((name) => /\.[cm]?[jt]sx?$/u.test(name)), false);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('the complete Language release rejects one missing or stale owner catalog before writing an archive', async () => {
  const directory = await mkdtemp(path.join(root, 'tmp-language-release-'));
  try {
    const reference = await resolveWorkspaceExtension('language', 'bangla', root);
    const manifest = JSON.parse(await readFile(path.join(reference, 'manifest.json'), 'utf8'));
    const files = ['manifest.json', ...manifest.catalogs.flatMap((catalog) => [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry])];
    for (const file of files) await writeFile(path.join(directory, file), await readFile(path.join(reference, file)));
    const source = await readFile(path.join(directory, 'text-analysis-bn.po'), 'utf8');
    await writeFile(path.join(directory, 'text-analysis-bn.po'), source.replace('msgstr "বিশ্লেষণ"', 'msgstr "পরিবর্তিত"'));
    await assert.rejects(buildLanguageReleaseArtifact({ packageRoot: directory }), /PO and MO message catalogs differ/u);
    await writeFile(path.join(directory, 'text-analysis-bn.po'), source);
    await rm(path.join(directory, 'text-analysis-bn.mo'));
    await assert.rejects(buildLanguageReleaseArtifact({ packageRoot: directory }), /missing or invalid/u);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

function zipEntries(content, includeContents = false) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(content, { lazyEntries: true, validateEntrySizes: true }, (error, archive) => {
      if (error || !archive) return reject(error ?? new Error('ZIP could not be opened.'));
      const entries = [];
      const contents = new Map();
      archive.on('error', reject);
      archive.on('entry', (entry) => {
        entries.push(entry.fileName);
        if (!includeContents) { archive.readEntry(); return; }
        archive.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) { archive.close(); reject(streamError ?? new Error('ZIP entry could not be read.')); return; }
          const chunks = [];
          stream.on('data', (chunk) => chunks.push(chunk));
          stream.on('error', (error) => { archive.close(); reject(error); });
          stream.on('end', () => { contents.set(entry.fileName, Buffer.concat(chunks)); archive.readEntry(); });
        });
      });
      archive.on('end', () => resolve(includeContents ? contents : entries));
      archive.readEntry();
    });
  });
}
