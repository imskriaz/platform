import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { redactExpiredSubmissions } from '@platform/forms/server/retention-maintenance';
import { submissionRequestFingerprint } from '@platform/forms/server/submission-receipts';
import { FormReceiptUnavailableError, FormSubmissionConflictError, FormSubmissionNotFoundError, InvalidStoredFormError } from '@platform/forms/server/errors';
import type { FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';

test('PostgreSQL receipts freeze accepted confirmation, survive edits/archive, isolate owners and never invent historical snapshots', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for immutable Forms receipt acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
  await client.connect();
  const db = client as unknown as PoolClient;
  let serial = 0;
  const transact: FormsTransactionRunner = async (context, operation) => {
    const savepoint = `receipt_${++serial}`;
    await client.query(`SAVEPOINT ${savepoint}`);
    try {
      await authority(client, context);
      const result = await operation(db);
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      throw error;
    }
  };
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await authority(client, { platformAdmin: true });
    const suffix = randomUUID();
    const network = (await client.query<{ id: string }>("INSERT INTO networks(name) VALUES('Receipt acceptance') RETURNING id::TEXT")).rows[0]!.id;
    const site = (await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Receipt acceptance',$2,true,'public') RETURNING id::TEXT", [network, `https://receipt-${suffix}.example.test`])).rows[0]!.id;
    const owner = (await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Receipt owner') RETURNING id::TEXT", [`receipt-${suffix}@example.test`])).rows[0]!.id;
    const other = (await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Receipt other') RETURNING id::TEXT", [`receipt-other-${suffix}@example.test`])).rows[0]!.id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())", [network, owner, other]);
    const context = { networkId: network, siteId: site, userId: owner };
    await authority(client, { ...context, platformAdmin: true });
    const schemas = new SiteFieldSchemaRepository('form');
    const created = await schemas.create(db, { networkId: network, siteId: site }, 'receipt-acceptance', [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'name', label: 'Name' })] })]);
    const field = created.schema.groups[0]!.fields[0]!.id!;
    const form = (await client.query<{ id: string }>("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Receipt acceptance','published') RETURNING id::TEXT", [network, site, created.rootGroupId, owner])).rows[0]!.id;
    await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_boolean) VALUES($1,$2,$3,'save_and_continue','boolean',true)", [network, site, form]);
    const config = { type: 'message', message: 'Default', rules: [{key:'accepted',name:'Accepted',match:'all',conditions:[{field_key:'name',operator:'equals',value:'Accepted {{ form.id }}'}],confirmation:{type:'redirect',url:'https://example.test/accepted',message:'Server {{ field("name") }}'}}] };
    await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_text) VALUES($1,$2,$3,'confirmation_config','text',$4)", [network, site, form, JSON.stringify(config)]);
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const request: FormsRequestContext = { transactionContext: context, actor: { userId: owner, networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false } };
    const repo = new PostgreSQLFormsRepository(schemas, transact);
    const definition = await repo.getPublished(tenant, request, form);
    const key = randomUUID();
    const original = { revision: definition.revision, answers: [{ field_key: 'name', occurrence_path: [], value: 'Raw before hook' }] };
    const fingerprint = submissionRequestFingerprint(original);
    const accepted: NormalizedFormAnswer = { fieldId: field, fieldKey: 'name', occurrencePath: [], valueKind: 'text', valueText: 'Accepted {{ form.id }}', valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null };
    const hash = createHash('sha256').update(key).digest();
    // Confirmation expansion fails before persistence, preserving partial
    // progress and leaving no accepted answer or fabricated receipt behind.
    await transact({ ...context, platformAdmin: true }, (transaction) => transaction.query("UPDATE form_meta SET value_text=$1 WHERE form_id=$2 AND meta_key='confirmation_config'", [JSON.stringify({type:'message',message:'{{ field("name") }}{{ field("name") }}',rules:[]}), form]));
    const oversizedDefinition = await repo.getPublished(tenant, request, form);
    const oversized = { ...accepted, valueText: 'x'.repeat(2001) };
    const oversizedKey = randomUUID();
    const oversizedHash = createHash('sha256').update(oversizedKey).digest();
    const oversizedDraft = await repo.saveDraft(tenant, request, form, oversizedHash, oversizedDefinition.revision, '', new Date(Date.now() + 86_400_000), async () => [oversized], async () => undefined);
    await assert.rejects(repo.submit(tenant, request, form, oversizedKey, oversizedDefinition.revision, 'f'.repeat(64), async () => undefined, async () => [oversized], oversizedHash, oversizedDraft.version), InvalidStoredFormError);
    await transact(context, async (transaction) => {
      assert.equal((await transaction.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1', [form])).rowCount, 0);
      assert.equal((await transaction.query('SELECT id FROM form_data WHERE form_id=$1', [form])).rowCount, 0);
      assert.equal((await transaction.query('SELECT version FROM form_draft WHERE draft_key_hash=$1', [oversizedHash])).rows[0].version, oversizedDraft.version);
    });
    await transact({ ...context, platformAdmin: true }, (transaction) => transaction.query("UPDATE form_meta SET value_text=$1 WHERE form_id=$2 AND meta_key='confirmation_config'", [JSON.stringify(config), form]));
    const draft = await repo.saveDraft(tenant, request, form, hash, definition.revision, '', new Date(Date.now() + 86_400_000), async () => [accepted], async () => undefined);
    const receipt = await repo.submit(tenant, request, form, key, definition.revision, fingerprint, async () => undefined, async () => [accepted], hash, draft.version);
    assert.deepEqual(receipt.confirmation, { type: 'redirect', url: 'https://example.test/accepted', message: 'Server Accepted {{ form.id }}' });
    assert.equal(receipt.replayed, false);
    await transact(context, async (transaction) => {
      const row = (await transaction.query('SELECT request_fingerprint,submitted_revision,confirmation,submitted_at FROM form_submission_receipt WHERE form_id=$1 AND submission_key=$2', [form, key])).rows[0];
      assert.equal(row.request_fingerprint, fingerprint); assert.equal(row.submitted_revision, definition.revision); assert.deepEqual(row.confirmation, receipt.confirmation);
      assert.equal((await transaction.query('SELECT id FROM form_draft WHERE draft_key_hash=$1', [hash])).rowCount, 0);
      assert.equal((await transaction.query('SELECT submitted_at FROM form_data WHERE form_id=$1 AND submission_key=$2', [form, key])).rows[0].submitted_at.toISOString(), receipt.submitted_at);
    });
    await transact({ ...context, platformAdmin: true }, (transaction) => transaction.query("UPDATE form_meta SET value_text=$1 WHERE form_id=$2 AND meta_key='confirmation_config'", [JSON.stringify({type:'message',message:'{{ field("name") }}',rules:[]}), form]));
    const emptyDefinition = await repo.getPublished(tenant, request, form);
    const emptyKey = randomUUID();
    const empty = await repo.submit(tenant, request, form, emptyKey, emptyDefinition.revision, submissionRequestFingerprint({revision:emptyDefinition.revision,answers:[{field_key:'name',occurrence_path:[],value:''}]}), async () => undefined, async () => [{...accepted,valueText:''}]);
    assert.equal(empty.confirmation.message, '');
    assert.equal((await repo.getReceipt(tenant, request, form, emptyKey, async () => undefined)).confirmation.message, '');
    await transact({ ...context, platformAdmin: true }, (transaction) => transaction.query("UPDATE form_meta SET value_text=$1 WHERE form_id=$2 AND meta_key='confirmation_config'", [JSON.stringify(config), form]));
    // A newer unrelated saved response must survive receipt retrieval/replay.
    const laterDraft = await repo.saveDraft(tenant, request, form, hash, definition.revision, '', new Date(Date.now() + 86_400_000), async () => [accepted], async () => undefined);
    const wrongOwner = { ...request, actor: { ...request.actor!, userId: other }, transactionContext: { ...context, userId: other } };
    await assert.rejects(repo.submit(tenant, wrongOwner, form, key, definition.revision, fingerprint, async () => undefined, async () => [accepted]), FormSubmissionConflictError);
    await assert.rejects(repo.getReceipt(tenant, wrongOwner, form, key, async () => undefined), FormSubmissionNotFoundError);
    await assert.rejects(repo.getReceipt(tenant, { ...wrongOwner, transactionContext: { ...wrongOwner.transactionContext, platformAdmin: true } }, form, key, async () => undefined), FormSubmissionNotFoundError);
    const wrongTenant = { ...tenant, site_id: String(BigInt(site) + 1n) };
    await assert.rejects(repo.getReceipt(wrongTenant, { ...request, transactionContext: { ...context, siteId: wrongTenant.site_id } }, form, key, async () => undefined), FormSubmissionNotFoundError);
    // Seed legacy answers while new submissions are still admitted. Recovery
    // below must keep reading them after archive without inventing a receipt.
    await assert.rejects(transact(context, (transaction) => transaction.query("INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,request_fingerprint,submitted_revision,confirmation) VALUES($1,$2,$3,$4,$5,$6,$7,$8::JSONB)", [network, site, form, randomUUID(), owner, 'f'.repeat(64), 'A'.repeat(43), JSON.stringify({type:'redirect',message:'Missing URL'})])), (error: unknown) => (error as {code?:string}).code === '23514');
    const historical = randomUUID();
    await transact(context, (transaction) => transaction.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Historical')", [network, site, form, historical, field, owner]));
    await transact({ ...context, platformAdmin: true }, async (transaction) => {
      await transaction.query("UPDATE form SET name='Changed',status='archived' WHERE id=$1", [form]);
      await transaction.query("UPDATE fields SET label='Changed field' WHERE id=$1", [field]);
      await transaction.query("UPDATE form_meta SET value_text=$1 WHERE form_id=$2 AND meta_key='confirmation_config'", [JSON.stringify({type:'page',page:'/new',message:'New default',rules:[]}), form]);
    });
    const recovered = await new PostgreSQLFormsRepository(schemas, transact).getReceipt(tenant, request, form, key, async () => undefined);
    assert.deepEqual(recovered, { ...receipt, replayed: true });
    assert.deepEqual(await repo.submit(tenant, request, form, key, definition.revision, fingerprint, async () => undefined, async () => { throw new Error('Replay must not consult current answers/schema'); }, hash, laterDraft.version), recovered);
    await assert.rejects(repo.submit(tenant, request, form, key, definition.revision, submissionRequestFingerprint({...original,answers:[{...original.answers[0]!,value:'Changed original'}]}), async () => undefined, async () => [accepted]), FormSubmissionConflictError);
    await transact(context, async (transaction) => {
      assert.equal((await transaction.query('SELECT version FROM form_draft WHERE draft_key_hash=$1', [hash])).rows[0].version, laterDraft.version);
      assert.equal((await transaction.query('SELECT id FROM form_data WHERE form_id=$1 AND submission_key=$2', [form, key])).rowCount, 1);
      assert.equal((await transaction.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1 AND submission_key=$2', [form, key])).rowCount, 1);
    });
    for (const sql of ['UPDATE form_submission_receipt SET confirmation=confirmation WHERE form_id=$1', 'DELETE FROM form_submission_receipt WHERE form_id=$1']) {
      await assert.rejects(transact(context, (transaction) => transaction.query(sql, [form])), (error: unknown) => (error as { code?: string }).code === '42501');
    }
    await assert.rejects(repo.getReceipt(tenant, request, form, historical, async () => undefined), FormReceiptUnavailableError);
    await assert.rejects(repo.submit(tenant, request, form, historical, definition.revision, fingerprint, async () => undefined, async () => [accepted]), FormReceiptUnavailableError);
    await transact(context, async (transaction) => {
      await transaction.query('SET LOCAL enable_seqscan=off');
      const plan = await transaction.query('EXPLAIN (FORMAT JSON) SELECT confirmation FROM form_submission_receipt WHERE network_id=$1 AND site_id=$2 AND form_id=$3 AND submission_key=$4 AND owner_user_id=$5', [network, site, form, key, owner]);
      assert.match(JSON.stringify(plan.rows), /form_submission_receipt_pkey/u);
      assert.equal((await transaction.query("SELECT relforcerowsecurity FROM pg_class WHERE oid='form_submission_receipt'::regclass")).rows[0].relforcerowsecurity, true);
      const privileges = (await transaction.query("SELECT has_table_privilege('app_runtime','form_submission_receipt','SELECT') AS read,has_table_privilege('app_runtime','form_submission_receipt','INSERT') AS insert,has_table_privilege('app_runtime','form_submission_receipt','UPDATE') AS update,has_table_privilege('app_runtime','form_submission_receipt','DELETE') AS delete")).rows[0];
      assert.deepEqual(privileges, {read:true,insert:true,update:false,delete:false});
      const immutable = (await transaction.query("SELECT pg_get_triggerdef(oid) AS definition FROM pg_trigger WHERE tgrelid='form_submission_receipt'::regclass AND tgname='form_submission_receipt_append_only' AND tgenabled='O'")).rows[0];
      assert.match(immutable.definition, /BEFORE DELETE OR UPDATE|BEFORE UPDATE OR DELETE/u);
      assert.match(immutable.definition, /reject_form_data_mutation/u);
    });
    // Redaction keeps both current and historical consumed keys immutable.
    const adminContext = { ...context, platformAdmin: true };
    await transact(adminContext, (transaction) => transaction.query("UPDATE form SET status='published' WHERE id=$1", [form]));
    for (const consumed of [key, historical]) {
      await assert.rejects(transact(context, (transaction) => transaction.query(
        "SELECT redact_form_submission($1,$2,$3,$4,$5,'manual')", [network, site, form, consumed, owner])),
      (error: unknown) => (error as { code?: string }).code === '42501');
      for (let attempt = 0; attempt < 2; attempt++) {
        const redacted = await transact(adminContext, (transaction) => transaction.query(
          "SELECT redact_form_submission($1,$2,$3,$4,$5,'manual') AS state", [network, site, form, consumed, owner]));
        assert.equal(redacted.rows[0].state, 'redacted');
      }
      await transact(adminContext, async (transaction) => {
        assert.equal((await transaction.query('SELECT id FROM form_data WHERE form_id=$1 AND submission_key=$2', [form, consumed])).rowCount, 0);
        assert.equal((await transaction.query("SELECT id FROM form_submission_audit WHERE form_id=$1 AND submission_key=$2 AND event_type='redacted'", [form, consumed])).rowCount, 1);
      });
      await assert.rejects(repo.getReceipt(tenant, request, form, consumed, async () => undefined), FormReceiptUnavailableError);
      await assert.rejects(transact(context, (transaction) => transaction.query(
        "INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,request_fingerprint,submitted_revision,confirmation) VALUES($1,$2,$3,$4,$5,$6,$7,$8::JSONB)",
        [network, site, form, consumed, owner, fingerprint, definition.revision, JSON.stringify(receipt.confirmation)])),
      (error: unknown) => (error as { constraint?: string }).constraint === 'form_submission_redacted_key_unique');
      await assert.rejects(transact(context, (transaction) => transaction.query(
        "INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Resurrection')", [network, site, form, consumed, field, owner])),
      (error: unknown) => (error as { constraint?: string }).constraint === 'form_submission_redacted_key_unique');
    }
    await assert.rejects(transact({ ...adminContext, siteId: String(BigInt(site) + 1n) }, (transaction) => transaction.query(
      "SELECT redact_form_submission($1,$2,$3,$4,$5,'manual')", [network, site, form, key, owner])),
    (error: unknown) => (error as { code?: string }).code === '42501');
    await assert.rejects(transact(adminContext, (transaction) => transaction.query(
      "SELECT redact_form_submission($1,$2,$3,$4,$5,'manual')", [network, site, form, key, other])),
    (error: unknown) => (error as { code?: string }).code === '42501');
    for (const table of ['form_submission_lifecycle', 'form_submission_audit']) {
      await assert.rejects(transact(adminContext, (transaction) => transaction.query(`DELETE FROM ${table} WHERE form_id=$1`, [form])),
      (error: unknown) => (error as { code?: string }).code === '42501');
    }
    await assert.rejects(transact(context, (transaction) => redactExpiredSubmissions(transaction, new AbortController().signal)),
    (error: unknown) => (error as { code?: string }).code === '42501');
    // Old receipt and answer-only headers share the same bounded retention path.
    const retainedKeys = Array.from({ length: 101 }, () => randomUUID());
    await transact(context, async (transaction) => {
      for (const retained of retainedKeys) await transaction.query(
        "INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,request_fingerprint,submitted_revision,confirmation,submitted_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8::JSONB,NOW()-INTERVAL '3 days')",
        [network, site, form, retained, owner, fingerprint, definition.revision, JSON.stringify(receipt.confirmation)]);
    });
    const legacyRetained = randomUUID();
    await transact(adminContext, (transaction) => transaction.query("UPDATE form SET status='published' WHERE id=$1", [form]));
    await transact(context, (transaction) => transaction.query(
      "INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text,submitted_at) VALUES($1,$2,$3,$4,$5,$6,'text','Legacy expiry',NOW()-INTERVAL '3 days')", [network, site, form, legacyRetained, field, owner]));
    const worker = { taskWorker: true };
    await transact(adminContext, (transaction) => transaction.query(
      "INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_integer) VALUES($1,$2,$3,'retention_days','integer',30)", [network, site, form]));
    await transact(worker, async (transaction) => {
      assert.equal((await transaction.query("SELECT redact_form_submission($1,$2,$3,$4,NULL,'retention') AS state", [network, site, form, legacyRetained])).rows[0].state, 'not_found');
      assert.equal(await redactExpiredSubmissions(transaction, new AbortController().signal), 0);
    });
    await transact(adminContext, (transaction) => transaction.query("UPDATE form_meta SET value_integer=1 WHERE form_id=$1 AND meta_key='retention_days'", [form]));
    await transact(worker, async (transaction) => {
      assert.equal(await redactExpiredSubmissions(transaction, new AbortController().signal), 100);
      assert.equal(await redactExpiredSubmissions(transaction, new AbortController().signal), 2);
      assert.equal(await redactExpiredSubmissions(transaction, new AbortController().signal), 0);
      const cancelled = new AbortController(); cancelled.abort(new Error('cancelled retention'));
      await assert.rejects(redactExpiredSubmissions(transaction, cancelled.signal), /cancelled retention/u);
    });
    await transact(adminContext, async (transaction) => {
      assert.equal((await transaction.query("SELECT COUNT(*)::INTEGER AS count FROM form_submission_audit WHERE form_id=$1 AND reason='retention'", [form])).rows[0].count, 102);
      assert.equal((await transaction.query('SELECT id FROM form_data WHERE form_id=$1 AND submission_key=$2', [form, legacyRetained])).rowCount, 0);
      await transaction.query('SET LOCAL enable_seqscan=off');
      const retentionPlan = await transaction.query("EXPLAIN (FORMAT JSON) SELECT submission_key FROM form_submission_lifecycle WHERE state='active' ORDER BY submitted_at,submission_key LIMIT 100");
      assert.match(JSON.stringify(retentionPlan.rows), /form_submission_lifecycle_retention_idx/u);
      for (const table of ['form_submission_lifecycle', 'form_submission_audit']) {
        assert.equal((await transaction.query('SELECT relforcerowsecurity FROM pg_class WHERE oid=$1::REGCLASS', [table])).rows[0].relforcerowsecurity, true);
      }
    });
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});

async function authority(client: Client, context: TransactionContext) {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true),set_config('app.user_id',$4,true),set_config('app.notification_delivery',$5,true),set_config('app.task_worker',$6,true)", [String(context.platformAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.notificationDelivery ?? false), String(context.taskWorker ?? false)]);
}
