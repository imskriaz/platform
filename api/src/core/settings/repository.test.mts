import assert from 'node:assert/strict';
import test from 'node:test';
import { SettingsRepository } from './repository.ts';
import { NetworkSettingsRevisionConflictError } from './errors.ts';
import { testSiteDesignSystem } from '../../testing/site-design-system.mts';
import { InvalidSettingsError } from './validation.ts';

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
  const repository = new SettingsRepository(async (_context, operation) => operation({
    query: async (sql: string, values?: unknown[]) => {
      query = { sql, values };
      return {
        rows: [{ network_name: 'Updated', phone: '', locale: 'en', timezone: 'UTC', revision: '9' }],
        rowCount: 1,
      };
    },
  } as never));

  const result = await repository.updateNetwork(
    { network_id: '3', site_id: '4', network_admin: true },
    { network_name: 'Updated', phone: '', locale: 'en', timezone: 'UTC', revision: '8' },
  );

  assert.match(query?.sql ?? '', /WHERE id = \$1::BIGINT AND revision = \$6::BIGINT/u);
  assert.match(query?.sql ?? '', /revision::TEXT AS revision/u);
  assert.deepEqual(query?.values, ['3', 'Updated', '', 'en', 'UTC', '8']);
  assert.equal(result.revision, '9');
});

test('network settings update reports a typed conflict when its revision is stale', async () => {
  const repository = new SettingsRepository(async (_context, operation) => operation({
    query: async () => ({ rows: [], rowCount: 0 }),
  } as never));

  await assert.rejects(
    () => repository.updateNetwork(
      { network_id: '3', site_id: '4', network_admin: true },
      { network_name: 'Updated', phone: '', locale: 'en', timezone: 'UTC', revision: '8' },
    ),
    NetworkSettingsRevisionConflictError,
  );
});

test('site settings read returns only explicitly configured language directories for the Site', async () => {
  const queries: Array<{ sql: string; values?: unknown[] }> = [];
  const repository = new SettingsRepository(async (_context, operation) => operation({
    query: async (sql: string, values?: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('SUBSTRING(setting_key FROM 15)')) {
        return { rows: [{ locale: 'bn', path_segment: 'bd' }], rowCount: 1 };
      }
      if (sql.includes('FROM site_navigation_placement')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM site_widget_placement')) return { rows: [], rowCount: 0 };
      if (sql.includes('LEFT JOIN site_presentation')) {
        return { rows: [{ homepage_mode: 'latest_posts', homepage_post_id: null, cover_asset_id: null, cover_url: null, posts_post_id: null, privacy_policy_post_id: null, posts_per_page: 10, category_base: 'topics', tag_base: '', homepage_id: null, homepage_title: null, homepage_slug: null, homepage_body_markdown: null, posts_id: null, posts_title: null, posts_slug: null, posts_body_markdown: null, privacy_id: null, privacy_title: null, privacy_slug: null, privacy_body_markdown: null }], rowCount: 1 };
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
      if (sql.includes('AS primary_id FROM sites')) {
        return { rows: [{ primary_id: '4' }], rowCount: 1 };
      }
      if (sql.includes("setting_key LIKE 'design.%'")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('effective_site_design_system')) {
        return { rows: [{ design_system: testSiteDesignSystem }], rowCount: 1 };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  } as never));

  const result = await repository.getSite({
    network_id: '3', site_id: '4', network_admin: false, site_admin: true,
  });

  assert.deepEqual(result.language_paths, [{ locale: 'bn', path_segment: 'bd' }]);
  assert.match(queries[0]?.sql ?? '', /BOOL_OR\(setting\.value_boolean\)/u);
  assert.deepEqual(queries[1]?.values, ['3', '4']);
  assert.match(queries[1]?.sql ?? '', /LEFT\(setting_key, 14\) = 'language_path\.'/u);
  assert.match(queries[1]?.sql ?? '', /LIMIT 101/u);
  assert.equal(result.presentation.homepage_mode, 'latest_posts');
  assert.deepEqual(result.presentation.archive_bases, { category: 'topics', tag: 'tag', author: 'author', search: 'search' });
  assert.equal(result.behavior.posts_per_page, 10);
  assert.deepEqual(result.presentation.widgets, [{ widget_key: 'core.important', sidebar_id: 'member.right', position: 0, visible: true }]);
});

test('site settings atomically require the selected primary locale to be active', async () => {
  const queries: string[] = [];
  const repository = new SettingsRepository(async (_context, operation) => operation({
    query: async (sql: string) => {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      queries.push(normalized);
      if (normalized.startsWith('SELECT pg_advisory_xact_lock_shared')) return { rows: [], rowCount: 1 };
      if (normalized.includes('FROM network_ancestor_chain')) return { rows: [{ network_id: '3' }], rowCount: 1 };
      if (normalized.startsWith('SELECT id FROM sites')) return { rows: [{ id: '4' }], rowCount: 1 };
      if (normalized.includes('FROM languages AS language')) return { rows: [], rowCount: 0 };
      throw new Error(`unexpected query: ${normalized}`);
    },
  } as never), [{
    key: 'english', name: 'English', summary: 'English.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'en', flagEmoji: '🇬🇧', pathSegment: 'en',
  }]);

  await assert.rejects(() => repository.updateSite(
    { network_id: '3', site_id: '4', site_admin: true },
    {
      site_title: 'Site', tagline: '', administration_email: 'admin@example.com', phone: '', status: 'public',
      primary_locale: 'en', language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
      browser_locale_fallback: false,
    },
  ), InvalidSettingsError);
  assert.equal(queries.some((sql) => sql.startsWith('UPDATE sites')), false);
});
