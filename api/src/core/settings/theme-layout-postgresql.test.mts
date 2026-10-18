import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Pool, type PoolClient } from 'pg';
import { emptyThemeLayout, parseThemeLayout, type ThemeLayout } from '@platform/extensions/theme-layout';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { assertTransactionContext, type TransactionContext } from '../../database/pool.ts';
import { readThemeLayout, validateThemeLayout, writeThemeLayout } from './theme-layout.ts';
import { builtInThemeManifests, compiledThemeAssets, ThemeRegistry } from '../themes/registry.ts';
import { InvalidSettingsError } from './validation.ts';
import { SitePresentationRevisionConflictError } from './errors.ts';
import { SettingsRepository } from './repository.ts';
import { normalizeSiteSettings } from './validation.ts';
import type { StoredSiteSettings, UpdateSiteSettingsInput } from './types.ts';
import { RoleCapabilityRegistry } from '../roles/registry.ts';
import { PostgreSQLRolePolicyStore } from '../roles/repository.ts';
import { RoleAuthorizationService } from '../roles/service.ts';
import { AuthenticationRequiredError } from '../auth/principal.ts';
import { AdminPolicyForbiddenError } from '../admin-control/errors.ts';

// Only the UUID database owned by the shared harness is changed. Root supplies
// credentials and opt-in; never load .env or mutate a seeded application Site.
const enabled = Boolean(process.env.DATABASE_URL) && process.env.PLATFORM_THEME_LAYOUT_TEST_DISPOSABLE === '1';

test('Theme layout PostgreSQL acceptance proves forced tenancy, relational bounds and rollback recovery', {
  skip: enabled ? false : 'DATABASE_URL and PLATFORM_THEME_LAYOUT_TEST_DISPOSABLE=1 are required for a fresh disposable database.',
  timeout: 120_000,
}, async (suite) => {
  const assets = await compiledThemeAssets();
  const themes = new ThemeRegistry(builtInThemeManifests, new Map(assets.map((asset) => [asset.manifest.key, asset])));
  const fixture = await openPostgreSQLTestDatabase();
  const pool = new Pool({ connectionString: fixture.runtimeConnectionString, max: 4,
    connectionTimeoutMillis: 5_000, statement_timeout: 5_000, lock_timeout: 2_000,
    idle_in_transaction_session_timeout: 5_000, idleTimeoutMillis: 1_000, allowExitOnIdle: true });
  let poolFailure: Error | undefined;
  pool.on('error', (error) => { poolFailure ??= error; });
  const failures: Error[] = [];
  fixture.owner.on('error', (error) => failures.push(error));
  fixture.runtime.on('error', (error) => failures.push(error));
  let networkId = '', siteId = '', foreignSiteId = '', foreignNetworkId = '', foreignNetworkSiteId = '', userId = '';
  const backendIds = new Set<number>();
  const active = (context: TransactionContext) => { context.assertActive?.(); context.signal?.throwIfAborted(); };
  async function transaction<T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>, afterQuery?: (sql: string) => Promise<void> | void): Promise<T> {
    assertTransactionContext(context); active(context);
    const client = await pool.connect();
    let discard = false;
    let connectionFailure: Error | undefined;
    const onError = (error: Error) => { connectionFailure ??= error; discard = true; };
    client.on('error', onError);
    try {
      active(context);
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_runtime');
      await client.query(`SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),
        set_config('app.user_id',$3,true),set_config('app.is_platform_admin',$4,true),
        set_config('app.is_network_admin',$5,true),set_config('app.is_site_admin',$6,true),
        set_config('app.session_token_hash',$7,true)`,
      [context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.platformAdmin ?? false), String(context.networkAdmin ?? false), String(context.siteAdmin ?? false), context.sessionTokenHash ?? '']);
      const role = await client.query<{ safe: boolean; pid: number }>(`SELECT current_user='app_runtime' AND NOT rolsuper AND NOT rolbypassrls AS safe,
        pg_backend_pid() AS pid FROM pg_roles WHERE rolname=current_user`);
      assert.equal(role.rows[0]?.safe, true, 'The runtime fixture must exercise the real restricted role.');
      backendIds.add(role.rows[0]!.pid);
      const guarded = afterQuery ? new Proxy(client, { get(target, key) {
        if (key === 'query') return async (...args: unknown[]) => {
          const result = await Reflect.apply(target.query, target, args);
          await afterQuery(String(args[0]));
          return result;
        };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      } }) : client;
      const result = await operation(guarded);
      active(context);
      if (connectionFailure) throw connectionFailure;
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw error;
    } finally { client.release(discard); client.removeListener('error', onError); }
  }
  const sessionTokenHash = createHash('sha256').update(randomUUID()).digest('hex');
  const scope = (): TransactionContext => ({ networkId, siteId, userId, platformAdmin: true, sessionTokenHash });
  const tenant = () => ({ network_id: networkId, site_id: siteId, platform_admin: true, request_context: scope() });
  const read = () => transaction(scope(), (client) => readThemeLayout(client, tenant()));
  const layout = parseThemeLayout({ version: 1, theme_key: 'twentytwentyfive', theme_version: '1.0.0',
    parts: [{ slot: 'header', template_key: 'header.compact' }, { slot: 'footer', template_key: 'footer.stacked' }],
    responsive: [{ viewport: 'mobile', page_gutter: 12, header_height: 40, content_width: null, navigation_width: null }] });
  const code = (error: unknown) => (error as { code?: string }).code;
  const roles = new RoleAuthorizationService(new RoleCapabilityRegistry(), new PostgreSQLRolePolicyStore(transaction));
  const repository = (afterQuery?: (sql: string) => Promise<void> | void) => new SettingsRepository(
    (context, operation) => transaction(context, operation, afterQuery), [], undefined, themes, roles);
  const replacement = (saved: StoredSiteSettings, next: ThemeLayout, fields: Partial<UpdateSiteSettingsInput> = {}) => normalizeSiteSettings({
    site_title: saved.site_title, tagline: saved.tagline, administration_email: saved.administration_email || 'layout-owner@example.test',
    phone: saved.phone, status: saved.status, primary_locale: saved.primary_locale, language_paths: saved.language_paths,
    timezone: saved.timezone, date_format: saved.date_format, icon_asset_id: saved.icon_asset_id,
    browser_locale_fallback: saved.browser_locale_fallback,
    presentation: { ...saved.presentation, theme_layout: next }, ...fields,
  });
  const ownerChange = async (operation: () => Promise<unknown>) => {
    await fixture.owner.query('BEGIN');
    try { await fixture.owner.query("SELECT set_config('app.is_platform_admin','true',true)"); await operation(); await fixture.owner.query('COMMIT'); }
    catch (error) { await fixture.owner.query('ROLLBACK'); throw error; }
  };
  try {
    await fixture.owner.query('BEGIN');
    await fixture.owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix = randomUUID().replaceAll('-', '');
    networkId = (await fixture.owner.query<{ id: string }>("INSERT INTO networks(name) VALUES('Theme layout acceptance') RETURNING id::TEXT")).rows[0]!.id;
    foreignNetworkId = (await fixture.owner.query<{ id: string }>("INSERT INTO networks(name) VALUES('Theme layout foreign') RETURNING id::TEXT")).rows[0]!.id;
    const sites = (await fixture.owner.query<{ id: string }>(`INSERT INTO sites(network_id,name,url,is_primary,status)
      VALUES($1,'Layout root',$2,true,'public'),($1,'Layout foreign',$3,false,'public'),($4,'Foreign root',$5,true,'public') RETURNING id::TEXT`,
    [networkId, `https://layout-${suffix}.example.test`, `https://layout-${suffix}.example.test/foreign`, foreignNetworkId, `https://layout-foreign-${suffix}.example.test`])).rows;
    [siteId, foreignSiteId, foreignNetworkSiteId] = sites.map((site) => site.id);
    userId = (await fixture.owner.query<{ id: string }>(`INSERT INTO users(email,display_name,is_platform_admin)
      VALUES($1,'Theme layout owner',true) RETURNING id::TEXT`, [`layout-${suffix}@example.test`])).rows[0]!.id;
    await fixture.owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,'layout-owner','member','active',NOW())", [networkId, userId]);
    await fixture.owner.query("INSERT INTO user_session(user_id,token_hash,client_type,expires_at) VALUES($1,$2,'web',clock_timestamp()+INTERVAL '1 hour')", [userId, sessionTokenHash]);
    await fixture.owner.query('COMMIT');

    await suite.test('the new migration reverses and reapplies in its empty owned database', async () => {
      const migration = await readFile(new URL('../../../db/migrations/00102_site_theme_layout.sql', import.meta.url), 'utf8');
      const [up, down] = migration.split('-- +migrate Down');
      assert.ok(up && down);
      await ownerChange(async () => {
        for (const table of ['site_theme_layout', 'site_theme_layout_part', 'site_theme_layout_responsive']) assert.equal((await fixture.owner.query(`SELECT 1 FROM ${table}`)).rowCount, 0);
        await fixture.owner.query(down);
        await fixture.owner.query(up);
      });
    });

    await suite.test('all three relations force RLS and retain bounded primary-key reads', async () => {
      const result = await fixture.owner.query<{ table_name: string; enabled: boolean; forced: boolean }>(`SELECT relname AS table_name, relrowsecurity AS enabled, relforcerowsecurity AS forced
        FROM pg_class WHERE relname=ANY($1::TEXT[]) ORDER BY relname`, [['site_theme_layout', 'site_theme_layout_part', 'site_theme_layout_responsive']]);
      assert.equal(result.rows.length, 3);
      for (const row of result.rows) assert.deepEqual({ enabled: row.enabled, forced: row.forced }, { enabled: true, forced: true });
      assert.deepEqual(await read(), emptyThemeLayout());
      await transaction(scope(), async (client) => { await validateThemeLayout(client, tenant(), layout, emptyThemeLayout(), themes); await writeThemeLayout(client, tenant(), layout); });
      assert.deepEqual(await read(), layout);
      const plan = await transaction(scope(), async (client) => client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT version,theme_key,theme_version FROM site_theme_layout WHERE network_id=$1 AND site_id=$2`, [networkId, siteId]));
      assert.ok(plan.rows[0]['QUERY PLAN'][0].Plan['Plan Rows'] <= 1, 'The canonical identity query is unique and bounded.');
      assert.ok(plan.rows[0]['QUERY PLAN'][0].Plan['Actual Rows'] <= 1, 'The restricted tenant read returns at most one actual layout identity.');
    });

    await suite.test('foreign Site/Network and unscoped clients cannot read or overwrite a layout', async () => {
      for (const foreign of [{ networkId, siteId: foreignSiteId }, { networkId: foreignNetworkId, siteId: foreignNetworkSiteId }, {}]) {
        await transaction(foreign, async (client) => {
          for (const table of ['site_theme_layout', 'site_theme_layout_part', 'site_theme_layout_responsive']) {
            const result = await client.query(`SELECT 1 FROM ${table} WHERE network_id=$1 AND site_id=$2`, [networkId, siteId]);
            assert.equal(result.rowCount, 0);
          }
        });
        await assert.rejects(transaction(foreign, (client) => writeThemeLayout(client, tenant(), layout)), (error: unknown) => code(error) === '42501');
      }
      assert.deepEqual(await read(), layout);
    });

    await suite.test('failed child writes and dependency/storage/cancellation failures roll back the prior definition', async () => {
      const invalid: ThemeLayout[] = [
        { ...layout, parts: [{ slot: 'header', template_key: 'footer.stacked' }] },
        { ...layout, responsive: [{ ...layout.responsive[0]!, page_gutter: 11 }] },
        { ...layout, responsive: [{ ...layout.responsive[0]!, content_width: 1601 }] },
        { ...layout, responsive: [layout.responsive[0]!, layout.responsive[0]!] },
      ];
      for (const candidate of invalid) {
        await assert.rejects(transaction(scope(), (client) => writeThemeLayout(client, tenant(), candidate)), (error: unknown) => ['23514', '23505'].includes(code(error) ?? ''));
        assert.deepEqual(await read(), layout);
      }
      await assert.rejects(transaction(scope(), async (client) => { await writeThemeLayout(client, tenant(), emptyThemeLayout()); throw new Error('storage unavailable'); }), /storage unavailable/u);
      assert.deepEqual(await read(), layout);
      const controller = new AbortController();
      await assert.rejects(transaction({ ...scope(), signal: controller.signal }, async (client) => { await writeThemeLayout(client, tenant(), emptyThemeLayout()); controller.abort(); }), (error: unknown) => error instanceof Error && error.name === 'AbortError');
      assert.deepEqual(await read(), layout);
      await assert.rejects(transaction(scope(), (client) => validateThemeLayout(client, tenant(), { ...layout, theme_version: '9.0.0' }, layout, themes)), SitePresentationRevisionConflictError);
      await assert.rejects(transaction(scope(), (client) => validateThemeLayout(client, tenant(), { ...layout, parts: [{ slot: 'header', template_key: 'header.missing' }] }, layout, themes)), InvalidSettingsError);
      assert.deepEqual(await read(), layout);
    });

    await suite.test('same-value retry and explicit reset retain one identity and clean up child rows', async () => {
      await transaction(scope(), (client) => writeThemeLayout(client, tenant(), layout));
      assert.deepEqual(await read(), layout);
      await transaction(scope(), async (client) => {
        assert.equal((await client.query('SELECT 1 FROM site_theme_layout WHERE network_id=$1 AND site_id=$2', [networkId, siteId])).rowCount, 1);
        await writeThemeLayout(client, tenant(), emptyThemeLayout());
        for (const table of ['site_theme_layout', 'site_theme_layout_part', 'site_theme_layout_responsive']) assert.equal((await client.query(`SELECT 1 FROM ${table} WHERE network_id=$1 AND site_id=$2`, [networkId, siteId])).rowCount, 0);
      });
      assert.deepEqual(await read(), emptyThemeLayout());
    });

    await suite.test('the owning Settings transaction saves/reloads, rejects stale replay and rolls back sibling settings after a later failure', async () => {
      const settings = repository();
      const initial = await settings.getSite(tenant());
      const input = replacement(initial, layout);
      const saved = await settings.updateSite(tenant(), input);
      assert.deepEqual(saved.presentation.theme_layout, layout);
      assert.notEqual(saved.presentation.revision, initial.presentation.revision);
      assert.deepEqual((await settings.getSite(tenant())).presentation.theme_layout, layout);
      await assert.rejects(settings.updateSite(tenant(), input), SitePresentationRevisionConflictError);
      assert.deepEqual((await settings.getSite(tenant())).presentation, saved.presentation);
      const replay = await settings.updateSite(tenant(), replacement(saved, layout));
      assert.equal(replay.presentation.revision, saved.presentation.revision, 'A re-read same-value retry preserves the canonical revision.');
      const invalid = replacement(saved, { ...layout, responsive: [] }, { site_title: 'Uncommitted title',
        presentation: { ...saved.presentation, theme_layout: { ...layout, responsive: [] }, homepage_mode: 'page', homepage_post_id: '9223372036854775807' } });
      await assert.rejects(settings.updateSite(tenant(), invalid), InvalidSettingsError);
      const recovered = await settings.getSite(tenant());
      assert.equal(recovered.site_title, saved.site_title);
      assert.deepEqual(recovered.presentation, saved.presentation, 'A failed later Page validation must roll back the earlier layout DELETE/INSERT.');
    });

    await suite.test('competing same-revision Settings writers serialize one winner and support explicit re-read recovery', async () => {
      const saved = await repository().getSite(tenant());
      const firstLayout = parseThemeLayout({ ...layout, responsive: [{ ...layout.responsive[0]!, page_gutter: 24 }] });
      const secondLayout = parseThemeLayout({ ...layout, responsive: [{ ...layout.responsive[0]!, page_gutter: 36 }] });
      let ready!: () => void, release!: () => void;
      const started = new Promise<void>((resolve) => { ready = resolve; });
      const hold = new Promise<void>((resolve) => { release = resolve; });
      let held = false;
      const first = repository(async (sql) => {
        if (!held && sql.includes('INSERT INTO site_theme_layout (')) { held = true; ready(); await hold; }
      }).updateSite(tenant(), replacement(saved, firstLayout)).then((value) => ({ value }), (error: unknown) => ({ error }));
      let second: Promise<StoredSiteSettings | unknown> | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([started, first.then((result) => { throw 'error' in result ? result.error : new Error('The first writer did not reach the owned partial-write gate.'); }),
          new Promise<void>((_, reject) => { timer = setTimeout(() => reject(new Error('The partial-write gate timed out.')), 3_000); })]);
        if (timer) clearTimeout(timer);
        second = repository().updateSite(tenant(), replacement(saved, secondLayout)).then((value) => value, (error: unknown) => error);
        let blocked = false;
        for (let attempt = 0; attempt < 50 && !blocked; attempt++) {
          // Cross-login pg_stat_activity hides wait metadata. The lock observer
          // used by the command-ledger fixture remains available to this owner.
          blocked = (await fixture.owner.query<{ blocked: boolean }>(`SELECT EXISTS (
            SELECT 1 FROM UNNEST($1::INTEGER[]) AS backend(pid)
            WHERE cardinality(pg_blocking_pids(backend.pid)) > 0
          ) AS blocked`, [[...backendIds]])).rows[0]!.blocked;
          if (!blocked) await new Promise<void>((resolve) => setTimeout(resolve, 20));
        }
        assert.equal(blocked, true, 'The second request must wait on the owning Site write lock.');
        release();
        const winner = await first;
        assert.ok('value' in winner, 'The first writer must commit.');
        assert.ok((await second) instanceof SitePresentationRevisionConflictError);
        const current = await repository().getSite(tenant());
        assert.deepEqual(current.presentation.theme_layout, firstLayout);
        const recovered = await repository().updateSite(tenant(), replacement(current, secondLayout));
        assert.deepEqual(recovered.presentation.theme_layout, secondLayout);
        assert.ok(backendIds.size >= 2, 'Competing writes use independent restricted sessions.');
      } finally {
        if (timer) clearTimeout(timer);
        release();
        await first;
        await second;
      }
    });

    await suite.test('selected Pages project only currently public content and preserve repairable configuration under forced RLS', async () => {
      const selected: string[] = [];
      const candidates: string[] = [];
      await ownerChange(async () => {
        for (let index = 0; index < 6; index++) {
          const targetNetwork = index === 5 ? foreignNetworkId : networkId;
          const targetSite = index === 4 ? foreignSiteId : index === 5 ? foreignNetworkSiteId : siteId;
          const id = (await fixture.owner.query<{ id: string }>(`
            INSERT INTO post (network_id,site_id,locale,post_type,title,slug,body_markdown,status,visibility,published_at,template_key)
            VALUES ($1,$2,'en','page',$3,$4,$5,'published','public',NOW()-INTERVAL '1 day','page-feature') RETURNING id::TEXT`,
          [targetNetwork, targetSite, `Selected Page ${index}`, `selected-page-${index}`, `Private-sensitive body ${index}`])).rows[0]!.id;
          (index < 3 ? selected : candidates).push(id);
        }
      });
      const fields = ['homepage_post_id', 'posts_post_id', 'privacy_policy_post_id'] as const;
      const projections = ['homepage_post', 'posts_post', 'privacy_policy_post'] as const;
      const settings = repository();
      const initial = await settings.getSite(tenant());
      const baseline = await settings.updateSite(tenant(), replacement(initial, initial.presentation.theme_layout!, {
        presentation: { ...initial.presentation, homepage_mode: 'page', homepage_post_id: selected[0]!, posts_post_id: selected[1]!, privacy_policy_post_id: selected[2]! },
      }));
      const publicRead = () => repository().getPresentation({ network_id: networkId, site_id: siteId });
      let eligible = await publicRead();
      for (const [index, key] of projections.entries()) {
        assert.equal(eligible[key]?.id, selected[index]);
        assert.equal(eligible[key]?.template_key, 'page-feature');
        assert.equal(eligible[key]?.body_markdown, `Private-sensitive body ${index}`);
      }
      const changeSelected = (sql: string) => ownerChange(() => fixture.owner.query(`UPDATE post SET ${sql} WHERE id=ANY($1::BIGINT[])`, [selected]));
      for (const change of ["visibility='private'", "published_at=NOW()+INTERVAL '1 day'", 'published_at=NULL']) {
        await changeSelected(change);
        const hidden = await publicRead();
        const admin = await settings.getSite(tenant());
        for (const [index, key] of fields.entries()) assert.equal(hidden[key], selected[index], 'Eligibility changes retain the stored selection for repair.');
        for (const key of projections) { assert.equal(hidden[key], null); assert.equal(admin.presentation[key], null); }
        assert.equal(hidden.revision, baseline.presentation.revision, 'Post-owned eligibility changes do not alter configuration revision.');
        const saved = await settings.updateSite(tenant(), replacement(admin, admin.presentation.theme_layout!, { tagline: 'Recoverable selection' }));
        assert.equal(saved.presentation.revision, hidden.revision, 'Unrelated settings changes preserve an existing unavailable choice.');
        assert.deepEqual(await publicRead(), { ...hidden, tagline: saved.tagline }, 'A fresh read updates public identity while retaining the safe Page projection.');
        eligible = { ...eligible, tagline: saved.tagline };
        await changeSelected("visibility='public',published_at=NOW()-INTERVAL '1 day'");
        assert.deepEqual(await publicRead(), eligible, 'Republishing eligibility restores each selected Page without rewriting settings.');
      }
      const invalid = candidates[0]!;
      const changes = ["visibility='private'", "published_at=NOW()+INTERVAL '1 day'", 'published_at=NULL', "status='draft'", "status='archived'", "post_type='post'"];
      for (const change of changes) {
        await ownerChange(async () => {
          await fixture.owner.query("UPDATE post SET visibility='public',published_at=NOW()-INTERVAL '1 day',status='published',post_type='page' WHERE id=$1", [invalid]);
          await fixture.owner.query(`UPDATE post SET ${change} WHERE id=$1`, [invalid]);
        });
        for (const field of fields) {
          const current = await settings.getSite(tenant());
          await assert.rejects(settings.updateSite(tenant(), replacement(current, current.presentation.theme_layout!, {
            site_title: 'Rejected sibling change', presentation: { ...current.presentation, [field]: invalid },
          })), InvalidSettingsError);
          assert.equal((await settings.getSite(tenant())).site_title, baseline.site_title, 'Rejected selection rolls back sibling settings.');
          assert.deepEqual(await publicRead(), eligible);
        }
      }
      for (const id of [candidates[1]!, candidates[2]!, '9223372036854775807']) {
        for (const field of fields) {
          const current = await settings.getSite(tenant());
          await assert.rejects(settings.updateSite(tenant(), replacement(current, current.presentation.theme_layout!, {
            presentation: { ...current.presentation, [field]: id },
          })), InvalidSettingsError);
        }
      }
      for (const status of ['draft', 'archived']) {
        await changeSelected(`status='${status}'`);
        const cleared = await publicRead();
        assert.equal(cleared.homepage_mode, 'latest_posts');
        for (const key of [...fields, ...projections]) assert.equal(cleared[key], null);
        await changeSelected("status='published'");
        const current = await settings.getSite(tenant());
        await settings.updateSite(tenant(), replacement(current, current.presentation.theme_layout!, { presentation: { ...baseline.presentation, revision: current.presentation.revision } }));
      }
      await ownerChange(() => fixture.owner.query('DELETE FROM post WHERE id=ANY($1::BIGINT[])', [selected]));
      const deleted = await publicRead();
      assert.equal(deleted.homepage_mode, 'latest_posts');
      for (const key of [...fields, ...projections]) assert.equal(deleted[key], null);
      const current = await settings.getSite(tenant());
      await settings.updateSite(tenant(), replacement(current, current.presentation.theme_layout!, { presentation: { ...initial.presentation, revision: current.presentation.revision } }));
    });

    await suite.test('live requester/capability and revoked sessions defeat cached admin flags without effects', async () => {
      const settings = repository();
      const saved = await settings.getSite(tenant());
      const input = replacement(saved, emptyThemeLayout(), { site_title: 'Rejected title' });
      await ownerChange(() => fixture.owner.query('UPDATE users SET is_platform_admin=false WHERE id=$1', [userId]));
      await assert.rejects(settings.updateSite(tenant(), input), AdminPolicyForbiddenError);
      assert.equal((await settings.getSite(tenant())).site_title, saved.site_title);
      assert.deepEqual(await read(), saved.presentation.theme_layout);
      await ownerChange(() => fixture.owner.query('UPDATE users SET is_platform_admin=true WHERE id=$1', [userId]));
      await ownerChange(() => fixture.owner.query('UPDATE user_session SET revoked_at=clock_timestamp() WHERE token_hash=$1', [sessionTokenHash]));
      await assert.rejects(settings.updateSite(tenant(), input), AuthenticationRequiredError);
      assert.deepEqual(await read(), saved.presentation.theme_layout);
      await ownerChange(() => fixture.owner.query("UPDATE user_session SET revoked_at=NULL,expires_at=clock_timestamp()+INTERVAL '1 hour' WHERE token_hash=$1", [sessionTokenHash]));
    });

    await suite.test('actual Settings request cancellation and session expiry before commit restore the last saved presentation', async () => {
      const saved = await repository().getSite(tenant());
      const input = replacement(saved, emptyThemeLayout(), { site_title: 'Cancelled title' });
      const controller = new AbortController();
      let reached = false;
      const cancelled = repository((sql) => { if (sql.startsWith('DELETE FROM site_theme_layout WHERE')) { reached = true; controller.abort(); } });
      await assert.rejects(cancelled.updateSite({ ...tenant(), request_context: { ...scope(), signal: controller.signal } }, input), (error: unknown) => error instanceof Error && error.name === 'AbortError');
      assert.equal(reached, true, 'Cancellation happens after a real layout effect inside the uncommitted transaction.');
      const afterCancel = await repository().getSite(tenant());
      assert.equal(afterCancel.site_title, saved.site_title);
      assert.deepEqual(afterCancel.presentation, saved.presentation);
      let expiresAt!: Date;
      await ownerChange(async () => {
        expiresAt = (await fixture.owner.query<{ expires_at: Date }>("UPDATE user_session SET expires_at=clock_timestamp()+INTERVAL '2500 milliseconds' WHERE token_hash=$1 RETURNING expires_at", [sessionTokenHash])).rows[0]!.expires_at;
      });
      reached = false;
      const expires = repository(async (sql) => {
        if (sql.startsWith('DELETE FROM site_theme_layout WHERE')) { reached = true; await new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, expiresAt.getTime() - Date.now() + 25))); }
      });
      await assert.rejects(expires.updateSite(tenant(), input), AuthenticationRequiredError);
      assert.equal(reached, true, 'Expiry is checked again after the transaction has performed a partial write.');
      assert.deepEqual((await repository().getSite(tenant())).presentation, saved.presentation);
      await ownerChange(() => fixture.owner.query("UPDATE user_session SET expires_at=clock_timestamp()+INTERVAL '1 hour' WHERE token_hash=$1", [sessionTokenHash]));
    });
    assert.equal(poolFailure, undefined);
    assert.deepEqual(failures, []);
  } finally {
    await fixture.owner.query('ROLLBACK').catch(() => {});
    try { await pool.end(); } finally { await fixture.close(); }
  }
});
