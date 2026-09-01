import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { NotificationTransactionContext } from '@platform/notification-contracts';
import { IsolatedPluginError, IsolatedPluginSupervisor } from './supervisor.ts';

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
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: 2_000, heartbeatTimeoutMs: 1_000 });
  const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
  try {
    assert.deepEqual(plugin.registration.notificationDrivers, [{
      key: 'sample.delivery', supportedTypes: ['sample'], configurationMode: 'manual',
    }]);
    assert.deepEqual(plugin.registration.managedConnections, []);
    await plugin.ping();
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ type: 'sample' }, { idempotencyKey: 'request-1' }],
      deadlineAt: Date.now() + 1_000,
    }), { providerMessageId: 'request-1' });
  } finally {
    await plugin.stop();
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
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: 2_000 });
  try {
    await assert.rejects(
      supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' }),
      (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === 'registration.load_failed',
    );
  } finally {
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
    startupTimeoutMs: 2_000,
    runTransaction: async (context, operation) => {
      contexts.push(context);
      return operation({ query: async <Row = Record<string, unknown>,>(_sql: string, values: readonly unknown[] = []) => Promise.resolve({ rows: [{ value: values[0] } as Row], rowCount: 1 }) });
    },
  });
  const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
  try {
    assert.deepEqual(await plugin.invoke({
      target: 'notificationDriver', key: 'sample.delivery', method: 'send',
      args: [{ type: 'sample', networkId: '42' }, { idempotencyKey: 'request-1', body: 'hello' }],
      deadlineAt: Date.now() + 1_000,
    }), { providerMessageId: 'hello' });
    assert.deepEqual(contexts, [{ networkId: '42', notificationDelivery: true }]);
  } finally {
    await plugin.stop();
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
    await rm(directory, { recursive: true, force: true });
  }
});
