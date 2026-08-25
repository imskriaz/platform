import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import type { PackageManifest } from '../admin-roles-packages/types.ts';
import { PostgreSQLPackageActivationRepository } from './activation.ts';

const connectionString = process.env.MIGRATION_DATABASE_URL;

test('runtime activation reads the nearest ancestor package through forced RLS', {
  skip: connectionString ? false : 'MIGRATION_DATABASE_URL is not configured for PostgreSQL integration testing.',
  timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 20_000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    const security = await client.query<{ current_user: string; forced: boolean }>(`
      SELECT CURRENT_USER AS current_user, relation.relforcerowsecurity AS forced
      FROM pg_class AS relation
      WHERE relation.oid = 'packages'::REGCLASS
    `);
    assert.deepEqual(security.rows[0], { current_user: 'app_runtime', forced: true });
    await setAuthority(client, { platformAdmin: true });
    const parent = await insertNetworkWithSite(client, 'Activation RLS parent');
    const child = await insertNetworkWithSite(client, 'Activation RLS child', parent.networkId);
    const manifest = packageManifest(`activation-rls-${Date.now()}-${process.pid}`);
    await client.query(`
      INSERT INTO packages (network_id, site_id, package_key, package_type, status)
      VALUES ($1::BIGINT, NULL, $2, 'module', 'enabled')
    `, [parent.networkId, manifest.key]);

    await setAuthority(client, { networkId: child.networkId, siteId: child.siteId });
    const lineage = await client.query<{ network_id: string; depth: number }>(`
      SELECT network_id::TEXT, depth FROM network_ancestor_chain($1::BIGINT)
    `, [child.networkId]);
    assert.deepEqual(lineage.rows.map((row) => row.network_id), [parent.networkId, child.networkId]);
    const visible = await client.query<{ network_id: string; package_key: string }>(`
      SELECT network_id::TEXT, package_key FROM packages WHERE package_key=$1
    `, [manifest.key]);
    assert.deepEqual(visible.rows, [{ network_id: parent.networkId, package_key: manifest.key }]);
    const candidates = await client.query<{ network_id: string; network_depth: number | null; package_type: string; status: string }>(`
      WITH ancestors AS (
        SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
      )
      SELECT package.network_id::TEXT, ancestor.depth AS network_depth,
             package.package_type, package.status
      FROM packages AS package
      LEFT JOIN ancestors AS ancestor ON ancestor.network_id=package.network_id
      WHERE package.package_key=$2
        AND ancestor.network_id IS NOT NULL
        AND package.site_id IS NULL
    `, [child.networkId, manifest.key]);
    assert.deepEqual(candidates.rows, [{
      network_id: parent.networkId, network_depth: 0, package_type: 'module', status: 'enabled',
    }]);
    const repository = new PostgreSQLPackageActivationRepository([manifest]);
    assert.equal(await repository.enabled(
      { scopeType: 'network', networkId: child.networkId },
      manifest,
      client as unknown as PoolClient,
    ), true);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});

async function insertNetworkWithSite(
  client: Client,
  name: string,
  parentNetworkId: string | null = null,
): Promise<{ networkId: string; siteId: string }> {
  const network = await client.query<{ id: string }>(`
    INSERT INTO networks (name, parent_network_id)
    VALUES ($1, $2::BIGINT)
    RETURNING id::TEXT
  `, [name, parentNetworkId]);
  const networkId = required(network.rows[0]?.id, 'Network id');
  const port = 20_000 + Number(BigInt(Date.now()) % 30_000n) + Number(networkId) % 100;
  const site = await client.query<{ id: string }>(`
    INSERT INTO sites (network_id, name, url, is_primary, status)
    VALUES ($1::BIGINT, $2, $3, TRUE, 'public')
    RETURNING id::TEXT
  `, [networkId, `${name} Site`, `http://127.0.0.1:${port}`]);
  return { networkId, siteId: required(site.rows[0]?.id, 'Site id') };
}

async function setAuthority(client: Client, authority: {
  platformAdmin?: boolean;
  networkId?: string;
  siteId?: string;
}): Promise<void> {
  await client.query(`
    SELECT set_config('app.is_platform_admin', $1, TRUE),
           set_config('app.is_network_admin', 'false', TRUE),
           set_config('app.is_site_admin', 'false', TRUE),
           set_config('app.network_id', $2, TRUE),
           set_config('app.site_id', $3, TRUE),
           set_config('app.user_id', '', TRUE)
  `, [String(authority.platformAdmin ?? false), authority.networkId ?? '', authority.siteId ?? '']);
}

function packageManifest(key: string): PackageManifest {
  return {
    key, type: 'module', name: 'Activation RLS', summary: 'Activation RLS.',
    version: '1.0.0', hostApi: 1, allowedScopes: ['network'], dependencies: [],
  };
}

function required(value: string | undefined, label: string): string {
  if (!value) throw new Error(`PostgreSQL did not return ${label}.`);
  return value;
}
