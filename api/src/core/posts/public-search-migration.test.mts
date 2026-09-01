import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationURL = new URL('../../../db/migrations/00055_public_post_search.sql', import.meta.url);

test('public post search has one partial GIN index matching the repository document', async () => {
  const migration = await readFile(migrationURL, 'utf8');
  const repository = await readFile(new URL('./repository.ts', import.meta.url), 'utf8');

  for (const field of ['title', 'excerpt', 'body_markdown']) {
    assert.match(migration, new RegExp(`COALESCE\\(${field}, ''\\)`, 'u'));
    assert.match(repository, new RegExp(`COALESCE\\(post\\.${field}, ''\\)`, 'u'));
  }
  assert.match(migration, /ON post USING GIN/u);
  assert.match(migration, /WHERE status = 'published' AND visibility = 'public'/u);
  assert.match(repository, /post\.status = 'published'[\s\S]+post\.visibility = 'public'/u);
  assert.match(repository, /websearch_to_tsquery\('simple'::regconfig, \$7\)/u);
});
