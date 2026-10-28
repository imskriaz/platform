import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { ActiveLanguagesRepository } from './repository.ts';
import { builtInLanguageManifests } from './registry.ts';
import { ActiveLanguagesService } from './service.ts';

test('saved language directories reach public choices without exposing private settings or public writes', {
  skip: !process.env.DATABASE_URL || !process.env.MIGRATION_DATABASE_URL,
  timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const { owner, runtime } = fixture;
  const scopes: { network_id: string; site_id: string }[] = [];
  try {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix = randomUUID();
    const networks: string[] = [];
    for (let index = 0; index < 2; index++) networks.push((await owner.query(
      'INSERT INTO networks(name) VALUES($1) RETURNING id::TEXT', [`Language paths ${suffix} ${index}`])).rows[0].id);
    for (let index = 0; index < 3; index++) {
      const network_id = networks[index === 2 ? 1 : 0]!;
      const site_id = (await owner.query(`INSERT INTO sites(network_id,name,url,is_primary,status)
        VALUES($1,'Language paths',$2,$3,'public') RETURNING id::TEXT`,
      [network_id, `http://language-${suffix}-${index}.localhost:3000`, index !== 1])).rows[0].id as string;
      scopes.push({ network_id, site_id });
      await owner.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text) VALUES
        ($1,$2,'language_path.bn','text',$3),($1,$2,'administration_email','text','private@example.invalid'),
        ($1,$2,'language_pathx.bn','text','private-prefix')`, [network_id, site_id, `directory-${index}`]);
      await owner.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_integer)
        VALUES($1,$2,'language_path.fr','integer',7)`, [network_id, site_id]);
      for (const manifest of builtInLanguageManifests) await owner.query(`INSERT INTO languages(network_id,site_id,language_key,status)
        VALUES($1,$2,$3,'enabled')`, [network_id, site_id, manifest.key]);
    }
    await owner.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text) VALUES
      (NULL,NULL,'language_path.bn','text','private-platform'),($1,NULL,'language_path.bn','text','private-network')`, [networks[0]]);
    for (const manifest of builtInLanguageManifests) await owner.query(`INSERT INTO languages(network_id,site_id,language_key,status)
      VALUES(NULL,NULL,$1,'enabled')`, [manifest.key]);
    await owner.query('COMMIT');
    await runtime.query('BEGIN');
    await runtime.query('SET LOCAL ROLE app_runtime');
    const role = (await runtime.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
    assert.deepEqual(role, { rolsuper: false, rolbypassrls: false });
    const context = async (network = '', site = '') => runtime.query(`SELECT set_config('app.network_id',$1,true),
      set_config('app.site_id',$2,true),set_config('app.user_id','',true),set_config('app.is_platform_admin','false',true),
      set_config('app.is_network_admin','false',true),set_config('app.is_site_admin','false',true)`, [network, site]);
    const repository = new ActiveLanguagesRepository();
    const service = new ActiveLanguagesService(builtInLanguageManifests, repository, async (scope, operation) => {
      await context(scope.networkId, scope.siteId);
      return operation(runtime as unknown as PoolClient);
    });
    for (const [index, scope] of scopes.entries()) {
      const choices = await service.list(scope as TenantContext);
      assert.equal(choices.find(item => item.locale === 'bn')?.path_segment, `directory-${index}`);
      assert.deepEqual((await runtime.query('SELECT setting_key,value_text FROM setting ORDER BY setting_key')).rows,
        [{ setting_key: 'language_path.bn', value_text: `directory-${index}` }]);
    }
    const own = scopes[0]!;
    for (const [network, site] of [['', ''], [own.network_id, ''], [own.network_id, scopes[2]!.site_id], [own.network_id, '999999999']]) {
      await context(network, site);
      assert.equal((await repository.listPathSegments(runtime as unknown as PoolClient, own)).size, 0);
    }
    await context(own.network_id, own.site_id);
    assert.equal((await repository.listPathSegments(runtime as unknown as PoolClient, scopes[1]!)).size, 0);
    assert.equal((await runtime.query("UPDATE setting SET value_text='denied' WHERE setting_key='language_path.bn'")).rowCount, 0);
    assert.equal((await runtime.query("DELETE FROM setting WHERE setting_key='language_path.bn'")).rowCount, 0);
    await runtime.query('SAVEPOINT public_language_write');
    await assert.rejects(runtime.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_text)
      VALUES($1,$2,'language_path.es','text','denied')`, [own.network_id, own.site_id]), { code: '42501' });
    await runtime.query('ROLLBACK TO SAVEPOINT public_language_write');
    assert.equal((await repository.listPathSegments(runtime as unknown as PoolClient, own)).get('bn'), 'directory-0');
    await fixture.ownerFixture(async client => {
      await client.query("SELECT set_config('app.is_platform_admin','true',true)");
      await client.query("UPDATE setting SET value_text='updated-directory' WHERE network_id=$1 AND site_id=$2 AND setting_key='language_path.bn'", [own.network_id, own.site_id]);
    });
    assert.equal((await service.list(own as TenantContext)).find(item => item.locale === 'bn')?.path_segment, 'updated-directory');
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    await owner.query("UPDATE setting SET value_text='rolled-back' WHERE network_id=$1 AND site_id=$2 AND setting_key='language_path.bn'", [own.network_id, own.site_id]);
    assert.equal((await service.list(own as TenantContext)).find(item => item.locale === 'bn')?.path_segment, 'updated-directory');
    await owner.query('ROLLBACK');
    const stale = scopes[1]!;
    for (const [siteStatus, networkStatus] of [['inactive', 'active'], ['public', 'inactive'], ['public', 'active']]) {
      await fixture.ownerFixture(async client => {
        await client.query("SELECT set_config('app.is_platform_admin','true',true)");
        await client.query('UPDATE sites SET status=$2 WHERE id=$1', [stale.site_id, siteStatus]);
        await client.query('UPDATE networks SET status=$2 WHERE id=$1', [stale.network_id, networkStatus]);
      });
      await context(stale.network_id, stale.site_id);
      const paths = await repository.listPathSegments(runtime as unknown as PoolClient, stale);
      assert.equal(paths.get('bn'), siteStatus === 'public' && networkStatus === 'active' ? 'directory-1' : undefined);
    }
    const [up, down] = (await readFile(new URL('../../../db/migrations/00118_site_language_path_read.sql', import.meta.url), 'utf8')).split('-- +migrate Down');
    assert.ok(up && down);
    await fixture.ownerFixture(async client => { await client.query(down); });
    await context(own.network_id, own.site_id);
    assert.equal((await repository.listPathSegments(runtime as unknown as PoolClient, own)).size, 0);
    await fixture.ownerFixture(async client => { await client.query(up); });
    assert.equal((await service.list(own as TenantContext)).find(item => item.locale === 'bn')?.path_segment, 'updated-directory');
  } finally {
    await runtime.query('ROLLBACK').catch(() => undefined);
    await owner.query('ROLLBACK').catch(() => undefined);
    await fixture.close();
  }
});
