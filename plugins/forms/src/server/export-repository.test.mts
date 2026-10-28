import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '@platform/api/tenancy';
import { PostgreSQLFormsRepository } from './repository.ts';
import { FormExportCapacityError, formExportPolicy, submissionExportHeader, submissionExportLine } from './export.ts';
import type { FormsFieldSchemaStore, FormsRequestContext } from './types.ts';

const tenant = { network_id: '3', site_id: '31' } as TenantContext;
const row = { submission_key: 'first', submitted_by_user_id: null, submitted_at: new Date('2026-10-04T09:00:00Z'),
  state: 'active', export_total: '1', field_key: 'note', field_type: 'text', occurrence_path: [], value_kind: 'text', answer_value: 'Hello' };

function fixture(batches: unknown[][], signal?: AbortSignal, onFetch?: () => void) {
  const calls: { sql: string; values?: readonly unknown[] }[] = [];
  const client = { async query(sql: string, values?: readonly unknown[]) {
    calls.push({ sql, values });
    if (sql.startsWith('FETCH')) { const rows = batches.shift() ?? []; onFetch?.(); return { rows }; }
    return { rows: sql.includes('FROM form') && !sql.startsWith('DECLARE') ? [{ id: '7' }] : [] };
  } } as unknown as PoolClient;
  let committed = false; let rolledBack = false;
  const repository = new PostgreSQLFormsRepository({} as FormsFieldSchemaStore, async (_scope, work) => {
    try { const result = await work(client); committed = true; return result; }
    catch (error) { rolledBack = true; throw error; }
  });
  const context: FormsRequestContext = { transactionContext: { networkId: '3', siteId: '31', signal } };
  return { repository, context, client, calls, get committed() { return committed; }, get rolledBack() { return rolledBack; } };
}

test('export reads one ordered snapshot in bounded batches with scoped parameters and transaction authorization', async () => {
  const test = fixture([[row], [{ ...row, field_key: 'file', field_type: 'file', value_kind: 'json', answer_value: 'name.txt' }]]);
  let checks = 0;
  const result = await test.repository.exportSubmissions(tenant, test.context, '7', '100%_', async (client) => { checks++; assert.equal(client, test.client); });
  assert.equal(checks, 2);
  assert.equal(result.submission_count, 1);
  assert.ok(result.csv.includes('note,,Hello'));
  assert.ok(result.csv.includes('file,,name.txt'));
  assert.equal(result.csv.includes('private-id'), false);
  const cursor = test.calls.find(({ sql }) => sql.startsWith('DECLARE'))!;
  assert.match(cursor.sql, /headers\.state='active'/u);
  assert.match(cursor.sql, /ORDER BY headers\.submitted_at DESC, headers\.submission_key DESC/u);
  const metadata = cursor.sql.slice(cursor.sql.indexOf('ordered AS MATERIALIZED'), cursor.sql.indexOf('SELECT ordered.*'));
  assert.match(metadata, /data\.id AS answer_id/u);
  assert.doesNotMatch(metadata, /value_text|value_json|value_decimal|form_attachment/u);
  assert.match(cursor.sql, /WHERE payload\.id=ordered\.answer_id/u);
  assert.match(cursor.sql, /CASE WHEN export_total::INTEGER < \$5::INTEGER THEN/u);
  assert.deepEqual(cursor.values, ['3', '31', '7', '%100\\%\\_%', formExportPolicy.maximumSubmissions + 1, formExportPolicy.maximumAnswers + formExportPolicy.maximumSubmissions + 1]);
  assert.equal(test.calls.filter(({ sql }) => sql.startsWith('FETCH')).length, 3);
  assert.equal(test.calls.at(-1)?.sql, 'CLOSE form_export');
  assert.equal(test.committed, true);
});

test('empty snapshot returns its header; redacted and unavailable file values remain private', async () => {
  const empty = fixture([]);
  assert.deepEqual(await empty.repository.exportSubmissions(tenant, empty.context, '7', undefined, async () => {}), { csv: submissionExportHeader, submission_count: 0 });
  for (const candidate of [{ ...row, state: 'redacted', answer_value: 'private' }, { ...row, field_type: 'file', value_kind: 'json', answer_value: null }]) {
    const test = fixture([[candidate]]);
    const result = await test.repository.exportSubmissions(tenant, test.context, '7', undefined, async () => {});
    assert.equal(result.csv.includes('private'), false);
  }
});

test('capacity, cancellation and authorization failures never commit a partial export', async () => {
  for (const candidate of [{ ...row, export_total: String(formExportPolicy.maximumSubmissions + 1) }, { ...row, answer_value: 'x'.repeat(formExportPolicy.maximumBytes) }]) {
    const test = fixture([[candidate]]);
    await assert.rejects(test.repository.exportSubmissions(tenant, test.context, '7', undefined, async () => {}), FormExportCapacityError);
    assert.equal(test.rolledBack, true);
  }
  const controller = new AbortController();
  const cancelled = fixture([[row]], controller.signal);
  await assert.rejects(cancelled.repository.exportSubmissions(tenant, cancelled.context, '7', undefined, async () => { controller.abort(); }));
  assert.equal(cancelled.calls.some(({ sql }) => sql.startsWith('DECLARE')), false);
  const denied = fixture([[row]]);
  await assert.rejects(denied.repository.exportSubmissions(tenant, denied.context, '7', undefined, async () => { throw new Error('revoked'); }), /revoked/u);
  assert.equal(denied.committed, false);
  let checks = 0;
  const revoked = fixture([[row]]);
  await assert.rejects(revoked.repository.exportSubmissions(tenant, revoked.context, '7', undefined, async () => { if (++checks === 2) throw new Error('late revocation'); }), /late revocation/u);
  assert.equal(revoked.calls.at(-1)?.sql, 'CLOSE form_export'); assert.equal(revoked.rolledBack, true);
  const afterFetch = new AbortController();
  const interrupted = fixture([[row]], afterFetch.signal, () => afterFetch.abort());
  await assert.rejects(interrupted.repository.exportSubmissions(tenant, interrupted.context, '7', undefined, async () => {}));
  assert.equal(interrupted.rolledBack, true);
});

test('export enforces exact UTF8 serialized-envelope bytes including escaped cells and count digits', async () => {
  const header = { submission_key: row.submission_key, submitted_at: row.submitted_at.toISOString(), submitted_by_user_id: null };
  const base = submissionExportHeader + submissionExportLine(header, { field_key: row.field_key, occurrence_path: [], value: '' });
  const available = formExportPolicy.maximumBytes - Buffer.byteLength(JSON.stringify({ csv: base, submission_count: 1 }));
  const value = '界'.repeat(Math.floor(available / 3)) + 'x'.repeat(available % 3);
  const exact = fixture([[{ ...row, answer_value: value }]]);
  const result = await exact.repository.exportSubmissions(tenant, exact.context, '7', undefined, async () => {});
  assert.equal(Buffer.byteLength(JSON.stringify(result)), formExportPolicy.maximumBytes);
  const oversized = fixture([[{ ...row, answer_value: value + 'x' }]]);
  await assert.rejects(oversized.repository.exportSubmissions(tenant, oversized.context, '7', undefined, async () => {}), FormExportCapacityError);
  const timestamp = fixture([[{ ...row, value_kind: 'timestamp', answer_value: '2026-10-04T09:00:00+00:00' }]]);
  assert.ok((await timestamp.repository.exportSubmissions(tenant, timestamp.context, '7', undefined, async () => {})).csv.includes('2026-10-04T09:00:00.000Z'));
});

test('answer capacity is independent of the number of response headers', async () => {
  const batches = Array.from({ length: Math.ceil((formExportPolicy.maximumAnswers + 1) / formExportPolicy.batchSize) }, (_value, index) =>
    Array.from({ length: Math.min(formExportPolicy.batchSize, formExportPolicy.maximumAnswers + 1 - index * formExportPolicy.batchSize) }, () => ({ ...row, answer_value: '' })));
  const test = fixture(batches);
  await assert.rejects(test.repository.exportSubmissions(tenant, test.context, '7', undefined, async () => {}), FormExportCapacityError);
  assert.equal(test.rolledBack, true); assert.equal(test.committed, false);
});
