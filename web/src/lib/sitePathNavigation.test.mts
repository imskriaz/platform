import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const sourceRoot = fileURLToPath(new URL('../', import.meta.url));

test('routes Site-local navigation through the Site path contract', async () => {
  const files = await sourceFiles(sourceRoot);
  const violations: string[] = [];

  for (const file of files) {
    const relativePath = relative(sourceRoot, file).replaceAll('\\', '/');
    const source = await readFile(file, 'utf8');

    if (
      /from ['"]next\/link['"]/.test(source)
      && relativePath !== 'components/SitePathProvider.tsx'
      && relativePath !== 'components/admin-v2/ContentPublishPanel.tsx'
    ) {
      violations.push(`${relativePath}: imports next/link directly`);
    }

    if (/<a\b[^>]*\bhref=["']\/(?!\/)/s.test(source)) {
      violations.push(`${relativePath}: contains a raw root-relative anchor`);
    }

    if (/router\.(?:push|replace)\((?!siteHref\()/g.test(source)) {
      violations.push(`${relativePath}: bypasses useSiteHref for router navigation`);
    }
  }

  assert.deepEqual(violations, []);
});

test('keeps the direct Next Link exception limited to an absolute preview URL', async () => {
  const source = await readFile(
    join(sourceRoot, 'components', 'admin-v2', 'ContentPublishPanel.tsx'),
    'utf8',
  );

  assert.match(source, /<Link href=\{previewURL\} target="_blank" rel="noopener noreferrer">/);
  assert.doesNotMatch(source, /<Link[^>]+href=["']\//);
});

test('gives every admin extension region the current Site path resolver', async () => {
  const source = await readFile(
    join(sourceRoot, 'components', 'admin-v2', 'AdminShell.tsx'),
    'utf8',
  );
  const regionCount = source.match(/<ThemeRegion\b/g)?.length ?? 0;
  const resolverCount = source.match(/path: pathname,\s+siteHref,/g)?.length ?? 0;

  assert.ok(regionCount > 0);
  assert.equal(resolverCount, regionCount);
});

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await sourceFiles(path));
    } else if (/\.(?:ts|tsx)$/.test(entry.name) && !entry.name.includes('.test.')) {
      files.push(path);
    }
  }

  return files;
}
