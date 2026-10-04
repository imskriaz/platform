import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

test('receipt privileges replace bootstrap defaults with read and insert only', async () => {
  const source = await readFile(new URL('../../../db/migrations/00088_form_submission_receipt_privileges.sql', import.meta.url), 'utf8');
  const up = source.split('-- +migrate Down')[0]!;
  assert.match(up, /REVOKE ALL ON TABLE form_submission_receipt FROM app_runtime;/u);
  assert.match(up, /GRANT SELECT, INSERT ON TABLE form_submission_receipt TO app_runtime;/u);
  assert.ok(up.indexOf('REVOKE ALL') < up.indexOf('GRANT SELECT, INSERT'));
  assert.doesNotMatch(up, /GRANT[^;]*(?:UPDATE|DELETE|TRUNCATE|ALL)/u);
});

test('receipt administration is exact scoped and historical collision lookup is trigger-only', async () => {
  const source = await readFile(new URL('../../../db/migrations/00089_form_submission_receipt_admin_read.sql', import.meta.url), 'utf8');
  const up = source.split('-- +migrate Down')[0]!;
  assert.match(up, /app_network_matches\(network_id\) AND app_site_matches\(site_id\)/u);
  assert.match(up, /app_is_platform_admin\(\) OR app_is_network_admin\(\) OR app_is_site_admin\(\)/u);
  assert.match(up, /SECURITY DEFINER[\s\S]*SET search_path = pg_catalog, public SET row_security = off/u);
  assert.match(up, /app_user_matches\(NEW.owner_user_id\) IS NOT TRUE/u);
  assert.ok(up.indexOf('app_user_matches') < up.indexOf('IF EXISTS'));
  assert.match(up, /data.network_id = NEW.network_id AND data.site_id = NEW.site_id[\s\S]*data.form_id = NEW.form_id AND data.submission_key = NEW.submission_key/u);
  for (const role of ['PUBLIC', 'app_runtime']) assert.ok(up.includes(`REVOKE ALL ON FUNCTION reject_historical_form_receipt_key() FROM ${role};`));
  assert.doesNotMatch(up, /GRANT EXECUTE/u);
  assert.match(up, /BEFORE INSERT ON form_submission_receipt/u);
  assert.match(up, /CONSTRAINT = 'form_submission_receipt_historical_key_unique'/u);
  assert.match(up, /app_user_matches\(NEW.submitted_by_user_id\) IS NOT TRUE/u);
  assert.match(up, /receipt.owner_user_id IS DISTINCT FROM NEW.submitted_by_user_id/u);
  assert.match(up, /CONSTRAINT = 'form_data_receipt_owner_unique'/u);
  assert.equal(up.match(/pg_advisory_xact_lock\(pg_catalog.hashtextextended/gu)?.length,2);
  for (const role of ['PUBLIC','app_runtime']) assert.ok(up.includes(`REVOKE ALL ON FUNCTION reject_foreign_form_receipt_answer() FROM ${role};`));
  assert.match(up, /BEFORE INSERT ON form_data/u);
});
