import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition, InvalidFieldSubmissionError } from '@platform/field';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FileAssetObjectStore, newAssetObjectKey } from '../../core/admin-assets-network/assets.ts';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import { FormAttachmentStore, formAttachmentPolicy, createFormsDeliveryResolver } from '@platform/forms/server/attachments';
import { NotificationSendFailedError } from '@platform/notification-contracts';
import { FormAttachmentCapacityError, FormAttachmentConflictError, FormAttachmentNotFoundError, FormDraftConflictError, FormRevisionConflictError, FormsForbiddenError } from '@platform/forms/server/errors';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { reserveReceipt } from '@platform/forms/server/submission-receipts';
import { recordAcceptedSubmission, redactSubmission } from '@platform/forms/server/lifecycle';
import type { FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';

test('PostgreSQL private uploads enforce owner RLS, immutable identity, receipt claims, redaction purge and tombstone expiry', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for private attachment lifecycle acceptance.', timeout: 45_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const client = fixture.runtime; const db = client as unknown as PoolClient;
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-postgresql-'));
  const objects = new FileAssetObjectStore(root);
  let serial = 0;
  const transaction: FormsTransactionRunner = async (context, operation) => {
    const point = `attachment_${++serial}`;
    await client.query(`SAVEPOINT ${point}`);
    try {
      await authority(client, context);
      const result = await operation(db); await client.query(`RELEASE SAVEPOINT ${point}`); return result;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${point}`); await client.query(`RELEASE SAVEPOINT ${point}`); throw error;
    }
  };
  try {
    await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime'); await authority(client, { platformAdmin: true });
    const suffix = randomUUID();
    const network = (await client.query("INSERT INTO networks(name) VALUES('Private attachment acceptance') RETURNING id::TEXT")).rows[0].id;
    const site = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Private attachment acceptance',$2,true,'public') RETURNING id::TEXT", [network, `https://private-${suffix}.example.test`])).rows[0].id;
    const owner = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Private owner') RETURNING id::TEXT", [`private-${suffix}@example.test`])).rows[0].id;
    const other = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Other private owner') RETURNING id::TEXT", [`private-other-${suffix}@example.test`])).rows[0].id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())", [network, owner, other]);
    await client.query("INSERT INTO plugins(network_id,site_id,plugin_key,status) VALUES($1,$2,'forms','enabled')", [network, site]);
    const context: TransactionContext = { networkId: network, siteId: site, userId: owner };
    await authority(client, { ...context, siteAdmin: true });
    const schemas = new SiteFieldSchemaRepository('form');
    const created = await schemas.create(db, { networkId: network, siteId: site }, 'private-acceptance', [
      createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'document', label: 'Document', field_type: 'file' }), createFieldDefinition({ key: 'note', label: 'Note' })] }),
    ]);
    const form = (await client.query("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Private attachment acceptance','published') RETURNING id::TEXT", [network, site, created.rootGroupId, owner])).rows[0].id;
    await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_boolean) VALUES($1,$2,$3,'save_and_continue','boolean',true)", [network, site, form]);
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const request: FormsRequestContext = { transactionContext: context, actor: { userId: owner, networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false } };
    const foreign = { ...request, transactionContext: { ...context, userId: other }, actor: { ...request.actor!, userId: other } };
    const permit = async () => ({ roles: ['member'] });
    const store = new FormAttachmentStore(schemas, transaction, objects);
    const definition = await new PostgreSQLFormsRepository(schemas, transaction).getPublished(tenant, request, form);
    const key = createFormCreationCommandKey();
    const input = { revision: definition.revision, field_key: 'document', occurrence_path: [], file_name: 'confidential.txt', declared_type: 'text/plain', content: Buffer.from('Private document acceptance') };
    const upload = await store.upload(tenant, request, form, key, input, permit);
    assert.equal(upload.state, 'ready'); assert.equal(upload.file_name, input.file_name);
    assert.equal((await store.upload(tenant, request, form, key, input, permit)).id, key);
    const contender = new Client({ connectionString: fixture.runtimeConnectionString, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
    try {
      await contender.connect(); await contender.query('BEGIN');
      for (const identity of [`form-attachment:${network}:${site}:${key}`, `form-attachment-owner:${network}:${site}:${owner}`]) {
        assert.equal((await contender.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired', [identity])).rows[0].acquired, false);
      }
    } finally { await contender.query('ROLLBACK').catch(() => undefined); await contender.end(); }
    await assert.rejects(store.upload(tenant, request, form, key, { ...input, file_name: 'Different identity.txt' }, permit), FormAttachmentConflictError);
    await assert.rejects(store.upload(tenant, request, form, createFormCreationCommandKey(), { ...input, revision: 'A'.repeat(43) }, permit), FormRevisionConflictError);
    await assert.rejects(store.upload(tenant, request, form, createFormCreationCommandKey(), { ...input, field_key: 'note' }, permit), FormsForbiddenError);
    await assert.rejects(store.upload(tenant, request, form, createFormCreationCommandKey(), { ...input, occurrence_path: [randomUUID()] }, permit), FormsForbiddenError);
    await assert.rejects(store.get(tenant, foreign, form, key, permit), FormAttachmentNotFoundError);
    await transaction(foreign.transactionContext, async connection => {
      assert.equal((await connection.query('SELECT id FROM form_attachment WHERE id=$1', [key])).rowCount, 0);
      assert.equal((await connection.query("UPDATE form_attachment SET state='purging' WHERE id=$1", [key])).rowCount, 0);
    });
    await transaction({ ...context, siteId: String(BigInt(site) + 1000n), platformAdmin: true }, async connection => {
      assert.equal((await connection.query('SELECT id FROM form_attachment WHERE id=$1', [key])).rowCount, 0);
    });
    for (const statement of ["UPDATE form_attachment SET file_name='Changed.txt' WHERE id=$1", "UPDATE form_attachment SET field_id=field_id+1 WHERE id=$1", "UPDATE form_attachment SET expires_at=expires_at+INTERVAL '1 day' WHERE id=$1", "UPDATE form_attachment SET state='claimed',submission_key=$2::UUID WHERE id=$1"]) {
      await assert.rejects(transaction(context, connection => connection.query(statement, statement.includes('$2') ? [key, randomUUID()] : [key])), (error: unknown) => ['23000', '23503'].includes((error as { code?: string }).code ?? ''));
    }
    const value: NormalizedFormAnswer = { fieldId: created.schema.groups[0]!.fields[0]!.id!, fieldKey: 'document', occurrencePath: [], valueKind: 'json', valueJson: [key], valueText: null, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null };
    await transaction(context, async connection => {
      assert.deepEqual(await store.validate(connection, tenant, request, form, created.schema, [value]), [value]);
      assert.deepEqual((await store.display(connection, tenant, request, form, created.schema, [value]))[0]?.valueJson, [input.file_name]);
    });
    await assert.rejects(transaction(context, connection => store.validate(connection, tenant, request, form, created.schema, [{ ...value, occurrencePath: [randomUUID()] }])), InvalidFieldSubmissionError);
    const completionKey = createFormCreationCommandKey();
    await store.upload(tenant, request, form, completionKey, input, permit);
    const completedAnswer = { ...value, valueJson: [completionKey] };
    let notifications = 0;
    const repo = new PostgreSQLFormsRepository(schemas, transaction, async (_connection, _tenant, _definition, _receipt, answers) => {
      assert.deepEqual(answers[0]?.valueJson, [input.file_name]); notifications++;
    }, store);
    const draftHash = createHash('sha256').update(randomUUID()).digest();
    const draft = await repo.saveDraft(tenant, request, form, draftHash, definition.revision, '', new Date(Date.now() + 86_400_000), async () => [completedAnswer], async () => undefined);
    await transaction(context, async connection => {
      const row = (await connection.query('SELECT draft_answers FROM form_draft WHERE draft_key_hash=$1', [draftHash])).rows[0];
      assert.deepEqual(row.draft_answers[0].value, [completionKey]);
    });
    const completedSubmission = randomUUID();
    const submit = () => repo.submit(tenant, request, form, completedSubmission, definition.revision, 'b'.repeat(64), async () => undefined, async () => [completedAnswer], draftHash, draft.version);
    assert.equal((await submit()).replayed, false);
    assert.equal((await submit()).replayed, true);
    assert.equal(notifications, 1, 'uncertain accepted replay must not claim or notify again');
    await transaction(context, async connection => {
      assert.equal((await connection.query('SELECT id FROM form_draft WHERE draft_key_hash=$1', [draftHash])).rowCount, 0);
      assert.deepEqual((await connection.query('SELECT value_json FROM form_data WHERE submission_key=$1', [completedSubmission])).rows[0].value_json, [completionKey]);
      assert.equal((await connection.query('SELECT state FROM form_attachment WHERE id=$1', [completionKey])).rows[0].state, 'claimed');
    });
    const resolver = createFormsDeliveryResolver({}, transaction, objects);
    const source = { owner: 'forms', resourceId: form, eventId: completedSubmission };
    const scope = { networkId: network, siteId: site, signal: new AbortController().signal };
    await resolver.assertActive(source, scope);
    const delivered = await resolver.resolveAttachments(source, [{ id: completionKey }], scope);
    assert.equal(delivered[0]?.name, input.file_name); assert.deepEqual(delivered[0]?.content, input.content);
    delivered[0]?.content.fill(0);
    await assert.rejects(resolver.resolveAttachments(source, [{ id: key }], scope), NotificationSendFailedError);
    await assert.rejects(resolver.assertActive(source, { ...scope, siteId: String(BigInt(site) + 1000n) }), NotificationSendFailedError);
    const withdrawKey = createFormCreationCommandKey();
    await store.upload(tenant, request, form, withdrawKey, input, permit);
    const withdrawnAnswer = { ...value, valueJson: [withdrawKey] };
    const firstHash = createHash('sha256').update(randomUUID()).digest(); const secondHash = createHash('sha256').update(randomUUID()).digest();
    const firstDraft = await repo.saveDraft(tenant, request, form, firstHash, definition.revision, '', new Date(Date.now() + 86_400_000), async () => [withdrawnAnswer], async () => undefined);
    const secondDraft = await repo.saveDraft(tenant, request, form, secondHash, definition.revision, '', new Date(Date.now() + 86_400_000), async () => [withdrawnAnswer], async () => undefined);
    await assert.rejects(repo.deleteOwnDraft(tenant, request, form, firstHash, 'Z'.repeat(43), async () => undefined), FormDraftConflictError);
    await repo.deleteOwnDraft(tenant, foreign, form, firstHash, firstDraft.version, async () => undefined);
    assert.equal((await store.get(tenant, request, form, withdrawKey, permit)).state, 'ready');
    await repo.deleteOwnDraft(tenant, request, form, firstHash, firstDraft.version, async () => undefined);
    assert.equal((await store.get(tenant, request, form, withdrawKey, permit)).state, 'ready', 'another saved draft retains shared private progress');
    await repo.deleteOwnDraft(tenant, request, form, secondHash, secondDraft.version, async () => undefined);
    await repo.deleteOwnDraft(tenant, request, form, secondHash, secondDraft.version, async () => undefined);
    await assert.rejects(store.get(tenant, request, form, withdrawKey, permit), FormAttachmentNotFoundError);
    const submissionKey = randomUUID();
    await assert.rejects(transaction(context, async connection => {
      await reserveReceipt(connection, tenant, form, submissionKey, owner, definition.revision, 'a'.repeat(64), { type: 'message', message: 'Accepted' });
      await recordAcceptedSubmission(connection, tenant, form, submissionKey, owner);
      await store.claim(connection, tenant, request, form, submissionKey, created.schema, [value]);
      throw Object.assign(new Error('Dependency failed after claim'), { code: '53100' });
    }), /Dependency failed/u);
    assert.equal((await store.get(tenant, request, form, key, permit)).state, 'ready', 'transaction rollback restores upload admission');
    await transaction(context, async connection => {
      assert.equal((await connection.query('SELECT submission_key FROM form_submission_receipt WHERE submission_key=$1', [submissionKey])).rowCount, 0);
      await reserveReceipt(connection, tenant, form, submissionKey, owner, definition.revision, 'a'.repeat(64), { type: 'message', message: 'Accepted' });
      await recordAcceptedSubmission(connection, tenant, form, submissionKey, owner);
      await store.claim(connection, tenant, request, form, submissionKey, created.schema, [value]);
    });
    await assert.rejects(store.discard(tenant, request, form, key, permit), FormAttachmentConflictError);
    assert.deepEqual((await store.content(tenant, request, form, key, async () => undefined)).body, input.content);
    await transaction({ ...context, siteAdmin: true }, async connection => {
      assert.equal(await redactSubmission(connection, tenant, form, submissionKey, owner, 'manual'), 'redacted');
      assert.equal((await connection.query('SELECT state FROM form_attachment WHERE id=$1', [key])).rows[0].state, 'purging');
    });
    await assert.rejects(store.content(tenant, request, form, key, async () => undefined), FormAttachmentNotFoundError);
    await assert.rejects(store.upload(tenant, request, form, key, input, permit), FormAttachmentNotFoundError);
    await assert.rejects(transaction(context, connection => connection.query("UPDATE form_attachment SET state='purged',file_name=NULL,mime_type=NULL WHERE id=$1", [key])), (error: unknown) => (error as { code?: string }).code === '23000');
    await transaction({ taskWorker: true }, async connection => {
      const object = (await connection.query('SELECT object_key FROM form_attachment WHERE id=$1', [key])).rows[0].object_key;
      await objects.remove(object);
      await connection.query("UPDATE form_attachment SET state='purged',file_name=NULL,mime_type=NULL WHERE id=$1", [key]);
      const row = (await connection.query('SELECT state,file_name,mime_type FROM form_attachment WHERE id=$1', [key])).rows[0];
      assert.deepEqual(row, { state: 'purged', file_name: null, mime_type: null });
      assert.equal((await connection.query('DELETE FROM form_attachment WHERE id=$1', [key])).rowCount, 0, 'unexpired replay tombstone cannot be deleted');
    });
    await assert.rejects(transaction(context, connection => connection.query("UPDATE form_attachment SET state='ready' WHERE id=$1", [key])), (error: unknown) => ['23000', '23514'].includes((error as { code?: string }).code ?? ''));
    await client.query('SAVEPOINT attachment_capacity');
    try {
      await transaction(context, async connection => {
        const used = Number((await connection.query("SELECT COUNT(*)::TEXT AS total FROM form_attachment WHERE network_id=$1 AND site_id=$2 AND owner_user_id=$3 AND state<>'purged'", [network, site, owner])).rows[0].total);
        const commands = Array.from({ length: formAttachmentPolicy.maximumFilesPerMemberSite - used }, () => createFormCreationCommandKey());
        await connection.query(`INSERT INTO form_attachment(id,network_id,site_id,form_id,owner_user_id,field_id,field_key,occurrence_path,schema_revision,request_fingerprint,object_key,file_name,mime_type,size_bytes,checksum_sha256,expires_at)
          SELECT command,source.network_id,source.site_id,source.form_id,source.owner_user_id,source.field_id,source.field_key,source.occurrence_path,source.schema_revision,source.request_fingerprint,
            $2::TEXT||'/'||$3::TEXT||'/2026/10/'||command::TEXT,'Capacity fixture.txt','text/plain',source.size_bytes,source.checksum_sha256,
            TIMESTAMPTZ 'epoch'+((('x'||replace(left(command::TEXT,13),'-',''))::BIT(48)::BIGINT)*INTERVAL '1 millisecond')+INTERVAL '30 days'
          FROM unnest($1::UUID[]) AS seeded(command) CROSS JOIN form_attachment AS source WHERE source.id=$4`, [commands, network, site, key]);
      });
      await assert.rejects(store.upload(tenant, request, form, createFormCreationCommandKey(), input, permit), FormAttachmentCapacityError);
      assert.equal((await store.get(tenant, request, form, completionKey, permit)).state, 'claimed', 'capacity never blocks recovery of accepted attachments');
    } finally { await client.query('ROLLBACK TO SAVEPOINT attachment_capacity'); await client.query('RELEASE SAVEPOINT attachment_capacity'); }
    const expired = createFormCreationCommandKey(Date.now() - formAttachmentPolicy.lifetimeMs - 60_000);
    // Seed an already-expired recovery fixture only in this owned disposable
    // database. Production runtime cannot disable the immutable lifecycle guard.
    await fixture.ownerFixture(async connection => {
      await connection.query('ALTER TABLE form_attachment DISABLE TRIGGER form_attachment_guard');
      try {
        await connection.query(`INSERT INTO form_attachment(id,network_id,site_id,form_id,owner_user_id,field_id,field_key,occurrence_path,schema_revision,request_fingerprint,object_key,file_name,mime_type,size_bytes,checksum_sha256,state,expires_at)
          SELECT $1,network_id,site_id,form_id,owner_user_id,field_id,field_key,occurrence_path,schema_revision,request_fingerprint,$2,NULL,NULL,size_bytes,checksum_sha256,'purged',clock_timestamp()-INTERVAL '1 minute'
          FROM form_attachment WHERE id=$3`, [expired, newAssetObjectKey(network, site), key]);
      } finally { await connection.query('ALTER TABLE form_attachment ENABLE TRIGGER form_attachment_guard'); }
    });
    await transaction(context, async connection => { assert.equal((await connection.query('DELETE FROM form_attachment WHERE id=$1', [expired])).rowCount, 0); });
    await transaction({ taskWorker: true }, async connection => { assert.equal((await connection.query('DELETE FROM form_attachment WHERE id=$1', [expired])).rowCount, 1); });
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await fixture.close(); await rm(root, { recursive: true, force: true });
  }
});

async function authority(client: Client, context: TransactionContext): Promise<void> {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true),set_config('app.task_worker',$7,true),set_config('app.notification_delivery',$8,true)",
    [String(context.platformAdmin ?? false), String(context.networkAdmin ?? false), String(context.siteAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.taskWorker ?? false), String(context.notificationDelivery ?? false)]);
}
