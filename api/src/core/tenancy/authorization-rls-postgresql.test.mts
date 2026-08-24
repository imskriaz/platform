import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from 'pg';

const connectionString = process.env.MIGRATION_DATABASE_URL;
const postgresUnavailable = 'MIGRATION_DATABASE_URL is not configured for PostgreSQL integration testing.';

test('Network Admin can update only the resolved Network and cannot insert or delete Networks', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    await setAuthority(client, { platformAdmin: true });
    const ownNetworkId = await insertNetwork(client, 'Network RLS owned');
    const otherNetworkId = await insertNetwork(client, 'Network RLS other');

    await setAuthority(client, {
      networkAdmin: true,
      networkId: ownNetworkId,
    });

    const ownUpdate = await client.query<{ name: string }>(`
      UPDATE networks
      SET name = 'Network RLS updated'
      WHERE id = $1::BIGINT
      RETURNING name
    `, [ownNetworkId]);
    assert.deepEqual(ownUpdate.rows, [{ name: 'Network RLS updated' }]);

    const otherUpdate = await client.query(`
      UPDATE networks
      SET name = 'Network RLS escaped update'
      WHERE id = $1::BIGINT
    `, [otherNetworkId]);
    assert.equal(otherUpdate.rowCount, 0);

    await client.query('SAVEPOINT network_rls_insert');
    try {
      await assert.rejects(
        client.query(`INSERT INTO networks (name) VALUES ('Network RLS forbidden insert')`),
        isRowSecurityViolation,
      );
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT network_rls_insert');
      await client.query('RELEASE SAVEPOINT network_rls_insert');
    }

    const ownDelete = await client.query('DELETE FROM networks WHERE id = $1::BIGINT', [ownNetworkId]);
    const otherDelete = await client.query('DELETE FROM networks WHERE id = $1::BIGINT', [otherNetworkId]);
    assert.equal(ownDelete.rowCount, 0);
    assert.equal(otherDelete.rowCount, 0);

    await setAuthority(client, { platformAdmin: true });
    const stored = await client.query<{ id: string; name: string }>(`
      SELECT id::TEXT, name
      FROM networks
      WHERE id = ANY($1::BIGINT[])
      ORDER BY id
    `, [[ownNetworkId, otherNetworkId]]);
    assert.deepEqual(
      new Map(stored.rows.map((network) => [network.id, network.name])),
      new Map([
        [ownNetworkId, 'Network RLS updated'],
        [otherNetworkId, 'Network RLS other'],
      ]),
    );
  });
});

test('notification delivery resolves an enabled Platform-scoped package without Platform authority', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    await setAuthority(client, { platformAdmin: true });
    const packageKey = `notification-rls-${Date.now()}-${process.pid}`;
    await client.query(`
      INSERT INTO packages (network_id, site_id, package_key, package_type, status)
      VALUES (NULL, NULL, $1, 'module', 'enabled')
    `, [packageKey]);

    await setAuthority(client, { notificationDelivery: true });
    const deliveryResult = await client.query<{ status: string | null }>(`
      SELECT effective_network_package_status(NULL, $1, 'module') AS status
    `, [packageKey]);
    assert.equal(deliveryResult.rows[0]?.status, 'enabled');

    await setAuthority(client, {});
    const ordinaryResult = await client.query<{ status: string | null }>(`
      SELECT effective_network_package_status(NULL, $1, 'module') AS status
    `, [packageKey]);
    assert.equal(ordinaryResult.rows[0]?.status, null);
  });
});

async function withRuntimeTransaction(operation: (client: Client) => Promise<void>): Promise<void> {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 20_000,
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await operation(client);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}

async function setAuthority(client: Client, authority: {
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  notificationDelivery?: boolean;
  networkId?: string;
}): Promise<void> {
  await client.query(`
    SELECT
      set_config('app.is_platform_admin', $1, TRUE),
      set_config('app.is_network_admin', $2, TRUE),
      set_config('app.notification_delivery', $3, TRUE),
      set_config('app.notification_worker', 'false', TRUE),
      set_config('app.network_id', $4, TRUE),
      set_config('app.site_id', '', TRUE),
      set_config('app.user_id', '', TRUE)
  `, [
    String(authority.platformAdmin ?? false),
    String(authority.networkAdmin ?? false),
    String(authority.notificationDelivery ?? false),
    authority.networkId ?? '',
  ]);
}

async function insertNetwork(client: Client, name: string): Promise<string> {
  const inserted = await client.query<{ id: string }>(`
    INSERT INTO networks (name)
    VALUES ($1)
    RETURNING id::TEXT
  `, [name]);
  const id = inserted.rows[0]?.id;
  if (!id) throw new Error('PostgreSQL did not return the inserted Network id.');
  return id;
}

function isRowSecurityViolation(error: unknown): boolean {
  assert.equal((error as { code?: string }).code, '42501');
  return true;
}
