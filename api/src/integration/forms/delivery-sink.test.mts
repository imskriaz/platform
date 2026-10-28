import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { NotificationsProviderDriver } from '@platform/notifications';
import { notificationAttachmentLimits, type ConfiguredChannel } from '@platform/notification-contracts';
import { queueFormNotifications } from '@platform/forms/server/submission-notifications';
import { createFormsDeliveryResolver } from '@platform/forms/server/attachments';
import type { FormDefinition, FormSubmissionReceipt, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';
import { DeliveryPayloadVault } from '../../core/channels/payload-vault.ts';
import { NotificationChannelDriverRegistry } from '../../core/channels/registry.ts';
import { NotificationDeliveryService } from '../../core/channels/service.ts';
import type { DeliveryClaim, DeliveryPayload, NotificationDeliveryRepositoryContract } from '../../core/channels/types.ts';
import type { AssetMutationObjectStore } from '../../core/admin-assets-network/types.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

const tenant = { network_id: '3', site_id: '31' } as TenantContext;
const secret = 'acceptance-only-provider-signing-token';
const fileId = '019bd000-0000-4000-8000-000000000001';
const objectKey = 'private-object-key-never-on-wire';
const fileName = 'নথি.txt';
const originalBytes = Buffer.from('Private attachment: বাংলা\n');
const environment = {
  NODE_ENV: 'test', NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ sink: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_PAYLOAD_CURRENT_KEY: 'sink', NOTIFICATION_REQUEST_HASH_KEY: 'h'.repeat(32),
};
type SinkMode = 'accept' | 'unavailable' | 'missing-ack' | 'disconnect' | 'hang';
type Received = { path: string; key: string; signature?: string; timestamp?: string; body: string; payload: Record<string, unknown> };

async function sinkFixture() {
  let mode: SinkMode = 'accept';
  const received: Received[] = []; const accepted = new Map<string, string>(); const receiverErrors: unknown[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      const chunks: Buffer[] = []; let length = 0;
      for await (const chunk of request) {
        length += chunk.length; if (length > 64 * 1024) throw new Error('Acceptance receiver request budget exceeded.'); chunks.push(Buffer.from(chunk));
      }
      assert.equal(request.method, 'POST'); assert.equal(request.url, '/deliver'); assert.equal(request.headers.authorization, `Bearer ${secret}`);
      const body = Buffer.concat(chunks).toString('utf8'); const payload = JSON.parse(body) as Record<string, unknown>;
      const key = String(request.headers['idempotency-key']); assert.match(key, /^[a-f0-9]{64}$/u);
      const signature = request.headers['x-platform-signature'] as string | undefined;
      const timestamp = request.headers['x-platform-timestamp'] as string | undefined;
      if (payload.type === 'crm.webhook') {
        assert.match(timestamp ?? '', /^\d{10}$/u); assert.equal(request.headers['x-platform-delivery-id'], key);
        assert.equal(signature, `v1=${createHmac('sha256', secret).update(`${timestamp}.${key}.${body}`).digest('hex')}`);
      }
      received.push({ path: request.url!, key, body, payload, ...(signature ? { signature } : {}), ...(timestamp ? { timestamp } : {}) });
      if (mode === 'disconnect') { request.socket.destroy(); return; }
      if (mode === 'hang') return;
      if (mode === 'unavailable') { response.writeHead(503); response.end(); return; }
      const receipt = accepted.get(key) ?? `local-receipt-${accepted.size + 1}`; accepted.set(key, receipt);
      response.writeHead(202, mode === 'missing-ack' ? {} : { 'x-message-id': receipt }); response.end();
    })().catch(error => { receiverErrors.push(error); response.writeHead(500); response.end(); });
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/deliver`;
  const vault = new DeliveryPayloadVault(environment);
  const rows: Array<{ claim: DeliveryClaim; status: 'pending' | 'sending' | 'sent' | 'failed'; providerId?: string }> = [];
  const retryDates: Date[] = []; const opened: Buffer[] = [];
  let active = true; let revokeAfterOpen = false; let oversized = false; let corrupt = false; let currentEvent = '';
  const channel = (type: ConfiguredChannel['type']): ConfiguredChannel => ({ id: type === 'mail' ? '9' : '10', networkId: '3', effectiveNetworkId: '3',
    channelKey: type === 'mail' ? 'forms.mail' : 'forms.webhook', type, driverKey: 'notifications.http',
    metadata: { endpoint_url: endpoint, credential_ciphertext: 'fixture-sealed-credential', timeout_ms: 500 },
  });
  // Persistence/RLS acceptance lives in notification-postgresql.test.mts. This
  // bounded repository observes the same encrypted claims crossing real TCP.
  const repository: NotificationDeliveryRepositoryContract = {
    resolveChannel: async (_network, type) => channel(type),
    reserve: async () => { throw new Error('Forms must reserve on its submission transaction.'); },
    reserveInTransaction: async (client, scope, message, immediate) => {
      assert.equal(client, database); assert.equal(scope, tenant); assert.equal(immediate, false);
      assert.equal(message.sensitive, true); assert.equal(message.visibility, 'delivery_only'); assert.ok(message.source);
      const previous = rows.find(row => row.claim.idempotencyKey === message.idempotencyKey);
      if (previous) return { id: previous.claim.id, requestHash: message.requestHash, status: previous.status, claimed: false, created: false };
      const configured = channel(message.type);
      const binding = { id: String(rows.length + 1), networkId: '3', siteId: '31', channelId: configured.id, requestHash: message.requestHash };
      const payload: DeliveryPayload = { channel: configured, message: { type: message.type, to: message.recipient, body: message.deliveryBody,
        ...(message.type === 'mail' ? { subject: message.deliverySubject } : {}) }, source: message.source, ...(message.attachments ? { attachments: message.attachments } : {}) };
      const claim: DeliveryClaim = { ...binding, idempotencyKey: message.idempotencyKey, attemptCount: 0, leaseToken: randomUUID(), leaseExpiresAt: new Date(Date.now() + 120_000), encryptedPayload: vault.seal(binding, payload) };
      assert.doesNotMatch(claim.encryptedPayload, /Private attachment|নথি|private-object-key|acceptance-only/u);
      rows.push({ claim, status: 'pending' }); return { id: claim.id, requestHash: message.requestHash, status: 'pending', claimed: false, created: true };
    },
    discoverDueNetworks: async () => rows.some(row => row.status === 'pending') ? ['3'] : [], discoverCleanupNetworks: async () => [], cleanupTerminal: async () => 0,
    claimDue: async (network, limit) => { assert.equal(network, '3'); return rows.filter(row => row.status === 'pending').slice(0, limit).map(row => {
      row.status = 'sending'; row.claim = { ...row.claim, attemptCount: row.claim.attemptCount + 1, leaseToken: randomUUID(), leaseExpiresAt: new Date(Date.now() + 120_000) }; return row.claim;
    }); },
    renew: async () => true,
    markSent: async (claim, providerId) => { const row = rows.find(row => row.claim === claim)!; row.status = 'sent'; row.providerId = providerId; },
    scheduleRetry: async (claim, date) => { retryDates.push(date); rows.find(row => row.claim === claim)!.status = 'pending'; return 'pending'; },
    markFailed: async claim => { rows.find(row => row.claim === claim)!.status = 'failed'; },
  };
  const database = { query: async (sql: string, values: unknown[] = []) => {
    if (sql.includes('pg_advisory_xact_lock_shared')) return { rows: [] };
    if (sql.includes('FROM plugins AS plugin')) return { rows: [{ network_id: '3', site_id: '31', network_depth: 0, plugin_key: 'forms', status: 'enabled' }] };
    if (sql.includes('FROM network_ancestor_chain')) return { rows: [{ network_id: '3' }] };
    assert.deepEqual(values.slice(0, 4), ['3', '31', '7', currentEvent]);
    if (sql.includes('FROM form_submission_lifecycle')) return { rows: [{ active }] };
    if (sql.includes('FROM form_attachment')) {
      assert.deepEqual(values[4], [fileId]);
      const size = oversized ? notificationAttachmentLimits.maximumFileBytes + 1 : originalBytes.length;
      return { rows: [{ id: fileId, size_bytes: String(size), object_key: objectKey, file_name: fileName, mime_type: 'text/plain', checksum_sha256: createHash('sha256').update(originalBytes).digest('hex') }] };
    }
    throw new Error('Unexpected Forms resolver query.');
  } } as unknown as PoolClient;
  const transaction: FormsTransactionRunner = async (context, operation) => {
    assert.equal(context.networkId, '3'); assert.equal(context.siteId, '31'); assert.equal(context.notificationDelivery, true); assert.equal(context.taskWorker, true);
    context.signal?.throwIfAborted(); return operation(database);
  };
  const objects: AssetMutationObjectStore = {
    open: async key => { assert.equal(key, objectKey); const bytes = corrupt ? Buffer.from('corrupt') : Buffer.from(originalBytes); opened.push(bytes); if (revokeAfterOpen) active = false; return bytes; },
    put: async () => { throw new Error('Delivery cannot write private storage.'); }, exists: async () => true, remove: async () => { throw new Error('Delivery cannot delete private storage.'); },
  };
  // Native fetch is injected only in this acceptance fixture. Host SSRF/DNS
  // policy and production transport configuration remain unchanged.
  const driver = new NotificationsProviderDriver({ seal: async () => { throw new Error('No credential writes.'); }, open: async (_binding, ciphertext) => {
    assert.equal(ciphertext, 'fixture-sealed-credential'); return secret;
  } }, environment, (input, init) => fetch(input, init));
  const registry = new NotificationChannelDriverRegistry(); registry.register(driver); registry.freeze();
  const service = new NotificationDeliveryService(repository, registry, environment, { now: Date.now, random: () => 0.5 });
  service.registerSourceResolver('forms', createFormsDeliveryResolver(environment, transaction, objects));
  const fields = [createFieldDefinition({ key: 'name', label: 'Name' }), createFieldDefinition({ key: 'document', label: 'Document', field_type: 'file' })];
  const base = { id: '7', name: 'Sink acceptance', schema: { context_key: 'form', schema_key: 'sink', revision: 'A'.repeat(43), groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields })] } } as FormDefinition;
  const answers: NormalizedFormAnswer[] = [
    { fieldId: '11', fieldKey: 'name', occurrencePath: [], valueKind: 'text', valueText: 'বাংলা recipient', valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null },
    { fieldId: '12', fieldKey: 'document', occurrencePath: [], valueKind: 'json', valueText: null, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: [fileId] },
  ];
  return {
    received, accepted, rows, opened, retryDates, receiverErrors,
    setMode(value: SinkMode) { mode = value; }, revoke() { active = false; }, revokeOnOpen() { revokeAfterOpen = true; }, oversize() { oversized = true; }, corrupt() { corrupt = true; },
    async queue(types: readonly ('mail' | 'webhook')[] = ['mail', 'webhook']) {
      currentEvent = randomUUID();
      const form = { ...base, notifications: types.includes('mail') ? [{ key: 'owner', enabled: true, to: ['private-owner@example.test'], subject: 'Response received', body: 'Private form notification', attachments: ['document'] }] : [],
        webhooks: types.includes('webhook') ? [{ key: 'crm', enabled: true, destination: 'registration', fields: ['name'] }] : [] };
      const receipt = { form_id: '7', submission_key: currentEvent, submitted_at: new Date().toISOString(), replayed: false, confirmation: { type: 'message', message: 'Received.' } } as FormSubmissionReceipt;
      const displayed = answers.map(answer => answer.fieldKey === 'document' ? { ...answer, valueJson: [fileName] } : answer);
      await queueFormNotifications(database, tenant, form, receipt, displayed, service, answers);
      const count = rows.length;
      await queueFormNotifications(database, tenant, form, receipt, displayed, service, answers); assert.equal(rows.length, count);
      await queueFormNotifications(database, tenant, form, { ...receipt, replayed: true }, displayed, service, answers); assert.equal(rows.length, count);
    },
    process: (signal?: AbortSignal) => service.processOutboxBatch(1, signal),
    async close() { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); },
  };
}

test('real local HTTP sink accepts exact private file bytes and signed webhooks through Forms and Core outbox processing', { timeout: 15_000 }, async context => {
  const logs: unknown[][] = []; context.mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); }); context.mock.method(console, 'warn', (...args: unknown[]) => { logs.push(args); });
  const fixture = await sinkFixture();
  try {
    await fixture.queue(); assert.equal(fixture.received.length, 0); assert.equal(fixture.rows.length, 2);
    fixture.setMode('unavailable'); assert.equal((await fixture.process()).retryableFailures, 1);
    assert.deepEqual(fixture.opened[0], Buffer.alloc(originalBytes.length));
    fixture.setMode('accept');
    assert.equal((await fixture.process()).sent, 1);
    const mail = fixture.received[1]!; assert.equal(mail.key, fixture.received[0]!.key); assert.equal(mail.body, fixture.received[0]!.body); assert.equal(mail.payload.type, 'mail'); assert.equal(mail.signature, undefined);
    assert.deepEqual(mail.payload.attachments, [{ name: fileName, content_type: 'text/plain', content_base64: originalBytes.toString('base64') }]);
    const encoded = (mail.payload.attachments as Array<{ content_base64: string }>)[0]!.content_base64; assert.deepEqual(Buffer.from(encoded, 'base64'), originalBytes);
    assert.equal(fixture.opened.length, 2); for (const bytes of fixture.opened) assert.deepEqual(bytes, Buffer.alloc(originalBytes.length));
    fixture.setMode('unavailable'); assert.equal((await fixture.process()).retryableFailures, 1);
    fixture.setMode('accept'); assert.equal((await fixture.process()).sent, 1);
    const [failed, accepted] = fixture.received.slice(2); assert.equal(failed!.key, accepted!.key); assert.equal(failed!.body, accepted!.body); assert.ok(accepted!.signature);
    const event = JSON.parse(String(accepted!.payload.body)); assert.deepEqual(event.answers, [{ field_key: 'name', occurrence_path: [], value: 'বাংলা recipient' }]);
    assert.doesNotMatch(accepted!.body, /private-owner|019bd000|content_base64|নথি/u);
    assert.equal(fixture.accepted.size, 2); assert.equal(fixture.retryDates.length, 2); assert.ok(fixture.rows.every(row => row.status === 'sent' && row.providerId?.startsWith('local-receipt-')));
    for (const request of fixture.received) { assert.equal(request.path, '/deliver'); assert.doesNotMatch(request.path, /token|private|019bd000|@|\?/u); assert.doesNotMatch(request.body, new RegExp(secret, 'u')); assert.doesNotMatch(request.body, new RegExp(objectKey, 'u')); }
    assert.deepEqual(fixture.receiverErrors, []); assert.deepEqual(logs, []);
  } finally { await fixture.close(); }
});

test('receiver acknowledgement uncertainty and disconnected transports retry with the same provider key and one receiver effect', { timeout: 15_000 }, async () => {
  const fixture = await sinkFixture();
  try {
    await fixture.queue(['webhook']); fixture.setMode('missing-ack'); assert.equal((await fixture.process()).retryableFailures, 1);
    assert.equal(fixture.accepted.size, 1); fixture.setMode('accept'); assert.equal((await fixture.process()).sent, 1); assert.equal(fixture.accepted.size, 1);
    assert.equal(fixture.received[0]!.key, fixture.received[1]!.key);
    await fixture.queue(['webhook']); fixture.setMode('disconnect'); assert.equal((await fixture.process()).retryableFailures, 1);
    fixture.setMode('accept'); assert.equal((await fixture.process()).sent, 1); assert.equal(fixture.accepted.size, 2);
    assert.equal(fixture.received[2]!.key, fixture.received[3]!.key); assert.deepEqual(fixture.receiverErrors, []);
    await fixture.queue(['webhook']); fixture.setMode('hang'); assert.equal((await fixture.process()).retryableFailures, 1);
    fixture.setMode('accept'); assert.equal((await fixture.process()).sent, 1); assert.equal(fixture.accepted.size, 3);
    assert.equal(fixture.received[4]!.key, fixture.received[5]!.key); assert.equal(fixture.retryDates.length, 3);
  } finally { await fixture.close(); }
});

test('source revocation, byte budgets and integrity failures prevent real HTTP sends and erase opened buffers', { timeout: 15_000 }, async () => {
  for (const failure of ['revoked', 'revoked-after-open', 'oversized', 'corrupt'] as const) {
    const fixture = await sinkFixture();
    try {
      await fixture.queue(['mail']);
      if (failure === 'revoked') fixture.revoke();
      if (failure === 'revoked-after-open') fixture.revokeOnOpen();
      if (failure === 'oversized') fixture.oversize();
      if (failure === 'corrupt') fixture.corrupt();
      assert.equal((await fixture.process()).terminalFailures, 1); assert.equal(fixture.received.length, 0); assert.equal(fixture.accepted.size, 0);
      assert.equal(fixture.opened.length, failure === 'revoked' || failure === 'oversized' ? 0 : 1);
      for (const bytes of fixture.opened) assert.deepEqual(bytes, Buffer.alloc(bytes.length));
      assert.equal(fixture.rows[0]!.status, 'failed'); assert.deepEqual(fixture.receiverErrors, []);
    } finally { await fixture.close(); }
  }
});

test('cancelled outbox work stays queued and does not open storage or contact the local provider', { timeout: 15_000 }, async () => {
  const fixture = await sinkFixture();
  try {
    await fixture.queue(['mail']); const controller = new AbortController(); controller.abort(new DOMException('Cancelled', 'AbortError'));
    await assert.rejects(fixture.process(controller.signal), { name: 'AbortError' });
    assert.equal(fixture.rows[0]!.status, 'pending'); assert.equal(fixture.opened.length, 0); assert.equal(fixture.received.length, 0); assert.equal(fixture.retryDates.length, 0);
    assert.equal((await fixture.process()).sent, 1); assert.equal(fixture.accepted.size, 1); assert.deepEqual(fixture.receiverErrors, []);
  } finally { await fixture.close(); }
});
