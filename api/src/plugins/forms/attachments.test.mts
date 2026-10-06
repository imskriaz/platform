import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition, InvalidFieldSubmissionError, type FieldSchemaDefinition } from '@platform/field';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import type { PoolClient } from 'pg';
import { FileAssetObjectStore, newAssetObjectKey } from '../../core/admin-assets-network/assets.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { AssetMutationObjectStore } from '../../core/admin-assets-network/types.ts';
import { FormAttachmentStore, formAttachmentPolicy } from './attachments.ts';
import { FormAttachmentConflictError, FormAttachmentNotFoundError, FormAttachmentUnavailableError, FormsForbiddenError, InvalidFormInputError } from './errors.ts';
import type { FormAttachmentInput, FormsFieldSchemaStore, FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from './types.ts';

const tenant = { network_id: '7', site_id: '9' } as TenantContext;
const context: FormsRequestContext = { transactionContext: { networkId: '7', siteId: '9', userId: '11', platformAdmin: true },
  actor: { userId: '11', networkMember: true, platformAdmin: true, networkAdmin: false, siteAdmin: false } };
const schema: FieldSchemaDefinition = { context_key: 'form', schema_key: 'private-files', revision: 'A'.repeat(43), groups: [
  createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [{ ...createFieldDefinition({ key: 'document', label: 'Document', field_type: 'file' }), id: '15' }] }),
] };
const schemas = { read: async () => schema } as unknown as FormsFieldSchemaStore;
const input: FormAttachmentInput = { revision: 'A'.repeat(43), field_key: 'document', occurrence_path: [], file_name: 'private.txt', declared_type: 'text/plain', content: Buffer.from('Private attachment bytes') };
const checksum = createHash('sha256').update(input.content).digest('hex');
const authorize = async () => ({ roles: ['member'] });
type Row = { id: string; network_id: string; site_id: string; owner_user_id: string; form_id: string; field_id: string; field_key: string; occurrence_path: string[]; request_fingerprint: string; object_key: string; file_name: string; mime_type: string; size_bytes: string; checksum_sha256: string; state: string; expires_at: Date; submission_key: string | null };
function pending(id = createFormCreationCommandKey()): Row {
  return { id, network_id: '7', site_id: '9', owner_user_id: '11', form_id: '13', field_id: '15', field_key: 'document', occurrence_path: [],
    request_fingerprint: createHash('sha256').update(JSON.stringify([input.revision, input.field_key, input.occurrence_path, input.file_name, input.declared_type, input.content.length, checksum])).digest('hex'),
    object_key: newAssetObjectKey('7', '9'), file_name: input.file_name, mime_type: input.declared_type, size_bytes: String(input.content.length), checksum_sha256: checksum,
    state: 'staged', expires_at: new Date(Date.now() + formAttachmentPolicy.lifetimeMs), submission_key: null };
}
function answer(id: string): NormalizedFormAnswer {
  return { fieldId: '15', fieldKey: 'document', occurrencePath: [], valueKind: 'json', valueJson: [id], valueText: null, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null };
}
function ledger(rows: Map<string, Row>) {
  const client = { query: async (sql: string, values: unknown[] = []) => {
    if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
    const row = rows.get(String(values[0]));
    if (sql.includes('SELECT') && sql.includes('FROM form_attachment')) {
      const owned = row && [row.network_id, row.site_id, row.form_id, row.owner_user_id].every((value, index) => value === String(values[index + 1]));
      const bound = !sql.includes("state='ready'") || owned && row!.field_id === values[5] && row!.field_key === values[6]
        && JSON.stringify(row!.occurrence_path) === JSON.stringify(values[7]) && row!.state === 'ready' && row!.expires_at > new Date();
      return { rows: owned && bound ? [{ ...row }] : [], rowCount: owned && bound ? 1 : 0 };
    }
    if (sql.includes('UPDATE form_attachment')) {
      if (!row) return { rows: [], rowCount: 0 };
      if (sql.includes("state='claimed'")) {
        if (row.state !== 'ready' || row.expires_at <= new Date()) return { rows: [], rowCount: 0 };
        row.state = 'claimed'; row.submission_key = String(values[5]);
      } else if (sql.includes("SET state='ready'")) {
        if (row.state !== 'staged' || row.expires_at <= new Date()) return { rows: [], rowCount: 0 };
        row.state = 'ready';
      } else if (sql.includes("SET state='purging'")) row.state = 'purging';
      else throw new Error(`Unexpected update: ${sql}`);
      return { rows: [{ ...row }], rowCount: 1 };
    }
    throw new Error(`Unexpected attachment SQL: ${sql}`);
  } } as unknown as PoolClient;
  const transaction: FormsTransactionRunner = async (_scope, operation) => {
    const before = structuredClone(rows);
    try { return await operation(client); }
    catch (error) { rows.clear(); for (const [id, row] of before) rows.set(id, row); throw error; }
  };
  return { client, transaction };
}

test('private upload replay publishes immutable bytes once, recovers a lost reply and never resurrects discarded commands', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-upload-'));
  const objects = new FileAssetObjectStore(root);
  const row = pending(); const rows = new Map([[row.id, row]]); const db = ledger(rows);
  const store = new FormAttachmentStore(schemas, db.transaction, objects);
  try {
    const uploaded = await store.upload(tenant, context, '13', row.id, input, authorize);
    assert.equal(uploaded.state, 'ready'); assert.equal(uploaded.file_name, input.file_name);
    assert.equal(uploaded.content_url, `/api/v1/forms/13/attachments/${row.id}/content`);
    assert.deepEqual(await objects.open(row.object_key), input.content);
    assert.deepEqual(await store.upload(tenant, context, '13', row.id, input, authorize), uploaded);
    await assert.rejects(store.upload(tenant, context, '13', row.id, { ...input, content: Buffer.from('Changed request') }, authorize), FormAttachmentConflictError);
    await assert.rejects(store.upload(tenant, context, '13', row.id, input, async () => { throw new FormsForbiddenError(); }), FormsForbiddenError);
    await store.discard(tenant, context, '13', row.id, authorize);
    await store.discard(tenant, context, '13', row.id, authorize);
    assert.equal(rows.get(row.id)?.state, 'purging');
    await assert.rejects(store.get(tenant, context, '13', row.id, authorize), FormAttachmentNotFoundError);
    await assert.rejects(store.upload(tenant, context, '13', row.id, input, authorize), FormAttachmentNotFoundError);
    assert.deepEqual(await objects.open(row.object_key), input.content, 'discard commits intent; recovery owns physical deletion');
    for (const id of ['bad', createFormCreationCommandKey(Date.now() + 31_000), createFormCreationCommandKey(Date.now() - formAttachmentPolicy.lifetimeMs - 1000)]) {
      await assert.rejects(store.upload(tenant, context, '13', id, input, authorize), InvalidFormInputError);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('draft validation binds private IDs to owner, Site, Form, field identity and occurrence, and submission claims only once', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-claim-'));
  const objects = new FileAssetObjectStore(root); const row = pending(); row.state = 'ready';
  const rows = new Map([[row.id, row]]); const db = ledger(rows); const store = new FormAttachmentStore(schemas, db.transaction, objects);
  const valid = answer(row.id);
  try {
    await objects.put('7', '9', input.content, row.object_key);
    assert.deepEqual(await store.validate(db.client, tenant, context, '13', schema, [valid]), [valid]);
    const other = { ...context, actor: { ...context.actor!, userId: '12' }, transactionContext: { ...context.transactionContext, userId: '12' } };
    for (const [scope, actor, form, value] of [
      [{ ...tenant, site_id: '10' }, context, '13', valid], [tenant, other, '13', valid], [tenant, context, '14', valid],
      [tenant, context, '13', { ...valid, fieldId: '16' }], [tenant, context, '13', { ...valid, occurrencePath: [randomUUID()] }],
    ] as const) {
      await assert.rejects(store.validate(db.client, scope, actor, form, schema, [value as NormalizedFormAnswer]), InvalidFieldSubmissionError);
      assert.deepEqual(await store.validate(db.client, scope, actor, form, schema, [value as NormalizedFormAnswer], true), []);
    }
    await assert.rejects(store.get(tenant, other, '13', row.id, authorize), FormAttachmentNotFoundError, 'platformAdmin does not bypass the explicit private owner predicate');
    assert.deepEqual((await store.display(db.client, tenant, context, '13', schema, [valid]))[0]?.valueJson, [input.file_name]);
    await store.claim(db.client, tenant, context, '13', randomUUID(), schema, [valid]);
    assert.equal(rows.get(row.id)?.state, 'claimed');
    await assert.rejects(store.claim(db.client, tenant, context, '13', randomUUID(), schema, [valid]), FormAttachmentConflictError);
    await assert.rejects(store.discard(tenant, context, '13', row.id, authorize), FormAttachmentConflictError);
    assert.deepEqual(await store.validate(db.client, tenant, context, '13', schema, [valid], true), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('corrupt or unavailable private storage never becomes ready, and cancelled publication cannot finalize', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-failure-'));
  const objects = new FileAssetObjectStore(root); const row = pending();
  const rows = new Map([[row.id, row]]); const db = ledger(rows); const store = new FormAttachmentStore(schemas, db.transaction, objects);
  try {
    await objects.put('7', '9', Buffer.from('wrong bytes'), row.object_key);
    await assert.rejects(store.upload(tenant, context, '13', row.id, input, authorize), FormAttachmentUnavailableError);
    assert.equal(rows.get(row.id)?.state, 'staged');
    rows.get(row.id)!.state = 'ready';
    await assert.rejects(store.validate(db.client, tenant, context, '13', schema, [answer(row.id)]), FormAttachmentUnavailableError);
    assert.deepEqual(await store.validate(db.client, tenant, context, '13', schema, [answer(row.id)], true), []);
    rows.get(row.id)!.state = 'staged';
    const controller = new AbortController();
    const cancellation: AssetMutationObjectStore = { open: (...args) => objects.open(...args), exists: (...args) => objects.exists(...args), remove: (...args) => objects.remove(...args),
      verify: async (_key, _size, _hash, signal) => { signal?.throwIfAborted(); return false; },
      put: async (_network, _site, _content, _key, signal) => { controller.abort(); signal?.throwIfAborted(); throw new Error('Cancellation was not propagated'); },
    };
    await assert.rejects(new FormAttachmentStore(schemas, db.transaction, cancellation).upload(tenant, context, '13', row.id, input, authorize, controller.signal));
    assert.equal(rows.get(row.id)?.state, 'staged');
    const unavailable: AssetMutationObjectStore = { ...cancellation, verify: async () => { throw Object.assign(new Error('Storage unavailable'), { code: 'EIO' }); } };
    rows.get(row.id)!.state = 'ready';
    await assert.rejects(new FormAttachmentStore(schemas, db.transaction, unavailable).validate(db.client, tenant, context, '13', schema, [answer(row.id)], true), FormAttachmentUnavailableError,
      'dependency outage must preserve the draft for retry instead of silently dropping its attachment');
    rows.get(row.id)!.state = 'staged';
    const full: AssetMutationObjectStore = { ...cancellation, verify: async () => false,
      put: async () => { throw Object.assign(new Error('Disk full'), { code: 'ENOSPC' }); } };
    await assert.rejects(new FormAttachmentStore(schemas, db.transaction, full).upload(tenant, context, '13', row.id, input, authorize), FormAttachmentUnavailableError);
    assert.equal(rows.get(row.id)?.state, 'staged', 'storage failure retains command identity for explicit recovery');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a publication deadline blocks new storage admission until native work settles and cannot promote a late write', async () => {
  const row = pending(); const rows = new Map([[row.id, row]]); const db = ledger(rows);
  const previous = process.env.ASSET_OPERATION_TIMEOUT_MS;
  process.env.ASSET_OPERATION_TIMEOUT_MS = '250';
  let settled = false; let verified = 0; let puts = 0;
  let release!: () => void;
  const native = new Promise<void>(resolve => { release = resolve; });
  const objects: AssetMutationObjectStore = {
    open: async () => Buffer.alloc(0), exists: async () => false, remove: async () => undefined,
    verify: async (_key, _size, _checksum, signal) => { signal?.throwIfAborted(); verified++; return false; },
    put: async (_network, _site, _content, _key) => {
      puts++;
      await native;
      settled = true;
      return { object_key: row.object_key, size_bytes: input.content.length, checksum_sha256: checksum };
    },
  };
  try {
    const store = new FormAttachmentStore(schemas, db.transaction, objects);
    await assert.rejects(store.upload(tenant, context, '13', row.id, input, authorize), FormAttachmentUnavailableError);
    assert.equal(settled, false, 'the request returns at the deadline while native storage may remain live');
    await assert.rejects(store.upload(tenant, context, '13', row.id, input, authorize), FormAttachmentUnavailableError);
    assert.equal(puts, 1, 'a retry cannot add storage work while the previous native operation remains live');
    release(); await native; await new Promise(resolve => setImmediate(resolve));
    assert.equal(settled, true);
    assert.ok(verified >= 1); assert.equal(rows.get(row.id)?.state, 'staged');
  } finally {
    release(); await native;
    if (previous === undefined) delete process.env.ASSET_OPERATION_TIMEOUT_MS;
    else process.env.ASSET_OPERATION_TIMEOUT_MS = previous;
  }
});
