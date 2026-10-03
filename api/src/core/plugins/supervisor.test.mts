import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type {
  NotificationTransactionContext,
  PluginCredentialBinding,
  PluginCredentialVault,
} from '@platform/notification-contracts';
import { IsolatedPluginError, IsolatedPluginSupervisor } from './supervisor.ts';
import { PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS } from './supervisor-configuration.ts';

test('loads and probes a bounded Plugin registration in a permission-restricted process', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  const entry = join(directory, 'server.mjs');
  await writeFile(entry, `
    export const registration = Object.freeze({
      registerNotificationDrivers(scope) {
        scope.register({
          key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send(_channel, message, context) {
            context.signal.throwIfAborted();
            return { providerMessageId: message.idempotencyKey };
          }
        });
      }
    });
  `);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs, heartbeatTimeoutMs: 1_000 });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    assert.deepEqual(plugin.registration.notificationDrivers, [{
      key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
    }]);
    assert.deepEqual(plugin.registration.managedConnections, []);
    await plugin.ping();
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ type: 'sample' }, { idempotencyKey: 'request-1' }],
      deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    }), { providerMessageId: 'request-1' });
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('publishes and invokes versioned owner-prefixed contracts through bounded RPC', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = Object.freeze({
      registerContracts(scope) {
        scope.register({ id: 'sample.lookup', version: 3, handle(input, context) { return { input, consumer: context.pluginKey }; } });
      }
    });
  `);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    assert.deepEqual(plugin.registration.contractDescriptors, [{ id: 'sample.lookup', version: 3 }]);
    assert.deepEqual(plugin.registration.notificationDrivers, []);
    assert.deepEqual(plugin.registration.managedConnections, []);
    assert.deepEqual(await plugin.invoke({
      target: 'pluginContract', key: 'sample.lookup', method: 'invoke',
      args: [{ id: '42' }, { pluginKey: 'consumer' }], deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    }), { input: { id: '42' }, consumer: 'consumer' });
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects contract descriptors outside the Marketplace Plugin namespace', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = Object.freeze({
      registerContracts(scope) { scope.register({ id: 'other.lookup', version: 1, handle() {} }); }
    });
  `);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs });
  try {
    await assert.rejects(
      supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' }),
      (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === 'registration.contract_invalid',
    );
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects Plugin code that attempts undeclared filesystem access during startup', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    import { writeFile } from 'node:fs/promises';
    await writeFile(new URL('./escape.txt', import.meta.url), 'blocked');
    export const registration = {};
  `);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs });
  try {
    await assert.rejects(
      supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' }),
      (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === 'registration.load_failed',
    );
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('mediates Plugin transaction calls through the host runner and bounds the context', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = Object.freeze({
      registerNotificationDrivers(scope) {
        scope.register({
          key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send(channel, message, context) {
            const result = await scope.runTransaction({ platformAdmin: true }, (client) => client.query(
              'SELECT $1::TEXT AS value', [message.body]
            ));
            context.signal.throwIfAborted();
            return { providerMessageId: result.rows[0].value };
          }
        });
      }
    });
  `);
  const contexts: NotificationTransactionContext[] = [];
  const supervisor = new IsolatedPluginSupervisor({
    startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    runTransaction: async (context, operation) => {
      contexts.push(context);
      return operation({ query: async <Row = Record<string, unknown>,>(_sql: string, values: readonly unknown[] = []) => Promise.resolve({ rows: [{ value: values[0] } as Row], rowCount: 1 }) });
    },
  });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ type: 'sample', networkId: '42' }, { idempotencyKey: 'request-1', body: 'hello' }],
      deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    }), { providerMessageId: 'hello' });
    assert.deepEqual(contexts, [{ networkId: '42', notificationDelivery: true }]);
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('keeps Marketplace SQL on the published notification relation capability', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = Object.freeze({
      registerNotificationDrivers(scope) {
        scope.register({
          key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send(channel, message) {
            let code = 'not-blocked';
            await scope.runTransaction({}, async (client) => {
              await client.query('SELECT id FROM channels WHERE id = $1::BIGINT', [channel.id]);
              try { await client.query('SELECT value FROM "sample_private_state"'); }
              catch (error) { code = error.code; }
            });
            return { providerMessageId: code || message.idempotencyKey };
          }
        });
      }
    });
  `);
  const supervisor = new IsolatedPluginSupervisor({
    startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    runTransaction: async (_context, operation) => operation({
      query: async <Row = Record<string, unknown>,>() => ({ rows: [{ id: '1' } as Row], rowCount: 1 }),
    }),
  });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ id: '1', type: 'sample' }, { idempotencyKey: 'request-1' }], deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    }), { providerMessageId: 'transaction.query_invalid' });
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('allows a bounded PostgreSQL upsert while continuing to reject anonymous DO blocks', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = Object.freeze({
      registerNotificationDrivers(scope) {
        scope.register({
          key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send(channel) {
            let blocked = '';
            await scope.runTransaction({}, async (client) => {
              await client.query(
                'INSERT INTO channel_meta (channel_id, meta_key, meta_value) VALUES ($1, $2, $3) ON CONFLICT (channel_id, meta_key) DO UPDATE SET meta_value = EXCLUDED.meta_value',
                [channel.id, 'sample.state', '{}']
              );
              try { await client.query('DO $$ BEGIN NULL; END $$', []); }
              catch (error) { blocked = error.code; }
            });
            return { providerMessageId: blocked };
          }
        });
      }
    });
  `);
  const queries: string[] = [];
  const supervisor = new IsolatedPluginSupervisor({
    startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    runTransaction: async (_context, operation) => operation({
      query: async <Row = Record<string, unknown>,>(sql: string) => { queries.push(sql); return { rows: [] as Row[], rowCount: 1 }; },
    }),
  });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ id: '1', type: 'sample' }, { idempotencyKey: 'request-1' }], deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    }), { providerMessageId: 'transaction.query_invalid' });
    assert.equal(queries.length, 1);
    assert.match(queries[0]!, /ON CONFLICT.*DO UPDATE/u);
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('mediates credential operations through the invocation-bound host vault without child secrets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = Object.freeze({
      registerNotificationDrivers(scope) {
        if ('environment' in scope || process.env.NOTIFICATION_CREDENTIAL_KEYS) throw new Error('secret exposed');
        scope.register({
          key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send(channel, message) {
            const binding = { resourceId: channel.id, networkId: channel.networkId, resourceType: channel.type, key: 'state.token' };
            const sealed = await scope.credentialVault.seal(binding, message.body);
            return { providerMessageId: await scope.credentialVault.open(binding, sealed) };
          }
        });
      }
    });
  `);
  const calls: Array<{ owner: string; operation: string; binding: PluginCredentialBinding }> = [];
  const supervisor = new IsolatedPluginSupervisor({
    startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    credentialVaultFactory: (owner) => ({
      async seal(binding, plaintext) {
        calls.push({ owner, operation: 'seal', binding });
        return `sealed:${plaintext}`;
      },
      async open(binding, ciphertext) {
        calls.push({ owner, operation: 'open', binding });
        return ciphertext.replace(/^sealed:/u, '');
      },
    } satisfies PluginCredentialVault),
  });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ id: '9', networkId: '42', type: 'sample' }, { body: 'opaque-value' }],
      deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
    }), { providerMessageId: 'opaque-value' });
    assert.deepEqual(calls, [
      { owner: 'sample', operation: 'seal', binding: { resourceId: '9', networkId: '42', resourceType: 'sample', key: 'state.token' } },
      { owner: 'sample', operation: 'open', binding: { resourceId: '9', networkId: '42', resourceType: 'sample', key: 'state.token' } },
    ]);
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('terminates Plugin startup after the configured deadline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), 'setInterval(() => {}, 1000); await new Promise(() => undefined);');
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: 50 });
  try {
    await assert.rejects(
      supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' }),
      (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === 'worker.start_timeout',
    );
  } finally {
    await supervisor.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('terminates an uncooperative invocation instead of acknowledging cancellation while it continues', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  await writeFile(join(directory, 'server.mjs'), `
    export const registration = {
      registerNotificationDrivers(scope) {
        scope.register({ key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send() { await new Promise(() => undefined); }
        });
      }
    };
  `);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs });
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    const controller = new AbortController();
    const pending = plugin.invoke({ target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ id: '1' }, {}], deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, IsolatedPluginError);
    await plugin.ping();
  } finally { await supervisor.close(); await rm(directory, { recursive: true, force: true }); }
});

test('retains the active process while validating another release and stops it only after snapshot commit', async () => {
  const firstDirectory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  const secondDirectory = await mkdtemp(join(tmpdir(), 'platform-plugin-'));
  const source = `
    export const registration = Object.freeze({
      registerNotificationDrivers(scope) {
        scope.register({
          key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
          ready() { return true; }, async send() { return {}; }
        });
      }
    });
  `;
  await writeFile(join(firstDirectory, 'server.mjs'), source);
  await writeFile(join(secondDirectory, 'server.mjs'), source);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs });
  try {
    const first = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: firstDirectory, serverEntry: 'server.mjs' });
    const candidate = await supervisor.start({ key: 'sample', version: '2.0.0', releasePath: secondDirectory, serverEntry: 'server.mjs' });
    await first.ping();
    await candidate.ping();
    await supervisor.retain([candidate]);
    await assert.rejects(first.ping(), (error: unknown) => error instanceof IsolatedPluginError);
    await candidate.ping();
  } finally {
    await supervisor.close();
    await rm(firstDirectory, { recursive: true, force: true });
    await rm(secondDirectory, { recursive: true, force: true });
  }
});
