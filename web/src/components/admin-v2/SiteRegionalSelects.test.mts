import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const selectsURL = new URL('./SiteRegionalSelects.tsx', import.meta.url);

test('uses active Languages and the complete runtime timezone catalog', async () => {
  const source = await readFile(selectsURL, 'utf8');

  assert.match(source, /useActiveLanguages\(\{ retry: false \}\)/);
  assert.match(source, /language\.name/);
  assert.match(source, /language\.locale/);
  assert.match(source, /Intl\.supportedValuesOf\('timeZone'\)/);
  assert.match(source, /useTimeZoneOptions/);
  assert.match(source, /useEffect\(\(\) => setCatalogReady\(true\), \[\]\)/);
  assert.match(source, /timeZoneOptions/);
  assert.match(source, /<AdminFormControl/);
  assert.match(source, /siteConfigurationFields\.timezone/);
});
