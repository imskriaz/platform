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
