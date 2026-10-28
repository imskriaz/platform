import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Client, PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { NotificationsProviderDriver } from '@platform/notifications';
import { FormAttachmentStore, createFormsDeliveryResolver } from '@platform/forms/server/attachments';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { queueFormNotifications } from '@platform/forms/server/submission-notifications';
import type { FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import type { TransactionContext } from '../../database/pool.ts';
import { FileAssetObjectStore } from '../../core/admin-assets-network/assets.ts';
import { InvalidEncryptedNotificationError, NotificationEncryptionKeyUnavailableError } from '../../core/channels/errors.ts';
import { DeliveryPayloadVault } from '../../core/channels/payload-vault.ts';
import { NotificationChannelDriverRegistry } from '../../core/channels/registry.ts';
import { NotificationDeliveryRepository } from '../../core/channels/repository.ts';
import { NotificationDeliveryService } from '../../core/channels/service.ts';
import { HostPluginCredentialVault } from '../../core/extensions/plugin-credential-vault.ts';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

test('consistent native database, private-object and key restore preserves replay and delivers through PostgreSQL to a real TCP sink', {
  skip: process.env.PLATFORM_FORMS_RECOVERY_TEST === '1' && process.env.DATABASE_URL && process.env.POSTGRES_BIN ? false : 'PLATFORM_FORMS_RECOVERY_TEST=1, DATABASE_URL and POSTGRES_BIN are required for native restore acceptance.',
  timeout: 180_000,
}, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'platform-forms-restore-'));
  const fixtures: Awaited<ReturnType<typeof openPostgreSQLTestDatabase>>[] = [];
  const failures: unknown[] = [];
  let stage = 'fixture creation';
  let sink: Awaited<ReturnType<typeof localSink>> | undefined;
  try {
    sink = await localSink();
    const source = await openPostgreSQLTestDatabase(); fixtures.push(source);
    const target = await openPostgreSQLTestDatabase(); fixtures.push(target);
    const sourceName = new URL(source.runtimeConnectionString).pathname;
    const targetName = new URL(target.runtimeConnectionString).pathname;
    assert.match(sourceName, /^\/platform_acceptance_[a-f0-9]{32}$/u);
    assert.match(targetName, /^\/platform_acceptance_[a-f0-9]{32}$/u);
    assert.notEqual(sourceName, targetName);
    const environment: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ restore: randomBytes(32).toString('base64url') }),
      NOTIFICATION_PAYLOAD_CURRENT_KEY: 'restore', NOTIFICATION_REQUEST_HASH_KEY: randomBytes(32).toString('base64url'),
      NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ restore: randomBytes(32).toString('base64url') }), NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'restore',
    };
    const objects = new FileAssetObjectStore(path.join(directory, 'source'));
    const transaction = transactions(source.runtime);
    stage = 'restricted fixture setup';
    const setup = await transaction({ platformAdmin: true }, async client => {
      const suffix = randomUUID();
      const network = (await client.query<{ id: string }>("INSERT INTO networks(name) VALUES('Forms restore') RETURNING id::TEXT")).rows[0]!.id;
      const site = (await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Forms restore',$2,true,'public') RETURNING id::TEXT", [network, `https://restore-${suffix}.example.test`])).rows[0]!.id;
      const user = (await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Restore member') RETURNING id::TEXT", [`restore-${suffix}@example.test`])).rows[0]!.id;
      await authority(client, { platformAdmin: true, networkId: network, siteId: site, userId: user });
      await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW())", [network, user]);
      await client.query("INSERT INTO plugins(network_id,site_id,plugin_key,status) VALUES($1,$2,'forms','enabled')", [network, site]);
      await client.query("INSERT INTO plugins(network_id,plugin_key,status) VALUES($1,'notifications','enabled')", [network]);
      await client.query("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) SELECT $1,channel_key,channel_type,driver_key,'Restore shadow','disabled',priority FROM channels WHERE network_id IS NULL AND site_id IS NULL AND channel_type='mail' AND channel_key<>'core.forms-restore'", [network]);
      const channel = (await client.query<{ id: string }>("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) VALUES($1,'core.forms-restore','mail','notifications.http','Restore provider','enabled',0) RETURNING id::TEXT", [network])).rows[0]!.id;
      const credential = await new HostPluginCredentialVault('notifications', environment).seal({ resourceId: channel, networkId: network, resourceType: 'notification_channel', key: 'token' }, sink!.token);
      await client.query("INSERT INTO channel_meta(channel_id,meta_key,value_kind,value_text) VALUES($1::BIGINT,'endpoint_url','text',$2),($1::BIGINT,'credential_ciphertext','text',$3)", [channel, sink!.endpoint, credential]);
      const stored = await new SiteFieldSchemaRepository('form').create(client, { networkId: network, siteId: site }, 'forms-restore', [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'document', label: 'Document', field_type: 'file' })] })]);
      const form = (await client.query<{ id: string }>("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Forms restore','published') RETURNING id::TEXT", [network, site, stored.rootGroupId, user])).rows[0]!.id;
      const notifications = [{ key: 'restore', enabled: true, to: ['restore@example.test'], subject: 'Restore accepted', body: 'Private delivery', attachments: ['document'] }];
      await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_text) VALUES($1,$2,$3,'notifications_config','text',$4)", [network, site, form, JSON.stringify(notifications)]);
      return { network, site, user, form, field: stored.schema.groups[0]!.fields[0]!.id! };
    });
    const { network, site, user, form, field } = setup;
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const context = { networkId: network, siteId: site, userId: user };
    const request: FormsRequestContext = { transactionContext: context, actor: { userId: user, networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false } };
    const drivers = providerRegistry(environment);
    const delivery = new NotificationDeliveryService(new NotificationDeliveryRepository((networkId, operation) => transaction({ ...context, networkId, notificationDelivery: true }, operation), environment), drivers, environment);
    const schemas = new SiteFieldSchemaRepository('form');
    const attachments = new FormAttachmentStore(schemas, transaction, objects);
    const repo = new PostgreSQLFormsRepository(schemas, transaction, (client, scope, definition, receipt, displayed, _sender, answers) => queueFormNotifications(client, scope, definition, receipt, displayed, delivery, answers), attachments);
    const definition = await repo.getPublished(tenant, request, form);
    stage = 'private upload and atomic submission';
    const attachment = createFormCreationCommandKey();
    const bytes = Buffer.from('Consistent private snapshot: বাংলা\n');
    const permit = async () => ({ roles: ['member'] });
    await attachments.upload(tenant, request, form, attachment, { revision: definition.revision, field_key: 'document', occurrence_path: [], file_name: 'নথি.txt', declared_type: 'text/plain', content: bytes }, permit);
    const answer: NormalizedFormAnswer = { fieldId: field, fieldKey: 'document', occurrencePath: [], valueKind: 'json', valueJson: [attachment], valueText: null, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null };
    const submission = randomUUID();
    const fingerprint = randomBytes(32).toString('hex');
    const accepted = await repo.submit(tenant, request, form, submission, definition.revision, fingerprint, async () => {}, async () => [answer]);
    assert.equal(accepted.replayed, false);
    const before = await snapshot(source.runtime, network, site, form, user);
    stage = 'source snapshot assertions';
    assert.equal(sink.requests.length, 0);
    assert.equal(before.notifications.length, 1); assert.equal(before.receipts.length, 1); assert.equal(before.attachments[0]!.state, 'claimed');
    assert.equal(before.answers.length, 1); assert.deepEqual(before.answers[0]!.value_json, [attachment]); assert.equal(before.lifecycle[0]!.state, 'active');

    // No writer or worker touches this owned fixture while its DB, objects and keys are captured.
    const backup = path.join(directory, 'snapshot'); await mkdir(backup);
    stage = 'native database dump';
    await nativePostgres('pg_dump', source.runtimeConnectionString, ['--format=custom', '--file', path.join(backup, 'database.dump')]);
    await cp(path.join(directory, 'source'), path.join(backup, 'private'), { recursive: true });
    await writeFile(path.join(backup, 'keys.json'), JSON.stringify(environment), { mode: 0o600, flag: 'wx' });
    stage = 'native database restore';
    await nativePostgres('pg_restore', target.runtimeConnectionString, ['--clean', '--if-exists', '--no-owner', '--exit-on-error', '--single-transaction', path.join(backup, 'database.dump')]);
    await cp(path.join(backup, 'private'), path.join(directory, 'restored'), { recursive: true });
    const restoredEnvironment = JSON.parse(await readFile(path.join(backup, 'keys.json'), 'utf8')) as NodeJS.ProcessEnv;
    stage = 'restored snapshot equality';
    assert.deepEqual(await snapshot(target.runtime, network, site, form, user), before);
    const restoredTransaction = transactions(target.runtime);
    const restoredObjects = new FileAssetObjectStore(path.join(directory, 'restored'));
    const restoredAttachments = new FormAttachmentStore(schemas, restoredTransaction, restoredObjects);
    let replayReservations = 0;
    const restoredRepo = new PostgreSQLFormsRepository(schemas, restoredTransaction, async () => { replayReservations++; }, restoredAttachments);
    stage = 'restored receipt and accepted replay';
    const receipt = await restoredRepo.getReceipt(tenant, request, form, submission, async () => {});
    assert.equal(receipt.submission_key, accepted.submission_key); assert.deepEqual(receipt.confirmation, accepted.confirmation);
    assert.equal((await restoredAttachments.get(tenant, request, form, attachment, permit)).state, 'claimed');
    const replayed = await restoredRepo.submit(tenant, request, form, submission, definition.revision, fingerprint, async () => {}, async () => { throw new Error('Accepted replay must not validate or claim again.'); });
    assert.equal(replayed.replayed, true); assert.equal(replayReservations, 0);
    assert.deepEqual(await snapshot(target.runtime, network, site, form, user), before);
    const row = before.notifications[0]!;
    stage = 'restored vault and missing-key fences';
    const binding = { id: row.id, networkId: network, siteId: site, channelId: row.channel_id, requestHash: row.request_hash };
    const payload = new DeliveryPayloadVault(restoredEnvironment).open(binding, row.encrypted_payload);
    assert.deepEqual(payload.attachments, [{ id: attachment }]); assert.ok(payload.source);
    assert.equal(typeof payload.channel.metadata.credential_ciphertext, 'string');
    const credentialBinding = { resourceId: payload.channel.id, networkId: network, resourceType: 'notification_channel', key: 'token' };
    const ciphertext = String(payload.channel.metadata.credential_ciphertext);
    assert.ok(await new HostPluginCredentialVault('notifications', restoredEnvironment).open(credentialBinding, ciphertext) === sink.token);
    await assert.rejects(new HostPluginCredentialVault('notifications', {}).open(credentialBinding, ciphertext), /credential operation failed/u);
    await assert.rejects(new HostPluginCredentialVault('notifications', { ...restoredEnvironment, NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ restore: randomBytes(32).toString('base64url') }) }).open(credentialBinding, ciphertext), /credential operation failed/u);
    assert.throws(() => new DeliveryPayloadVault({}).open(binding, row.encrypted_payload), NotificationEncryptionKeyUnavailableError);
    assert.throws(() => new DeliveryPayloadVault({ ...restoredEnvironment, NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ restore: randomBytes(32).toString('base64url') }) }).open(binding, row.encrypted_payload), InvalidEncryptedNotificationError);
    const resolver = createFormsDeliveryResolver(restoredEnvironment, restoredTransaction, restoredObjects);
    stage = 'restored private file resolution';
    const scope = { networkId: network, siteId: site, signal: new AbortController().signal };
    await resolver.assertActive(payload.source, scope);
    const opened = await resolver.resolveAttachments(payload.source, payload.attachments!, scope);
    try { assert.equal(opened[0]!.name, 'নথি.txt'); assert.deepEqual(opened[0]!.content, bytes); }
    finally { for (const item of opened) item.content.fill(0); }
    await assert.rejects(createFormsDeliveryResolver(restoredEnvironment, restoredTransaction, new FileAssetObjectStore(path.join(directory, 'missing'))).resolveAttachments(payload.source, payload.attachments!, scope), /storage is unavailable/u);
    assert.deepEqual(await snapshot(target.runtime, network, site, form, user), before, 'Failed recovery attempts cannot mutate the accepted snapshot or outbox.');
    const deliveryContext = { ...context, notificationDelivery: true, taskWorker: true };
    const restoredOutbox = new NotificationDeliveryRepository((networkId, operation) => restoredTransaction({ ...deliveryContext, networkId }, operation), restoredEnvironment, operation => restoredTransaction(deliveryContext, operation));
    const restoredDelivery = new NotificationDeliveryService(restoredOutbox, providerRegistry(restoredEnvironment), restoredEnvironment);
    restoredDelivery.registerSourceResolver('forms', resolver);
    stage = 'restored durable outbox delivery';
    assert.deepEqual(await restoredDelivery.processOutboxBatch(1), { processed: 1, sent: 1, terminalFailures: 0, retryableFailures: 0 });
    assert.equal(sink.requests.length, 1); assert.equal(sink.accepted.size, 1); assert.deepEqual(sink.errors, []);
    assert.deepEqual(sink.requests[0]!.payload, { type: 'mail', to: 'restore@example.test', subject: 'Restore accepted', body: 'Private delivery', attachments: [{ name: 'নথি.txt', content_type: 'text/plain', content_base64: bytes.toString('base64') }] });
    const terminal = await restoredTransaction(deliveryContext, async db => (await db.query('SELECT delivery_status,provider_message_id,attempt_count,delivery_lease_token,delivery_lease_expires_at FROM notifications WHERE id=$1::BIGINT', [row.id])).rows);
    stage = 'durable sent receipt and replay assertions';
    assert.deepEqual(terminal, [{ delivery_status: 'sent', provider_message_id: 'restored-delivery-1', attempt_count: 1, delivery_lease_token: null, delivery_lease_expires_at: null }]);
    const delivered = await snapshot(target.runtime, network, site, form, user);
    assert.deepEqual(delivered, { ...before, notifications: [] }, 'Acknowledgement releases only encrypted delivery payloads.');
    assert.equal((await restoredRepo.submit(tenant, request, form, submission, definition.revision, fingerprint, async () => {}, async () => { throw new Error('Delivered replay must not validate again.'); })).replayed, true);
    assert.deepEqual(await restoredDelivery.processOutboxBatch(1), { processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 });
    assert.equal(replayReservations, 0); assert.equal(sink.requests.length, 1); assert.equal(sink.accepted.size, 1);
    assert.deepEqual(await snapshot(target.runtime, network, site, form, user), delivered);
  } catch (error) { failures.push(error); }
  finally {
    try { await sink?.close(); } catch (error) { failures.push(error); }
    for (const fixture of fixtures.reverse()) try { await fixture.close(); } catch (error) { failures.push(error); }
    try {
      const target = await realpath(directory); const temporary = await realpath(os.tmpdir());
      assert.equal(path.dirname(target), temporary); assert.ok(path.basename(target).startsWith('platform-forms-restore-'));
      await rm(target, { recursive: true, force: true });
    } catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, `Forms consistent restore acceptance failed at ${stage}: ${safeFailure(failures[0])}`, { cause: failures[0] });
});

function providerRegistry(environment: NodeJS.ProcessEnv): NotificationChannelDriverRegistry {
  const registry = new NotificationChannelDriverRegistry();
  // Only this acceptance fixture injects native loopback HTTP; production uses the host's pinned transport.
  registry.register(new NotificationsProviderDriver(new HostPluginCredentialVault('notifications', environment), environment, (input, init) => fetch(input, init)));
  registry.freeze(); return registry;
}

async function localSink() {
  const token = randomBytes(24).toString('base64url');
  const requests: Array<{ key: string; payload: unknown }> = []; const accepted = new Map<string, string>(); const errors: unknown[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      assert.ok(requests.length < 2); assert.equal(request.method, 'POST'); assert.equal(request.url, '/deliver'); assert.equal(request.headers.authorization, `Bearer ${token}`);
      const parts: Buffer[] = []; let length = 0;
      for await (const part of request) { length += part.length; assert.ok(length <= 64 * 1024); parts.push(Buffer.from(part)); }
      const body = Buffer.concat(parts).toString('utf8'); const key = String(request.headers['idempotency-key']); assert.match(key, /^[a-f0-9]{64}$/u);
      assert.doesNotMatch(body, /object_key|credential_ciphertext|private-object/u);
      requests.push({ key, payload: JSON.parse(body) as unknown });
      const previous = accepted.get(key); if (previous !== undefined) assert.equal(previous, body); else accepted.set(key, body);
      response.writeHead(202, { 'x-message-id': 'restored-delivery-1' }); response.end();
    })().catch(error => { errors.push(error); response.writeHead(500); response.end(); });
  });
  server.requestTimeout = 5000; server.headersTimeout = 5000; server.keepAliveTimeout = 500;
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { token, requests, accepted, errors, endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/deliver`,
    async close() { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); },
  };
}

function transactions(client: Client): FormsTransactionRunner {
  let depth = 0; let serial = 0;
  return async (context, operation) => {
    const point = depth++ === 0 ? undefined : `restore_${++serial}`;
    try {
      await client.query(point ? `SAVEPOINT ${point}` : 'BEGIN');
      context.signal?.throwIfAborted(); await client.query('SET LOCAL ROLE app_runtime'); await authority(client as unknown as PoolClient, context);
      const result = await operation(client as unknown as PoolClient); context.signal?.throwIfAborted();
      await client.query(point ? `RELEASE SAVEPOINT ${point}` : 'COMMIT'); return result;
    } catch (error) { await client.query(point ? `ROLLBACK TO SAVEPOINT ${point}` : 'ROLLBACK'); throw error; }
    finally { depth--; }
  };
}

async function authority(client: PoolClient, context: TransactionContext): Promise<void> {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true),set_config('app.notification_delivery',$7,true),set_config('app.notification_worker','false',true),set_config('app.task_worker',$8,true)", [String(context.platformAdmin ?? false), String(context.networkAdmin ?? false), String(context.siteAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.notificationDelivery ?? false), String(context.taskWorker ?? false)]);
}

async function snapshot(client: Client, network: string, site: string, form: string, user: string) {
  return transactions(client)({ networkId: network, siteId: site, userId: user, notificationDelivery: true, taskWorker: true }, async db => ({
    receipts: (await db.query('SELECT submission_key::TEXT,owner_user_id::TEXT,request_fingerprint,confirmation FROM form_submission_receipt WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT ORDER BY submission_key', [network, site, form])).rows,
    answers: (await db.query<{ value_json: unknown }>('SELECT submission_key::TEXT,field_id::TEXT,occurrence_path,value_kind,value_json FROM form_data WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT ORDER BY submission_key,field_id,occurrence_path', [network, site, form])).rows,
    lifecycle: (await db.query<{ state: string }>('SELECT submission_key::TEXT,state,submitted_at FROM form_submission_lifecycle WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT ORDER BY submission_key', [network, site, form])).rows,
    attachments: (await db.query<{ id: string; state: string }>('SELECT id::TEXT,state,submission_key::TEXT,object_key,checksum_sha256 FROM form_attachment WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT ORDER BY id', [network, site, form])).rows,
    notifications: (await db.query<{ id: string; channel_id: string; request_hash: string; encrypted_payload: string }>("SELECT notice.id::TEXT,notice.channel_id::TEXT,notice.request_hash,notice.delivery_status,meta.value_text AS encrypted_payload FROM notifications AS notice JOIN notification_meta AS meta ON meta.notification_id=notice.id AND meta.meta_key='delivery_payload' JOIN notification_source AS source ON source.notification_id=notice.id WHERE source.network_id=$1::BIGINT AND source.site_id=$2::BIGINT AND source.resource_id=$3::TEXT ORDER BY notice.id", [network, site, form])).rows,
  }));
}

async function nativePostgres(command: 'pg_dump' | 'pg_restore', runtimeConnection: string, args: string[]): Promise<void> {
  const runtime = new URL(runtimeConnection); const owner = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  assert.match(runtime.pathname, /^\/platform_acceptance_[a-f0-9]{32}$/u);
  assert.equal(owner.hostname, runtime.hostname); assert.equal(owner.port, runtime.port);
  const environment = { ...process.env, PGHOST: runtime.hostname, PGPORT: runtime.port, PGDATABASE: runtime.pathname.slice(1), PGUSER: decodeURIComponent(owner.username), PGPASSWORD: decodeURIComponent(owner.password), PGSSLMODE: owner.searchParams.get('sslmode') ?? 'prefer', PGCONNECT_TIMEOUT: '5' };
  const executable = path.join(process.env.POSTGRES_BIN!, command + (process.platform === 'win32' ? '.exe' : ''));
  let diagnostic = '';
  const code = await new Promise<number>((resolve, reject) => {
    const child = spawn(executable, command === 'pg_restore' ? ['--dbname', runtime.pathname.slice(1), ...args] : args, { env: environment, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    child.stderr.on('data', (chunk: Buffer) => { if (diagnostic.length < 4096) diagnostic += chunk.toString('utf8').slice(0, 4096 - diagnostic.length); });
    let expired = false;
    const timer = setTimeout(() => { expired = true; child.kill(); }, 60_000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); if (expired) reject(new Error(`${command} exceeded its 60 second deadline`)); else resolve(code ?? 1); });
  });
  assert.equal(code, 0, `${command} failed for the owned restore fixture: ${safeFailure(new Error(diagnostic))}`);
}

function safeFailure(error: unknown): string {
  const cause = error as { name?: string; code?: string; message?: string };
  return `${cause.name ?? 'Error'}${cause.code ? ` ${cause.code}` : ''}: ${(cause.message ?? 'Unknown failure').split(/\r?\n/u)[0]}`
    .replace(/[A-Za-z0-9_+/.=-]{24,}/gu, '[redacted]')
    .replace(/Bearer\s+\S+/giu, 'Bearer [redacted]').slice(0, 240);
}
