import assert from 'node:assert/strict';
import test from 'node:test';
import { SettingsRepository } from './repository.ts';
import { NetworkSettingsRevisionConflictError } from './errors.ts';
import { testSiteDesignSystem } from '../../testing/site-design-system.mts';
import { InvalidSettingsError } from './validation.ts';
import { AuthenticationRequiredError } from '../auth/principal.ts';
import { AdminPolicyForbiddenError } from '../admin-control/errors.ts';
import type { PoolClient } from 'pg';
import type { SiteDesignSystem } from './types.ts';

const requester = { userId: '9', sessionTokenHash: 'a'.repeat(64) };
const allowedSettings = { allowed: async () => true };
function authenticatedClient(client: { query: (sql: string, values?: unknown[]) => Promise<unknown> }, flags = { platform_admin: false, network_admin: true }): PoolClient {
  return { query: async (sql: string, values?: unknown[]) => {
    if (sql.includes('FROM user_session')) return { rows: [{ expires_at: new Date(Date.now() + 60_000) }], rowCount: 1 };
    if (sql.includes('lock_current_requester')) return { rows: [flags], rowCount: 1 };
    if (sql.includes("set_config('app.is_platform_admin'")) return { rows: [], rowCount: 1 };
    return client.query(sql, values);
  } } as unknown as PoolClient;
}

test('settings repository establishes resolved tenant and authority RLS context', async () => {
  let context: Record<string, unknown> | undefined;
  const client = {
    query: async (sql: string): Promise<{ rows: unknown[]; rowCount: number }> => {
      if (sql.includes('FROM networks')) {
        return { rows: [{ network_name: 'Network', phone: '+8801712345678', locale: 'en', timezone: 'UTC', revision: '7' }], rowCount: 1 };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  const repository = new SettingsRepository(async (value, operation) => {
    context = value;
    return operation(client as never);
  });
  const result = await repository.getNetwork({
    network_id: '3', site_id: '4', platform_admin: false, network_admin: true, site_admin: true,
  });
  assert.deepEqual(result, { network_name: 'Network', phone: '+8801712345678', locale: 'en', timezone: 'UTC', revision: '7' });
  assert.deepEqual(context, {
    networkId: '3', siteId: '4', platformAdmin: false, networkAdmin: true, siteAdmin: true,
  });
});

test('network settings update compares and returns the database revision atomically', async () => {
  let query: { sql: string; values?: unknown[] } | undefined;
  const repository = new SettingsRepository(async (_context, operation) => operation(authenticatedClient({
    query: async (sql: string, values?: unknown[]) => {
      query = { sql, values };
      return {
        rows: [{ network_name: 'Updated', phone: '', locale: 'en', timezone: 'UTC', revision: '9' }],
        rowCount: 1,
      };
    },
  })), [], undefined, undefined, allowedSettings);

  const result = await repository.updateNetwork(
    { network_id: '3', site_id: '4', network_admin: true, request_context: requester },
    { network_name: 'Updated', phone: '', locale: 'en', timezone: 'UTC', revision: '8' },
  );

  assert.match(query?.sql ?? '', /WHERE id = \$1::BIGINT AND revision = \$6::BIGINT/u);
  assert.match(query?.sql ?? '', /revision::TEXT AS revision/u);
  assert.deepEqual(query?.values, ['3', 'Updated', '', 'en', 'UTC', '8']);
  assert.equal(result.revision, '9');
});

test('network settings update reports a typed conflict when its revision is stale', async () => {
  const repository = new SettingsRepository(async (_context, operation) => operation(authenticatedClient({
    query: async () => ({ rows: [], rowCount: 0 }),
  })), [], undefined, undefined, allowedSettings);

  await assert.rejects(
    () => repository.updateNetwork(
      { network_id: '3', site_id: '4', network_admin: true, request_context: requester },
      { network_name: 'Updated', phone: '', locale: 'en', timezone: 'UTC', revision: '8' },
    ),
    NetworkSettingsRevisionConflictError,
  );
});

function siteSettingsFixture(options: { primaryId?: string; primaryIcon?: string | null; inherited?: SiteDesignSystem | null; effective?: SiteDesignSystem; overrides?: Array<{ site_id: string; setting_key: string; value_kind: string; value_text: string | null; value_integer: string | null; value_decimal: string | null }> } = {}) {
  const queries: Array<{ sql: string; values?: unknown[] }> = [];
  const primaryId = options.primaryId ?? '4';
  const repository = new SettingsRepository(async (_context, operation) => operation({
    query: async (sql: string, values?: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('SELECT id FROM sites') && sql.includes('FOR SHARE')) return { rows: [{ id: '4' }], rowCount: 1 };
      if (sql.includes('SUBSTRING(setting_key FROM 15)')) {
        return { rows: [{ locale: 'bn', path_segment: 'bd' }], rowCount: 1 };
      }
      if (sql.includes('FROM site_navigation_placement')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM site_widget_placement')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM site_theme_layout')) return { rows: [], rowCount: 0 };
      if (sql.includes('LEFT JOIN site_presentation')) {
        return { rows: [{ tagline: '', homepage_mode: 'latest_posts', homepage_post_id: null, cover_asset_id: null, cover_url: null, posts_post_id: null, privacy_policy_post_id: null, posts_per_page: 10, category_base: 'topics', tag_base: '', homepage_id: null, homepage_title: null, homepage_slug: null, homepage_body_markdown: null, posts_id: null, posts_title: null, posts_slug: null, posts_body_markdown: null, privacy_id: null, privacy_title: null, privacy_slug: null, privacy_body_markdown: null }], rowCount: 1 };
      }
      if (sql.includes('FROM sites AS site') && sql.includes('site_behavior_settings AS behavior')) return { rows: [{ time_format: 'g:i a', week_starts_on: 1, default_post_category_term_id: null, default_post_format: 'standard', posts_per_page: 10, search_engine_visibility: true, comments_enabled: true, comment_thread_depth: 5 }], rowCount: 1 };
      if (sql.includes('FROM sites AS site')) {
        return {
          rows: [{
            site_title: 'Site',
            tagline: '',
            administration_email: '',
            phone: '',
            status: 'public',
            primary_locale: 'en',
            timezone: 'UTC',
            date_format: 'F j, Y',
            icon_asset_id: null,
            icon_url: null,
            browser_locale_fallback: false,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('AS primary_id,')) {
        return { rows: [{ primary_id: primaryId, primary_icon_asset_id: options.primaryIcon ?? null }], rowCount: 1 };
      }
      if (sql.includes("setting_key LIKE 'design.%'")) {
        return { rows: options.overrides ?? [], rowCount: options.overrides?.length ?? 0 };
      }
      if (sql.includes('effective_site_design_system')) {
        return { rows: [{ design_system: values?.[1] === '4' ? options.effective ?? testSiteDesignSystem : values?.[1] === null ? testSiteDesignSystem : 'inherited' in options ? options.inherited : testSiteDesignSystem }], rowCount: 1 };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  } as never));

  return { queries, read: () => repository.getSite({ network_id: '3', site_id: '4', network_admin: false, site_admin: true }) };
}

test('site settings read returns only explicitly configured language directories for the Site', async () => {
  const { queries, read } = siteSettingsFixture();
  const result = await read();

  assert.deepEqual(result.language_paths, [{ locale: 'bn', path_segment: 'bd' }]);
  assert.match(queries[0]?.sql ?? '', /FOR SHARE/u);
  assert.match(queries.find(({ sql }) => sql.includes('BOOL_OR'))?.sql ?? '', /BOOL_OR\(setting\.value_boolean\)/u);
  const languages = queries.find(({ sql }) => sql.includes('SUBSTRING(setting_key FROM 15)'));
  assert.deepEqual(languages?.values, ['3', '4']);
  assert.match(languages?.sql ?? '', /LEFT\(setting_key, 14\) = 'language_path\.'/u);
  assert.match(languages?.sql ?? '', /LIMIT 101/u);
  assert.equal(result.presentation.homepage_mode, 'latest_posts');
  assert.deepEqual(result.presentation.archive_bases, { category: 'topics', tag: 'tag', author: 'author', search: 'search' });
  assert.equal(result.behavior.posts_per_page, 10);
  assert.deepEqual(result.presentation.widgets, []);
});

test('child Site preview defaults come from the configured primary authority and retain logo inheritance', async () => {
  const inherited = { ...testSiteDesignSystem, primary_color: '#112233', logo_asset_id: '91' };
  const effective = { ...inherited, primary_color: '#ABCDEF', logo_asset_id: '92' };
  const fixture = siteSettingsFixture({ primaryId: '5', inherited, effective, overrides: [
    { site_id: '5', setting_key: 'design.primary_color', value_kind: 'text', value_text: '#112233', value_integer: null, value_decimal: null },
    { site_id: '4', setting_key: 'design.primary_color', value_kind: 'text', value_text: '#ABCDEF', value_integer: null, value_decimal: null },
    { site_id: '4', setting_key: 'design.logo_asset_id', value_kind: 'text', value_text: '92', value_integer: null, value_decimal: null },
  ] });
  const result = await fixture.read();
  assert.deepEqual(result.design_system_defaults, inherited);
  assert.deepEqual(result.design_system, effective);
  assert.equal(result.design_system_overrides.primary_color, '#ABCDEF');
  assert.equal(result.design_system_overrides.secondary_color, null);
  assert.equal(result.design_system_sources.secondary_color, 'default');
  assert.deepEqual(fixture.queries.filter(({ sql }) => sql.includes('effective_site_design_system')).map(({ values }) => values), [['3', '4'], ['3', '5']]);
  await assert.rejects(siteSettingsFixture({ primaryId: '5', inherited: null }).read(), /Network default Site style was not found/u);
});

test('primary Site defaults use canonical factory tokens while a cleared logo uses its Site icon', async () => {
  const effective = { ...testSiteDesignSystem, primary_color: '#112233', logo_asset_id: '92' };
  const fixture = siteSettingsFixture({ primaryIcon: '91', effective });
  const result = await fixture.read();
  assert.deepEqual(result.design_system_defaults, { ...testSiteDesignSystem, logo_asset_id: '91' });
  assert.equal(result.design_system_overrides.primary_color, '#112233');
  assert.equal(result.design_system_is_network_default, true);
  assert.deepEqual(fixture.queries.filter(({ sql }) => sql.includes('effective_site_design_system')).map(({ values }) => values), [['3', '4'], [null, null]]);
});

function presentationFixture() {
  const row: Record<string, unknown> = {
    tagline: 'Saved Site tagline',
    homepage_mode: 'page', homepage_post_id: '12', cover_asset_id: null, cover_url: null,
    posts_post_id: '13', privacy_policy_post_id: '14', posts_per_page: 10, category_base: '', tag_base: '',
    homepage_id: '12', homepage_title: 'Home', homepage_slug: 'home', homepage_body_markdown: 'Home body', homepage_template_key: 'default',
    posts_id: '13', posts_title: 'Posts', posts_slug: 'posts', posts_body_markdown: 'Posts body', posts_template_key: 'page',
    privacy_id: '14', privacy_title: 'Privacy', privacy_slug: 'privacy', privacy_body_markdown: 'Privacy body', privacy_template_key: 'page-feature',
  };
  const queries: Array<{ sql: string; values?: unknown[] }> = [];
  const repository = new SettingsRepository(async (_context, operation) => operation({
    query: async (sql: string, values?: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('FOR SHARE')) return { rows: [{ id: '4' }], rowCount: 1 };
      if (sql.includes('LEFT JOIN site_presentation')) return { rows: [{ ...row }], rowCount: 1 };
      if (sql.includes('FROM site_navigation_placement') || sql.includes('FROM site_widget_placement') || sql.includes('FROM site_theme_layout')) return { rows: [], rowCount: 0 };
      throw new Error('Unexpected presentation query.');
    },
  } as never));
  return { row, queries, read: () => repository.getPresentation({ network_id: '3', site_id: '4' }) };
}

test('presentation projects each selected Page template while retaining the owning settings revision', async () => {
  const fixture = presentationFixture(); const original = await fixture.read();
  assert.equal(original.tagline, 'Saved Site tagline');
  assert.deepEqual(original.homepage_post, { id: '12', title: 'Home', slug: 'home', body_markdown: 'Home body', template_key: 'default' });
  assert.deepEqual(original.posts_post, { id: '13', title: 'Posts', slug: 'posts', body_markdown: 'Posts body', template_key: 'page' });
  assert.deepEqual(original.privacy_policy_post, { id: '14', title: 'Privacy', slug: 'privacy', body_markdown: 'Privacy body', template_key: 'page-feature' });
  assert.match(original.revision, /^[A-Za-z0-9_-]{43}$/u);
  const query = fixture.queries.find(({ sql }) => sql.includes('LEFT JOIN site_presentation'))!;
  assert.deepEqual(query.values, ['3', '4']);
  assert.match(query.sql, /tagline\.network_id = site\.network_id AND tagline\.site_id = site\.id/u);
  assert.match(query.sql, /tagline\.setting_key = 'tagline' AND tagline\.value_kind = 'text'/u);
  assert.match(query.sql, /homepage\.template_key AS homepage_template_key/u);
  assert.match(query.sql, /posts_page\.template_key AS posts_template_key/u);
  assert.match(query.sql, /privacy\.template_key AS privacy_template_key/u);
  for (const alias of ['homepage', 'posts_page', 'privacy']) {
    assert.ok(query.sql.includes(`${alias}.visibility = 'public' AND ${alias}.published_at <= NOW()`),
      `${alias} must exclude private, scheduled and undated Pages even under exact-Site RLS.`);
  }
  fixture.row.homepage_template_key = 'page';
  const changed = await fixture.read();
  assert.equal(changed.homepage_post!.template_key, 'page');
  assert.equal(changed.revision, original.revision, 'Post-owned template edits do not change the Site settings configuration.');
  fixture.row.tagline = 'Updated Site tagline';
  const updatedTagline = await fixture.read();
  assert.equal(updatedTagline.tagline, 'Updated Site tagline');
  assert.equal(updatedTagline.revision, original.revision, 'The tagline retains its owning Site setting rather than a duplicate presentation revision.');
});

test('missing joined Pages remain null and partial Page templates fail instead of becoming default content', async () => {
  const missing = presentationFixture();
  for (const key of ['homepage_id', 'posts_id', 'privacy_id']) missing.row[key] = null;
  const presentation = await missing.read();
  assert.equal(presentation.homepage_post, null); assert.equal(presentation.posts_post, null); assert.equal(presentation.privacy_policy_post, null);
  assert.deepEqual([presentation.homepage_post_id, presentation.posts_post_id, presentation.privacy_policy_post_id], ['12', '13', '14']);
  assert.equal(presentation.revision, (await presentationFixture().read()).revision, 'Missing/ineligible projected content does not rewrite the selected configuration.');
  for (const key of ['homepage_template_key', 'posts_template_key', 'privacy_template_key']) {
    for (const value of [null, undefined]) {
      const partial = presentationFixture(); partial.row[key] = value;
      await assert.rejects(partial.read(), /The Site Page template was not returned/u);
    }
  }
});

test('site settings atomically require the selected primary locale to be active', async () => {
  const queries: string[] = [];
  const repository = new SettingsRepository(async (_context, operation) => operation(authenticatedClient({
    query: async (sql: string) => {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      queries.push(normalized);
      if (normalized.startsWith('SELECT pg_advisory_xact_lock_shared')) return { rows: [], rowCount: 1 };
      if (normalized.includes('FROM network_ancestor_chain')) return { rows: [{ network_id: '3' }], rowCount: 1 };
      if (normalized.startsWith('SELECT id FROM sites')) return { rows: [{ id: '4' }], rowCount: 1 };
      if (normalized.includes('FROM languages AS language')) return { rows: [], rowCount: 0 };
      throw new Error(`unexpected query: ${normalized}`);
    },
  })), [{
    key: 'english', name: 'English', summary: 'English.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'en', flagEmoji: '🇬🇧', pathSegment: 'en', catalogs: [],
  }], undefined, undefined, allowedSettings);

  await assert.rejects(() => repository.updateSite(
    { network_id: '3', site_id: '4', site_admin: true, request_context: requester },
    {
      site_title: 'Site', tagline: '', administration_email: 'admin@example.com', phone: '', status: 'public',
      primary_locale: 'en', language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
      browser_locale_fallback: false,
    },
  ), InvalidSettingsError);
  assert.equal(queries.some((sql) => sql.startsWith('UPDATE sites')), false);
});

test('settings mutation requires the live session and refreshed policy rather than cached administrator flags', async () => {
  const queries: string[] = [];
  const scopes: string[] = [];
  const denied = new SettingsRepository(async (_context, operation) => operation(authenticatedClient({ query: async (sql) => { queries.push(sql); return { rows: [], rowCount: 0 }; } }, { platform_admin: false, network_admin: false })), [], undefined, undefined, {
    allowed: async (actor, scope, capability, action, context, client) => {
      assert.equal(actor.platformAdmin, false); assert.equal(actor.networkAdmin, false);
      assert.equal(capability, 'core.settings'); assert.equal(action, 'manage'); scopes.push(scope.scopeType);
      assert.equal(context?.sessionTokenHash, requester.sessionTokenHash); assert.ok(client);
      return false;
    },
  });
  const input = { network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '1' };
  await assert.rejects(() => denied.updateNetwork({ network_id: '3', site_id: '4', platform_admin: true, request_context: requester }, input), AdminPolicyForbiddenError);
  await assert.rejects(() => denied.updatePermalinks({ network_id: '3', site_id: '4', site_admin: true, request_context: requester }, { structure: '', category_base: '', tag_base: '', revision: 'A'.repeat(43) }), AdminPolicyForbiddenError);
  await assert.rejects(() => denied.updateSite({ network_id: '3', site_id: '4', site_admin: true, request_context: requester }, { site_title: 'Site', tagline: '', administration_email: '', phone: '', status: 'public', primary_locale: 'en', language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null }), AdminPolicyForbiddenError);
  assert.deepEqual(scopes, ['network', 'site', 'site']);
  assert.equal(queries.length, 0);
  await assert.rejects(() => denied.updateNetwork({ network_id: '3', site_id: '4', platform_admin: true }, input), AuthenticationRequiredError);
  const revoked = new SettingsRepository(async (_context, operation) => operation({ query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: false }] : [], rowCount: 0 }) } as never), [], undefined, undefined, allowedSettings);
  await assert.rejects(() => revoked.updateNetwork({ network_id: '3', site_id: '4', request_context: requester }, input), AuthenticationRequiredError);
});

test('settings carry the host lifetime and roll back cancellation or session expiry before commit', async () => {
  const controller = new AbortController(); let reachedCommit = false;
  const repository = new SettingsRepository(async (context, operation) => {
    assert.equal(context.signal, controller.signal); assert.equal(context.sessionTokenHash, requester.sessionTokenHash);
    const result = await operation(authenticatedClient({ query: async () => {
      controller.abort(new Error('cancelled'));
      return { rows: [{ network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '2' }], rowCount: 1 };
    } }));
    context.assertActive?.(); reachedCommit = true; return result;
  }, [], undefined, undefined, allowedSettings);
  await assert.rejects(() => repository.updateNetwork({ network_id: '3', site_id: '4', request_context: { ...requester, signal: controller.signal } },
    { network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '1' }), /cancelled/u);
  assert.equal(reachedCommit, false);
  const expired = new SettingsRepository(async (_context, operation) => operation({ query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: false }] : sql.includes('FROM user_session') ? [{ expires_at: new Date(Date.now() - 1) }] : [], rowCount: 1 }) } as never), [], undefined, undefined, allowedSettings);
  await assert.rejects(() => expired.updateNetwork({ network_id: '3', site_id: '4', request_context: requester },
    { network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '1' }), AuthenticationRequiredError);
});

test('settings follows authentication user-before-session lock order before policy or effects', async () => {
  const order: string[] = [];
  const repository = new SettingsRepository(async (context, operation) => {
    const result = await operation({ query: async (sql: string) => {
      if (sql.includes('lock_current_requester')) { order.push('requester'); return { rows: [{ platform_admin: false, network_admin: false }], rowCount: 1 }; }
      if (sql.includes('FROM user_session')) { order.push('session'); return { rows: [{ expires_at: new Date(Date.now() + 60_000) }], rowCount: 1 }; }
      if (sql.includes('UPDATE networks')) { order.push('effect'); return { rows: [{ network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '2' }], rowCount: 1 }; }
      return { rows: [], rowCount: 1 };
    } } as never);
    context.assertActive?.(); order.push('commit'); return result;
  }, [], undefined, undefined, { allowed: async () => { order.push('policy'); return true; } });
  await repository.updateNetwork({ network_id: '3', site_id: '4', request_context: requester }, { network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '1' });
  assert.deepEqual(order, ['requester', 'session', 'policy', 'effect', 'commit']);
});
