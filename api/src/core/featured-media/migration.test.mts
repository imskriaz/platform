import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = new URL('../../../db/migrations/00031_featured_media.sql', import.meta.url);

test('featured media uses canonical scoped post and asset authorities', async () => {
  const sql = await readFile(migration, 'utf8');
  assert.match(sql, /FOREIGN KEY \(post_id, network_id, site_id\)[\s\S]*REFERENCES post\(id, network_id, site_id\)/u);
  assert.match(sql, /FOREIGN KEY \(asset_id, network_id, site_id\)[\s\S]*REFERENCES assets\(id, network_id, site_id\)/u);
  assert.match(sql, /FOREIGN KEY \(poster_asset_id, network_id, site_id\)[\s\S]*REFERENCES assets\(id, network_id, site_id\)/u);
});

test('featured media enforces modes, paired focal points, asset state, and bounded item counts', async () => {
  const sql = await readFile(migration, 'utf8');
  assert.match(sql, /presentation_mode IN \('single', 'gallery', 'slideshow'\)/u);
  assert.match(sql, /focal_point_x IS NOT NULL[\s\S]*focal_point_y IS NOT NULL/u);
  assert.match(sql, /item_mime_type IN \('video\/mp4', 'video\/webm'\)/u);
  assert.match(sql, /target_mode = 'single' AND item_count <> 1/u);
  assert.match(sql, /item_count NOT BETWEEN 2 AND 50/u);
  assert.match(sql, /DEFERRABLE INITIALLY DEFERRED/u);
  assert.match(sql, /ALTER TABLE featured_media FORCE ROW LEVEL SECURITY/u);
  assert.match(sql, /ALTER TABLE featured_media_item FORCE ROW LEVEL SECURITY/u);
});
