import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PluginLifecycleError, PluginLifecycleRegistry } from './lifecycle.ts';
import { PostgreSQLPluginLifecycleLedger } from './lifecycle-ledger.ts';

test('durably coordinates install, ordered incremental upgrade, and uninstall', async () => {
  const database = fakeDatabase();
  const ledger = new PostgreSQLPluginLifecycleLedger(database.runTransaction);
  const calls: string[] = [];
  const versionOne = manifest('1.0.0');
  const first = new PluginLifecycleRegistry([versionOne], [{ owner: 'sample', registration: {
    install: () => { calls.push('install:1.0.0'); },
    migrations: [{ id: 'sample.001', run: ({ migrationId }) => { calls.push(`migration:${migrationId}`); } }],
  } }]);

  await ledger.reconcile([versionOne], first);
  assert.deepEqual(calls, ['migration:sample.001', 'install:1.0.0']);
  assert.equal(database.installed.get('sample'), '1.0.0');
  assert.deepEqual(database.migrations.get('sample'), [{ migration_id: 'sample.001', migration_order: 0 }]);

  const versionTwo = manifest('2.0.0');
  const second = new PluginLifecycleRegistry([versionTwo], [{ owner: 'sample', registration: {
    migrations: [
      { id: 'sample.001', run: () => { calls.push('unexpected:001'); } },
      { id: 'sample.002', run: ({ previousVersion, migrationId }) => { calls.push(`${migrationId}:${previousVersion}`); } },
    ],
    upgrade: ({ previousVersion, version }) => { calls.push(`upgrade:${previousVersion}:${version}`); },
    uninstall: ({ version }) => { calls.push(`uninstall:${version}`); },
  } }]);

  await ledger.reconcile([versionTwo], second);
  await ledger.reconcile([versionTwo], second);
  assert.deepEqual(calls, [
    'migration:sample.001',
    'install:1.0.0',
    'sample.002:1.0.0',
    'upgrade:1.0.0:2.0.0',
  ]);
  assert.equal(database.installed.get('sample'), '2.0.0');
  assert.deepEqual(database.migrations.get('sample'), [
    { migration_id: 'sample.001', migration_order: 0 },
    { migration_id: 'sample.002', migration_order: 1 },
  ]);

  await assert.rejects(
    ledger.reconcile([versionOne], first),
    (error: unknown) => error instanceof PluginLifecycleError && error.code === 'downgrade_not_supported',
  );
  await ledger.uninstall(versionTwo, second);
  assert.equal(database.installed.has('sample'), false);
  assert.equal(database.migrations.has('sample'), false);
  assert.equal(calls.at(-1), 'uninstall:2.0.0');
});

test('requires an explicit uninstall while the removed compiled callback is still available', async () => {
  const database = fakeDatabase();
  database.installed.set('removed', '1.0.0');
  const ledger = new PostgreSQLPluginLifecycleLedger(database.runTransaction);
  await assert.rejects(
    ledger.reconcile([], new PluginLifecycleRegistry([], [])),
    (error: unknown) => error instanceof PluginLifecycleError && error.code === 'uninstall_required',
  );
});

function manifest(version: string) {
  return {
    key: 'sample',
    name: 'Sample',
    summary: 'Sample Plugin.',
    author: 'Platform Test Team',
    version,
    hostApi: 1,
    allowedScopes: ['platform'] as const,
    dependencies: [] as const,
  };
}

function fakeDatabase() {
  const installed = new Map<string, string>();
  const migrations = new Map<string, Array<Readonly<{ migration_id: string; migration_order: number }>>>();
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      const statement = sql.replace(/\s+/gu, ' ').trim();
      if (statement.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (statement.startsWith('SELECT plugin_key, installed_version FROM compiled_plugin_lifecycle WHERE')) {
        const key = String(values[0]);
        const version = installed.get(key);
        return { rows: version ? [{ plugin_key: key, installed_version: version }] : [], rowCount: version ? 1 : 0 };
      }
      if (statement.startsWith('SELECT plugin_key, installed_version FROM compiled_plugin_lifecycle ORDER')) {
        const rows = [...installed].sort(([left], [right]) => left.localeCompare(right))
          .map(([plugin_key, installed_version]) => ({ plugin_key, installed_version }));
        return { rows, rowCount: rows.length };
      }
      if (statement.startsWith('SELECT migration_id, migration_order FROM compiled_plugin_migrations')) {
        const rows = [...(migrations.get(String(values[0])) ?? [])].sort((left, right) => left.migration_order - right.migration_order);
        return { rows, rowCount: rows.length };
      }
      if (statement.startsWith('INSERT INTO compiled_plugin_lifecycle')) {
        const key = String(values[0]);
        if (installed.has(key)) return { rows: [], rowCount: 0 };
        installed.set(key, String(values[1]));
        return { rows: [], rowCount: 1 };
      }
      if (statement.startsWith('INSERT INTO compiled_plugin_migrations')) {
        const key = String(values[0]);
        migrations.set(key, [...(migrations.get(key) ?? []), {
          migration_id: String(values[1]),
          migration_order: Number(values[2]),
        }]);
        return { rows: [], rowCount: 1 };
      }
      if (statement.startsWith('UPDATE compiled_plugin_lifecycle')) {
        const key = String(values[0]);
        if (installed.get(key) !== String(values[2])) return { rows: [], rowCount: 0 };
        installed.set(key, String(values[1]));
        return { rows: [], rowCount: 1 };
      }
      if (statement.startsWith('DELETE FROM compiled_plugin_lifecycle')) {
        const key = String(values[0]);
        if (installed.get(key) !== String(values[1])) return { rows: [], rowCount: 0 };
        installed.delete(key);
        migrations.delete(key);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected query: ${statement}`);
    },
  } as unknown as PoolClient;
  return {
    installed,
    migrations,
    runTransaction: async <T,>(_context: unknown, operation: (transaction: PoolClient) => Promise<T>) => operation(client),
  };
}
