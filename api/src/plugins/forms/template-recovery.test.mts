import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import type { PoolClient } from 'pg';
import { createFieldGroupDefinition } from '@platform/field';
import { PostgreSQLFormsRepository } from './repository.ts';
import { FormTemplateCapacityError, FormTemplateConflictError, FormsForbiddenError } from './errors.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

const tenant = { network_id: '3', site_id: '31' } as TenantContext;
const context = { transactionContext: { networkId: '3', siteId: '31', userId: '101' } };
const input = { name: 'Reusable', description: '', schema: { context_key: 'form', schema_key: 'portable', revision: 'A'.repeat(43), groups: [createFieldGroupDefinition({ key: 'page_1', label: 'Page 1' })] } };

test('template retries lock the owner scope and return an identical saved template without inserting', async () => {
  let inserts = 0; const calls: string[] = [];
  let matches = true;
  const client = { query: async (sql: string, values: unknown[]) => {
    calls.push(sql);
    if (sql.includes('pg_advisory_xact_lock')) { assert.deepEqual(values, ['form-template:3:31:101']); return { rows: [] }; }
    if (sql.includes('FROM form_template')) {
      assert.deepEqual(values, ['3', '31', '101', input.name, input.description, JSON.stringify(input.schema)]);
      return { rows: [{ template_key: 'user-550e8400-e29b-41d4-a716-446655440000', name: input.name, description: '', matches }] };
    }
    inserts++; throw new Error('Retry must not insert');
  } } as unknown as PoolClient;
  const repo = new PostgreSQLFormsRepository({} as never, async (_context, operation) => operation(client));
  const first = await repo.saveTemplate(tenant, context, input);
  assert.deepEqual(await repo.saveTemplate(tenant, context, input), first);
  assert.equal(first.custom, true); assert.equal(first.field_count, 0); assert.equal(inserts, 0);
  assert.match(calls[0]!, /pg_advisory_xact_lock/u);
  matches = false;
  await assert.rejects(repo.saveTemplate(tenant, context, input), FormTemplateConflictError);
  await assert.rejects(repo.saveTemplate(tenant, { transactionContext: {} }, input), FormsForbiddenError);
});

test('template admission maps only its own database failures and preserves storage failures', async () => {
  let failure: unknown = { code: 'P0001', constraint: 'form_template_capacity' };
  const client = { query: async (sql: string) => {
    if (!sql.includes('INSERT INTO')) return { rows: [] };
    throw failure;
  } } as unknown as PoolClient;
  const repo = new PostgreSQLFormsRepository({} as never, async (_context, operation) => operation(client));
  await assert.rejects(repo.saveTemplate(tenant, context, input), FormTemplateCapacityError);
  failure = { code: '23505', constraint: 'form_template_name_unique' };
  await assert.rejects(repo.saveTemplate(tenant, context, input), FormTemplateConflictError);
  failure = new Error('Storage unavailable');
  await assert.rejects(repo.saveTemplate(tenant, context, input), (error: unknown) => error === failure);
});

test('a new template persists the exact owner scope and JSON schema after taking the admission lock', async () => {
  const calls: string[] = [];
  const client = { query: async (sql: string, values: unknown[]) => {
    calls.push(sql);
    if (!sql.includes('INSERT INTO')) return { rows: [] };
    assert.deepEqual(values.slice(0, 3), ['3', '31', '101']);
    assert.match(String(values[3]), /^user-[0-9a-f-]{36}$/u);
    assert.deepEqual(values.slice(4), [input.name, input.description, JSON.stringify(input.schema)]);
    return { rows: [{ template_key: values[3], name: input.name, description: input.description }] };
  } } as unknown as PoolClient;
  const repo = new PostgreSQLFormsRepository({} as never, async (_context, operation) => operation(client));
  const saved = await repo.saveTemplate(tenant, context, input);
  assert.equal(saved.label, input.name); assert.equal(saved.custom, true);
  assert.match(calls[0]!, /pg_advisory_xact_lock/u);
  assert.match(calls[1]!, /FROM form_template/u);
  assert.match(calls[2]!, /INSERT INTO form_template/u);
});

test('database template admission shares the owner lock and bounds the picker inventory without deleting data', async () => {
  const sql = await readFile(new URL('../../../db/migrations/00099_form_template_admission.sql', import.meta.url), 'utf8');
  assert.match(sql, /BEFORE INSERT ON form_template/u);
  assert.match(sql, /pg_advisory_xact_lock\(hashtextextended/u);
  assert.match(sql, /'form-template:' \|\| NEW.network_id::TEXT \|\| ':' \|\| NEW.site_id::TEXT \|\| ':' \|\| NEW.owner_user_id::TEXT/u);
  assert.match(sql, /network_id=NEW.network_id AND site_id=NEW.site_id AND owner_user_id=NEW.owner_user_id/u);
  assert.match(sql, /LIMIT 97/u);
  assert.doesNotMatch(sql, /DELETE FROM|SECURITY DEFINER/u);
});
