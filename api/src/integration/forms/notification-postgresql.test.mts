import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { submissionRequestFingerprint } from '@platform/forms/server/submission-receipts';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { Client, PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { NotificationSendFailedError, type DriverMessage } from '@platform/notification-contracts';
import { NotificationDeliveryRepository } from '../../core/channels/repository.ts';
import { NotificationDeliveryService } from '../../core/channels/service.ts';
import { NotificationChannelDriverRegistry } from '../../core/channels/registry.ts';
import { DeliveryPayloadVault } from '../../core/channels/payload-vault.ts';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { queueFormNotifications } from '@platform/forms/server/submission-notifications';
import { FormSubmissionConflictError } from '@platform/forms/server/errors';
import type { FormNotification, FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';
import { createFormsDeliveryResolver } from '@platform/forms/server/attachments';
import { redactSubmission } from '@platform/forms/server/lifecycle';

const environment = {
  NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ acceptance: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_PAYLOAD_CURRENT_KEY: 'acceptance',
  NOTIFICATION_REQUEST_HASH_KEY: 'h'.repeat(32),
};
const connectionString = process.env.DATABASE_URL;

test('Forms PostgreSQL submission atomically routes encrypted deliveries, preserves failed drafts and delegates retry to Core', {
  skip: connectionString ? false : 'A PostgreSQL connection is required for composed Forms delivery acceptance.',
  timeout: 45_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const client = fixture.runtime;
  const db = client as unknown as PoolClient;
  let savepoint = 0;
  const transact: FormsTransactionRunner = async (context, operation) => {
    const name = `forms_delivery_${++savepoint}`;
    await client.query(`SAVEPOINT ${name}`);
    try {
      await authority(client, context);
      const result = await operation(db);
      await client.query(`RELEASE SAVEPOINT ${name}`);
      return result;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
      await client.query(`RELEASE SAVEPOINT ${name}`);
      throw error;
    }
  };
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await authority(client, { platformAdmin: true });
    const suffix = randomUUID();
    const network = (await client.query<{ id: string }>("INSERT INTO networks(name) VALUES('Forms delivery acceptance') RETURNING id::TEXT")).rows[0]!.id;
    const site = (await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Forms delivery acceptance',$2,true,'public') RETURNING id::TEXT", [network, `https://forms-delivery-${suffix}.example.test`])).rows[0]!.id;
    const user = (await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Forms delivery member') RETURNING id::TEXT", [`forms-delivery-${suffix}@example.test`])).rows[0]!.id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW())", [network, user]);
    await client.query("INSERT INTO plugins(network_id,site_id,plugin_key,status) VALUES($1,$2,'forms','enabled')", [network, site]);
    const context = { networkId: network, siteId: site, userId: user };
    const deliveryContext = { ...context, notificationDelivery: true };
    await authority(client, { ...context, platformAdmin: true });
    // Shadow inherited platform mail channels only in this disposable Network.
    await client.query("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) SELECT $1,channel_key,channel_type,driver_key,'Acceptance shadow','disabled',priority FROM channels WHERE network_id IS NULL AND site_id IS NULL AND channel_type='mail' AND channel_key<>'core.forms-acceptance'", [network]);
    await client.query("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) VALUES($1,'core.forms-acceptance','mail','core.forms-acceptance','Forms acceptance','enabled',0)", [network]);
    const schemas = new SiteFieldSchemaRepository('form');
    const created = await schemas.create(db, { networkId: network, siteId: site }, 'forms-delivery-acceptance', [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'name', label: 'Name' })] })]);
    const form = (await client.query<{ id: string }>("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Forms delivery acceptance','published') RETURNING id::TEXT", [network, site, created.rootGroupId, user])).rows[0]!.id;
    await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_boolean) VALUES($1,$2,$3,'save_and_continue','boolean',true)", [network, site, form]);
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const request: FormsRequestContext = { actor: { userId: user, networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false }, transactionContext: context };
    const attempts: DriverMessage[] = [];
    let rejectNext = false;
    const drivers = new NotificationChannelDriverRegistry();
    drivers.register({ key: 'core.forms-acceptance', supportedTypes: ['mail'], ready: () => true, send: async (_channel, message) => {
      attempts.push(message);
      if (rejectNext) { rejectNext = false; throw new NotificationSendFailedError('Acceptance transient failure', true); }
      return { providerMessageId: `acceptance-${attempts.length}` };
    } });
    drivers.freeze();
    const deliveryRepository = (configuration: NodeJS.ProcessEnv = environment) => new NotificationDeliveryRepository(
      (networkId, operation) => transact({ ...deliveryContext, networkId }, operation), configuration,
      // Scoped delivery visibility limits discovery to the disposable Network;
      // this test never claims another Network's real pending deliveries.
      (operation) => transact(deliveryContext, operation),
    );
    const outbox = deliveryRepository();
    const delivery = new NotificationDeliveryService(outbox, drivers, environment);
    delivery.registerSourceResolver('forms', createFormsDeliveryResolver(environment, transact));
    const repository = (sender = delivery, failAfterReservation = false) => new PostgreSQLFormsRepository(schemas, transact, async (candidate, scope, definition, receipt, answers) => {
      let reserved = 0;
      await queueFormNotifications(candidate, scope, definition, receipt, answers, {
        prepareQueuedNotification: (scope, input) => sender.prepareQueuedNotification(scope, input),
        reservePreparedQueuedInTransaction: async (transaction, scope, prepared) => {
          const result = await sender.reservePreparedQueuedInTransaction(transaction, scope, prepared);
          if (failAfterReservation && ++reserved === 1) await transaction.query('SELECT 1 / 0');
          return result;
        },
      });
    });
    const repo = repository();
    const notice: FormNotification = { key: 'all', enabled: true, to: ['all@example.test'], subject: 'Private {{ field("name") }}', body: 'Answer {{ field("name") }}', condition: { match: 'all', conditions: [{ field_key: 'name', operator: 'is_not_empty' }] } };
    const notices: FormNotification[] = [notice, { ...notice, key: 'any', to: ['any@example.test'], condition: { match: 'any', conditions: [{ field_key: 'name', operator: 'equals', value: 'never' }, { field_key: 'name', operator: 'is_not_empty' }] } }, { ...notice, key: 'disabled', enabled: false }, { ...notice, key: 'mismatch', condition: { match: 'all', conditions: [{ field_key: 'name', operator: 'equals', value: 'never' }] } }];
    const configure = async (notifications: FormNotification[]) => {
      await transact({ ...context, platformAdmin: true }, async (transaction) => {
        await transaction.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_text) VALUES($1,$2,$3,'notifications_config','text',$4) ON CONFLICT(form_id,meta_key) DO UPDATE SET value_text=EXCLUDED.value_text", [network, site, form, JSON.stringify(notifications)]);
      });
      return repo.getPublished(tenant, request, form);
    };
    const answer = (text: string): NormalizedFormAnswer => ({ fieldId: created.schema.groups[0]!.fields[0]!.id!, fieldKey: 'name', occurrencePath: [], valueKind: 'text', valueText: text, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null });
    const count = async (submission?: string) => transact(deliveryContext, async (transaction) => ({
      answers: (await transaction.query('SELECT id FROM form_data WHERE form_id=$1 AND ($2::UUID IS NULL OR submission_key=$2)', [form, submission ?? null])).rowCount,
      receipts: (await transaction.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1 AND ($2::UUID IS NULL OR submission_key=$2)', [form, submission ?? null])).rowCount,
      notices: (await transaction.query('SELECT id FROM notifications WHERE network_id=$1', [network])).rowCount,
      payloads: (await transaction.query("SELECT notification_id FROM notification_meta WHERE network_id=$1 AND meta_key='delivery_payload'", [network])).rowCount,
    }));
    const definition = await configure(notices);
    const key = randomUUID();
    const answers = [answer('private acceptance answer')];
    const submit = (candidate: PostgreSQLFormsRepository, submission: string, revision: string, values = answers, hash?: Buffer, version?: string) => candidate.submit(tenant, request, form, submission, revision, submissionRequestFingerprint({revision,answers:values.map(value=>({field_key:value.fieldKey,occurrence_path:value.occurrencePath,value:value.valueText}))}), async () => undefined, async () => values, hash, version);
    assert.equal((await submit(repo, key, definition.revision)).replayed, false);
    assert.deepEqual(await count(), { answers: 1, receipts: 1, notices: 2, payloads: 2 });
    assert.equal(attempts.length, 0, 'Forms reservation never calls the provider');
    assert.equal((await submit(repo, key, definition.revision)).replayed, true);
    await assert.rejects(submit(repo, key, definition.revision, [answer('different')]), FormSubmissionConflictError);
    assert.deepEqual(await count(), { answers: 1, receipts: 1, notices: 2, payloads: 2 });
    const stored = await transact(deliveryContext, (transaction) => transaction.query<{ id: string; network_id: string; site_id: string; channel_id: string; request_hash: string; title: string; body: string; recipient_address: string; recipient_user_id: string | null; visibility: string; value_text: string }>("SELECT notification.id::TEXT,notification.network_id::TEXT,notification.site_id::TEXT,notification.channel_id::TEXT,notification.request_hash,notification.title,notification.body,notification.recipient_address,notification.recipient_user_id,notification.visibility,meta.value_text FROM notifications notification JOIN notification_meta meta ON meta.notification_id=notification.id WHERE notification.network_id=$1 AND meta.meta_key='delivery_payload' ORDER BY notification.id", [network]));
    assert.deepEqual(stored.rows.map((row) => row.recipient_address), ['all@example.test', 'any@example.test']);
    const vault = new DeliveryPayloadVault(environment);
    for (const row of stored.rows) {
      assert.equal(row.title, 'Sensitive notification');
      assert.equal(row.body, 'Sensitive notification content was redacted.');
      assert.equal(row.recipient_user_id, null);
      assert.equal(row.visibility, 'delivery_only');
      assert.equal(row.value_text.includes('private acceptance answer'), false);
      const binding = { id: row.id, networkId: row.network_id, siteId: row.site_id, channelId: row.channel_id, requestHash: row.request_hash };
      const payload = vault.open(binding, row.value_text);
      assert.equal(payload.message.subject, 'Private private acceptance answer');
      assert.equal(payload.message.body, 'Answer private acceptance answer');
      assert.throws(() => vault.open({ ...binding, networkId: String(BigInt(network) + 1n) }, row.value_text));
      assert.throws(() => vault.open({ ...binding, siteId: String(BigInt(site) + 1n) }, row.value_text));
    }
    await transact(context, async (transaction) => {
      assert.equal((await transaction.query('SELECT id FROM notifications WHERE network_id=$1', [network])).rowCount, 0);
      assert.equal((await transaction.query("SELECT notification_id FROM notification_meta WHERE network_id=$1 AND meta_key='delivery_payload'", [network])).rowCount, 0);
    });
    await transact({ ...deliveryContext, networkId: String(BigInt(network) + 1n) }, async (transaction) => {
      assert.equal((await transaction.query('SELECT id FROM notifications WHERE network_id=$1', [network])).rowCount, 0);
    });

    // Reproduce old plaintext metadata only in the disposable database;
    // run the actual migration, preserving the envelope and replay hash.
    const migration = (await readFile(new URL('../../../db/migrations/00086_sensitive_notification_subject.sql', import.meta.url), 'utf8')).split('-- +migrate Down')[0]!;
    await fixture.ownerFixture(async ownerClient => {
      await ownerClient.query('ALTER TABLE notifications DROP CONSTRAINT notifications_sensitive_subject_check');
      await authority(ownerClient, { ...deliveryContext, platformAdmin: true });
      await ownerClient.query('UPDATE notifications SET title=$1 WHERE id=$2', ['Private private acceptance answer', stored.rows[0]!.id]);
      await authority(ownerClient, deliveryContext);
      await ownerClient.query(migration);
      assert.equal((await ownerClient.query("SELECT current_setting('app.is_platform_admin') AS setting")).rows[0].setting, 'false');
    });
    await transact(deliveryContext, async (transaction) => {
      const migrated = (await transaction.query('SELECT title,request_hash FROM notifications WHERE id=$1', [stored.rows[0]!.id])).rows[0];
      assert.equal(migrated.title, 'Sensitive notification');
      assert.equal(migrated.request_hash, stored.rows[0]!.request_hash);
      assert.equal((await transaction.query("SELECT value_text FROM notification_meta WHERE notification_id=$1 AND meta_key='delivery_payload'", [stored.rows[0]!.id])).rows[0].value_text, stored.rows[0]!.value_text);
    });
    await assert.rejects(transact(deliveryContext, (transaction) => transaction.query("UPDATE notifications SET title='leak' WHERE id=$1", [stored.rows[0]!.id])), (error: unknown) => (error as { code?: string }).code === '23514');

    const failureCase = async (candidate: PostgreSQLFormsRepository, revision: string, values: NormalizedFormAnswer[], check: (error: unknown) => boolean) => {
      const submission = randomUUID();
      const hash = createHash('sha256').update(submission).digest();
      const saved = await repo.saveDraft(tenant, request, form, hash, revision, '', new Date(Date.now() + 86_400_000), async () => values, async () => undefined);
      const before = await count();
      await assert.rejects(submit(candidate, submission, revision, values, hash, saved.version), check);
      assert.deepEqual(await count(), before, 'response and earlier recipient reservations roll back together');
      assert.equal((await repo.getDraft(tenant, request, form, hash, async () => undefined, async () => undefined)).version, saved.version);
      return { submission, hash, version: saved.version };
    };
    for (const [index, capacities] of [{ NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: '3', NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY: '20' }, { NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: '3', NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY: '3' }].entries()) {
      await client.query('SAVEPOINT capacity_case');
      if (index === 1) await transact(deliveryContext, (transaction) => transaction.query("UPDATE notifications SET delivery_status='failed',failed_at=NOW(),last_attempt_at=NOW(),attempt_count=1,next_attempt_at=NULL WHERE id=$1", [stored.rows[0]!.id]));
      const constrained = new NotificationDeliveryService(deliveryRepository({ ...environment, ...capacities }), drivers, environment);
      const failed = await failureCase(repository(constrained), definition.revision, answers, (error) => error instanceof NotificationSendFailedError && error.retryable);
      assert.equal((await submit(repo, failed.submission, definition.revision, answers, failed.hash, failed.version)).replayed, false);
      assert.deepEqual(await count(failed.submission), { answers: 1, receipts: 1, notices: 4, payloads: 4 });
      await client.query('ROLLBACK TO SAVEPOINT capacity_case');
      await client.query('RELEASE SAVEPOINT capacity_case');
    }
    const dependency = await failureCase(repository(delivery, true), definition.revision, answers, (error) => (error as { code?: string }).code === '22012');
    assert.equal((await submit(repo, dependency.submission, definition.revision, answers, dependency.hash, dependency.version)).replayed, false);
    assert.deepEqual(await count(dependency.submission), { answers: 1, receipts: 1, notices: 4, payloads: 4 });
    await assert.rejects(repo.getDraft(tenant, request, form, dependency.hash, async () => undefined, async () => undefined));
    // Receipt-only responses still reserve real encrypted outbox work and retain
    // empty drafts when capacity or storage dependencies fail.
    await client.query('SAVEPOINT zero_answer_delivery');
    const zeroDefinition = await configure([{ ...notice, condition: undefined }]);
    const zeroBefore = await count();
    const zeroConstrained = new NotificationDeliveryService(deliveryRepository({ ...environment, NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: '1' }), drivers, environment);
    const zeroCapacity = await failureCase(repository(zeroConstrained), zeroDefinition.revision, [], (error) => error instanceof NotificationSendFailedError && error.retryable);
    const zeroDependency = await failureCase(repository(delivery, true), zeroDefinition.revision, [], (error) => (error as {code?:string}).code === '22012');
    assert.equal((await submit(repo, zeroCapacity.submission, zeroDefinition.revision, [], zeroCapacity.hash, zeroCapacity.version)).replayed, false);
    assert.equal((await submit(repo, zeroCapacity.submission, zeroDefinition.revision, [])).replayed, true);
    assert.deepEqual(await count(zeroCapacity.submission), {answers:0,receipts:1,notices:zeroBefore.notices!+1,payloads:zeroBefore.payloads!+1});
    assert.equal((await repo.getDraft(tenant,request,form,zeroDependency.hash,async()=>undefined,async()=>undefined)).version,zeroDependency.version);
    await client.query('ROLLBACK TO SAVEPOINT zero_answer_delivery');
    await client.query('RELEASE SAVEPOINT zero_answer_delivery');
    const expansionDefinition = await configure([{ ...notice, subject: 'First bounded subject' }, { ...notice, key: 'oversized', to: ['oversized@example.test'] }]);
    await failureCase(repo, expansionDefinition.revision, [answer('x'.repeat(241))], (error) => error instanceof Error && /too large/u.test(error.message));

    // One in-memory provider attempt at a time keeps the shared fixture client
    // sequential. Core alone schedules retry; Forms replay creates no new work.
    rejectNext = true;
    assert.deepEqual(await delivery.processOutboxBatch(1), { processed: 1, sent: 0, terminalFailures: 0, retryableFailures: 1 });
    const retriedId = stored.rows[0]!.id;
    await transact(deliveryContext, async (transaction) => {
      const pending = (await transaction.query('SELECT delivery_status,attempt_count,delivery_lease_token FROM notifications WHERE id=$1', [retriedId])).rows[0];
      assert.equal(pending.delivery_status, 'pending'); assert.equal(pending.attempt_count, 1); assert.equal(pending.delivery_lease_token, null);
      // Make only this retry due; do not wait for real backoff or claim peers.
      await transaction.query("UPDATE notifications SET next_attempt_at=NOW()+INTERVAL '1 hour' WHERE network_id=$1 AND id<>$2", [network, retriedId]);
      await transaction.query("UPDATE notifications SET next_attempt_at=NOW()-INTERVAL '1 second' WHERE id=$1", [retriedId]);
    });
    assert.deepEqual(await delivery.processOutboxBatch(1), { processed: 1, sent: 1, terminalFailures: 0, retryableFailures: 0 });
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0]!.idempotencyKey, attempts[1]!.idempotencyKey);
    assert.equal(attempts[1]!.subject, 'Private private acceptance answer');
    assert.equal(attempts[1]!.body, 'Answer private acceptance answer');
    await transact(deliveryContext, async (transaction) => {
      const sent = (await transaction.query('SELECT delivery_status,attempt_count FROM notifications WHERE id=$1', [retriedId])).rows[0];
      assert.equal(sent.delivery_status, 'sent'); assert.equal(sent.attempt_count, 2);
      assert.equal((await transaction.query("SELECT notification_id FROM notification_meta WHERE notification_id=$1 AND meta_key='delivery_payload'", [retriedId])).rowCount, 0);
    });
    await transact({ ...context, siteAdmin: true, notificationDelivery: true }, async (transaction) => {
      assert.equal(await redactSubmission(transaction, tenant, form, key, user, 'manual'), 'redacted');
      const revoked = await transaction.query(`SELECT delivery.delivery_status FROM notification_source AS source
        JOIN notifications AS delivery ON delivery.id=source.notification_id WHERE source.network_id=$1 AND source.site_id=$2 AND source.event_id=$3 ORDER BY delivery.id`, [network, site, key]);
      assert.deepEqual(revoked.rows.map((row) => row.delivery_status), ['sent', 'failed']);
      assert.equal((await transaction.query(`SELECT meta.id FROM notification_meta AS meta JOIN notification_source AS source ON source.notification_id=meta.notification_id
        WHERE source.network_id=$1 AND source.event_id=$2 AND meta.meta_key='delivery_payload'`, [network, key])).rowCount, 0);
    });
    const disableDefinition = await configure([{ ...notice, condition: undefined }]);
    const disabledSubmission = randomUUID();
    await submit(repo, disabledSubmission, disableDefinition.revision);
    await transact({ ...context, platformAdmin: true, notificationDelivery: true }, async (transaction) => {
      await transaction.query("UPDATE plugins SET status='disabled' WHERE network_id=$1 AND site_id=$2 AND plugin_key='forms'", [network, site]);
      await transaction.query("UPDATE plugins SET status='enabled' WHERE network_id=$1 AND site_id=$2 AND plugin_key='forms'", [network, site]);
      const retired = await transaction.query(`SELECT delivery.delivery_status FROM notifications AS delivery JOIN notification_source AS source ON source.notification_id=delivery.id
        WHERE source.network_id=$1 AND source.site_id=$2 AND source.event_id=$3`, [network, site, disabledSubmission]);
      assert.deepEqual(retired.rows.map((row) => row.delivery_status), ['failed']);
    });
    assert.equal((await submit(repo, disabledSubmission, disableDefinition.revision)).replayed, true);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await fixture.close();
  }
});

async function authority(client: Client, context: TransactionContext) {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true),set_config('app.user_id',$4,true),set_config('app.notification_delivery',$5,true),set_config('app.notification_worker','false',true),set_config('app.task_worker',$6,true),set_config('app.is_network_admin',$7,true),set_config('app.is_site_admin',$8,true)", [String(context.platformAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.notificationDelivery ?? false), String(context.taskWorker ?? false), String(context.networkAdmin ?? false), String(context.siteAdmin ?? false)]);
}
