import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Pool, type Client, type PoolClient } from 'pg';
import type { AdminTerm, CreateAdminTermInput, UpdateAdminTermInput } from '@platform/api-client';
import { readOperationQuery, validateOperationResponse } from '@platform/api-client/validation';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { assertTransactionContext, type TransactionContext } from '../../database/pool.ts';
import { RoleCapabilityRegistry } from '../roles/registry.ts';
import { PostgreSQLRolePolicyStore } from '../roles/repository.ts';
import { RoleAuthorizationService } from '../roles/service.ts';
import type { RoleActor } from '../roles/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PostgresAdminTermRepository } from './repository.ts';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { termTable } from './term-table.ts';
import { DefaultAdminTermService } from './service.ts';
import { requireTaxonomyCapability } from './taxonomy-policy.ts';
import { AdminContentConflictError, AdminContentForbiddenError, AdminContentInUseError,
  AdminContentNotFoundError, InvalidAdminContentInputError } from './errors.ts';
import type { AdminTermListInput, AdminTransactionRunner, RoleAuthorization } from './types.ts';

const languages = { list: async () => [
  { locale: 'en', name: 'English', language_key: 'english', flag_emoji: '🇬🇧', path_segment: 'en' },
  { locale: 'bn', name: 'Bangla', language_key: 'bangla', flag_emoji: '🇧🇩', path_segment: 'bn' },
] };
const input = (slug: string, fields: Partial<CreateAdminTermInput> = {}): CreateAdminTermInput => ({
  taxonomy: 'category', locale: 'en', name: slug, slug, ...fields,
});
const replacement = (term: AdminTerm, fields: Partial<UpdateAdminTermInput> = {}): UpdateAdminTermInput => ({
  revision: term.revision, parent_term_id: term.parent_term_id, name: term.name, slug: term.slug,
  description: term.description ?? '', sort_order: term.sort_order, status: term.status, ...fields,
});

test('Terms PostgreSQL acceptance uses real policy, forced RLS, concurrent clients and rollback recovery', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for disposable Terms PostgreSQL acceptance.',
  timeout: 90_000,
}, async (t) => {
  const fixture = await openPostgreSQLTestDatabase();
  const pool = new Pool({ connectionString: fixture.runtimeConnectionString, max: 4,
    connectionTimeoutMillis: 5_000, statement_timeout: 5_000, lock_timeout: 2_000,
    idle_in_transaction_session_timeout: 5_000 });
  let poolFailure: Error | undefined;
  pool.on('error', (error) => { poolFailure ??= error; });
  let acquisitions = 0;
  let effects = 0;
  const active = (context: TransactionContext) => { context.assertActive?.(); context.signal?.throwIfAborted(); };
  const runner = (afterStatement?: (sql: string, values: readonly unknown[]) => void | Promise<void>): AdminTransactionRunner => async (context, operation) => {
    assertTransactionContext(context); active(context);
    acquisitions++;
    const client = await pool.connect();
    let discard = false;
    let connectionFailure: Error | undefined;
    const onError = (error: Error) => { connectionFailure ??= error; discard = true; };
    const assertActive = () => { active(context); if (connectionFailure) throw connectionFailure; };
    client.on('error', onError);
    try {
      assertActive();
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_runtime');
      await client.query(`SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),
        set_config('app.user_id',$3,true),set_config('app.is_platform_admin',$4,true),
        set_config('app.is_network_admin',$5,true),set_config('app.is_site_admin','false',true)`,
      [context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.platformAdmin ?? false), String(context.networkAdmin ?? false)]);
      assertActive();
      const guarded = new Proxy(client, { get(target, key) {
        if (key === 'query') return async (...args: unknown[]) => {
          const sql = String(args[0]);
          const result = await Reflect.apply(target.query, target, args);
          if (/\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+"?term"?(?=\s|\()/iu.test(sql)) effects++;
          await afterStatement?.(sql, Array.isArray(args[1]) ? structuredClone(args[1]) : []);
          return result;
        };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      } });
      const result = await operation(guarded);
      assertActive();
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw error;
    } finally {
      try { client.release(discard); } finally { client.removeListener('error', onError); }
    }
  };
  const run = runner();
  const ownerChange = async <T,>(operation: (client: Client) => Promise<T>): Promise<T> => {
    await fixture.owner.query('BEGIN');
    try {
      await fixture.owner.query("SELECT set_config('app.is_platform_admin','true',true)");
      const result = await operation(fixture.owner);
      await fixture.owner.query('COMMIT');
      return result;
    } catch (error) { await fixture.owner.query('ROLLBACK'); throw error; }
  };
  try {
    await t.test('ORM write mapping matches the migrated columns and forced RLS authority', async () => {
      const columns = await fixture.owner.query<{ name: string; type: string; not_null: boolean; identity: string; default_value: string | null }>(`
        SELECT attribute.attname AS name, format_type(attribute.atttypid, attribute.atttypmod) AS type,
          attribute.attnotnull AS not_null, attribute.attidentity AS identity,
          pg_get_expr(defaults.adbin, defaults.adrelid) AS default_value
        FROM pg_attribute AS attribute
        LEFT JOIN pg_attrdef AS defaults ON defaults.adrelid=attribute.attrelid AND defaults.adnum=attribute.attnum
        WHERE attribute.attrelid='term'::regclass AND attribute.attnum>0 AND NOT attribute.attisdropped
      `);
      const actual = new Map(columns.rows.map(column => [column.name, column]));
      for (const column of getTableConfig(termTable).columns) {
        const migrated = actual.get(column.name);
        assert.ok(migrated, `Missing migrated ORM column: ${column.name}`);
        assert.equal(migrated.type.replace('character varying', 'varchar'), column.getSQLType());
        assert.equal(migrated.not_null, column.notNull);
        if (column.name === 'id') assert.equal(migrated.identity, 'd');
        else if (column.hasDefault) {
          assert.equal(migrated.default_value, typeof column.default === 'number' ? String(column.default) : `'${column.default}'::character varying`);
        }
      }
      const rls = await fixture.owner.query<{ enabled: boolean; forced: boolean }>(
        "SELECT relrowsecurity AS enabled, relforcerowsecurity AS forced FROM pg_class WHERE oid='term'::regclass");
      assert.deepEqual(rls.rows, [{ enabled: true, forced: true }]);
    });
    let userId = '', editorId = '', roleId = '';
    const tenants: TenantContext[] = [];
    await ownerChange(async (owner) => {
      userId = (await owner.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES('terms-owner@example.invalid','Terms owner') RETURNING id::TEXT")).rows[0]!.id;
      editorId = (await owner.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES('terms-editor@example.invalid','Terms editor') RETURNING id::TEXT")).rows[0]!.id;
      for (const [name, parent] of [['parent', null], ['foreign', null], ['child', 0]] as const) {
        const networkId = (await owner.query<{ id: string }>('INSERT INTO networks(name,parent_network_id) VALUES($1,$2) RETURNING id::TEXT',
          [`Terms ${name}`, parent === null ? null : tenants[parent]!.network_id])).rows[0]!.id;
        const url = `https://terms-${name}.example.invalid`;
        const siteId = (await owner.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,$2,$3,true,'public') RETURNING id::TEXT",
          [networkId, `Terms ${name}`, url])).rows[0]!.id;
        await owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,'terms-owner','network_admin','active',NOW())", [networkId, userId]);
        tenants.push({ network_id: networkId, network_name: name, site_id: siteId, site_name: name, site_icon_url: null,
          url, origin: url, path_prefix: '/', scope: 'site', status: 'public' });
      }
      const tenant = tenants[0]!;
      await owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,'terms-editor','member','active',NOW())", [tenant.network_id, editorId]);
      roleId = (await owner.query<{ id: string }>(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,name,description,base_role_key)
        VALUES('site',$1,$2,'custom.taxonomy-editor','defined','Taxonomy editor','','user') RETURNING id::TEXT`, [tenant.network_id, tenant.site_id])).rows[0]!.id;
      await owner.query("INSERT INTO role_capabilities(role_id,capability_key,capability_action,effect) VALUES($1,'core.taxonomy','manage',TRUE)", [roleId]);
      await owner.query("INSERT INTO role_assignments(user_id,role_id,scope_type,network_id,site_id) VALUES($1,$2,'site',$3,$4)", [editorId, roleId, tenant.network_id, tenant.site_id]);
    });
    const [tenant, foreign, child] = tenants as [TenantContext, TenantContext, TenantContext];
    const actor = (scope = tenant): RoleActor => ({ userId, networkId: scope.network_id, networkAdmin: true });
    const context = (scope = tenant, requester = userId): TransactionContext => ({ networkId: scope.network_id, siteId: scope.site_id, userId: requester });
    const roles = new RoleAuthorizationService(new RoleCapabilityRegistry(), new PostgreSQLRolePolicyStore(run));
    const service = (transaction = run, authorization: RoleAuthorization = roles) => new DefaultAdminTermService(new PostgresAdminTermRepository(transaction), authorization, languages);
    const terms = service();
    const list = (scope = tenant, fields: Partial<AdminTermListInput> = {}) => terms.list(scope, actor(scope), {
      ...readOperationQuery('listAdminTerms', new URLSearchParams('taxonomy=category&locale=en')), ...fields,
    } as AdminTermListInput, context(scope));
    const count = (slug: string) => ownerChange(async (owner) => Number((await owner.query<{ count: string }>(
      'SELECT COUNT(*)::TEXT AS count FROM term WHERE slug=$1', [slug])).rows[0]!.count));

    await t.test('ancestor-set policy preserves guarded ancestry across scopes and migration reversal', async () => {
      const migration = await readFile(new URL('../../../db/migrations/00101_term_read_ancestor_set.sql', import.meta.url), 'utf8');
      const [up, down] = migration.split('-- +migrate Down'); assert.ok(up && down);
      const seedIds: string[] = [];
      await ownerChange(async owner => {
        for (const scope of tenants) seedIds.push((await owner.query<{ id: string }>(
          "INSERT INTO term(network_id,taxonomy,locale,name,slug) VALUES($1,'tag','en','Policy parity','policy-parity') RETURNING id::TEXT",
          [scope.network_id])).rows[0]!.id);
      });
      const check = async () => {
        for (const [index, scope] of tenants.entries()) {
          await run(context(scope), async client => {
            const visible = await client.query<{ id: string }>('SELECT id::TEXT AS id FROM term WHERE id=ANY($1::BIGINT[]) ORDER BY id', [seedIds]);
            assert.deepEqual(visible.rows.map(row => row.id).sort(), (index === 2 ? [seedIds[0]!,seedIds[2]!] : [seedIds[index]!]).sort());
            const comparison = await client.query<{ id: string; old_allowed: boolean; allowed: boolean }>(`
              SELECT candidate::TEXT AS id,
                CASE WHEN NULLIF(current_setting('app.network_id',TRUE),'') ~ '^[1-9][0-9]*$'
                  THEN EXISTS (SELECT 1 FROM network_ancestor_chain(NULLIF(current_setting('app.network_id',TRUE),'')::BIGINT) AS ancestor WHERE ancestor.network_id=candidate)
                  ELSE FALSE END AS old_allowed,
                app_network_ancestor_matches(candidate) AS allowed
              FROM unnest($1::BIGINT[]) AS candidate
            `, [tenants.map(value => value.network_id)]);
            for (const row of comparison.rows) assert.equal(row.allowed, row.old_allowed, row.id);
            for (const invalid of ['', 'bad', '0', '9223372036854775807']) {
              await client.query("SELECT set_config('app.network_id',$1,true)", [invalid]);
              assert.equal((await client.query<{ allowed: boolean }>('SELECT app_network_ancestor_matches($1) AS allowed', [scope.network_id])).rows[0]!.allowed, false);
            }
          });
        }
      };
      await check();
      await fixture.owner.query('BEGIN');
      try {
        await fixture.owner.query(down);
        await fixture.owner.query('COMMIT');
      } catch (error) { await fixture.owner.query('ROLLBACK'); throw error; }
      try { await check(); }
      finally {
        await fixture.owner.query('BEGIN');
        try { await fixture.owner.query(up); await fixture.owner.query('COMMIT'); }
        catch (error) { await fixture.owner.query('ROLLBACK'); throw error; }
      }
      await check();
      await run(context(child), async client => {
        const members = await client.query<{ id: string }>('SELECT app_network_ancestor_ids()::TEXT AS id');
        assert.deepEqual(members.rows.map(value => value.id).sort(), [tenant.network_id,child.network_id].sort());
        const grants = await client.query<{ public: boolean }>(`SELECT EXISTS (
          SELECT 1 FROM aclexplode(COALESCE(proacl,acldefault('f',proowner))) AS grant_entry
          WHERE grant_entry.grantee=0 AND grant_entry.privilege_type='EXECUTE'
        ) AS public FROM pg_proc WHERE oid='app_network_ancestor_ids()'::regprocedure`);
        assert.equal(grants.rows[0]!.public, false);
      });
      await ownerChange(async owner => { await owner.query('DELETE FROM term WHERE id=ANY($1::BIGINT[])', [seedIds]); });
    });

    await t.test('runtime role cannot bypass forced row security and CRUD persists canonical defaults', async () => {
      await run(context(), async (client) => {
        const role = (await client.query<{ role: string; rolsuper: boolean; rolbypassrls: boolean }>(
          'SELECT current_user AS role,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0]!;
        assert.deepEqual(role, { role: 'app_runtime', rolsuper: false, rolbypassrls: false });
        const table = (await client.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
          "SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='term'::regclass")).rows[0]!;
        assert.deepEqual(table, { relrowsecurity: true, relforcerowsecurity: true });
      });
      const created = await terms.create(tenant, actor(), input('crud', { name: '  Created  ' }), context());
      validateOperationResponse('createAdminTerm', 201, created);
      assert.equal(created.name, 'Created'); assert.equal(created.description, '');
      assert.equal(created.sort_order, 0); assert.equal(created.parent_term_id, null);
      assert.equal(created.status, 'active'); assert.equal(created.inherited, false);
      assert.deepEqual(await terms.get(tenant, actor(), created.id, context()), created);
      const page = await list(); validateOperationResponse('listAdminTerms', 200, page);
      assert.deepEqual(page.items, [created]); assert.equal(page.page.limit, 50);
      const updated = await terms.update(tenant, actor(), created.id, replacement(created, { name: 'Edited', description: 'Saved', sort_order: 2 }), context());
      validateOperationResponse('updateAdminTerm', 200, updated);
      assert.notEqual(updated.revision, created.revision);
      assert.deepEqual(await service().get(tenant, actor(), created.id, context()), updated);
      await assert.rejects(terms.update(tenant, actor(), created.id, replacement(created), context()), AdminContentConflictError);
      await assert.rejects(terms.delete(tenant, actor(), created.id, created.revision, context()), AdminContentConflictError);
      await terms.delete(tenant, actor(), updated.id, updated.revision, context());
      assert.equal(await count('crud'), 0);
      await assert.rejects(terms.get(tenant, actor(), updated.id, context()), AdminContentNotFoundError);
      await assert.rejects(terms.update(tenant, actor(), updated.id, replacement(updated), context()), AdminContentNotFoundError);
      await assert.rejects(terms.delete(tenant, actor(), updated.id, updated.revision, context()), AdminContentNotFoundError);
    });

    await t.test('ORM mutations preserve maximum BIGINT identity, null description and native date revisions', async () => {
      const id = '9223372036854775807';
      await ownerChange(async owner => {
        await owner.query(`INSERT INTO term(id,network_id,taxonomy,locale,name,slug,description)
          VALUES($1,$2,'category','en','Large identity','orm-large-id','Initial')`, [id, tenant.network_id]);
      });
      const current = await terms.get(tenant, actor(), id, context());
      assert.equal(current.id, id);
      const updated = await terms.update(tenant, actor(), id, replacement(current, { description: '', status: 'inactive' }), context());
      assert.equal(updated.id, id); assert.equal(updated.description, ''); assert.equal(updated.status, 'inactive');
      assert.notEqual(updated.revision, current.revision);
      const native = await ownerChange(async owner => owner.query<{ origin_term_id: string; description: null; updated_at: Date }>(
        'SELECT origin_term_id::TEXT,description,updated_at FROM term WHERE id=$1', [id]));
      assert.equal(native.rows[0]!.origin_term_id, id);
      assert.equal(native.rows[0]!.description, null);
      assert.ok(native.rows[0]!.updated_at instanceof Date);
      assert.equal(updated.updated_at, native.rows[0]!.updated_at.toISOString());
      assert.deepEqual(await service().get(tenant, actor(), id, context()), updated);
      await terms.delete(tenant, actor(), id, updated.revision, context());
      assert.equal(await count('orm-large-id'), 0);
    });

    await t.test('concurrent duplicate creates and stale updates commit exactly one winner without replay', async () => {
      let arrivals = 0;
      let release: () => void = () => {};
      let barrierTimer: ReturnType<typeof setTimeout> | undefined;
      const barrier = new Promise<void>((resolve, reject) => {
        release = resolve;
        barrierTimer = setTimeout(() => reject(new Error('Concurrent Terms clients did not reach their effect boundary.')), 2_500);
      });
      const concurrent = service(runner(async (sql) => {
        if (sql.includes('lock_current_requester(')) {
          if (++arrivals === 4) { clearTimeout(barrierTimer); release(); }
          await barrier;
        }
      }));
      let results: PromiseSettledResult<AdminTerm>[];
      try { results = await Promise.allSettled(Array.from({ length: 4 }, () => concurrent.create(tenant, actor(), input('duplicate'), context()))); }
      finally { clearTimeout(barrierTimer); }
      assert.equal(arrivals, 4);
      const winners = results.filter((result) => result.status === 'fulfilled');
      assert.equal(winners.length, 1); assert.equal(await count('duplicate'), 1);
      for (const result of results) if (result.status === 'rejected') assert.ok(result.reason instanceof AdminContentConflictError);
      const created = winners[0]!.status === 'fulfilled' ? winners[0]!.value : assert.fail('No duplicate-create winner.');
      const changes = await Promise.allSettled(['First edit', 'Second edit'].map((name) => terms.update(tenant, actor(), created.id, replacement(created, { name }), context())));
      assert.equal(changes.filter((result) => result.status === 'fulfilled').length, 1);
      for (const result of changes) if (result.status === 'rejected') assert.ok(result.reason instanceof AdminContentConflictError);
      const persisted = await terms.get(tenant, actor(), created.id, context());
      assert.ok(['First edit', 'Second edit'].includes(persisted.name));
      await assert.rejects(service().create(tenant, actor(), input('duplicate'), context()), AdminContentConflictError);
      assert.equal(await count('duplicate'), 1);
    });

    await t.test('parents, translations, inherited materialization and list filters use owning database rules', async () => {
      const parent = await terms.create(tenant, actor(), input('parent'), context());
      const descendant = await terms.create(tenant, actor(), input('descendant', { parent_term_id: parent.id, sort_order: 5 }), context());
      assert.equal(descendant.parent_term_id, parent.id);
      await assert.rejects(terms.delete(tenant, actor(), parent.id, parent.revision, context()), AdminContentInUseError);
      await assert.rejects(terms.update(tenant, actor(), parent.id, replacement(parent, { parent_term_id: descendant.id }), context()), InvalidAdminContentInputError);
      await assert.rejects(terms.update(tenant, actor(), parent.id, replacement(parent, { parent_term_id: parent.id }), context()), InvalidAdminContentInputError);
      await assert.rejects(terms.create(tenant, actor(), input('invalid-tag', { taxonomy: 'tag', parent_term_id: parent.id }), context()), InvalidAdminContentInputError);
      const translated = await terms.create(tenant, actor(), input('bangla-parent', { locale: 'bn', translation_term_id: parent.id }), context());
      assert.equal(translated.translation_group_id, parent.translation_group_id);
      const translatedPage = await list(tenant, { locale: 'bn' });
      assert.ok(translatedPage.items.some((term) => term.id === translated.id));
      assert.ok(!translatedPage.items.some((term) => term.id === parent.id));
      await assert.rejects(terms.create(tenant, actor(), input('wrong-locale-parent', { parent_term_id: translated.id }), context()), InvalidAdminContentInputError);
      const inactive = await terms.update(tenant, actor(), descendant.id, replacement(descendant, { status: 'inactive' }), context());
      assert.deepEqual((await list(tenant, { status: 'inactive', search: 'descendant' })).items, [inactive]);
      assert.equal((await list(tenant, { search: '%' })).page.total, 0); // LIKE metacharacters are literal search input.
      const ordered = await list();
      const nextPage = await list(tenant, { limit: 1, offset: 1 });
      assert.deepEqual(nextPage.items, ordered.items.slice(1, 2)); assert.equal(nextPage.page.total, ordered.page.total);
      assert.equal((await terms.get(child, actor(child), parent.id, context(child))).inherited, true);
      const localChild = await terms.create(child, actor(child), input('local-child', { parent_term_id: parent.id }), context(child));
      assert.notEqual(localChild.parent_term_id, parent.id);
      const materialized = await terms.get(child, actor(child), localChild.parent_term_id!, context(child));
      assert.equal(materialized.network_id, child.network_id); assert.equal(materialized.inherited, false);
      assert.equal(materialized.translation_group_id, parent.translation_group_id);
      assert.deepEqual(await terms.get(tenant, actor(), parent.id, context()), parent);
    });

    await t.test('foreign tenants are invisible to repository reads and raw runtime writes', async () => {
      const protectedTerm = await terms.create(foreign, actor(foreign), input('foreign-secret'), context(foreign));
      await assert.rejects(terms.get(tenant, actor(), protectedTerm.id, context()), AdminContentNotFoundError);
      await assert.rejects(terms.update(tenant, actor(), protectedTerm.id, replacement(protectedTerm), context()), AdminContentNotFoundError);
      await assert.rejects(terms.create(tenant, actor(), input('foreign-parent', { parent_term_id: protectedTerm.id }), context()), InvalidAdminContentInputError);
      await run(context(), async (client) => {
        assert.equal((await client.query('SELECT id FROM term WHERE id=$1', [protectedTerm.id])).rowCount, 0);
        assert.equal((await client.query("UPDATE term SET name='escaped' WHERE id=$1", [protectedTerm.id])).rowCount, 0);
        assert.equal((await client.query('DELETE FROM term WHERE id=$1', [protectedTerm.id])).rowCount, 0);
      });
      await assert.rejects(run(context(), (client) => client.query("INSERT INTO term(network_id,taxonomy,locale,name,slug) VALUES($1,'category','en','Escaped','escaped')", [foreign.network_id])), { code: '42501' });
      assert.deepEqual(await terms.get(foreign, actor(foreign), protectedTerm.id, context(foreign)), protectedTerm);
    });

    await t.test('current membership and stored role revocation override stale privilege after admission', async () => {
      let revoke: (() => Promise<void>) | undefined;
      const authorization: RoleAuthorization = { allowed: async (...args) => {
        const permitted = await roles.allowed(...args);
        if (!args[5] && permitted && revoke) { const change = revoke; revoke = undefined; await change(); }
        return permitted;
      } };
      const fenced = service(run, authorization);
      revoke = () => ownerChange(async (owner) => { await owner.query("UPDATE user_data SET role='member' WHERE network_id=$1 AND user_id=$2 AND record_type='membership'", [tenant.network_id, userId]); });
      await assert.rejects(fenced.create(tenant, { ...actor(), platformAdmin: true }, input('stale-admin'), context()), AdminContentForbiddenError);
      assert.equal(await count('stale-admin'), 0);
      await ownerChange(async (owner) => { await owner.query("UPDATE user_data SET role='network_admin' WHERE network_id=$1 AND user_id=$2 AND record_type='membership'", [tenant.network_id, userId]); });
      const editor: RoleActor = { userId: editorId, networkId: tenant.network_id };
      await terms.create(tenant, editor, input('editor-allowed'), context(tenant, editorId));
      revoke = () => ownerChange(async (owner) => { await owner.query("UPDATE role_capabilities SET effect=FALSE WHERE role_id=$1 AND capability_key='core.taxonomy' AND capability_action='manage'", [roleId]); });
      await assert.rejects(fenced.create(tenant, editor, input('revoked-role'), context(tenant, editorId)), AdminContentForbiddenError);
      assert.equal(await count('revoked-role'), 0);
      await ownerChange(async (owner) => { await owner.query("UPDATE role_capabilities SET effect=TRUE WHERE role_id=$1", [roleId]); });
      revoke = () => ownerChange(async (owner) => { await owner.query("UPDATE user_data SET status='blocked' WHERE network_id=$1 AND user_id=$2 AND record_type='membership'", [tenant.network_id, editorId]); });
      await assert.rejects(fenced.create(tenant, editor, input('revoked-member'), context(tenant, editorId)), AdminContentForbiddenError);
      assert.equal(await count('revoked-member'), 0);
    });

    await t.test('aborted, expired and foreign trusted contexts cannot acquire or mutate', async () => {
      const before = { acquisitions, effects };
      const cancelled = AbortSignal.abort(new DOMException('Cancelled', 'AbortError'));
      const expired = new Error('Expired Terms request.');
      await assert.rejects(terms.create(tenant, actor(), input('inactive-scope'), { ...context(), signal: cancelled }), (error) => error === cancelled.reason);
      await assert.rejects(terms.create(tenant, actor(), input('inactive-scope'), { ...context(), assertActive: () => { throw expired; } }), (error) => error === expired);
      await assert.rejects(terms.create(tenant, actor(), input('inactive-scope'), context(foreign)), AdminContentForbiddenError);
      await assert.rejects(terms.create(tenant, actor(foreign), input('foreign-actor'), context()), AdminContentForbiddenError);
      assert.deepEqual({ acquisitions, effects }, before);
      assert.equal(await count('inactive-scope'), 0); assert.equal(await count('foreign-actor'), 0);
    });

    await t.test('post-write storage failure, cancellation and expiry roll back; retry uses clean connections', async () => {
      for (const mode of ['storage', 'cancel', 'expiry'] as const) {
        const controller = new AbortController();
        const expired = new Error('Expired before Terms commit.');
        let live = true;
        let fired = false;
        const faulty = service(runner((sql) => {
          if (!fired && /INSERT INTO\s+"?term"?(?=\s|\()/iu.test(sql)) {
            fired = true;
            if (mode === 'storage') throw Object.assign(new Error('Injected disk full.'), { code: '53100' });
            if (mode === 'cancel') controller.abort(new DOMException('Cancelled before commit.', 'AbortError'));
            else live = false;
          }
        }));
        const slug = `rollback-${mode}`;
        await assert.rejects(faulty.create(tenant, actor(), input(slug), { ...context(), signal: controller.signal,
          assertActive: () => { if (!live) throw expired; } }), mode === 'storage' ? { code: '53100' }
            : (error) => error === (mode === 'cancel' ? controller.signal.reason : expired));
        assert.equal(fired, true); assert.equal(await count(slug), 0);
        const recovered = await service().create(tenant, actor(), input(slug), context());
        assert.equal(await count(slug), 1); assert.deepEqual(await terms.get(tenant, actor(), recovered.id, context()), recovered);
      }
    });

    await t.test('captured Terms list/count/get plans stay bounded on 2000 owned hierarchical and inherited terms', async () => {
      const parent = await terms.create(tenant, actor(), input('plan-root'), context());
      await ownerChange(async (owner) => {
        const seeded = await owner.query(`INSERT INTO term(network_id,parent_term_id,taxonomy,locale,name,slug,sort_order,status)
          SELECT $1::BIGINT,CASE WHEN n<=1800 THEN $2::BIGINT ELSE NULL END,
            CASE WHEN n<=1800 THEN 'category' ELSE 'tag' END,'en','Plan term '||n,
            'plan-term-'||LPAD(n::TEXT,4,'0'),n%17,CASE WHEN n%10=0 THEN 'inactive' ELSE 'active' END
          FROM generate_series(1,2000) AS series(n)`, [tenant.network_id, parent.id]);
        assert.equal(seeded.rowCount, 2000);
        await owner.query('ANALYZE term');
      });
      type Statement = { sql: string; values: readonly unknown[] };
      type PlanNode = { 'Node Type': string; Plans?: PlanNode[]; 'Sort Space Type'?: string;
        'Sort Method'?: string; 'Temp Read Blocks'?: number; 'Temp Written Blocks'?: number; 'Disk Usage'?: number };
      const captured: Statement[] = [];
      const measured = service(runner((sql, values) => {
        if (sql.includes('effective_network_terms(')) {
          assert.ok(captured.length < 2, 'A Terms operation must not capture an unbounded read sequence.');
          captured.push({ sql, values });
        }
      }));
      const explain = async (name: string, scope: TenantContext, expected: number) => {
        assert.equal(captured.length, expected, `${name} must capture every real owning repository read.`);
        for (const { sql, values } of captured) {
          // Never EXPLAIN mutation, authorization, context, sequence or lock SQL.
          assert.match(sql, /^\s*(?:WITH effective_terms AS MATERIALIZED|SELECT\b)/u);
          assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|MERGE|CALL|DO|CREATE|ALTER|DROP|TRUNCATE|COPY|LOCK|set_config|nextval|pg_advisory\w*|lock_current_requester)\b|FOR\s+(?:(?:NO\s+KEY|KEY)\s+)?(?:UPDATE|SHARE)|;/iu);
          const result = await run(context(scope), async (client) => {
            // Same current-requester refresh/policy and forced-RLS context as the
            // actual captured service read; these lock queries are not EXPLAINed.
            await requireTaxonomyCapability(roles, scope, actor(scope), 'view', context(scope), client);
            assert.equal((await client.query<{ role: string }>('SELECT current_user AS role')).rows[0]!.role, 'app_runtime');
            return client.query<{ 'QUERY PLAN': { Plan: PlanNode; 'Execution Time': number }[] }>(
              `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${sql}`, [...values]);
          });
          const reports = result.rows[0]?.['QUERY PLAN']; assert.equal(reports?.length, 1);
          const report = reports![0]!; assert.ok(report.Plan);
          const elapsed = report['Execution Time'];
          assert.ok(Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 250, `${name} exceeds the existing 250ms plan budget: ${elapsed}ms.`);
          const nodes: PlanNode[] = [];
          const visit = (node: PlanNode, depth = 0) => {
            assert.ok(depth < 32 && nodes.length < 1024, 'The query plan tree must remain bounded.');
            assert.equal(typeof node['Node Type'], 'string'); nodes.push(node);
            assert.notEqual(node['Sort Space Type']?.toLowerCase(), 'disk', `${name} spilled a sort.`);
            assert.doesNotMatch(node['Sort Method'] ?? '', /external/iu, `${name} used an external sort.`);
            for (const field of ['Temp Read Blocks', 'Temp Written Blocks', 'Disk Usage'] as const) {
              assert.equal(node[field] ?? 0, 0, `${name} spilled ${field}.`);
            }
            for (const childPlan of node.Plans ?? []) visit(childPlan, depth + 1);
          };
          visit(report.Plan);
          const kind = /SELECT COUNT\(\*\)::TEXT AS total/u.test(sql) ? 'count' : values.length === 2 ? 'get' : 'page';
          t.diagnostic(`${name}/${kind}: ${elapsed.toFixed(3)}ms; ${nodes.length} nodes; ${[...new Set(nodes.map((node) => node['Node Type']))].join(' > ')}`);
        }
        captured.length = 0;
      };
      const page = async (name: string, scope: TenantContext, fields: Partial<AdminTermListInput>, total: number, size: number, inherited: boolean) => {
        const result = await measured.list(scope, actor(scope), {
          ...readOperationQuery('listAdminTerms', new URLSearchParams('taxonomy=category&locale=en')),
          search: 'plan-term-', ...fields,
        } as AdminTermListInput, context(scope));
        validateOperationResponse('listAdminTerms', 200, result);
        assert.equal(result.page.total, total); assert.equal(result.items.length, size);
        assert.equal(result.page.limit, fields.limit ?? 50); assert.equal(result.page.offset, fields.offset ?? 0);
        assert.ok(result.items.every((item) => item.inherited === inherited));
        await explain(name, scope, 2);
        return result;
      };
      const first = await page('local/default50/hierarchy', tenant, {}, 1800, 50, false);
      assert.ok(first.items.every((item) => item.parent_term_id === parent.id));
      await page('local/limit100/offset100', tenant, { limit: 100, offset: 100 }, 1800, 100, false);
      const inactive = await page('local/inactive-filter', tenant, { status: 'inactive' }, 180, 50, false);
      assert.ok(inactive.items.every((item) => item.status === 'inactive'));
      const tags = await page('local/tag-active-filter', tenant, { taxonomy: 'tag', status: 'active', limit: 100 }, 180, 100, false);
      assert.ok(tags.items.every((item) => item.taxonomy === 'tag' && item.status === 'active'));
      const inherited = await page('child/inherited100', child, { limit: 100 }, 1800, 100, true);
      for (const [name, scope, id, expectedInheritance] of [
        ['local/get', tenant, first.items[0]!.id, false],
        ['child/inherited-get', child, inherited.items[0]!.id, true],
      ] as const) {
        const found = await measured.get(scope, actor(scope), id, context(scope));
        validateOperationResponse('getAdminTerm', 200, found); assert.equal(found.inherited, expectedInheritance);
        await explain(name, scope, 1);
      }
    });
    // Terms perform no durable queue admission or automatic retries. Reconstructed
    // services above prove committed reconnect visibility; process/server reboot
    // and transport uncertainty remain separate lifecycle acceptance gates.
    assert.equal(poolFailure, undefined);
  } finally {
    try { await pool.end(); } finally { await fixture.close(); }
  }
});
