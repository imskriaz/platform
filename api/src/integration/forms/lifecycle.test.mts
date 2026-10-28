import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { recordAcceptedSubmission, redactSubmission } from '@platform/forms/server/lifecycle';

test('lifecycle migration keeps receipts immutable and redaction goes through a scoped definer', async () => {
  const sql = await readFile(new URL('../../../db/migrations/00094_form_submission_lifecycle.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE TABLE form_submission_lifecycle/u);
  assert.match(sql, /CREATE TABLE form_submission_audit/u);
  assert.match(sql, /SECURITY DEFINER/u);
  assert.match(sql, /FOR UPDATE OF lifecycle SKIP LOCKED/u);
  assert.match(sql, /REVOKE ALL ON FUNCTION redact_form_submission/u);
  assert.match(sql, /form submissions are append-only/u);
});

test('lifecycle helpers bind exact scope, key, actor and reason', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = { query: async (sql: string, values?: unknown[]) => {
    calls.push({ sql, values });
    return { rows: [{ redact_form_submission: 'redacted' }] };
  } } as never;
  await recordAcceptedSubmission(client, { network_id: '3', site_id: '31' }, '7', '550e8400-e29b-41d4-a716-446655440000', '11');
  assert.equal(await redactSubmission(client, { network_id: '3', site_id: '31' }, '7', '550e8400-e29b-41d4-a716-446655440000', null, 'retention'), 'redacted');
  assert.deepEqual(calls[0]?.values, ['3', '31', '7', '550e8400-e29b-41d4-a716-446655440000', '11']);
  assert.deepEqual(calls[1]?.values, ['3', '31', '7', '550e8400-e29b-41d4-a716-446655440000', null, 'retention']);
});
