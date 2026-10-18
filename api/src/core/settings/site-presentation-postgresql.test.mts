import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { PoolClient } from 'pg';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { assertTransactionContext, type TransactionContext } from '../../database/pool.ts';
import { AdminAssetReadService, AdminAssetRepository, AssetNotFoundError, newAssetObjectKey } from '../admin-assets-network/assets.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { SettingsRepository } from './repository.ts';

const enabled = Boolean(process.env.DATABASE_URL) && process.env.PLATFORM_SITE_PRESENTATION_TEST_DISPOSABLE === '1';

test('Site presentation retains forced tenant RLS, unpublished logo inheritance and canonical reset defaults', {
  skip: enabled ? false : 'DATABASE_URL and PLATFORM_SITE_PRESENTATION_TEST_DISPOSABLE=1 are required for a disposable database.',
  timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const failures: Error[] = [];
  fixture.owner.on('error', (error) => failures.push(error));
  fixture.runtime.on('error', (error) => failures.push(error));
  const transaction = async <T,>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> => {
    assertTransactionContext(context);
    await fixture.runtime.query('BEGIN');
    try {
      await fixture.runtime.query('SET LOCAL ROLE app_runtime');
      await fixture.runtime.query(`SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),
        set_config('app.is_platform_admin','false',true),set_config('app.is_network_admin','false',true),
        set_config('app.is_site_admin',$3,true)`, [context.networkId ?? '', context.siteId ?? '', String(context.siteAdmin ?? false)]);
      const role = await fixture.runtime.query<{ safe: boolean }>(`SELECT current_user='app_runtime' AND NOT rolsuper AND NOT rolbypassrls AS safe FROM pg_roles WHERE rolname=current_user`);
      assert.equal(role.rows[0]?.safe, true);
      return await operation(fixture.runtime as unknown as PoolClient);
    } finally { await fixture.runtime.query('ROLLBACK'); }
  };
  try {
    await fixture.owner.query('BEGIN');
    await fixture.owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix = randomUUID().replaceAll('-', '');
    const networks = (await fixture.owner.query<{ id: string }>("INSERT INTO networks(name) VALUES('Presentation'),('Foreign presentation') RETURNING id::TEXT")).rows;
    const networkId = networks[0]!.id; const foreignNetworkId = networks[1]!.id;
    const sites = (await fixture.owner.query<{ id: string }>(`INSERT INTO sites(network_id,name,url,is_primary,status)
      VALUES($1,'Primary',$2,true,'public'),($1,'Child',$3,false,'public'),($4,'Foreign',$5,true,'public') RETURNING id::TEXT`,
    [networkId, `https://presentation-${suffix}.example.test`, `https://presentation-${suffix}.example.test/child`, foreignNetworkId, `https://foreign-${suffix}.example.test`])).rows;
    const primaryId = sites[0]!.id; const siteId = sites[1]!.id; const foreignSiteId = sites[2]!.id;
    const userId = (await fixture.owner.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Presentation assets') RETURNING id::TEXT", [`presentation-${suffix}@example.test`])).rows[0]!.id;
    const bytes = Buffer.from('presentation logo');
    const assetIds: Record<string, string> = {};
    const objectKeys: Record<string, string> = {};
    for (const [fileName, assetNetworkId, assetSiteId, status, storageState, mimeType] of [
      ['primary.png', networkId, primaryId, 'active', 'ready', 'image/png'],
      ['icon.png', networkId, primaryId, 'active', 'ready', 'image/png'],
      ['unrelated.png', networkId, primaryId, 'active', 'ready', 'image/png'],
      ['child.png', networkId, siteId, 'active', 'ready', 'image/png'],
      ['foreign.png', foreignNetworkId, foreignSiteId, 'active', 'ready', 'image/png'],
      ['staged.png', networkId, primaryId, 'active', 'staged', 'image/png'],
      ['deleted.png', networkId, primaryId, 'deleted', 'ready', 'image/png'],
      ['file.txt', networkId, primaryId, 'active', 'ready', 'text/plain'],
    ] as const) {
      const objectKey = newAssetObjectKey(assetNetworkId, assetSiteId);
      const asset = await fixture.owner.query<{ id: string }>(`INSERT INTO assets(network_id,site_id,uploaded_by_user_id,object_key,file_name,mime_type,size_bytes,checksum_sha256,status,storage_state)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id::TEXT`,
      [assetNetworkId, assetSiteId, userId, objectKey, fileName, mimeType, bytes.length, createHash('sha256').update(bytes).digest('hex'), status, storageState]);
      assetIds[fileName] = asset.rows[0]!.id;
      objectKeys[fileName] = objectKey;
    }
    const primaryLogoId = assetIds['primary.png']!; const iconId = assetIds['icon.png']!; const childLogoId = assetIds['child.png']!;
    await fixture.owner.query('UPDATE sites SET icon_asset_id=$1 WHERE id=$2', [iconId, primaryId]);
    await fixture.owner.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text) VALUES
      ($1,$2,'design.primary_color','text','#123456'),($1,$2,'design.unregistered','text','private'),
      ($1,$2,'administration_email','text','private@example.test'),($1,$2,'tagline','text','Primary tagline'),
      ($1,$3,'tagline','text','Child tagline'),($1,$3,'design.primary_color','text','#ABCDEF'),
      ($4,$5,'tagline','text','Foreign tagline')`, [networkId, primaryId, siteId, foreignNetworkId, foreignSiteId]);
    await fixture.owner.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text) VALUES
      ($1,$2,'design.logo_asset_id','text',$3),($1,$4,'design.logo_asset_id','text',$5)`, [networkId, primaryId, primaryLogoId, siteId, childLogoId]);
    await fixture.owner.query('COMMIT');
    const ownerChange = async (sql: string, values: unknown[] = [networkId, siteId]) => {
      await fixture.owner.query('BEGIN');
      try {
        await fixture.owner.query("SELECT set_config('app.is_platform_admin','true',true)");
        await fixture.owner.query(sql, values);
        await fixture.owner.query('COMMIT');
      } catch (error) { await fixture.owner.query('ROLLBACK'); throw error; }
    };
    const repository = new SettingsRepository(transaction);
    const scope = { network_id: networkId, site_id: siteId };
    const tenant = scope as TenantContext;
    const assets = new AdminAssetRepository();
    let opened = 0;
    const content = new AdminAssetReadService(assets, {
      open: async (key) => { assert.equal(key, objectKeys['primary.png']); opened++; return bytes; },
      openStream: async (key) => { assert.equal(key, objectKeys['primary.png']); opened++; return Readable.from([bytes]); },
    }, transaction);
    assert.equal((await repository.getPresentation(scope)).tagline, 'Child tagline');
    const child = await repository.getSite({ ...scope, site_admin: true });
    assert.equal(child.design_system.primary_color, '#ABCDEF');
    assert.equal(child.design_system_defaults.primary_color, '#123456');
    assert.equal(child.design_system.logo_asset_id, childLogoId);
    assert.equal(child.design_system_defaults.logo_asset_id, primaryLogoId);
    assert.equal(child.design_system_overrides.secondary_color, null);
    const primary = await repository.getSite({ network_id: networkId, site_id: primaryId, site_admin: true });
    const factory = await transaction({}, async (client) => (await client.query<{ design_system: Record<string, unknown> }>('SELECT effective_site_design_system(NULL::BIGINT,NULL::BIGINT) AS design_system')).rows[0]!.design_system);
    assert.deepEqual(primary.design_system_defaults, { ...factory, logo_asset_id: iconId });
    await transaction({ networkId, siteId }, async (client) => {
      const rows = await client.query<{ site_id: string; setting_key: string }>('SELECT site_id::TEXT,setting_key FROM setting ORDER BY site_id,setting_key');
      assert.deepEqual(rows.rows, [{ site_id: primaryId, setting_key: 'design.logo_asset_id' }, { site_id: primaryId, setting_key: 'design.primary_color' }, { site_id: siteId, setting_key: 'tagline' }]);
      assert.equal((await client.query("UPDATE setting SET value_text='Denied' WHERE setting_key='tagline'")).rowCount, 0);
      assert.deepEqual((await client.query<{ id: string }>('SELECT id::TEXT FROM assets ORDER BY id')).rows, [{ id: primaryLogoId }, { id: childLogoId }]);
      assert.equal(await assets.active(client, tenant, primaryLogoId), undefined, 'Plugin media.get retains its local-only default.');
      assert.equal((await assets.active(client, tenant, primaryLogoId, true))?.id, primaryLogoId, 'Clearing the child draft can read its inherited logo before publishing.');
      assert.equal((await assets.active(client, tenant, childLogoId))?.id, childLogoId);
      assert.deepEqual((await assets.list(client, tenant, { limit: 20, offset: 0 })).items.map(({ id }) => id), [childLogoId]);
    });
    assert.deepEqual((await content.content(tenant, primaryLogoId)).body, bytes);
    const streamed = await content.streamContent(tenant, primaryLogoId);
    const chunks: Buffer[] = [];
    for await (const chunk of streamed.stream as AsyncIterable<Buffer>) chunks.push(Buffer.from(chunk));
    assert.deepEqual(Buffer.concat(chunks), bytes);
    for (const denied of ['unrelated.png', 'foreign.png']) await assert.rejects(content.content(tenant, assetIds[denied]!), AssetNotFoundError);
    assert.equal(opened, 2, 'Denied assets never reach object storage.');
    assert.equal((await repository.getSite({ ...scope, site_admin: true })).design_system.logo_asset_id, childLogoId, 'Preview content reads never publish or clear the saved local logo.');
    await transaction({ networkId, siteId, siteAdmin: true }, async (client) => {
      assert.equal((await client.query("SELECT 1 FROM setting WHERE site_id=$1 AND setting_key IN ('administration_email','design.unregistered','tagline')", [primaryId])).rowCount, 0);
      assert.equal((await client.query("UPDATE setting SET value_text='#000000' WHERE site_id=$1 AND setting_key='design.primary_color'", [primaryId])).rowCount, 0);
      await client.query('SAVEPOINT denied_primary_write');
      await assert.rejects(client.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text)
        VALUES($1,$2,'design.secondary_color','text','#000000')`, [networkId, primaryId]), (error: unknown) => (error as { code?: string }).code === '42501');
      await client.query('ROLLBACK TO SAVEPOINT denied_primary_write');
      assert.equal((await client.query("UPDATE assets SET alt_text='Denied' WHERE id=$1", [primaryLogoId])).rowCount, 0);
      assert.equal((await client.query('DELETE FROM assets WHERE id=$1', [primaryLogoId])).rowCount, 0);
      await client.query('SAVEPOINT denied_primary_asset_write');
      await assert.rejects(client.query(`INSERT INTO assets(network_id,site_id,uploaded_by_user_id,object_key,file_name,mime_type,size_bytes,checksum_sha256)
        VALUES($1,$2,$3,$4,'denied.png','image/png',1,$5)`, [networkId, primaryId, userId, newAssetObjectKey(networkId, primaryId), '0'.repeat(64)]),
      (error: unknown) => (error as { code?: string }).code === '42501');
      await client.query('ROLLBACK TO SAVEPOINT denied_primary_asset_write');
    });
    for (const context of [{}, { networkId }, { networkId, siteId: '9223372036854775807' }, { networkId, siteId: foreignSiteId }, { networkId: foreignNetworkId, siteId: foreignSiteId }]) {
      await transaction(context, async (client) => {
        assert.equal((await client.query('SELECT 1 FROM setting WHERE network_id=$1', [networkId])).rowCount, 0);
        assert.equal((await client.query('SELECT 1 FROM assets WHERE network_id=$1', [networkId])).rowCount, 0);
        assert.equal(await assets.active(client, tenant, primaryLogoId, true), undefined);
      });
    }
    await assert.rejects(transaction({ networkId, siteId: 'invalid' }, async () => {}), /positive integer identifier/u);
    await assert.rejects(transaction({ siteId }, async () => {}), /siteId requires networkId/u);
    const state = await fixture.owner.query<{ table_name: string; enabled: boolean; forced: boolean }>("SELECT relname AS table_name,relrowsecurity AS enabled,relforcerowsecurity AS forced FROM pg_class WHERE relname IN ('setting','assets') ORDER BY relname");
    assert.deepEqual(state.rows, [{ table_name: 'assets', enabled: true, forced: true }, { table_name: 'setting', enabled: true, forced: true }]);

    const setPrimaryLogo = (logoId: string) => ownerChange("UPDATE setting SET value_text=$3 WHERE network_id=$1 AND site_id=$2 AND setting_key='design.logo_asset_id'", [networkId, primaryId, logoId]);
    for (const invalidLogoId of [assetIds['staged.png']!, assetIds['deleted.png']!, assetIds['file.txt']!, assetIds['foreign.png']!, childLogoId, '9223372036854775807', 'malformed']) {
      await setPrimaryLogo(invalidLogoId);
      await transaction({ networkId, siteId }, async (client) => {
        assert.equal((await client.query('SELECT 1 FROM assets WHERE network_id=$1 AND site_id=$2', [networkId, primaryId])).rowCount, 0, 'Invalid configured branding never widens primary asset access.');
      });
      if (/^[1-9][0-9]*$/u.test(invalidLogoId) && invalidLogoId !== childLogoId) {
        await assert.rejects(content.content(tenant, invalidLogoId), AssetNotFoundError);
      }
    }
    assert.equal(opened, 2, 'Unavailable inherited logos never admit storage I/O.');
    await ownerChange("DELETE FROM setting WHERE network_id=$1 AND site_id=$2 AND setting_key='design.logo_asset_id'", [networkId, primaryId]);
    assert.equal((await repository.getSite({ ...scope, site_admin: true })).design_system_defaults.logo_asset_id, iconId, 'A missing primary override falls back to its canonical Site icon.');
    await transaction({ networkId, siteId }, async (client) => {
      assert.equal((await assets.active(client, tenant, iconId, true))?.id, iconId);
      assert.equal(await assets.active(client, tenant, primaryLogoId, true), undefined);
    });
    await ownerChange(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text)
      VALUES($1,$2,'design.logo_asset_id','text',$3)`, [networkId, primaryId, primaryLogoId]);
    const migration = await readFile(new URL('../../../db/migrations/00113_site_presentation_tenant_scope.sql', import.meta.url), 'utf8');
    const [up, down] = migration.split('-- +migrate Down');
    assert.ok(up && down);
    await fixture.owner.query(down);
    assert.equal((await repository.getPresentation(scope)).tagline, 'Child tagline', 'Rolling back 113 restores the original 112 tagline read.');
    await transaction({ networkId, siteId }, async (client) => {
      assert.equal((await client.query('SELECT 1 FROM assets WHERE id=$1', [primaryLogoId])).rowCount, 1, 'Original public reads cannot see the child style override, so its effective logo remains the primary logo.');
      assert.equal((await assets.active(client, tenant, primaryLogoId, true))?.id, primaryLogoId);
    });
    await transaction({ networkId, siteId, siteAdmin: true }, async (client) => {
      assert.equal((await client.query('SELECT 1 FROM assets WHERE id=$1', [primaryLogoId])).rowCount, 0);
      assert.equal(await assets.active(client, tenant, primaryLogoId, true), undefined, 'Original Site-admin reads see the saved child override and cannot serve an unpublished reset.');
      assert.equal((await assets.active(client, tenant, childLogoId))?.id, childLogoId);
    });
    await transaction({ networkId }, async (client) => assert.equal((await client.query("SELECT 1 FROM setting WHERE network_id=$1 AND setting_key='design.primary_color'", [networkId])).rowCount, 1, 'Rollback restores the original 112 Network-only defaults policy.'));
    const original = await readFile(new URL('../../../db/migrations/00112_site_presentation_settings_read.sql', import.meta.url), 'utf8');
    const [originalUp, originalDown] = original.split('-- +migrate Down');
    assert.ok(originalUp && originalDown);
    await fixture.owner.query(originalDown);
    assert.equal((await repository.getPresentation(scope)).tagline, '', 'Removing 112 restores the protected pre-presentation read.');
    await transaction({ networkId, siteId }, async (client) => {
      assert.equal((await client.query('SELECT 1 FROM assets WHERE id=$1', [primaryLogoId])).rowCount, 0);
      assert.equal((await assets.active(client, tenant, childLogoId))?.id, childLogoId);
    });
    await fixture.owner.query(originalUp);
    await fixture.owner.query(up);
    assert.equal((await repository.getPresentation(scope)).tagline, 'Child tagline');
    await transaction({ networkId, siteId }, async (client) => assert.equal((await assets.active(client, tenant, primaryLogoId, true))?.id, primaryLogoId));
    await transaction({ networkId }, async (client) => {
      assert.equal((await client.query('SELECT 1 FROM setting WHERE network_id=$1', [networkId])).rowCount, 0);
      assert.equal((await client.query('SELECT 1 FROM assets WHERE network_id=$1', [networkId])).rowCount, 0);
    });
    await ownerChange("UPDATE setting SET value_text='' WHERE network_id=$1 AND site_id=$2 AND setting_key='tagline'");
    assert.equal((await repository.getPresentation(scope)).tagline, '', 'A saved empty tagline remains empty.');
    await ownerChange("DELETE FROM setting WHERE network_id=$1 AND site_id=$2 AND setting_key='tagline'");
    assert.equal((await repository.getPresentation(scope)).tagline, '', 'A missing tagline does not inherit another Site value.');
    assert.deepEqual(failures, []);
  } finally {
    await fixture.owner.query('ROLLBACK').catch(() => {});
    await fixture.close();
  }
});
