import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./PermalinkSettingsWorkspace.tsx', import.meta.url);

test('provides all familiar permalink structures and live Site examples', async () => {
  const source = await readFile(sourceURL, 'utf8');

  for (const label of ['Plain', 'Day and name', 'Month and name', 'Numeric', 'Post name']) {
    assert.match(source, new RegExp(label));
  }
  assert.match(source, /useAdminEnvironment/);
  assert.match(source, /site_url/);
  assert.match(source, /permalinkExample/);
  assert.match(source, /%postname%/);
  assert.match(source, /%category%/);
  assert.match(source, /Available permalink tokens/);
  assert.match(source, /permalinkSettingsFields\.structure/);
  assert.match(source, /<AdminFormControl/);
});

test('saves revision-safe Site permalink and taxonomy archive settings', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useSitePermalinkSettings/);
  assert.match(source, /useUpdateSitePermalinkSettings/);
  assert.match(source, /revision: draft\.revision/);
  assert.match(source, /category_base/);
  assert.match(source, /tag_base/);
  assert.match(source, /useUnsavedChanges\(dirty && !update\.isPending/);
  assert.match(source, /Discard changes/);
});
