import assert from 'node:assert/strict';
import test from 'node:test';
import { MarketplaceConflictError } from './errors.ts';
import {
  PostgreSQLLanguageMarketplaceRepository,
  PostgreSQLPluginMarketplaceRepository,
  PostgreSQLThemeMarketplaceRepository,
} from './repository.ts';
import type { MarketplaceDatabaseClient, MarketplaceTransactionRunner } from './types.ts';

type Kind = 'plugin' | 'theme' | 'language';
type GraphRow = {
  extension_key: string;
  version: string;
  dependency_key: string;
  version_requirement: string;
  dependency_release_id: string | null;
  depth: number;
  cycle: boolean;
  continues: boolean;
};

const actor = {
  user_id: '41',
  network_id: '7',
  site_id: '11',
  platform_admin: true,
  network_admin: true,
};

for (const kind of ['plugin', 'theme', 'language'] as const) {
  test(`${kind} approval resolves its complete exact dependency graph without crossing family tables`, async () => {
    const { repository, sql } = scenario(kind, [
      row('root', '1.0.0', 'dependency', '2.0.0', '20'),
      row('dependency', '2.0.0', 'leaf', '3.0.0', '30'),
    ]);

    const release = await repository.review(actor, '10', 'approved', '', {});

    assert.equal(release.status, 'approved');
    const graphQuery = sql.find(statement => statement.includes('WITH RECURSIVE dependency_graph'));
    assert.ok(graphQuery);
    assert.match(graphQuery, new RegExp(`${kind}_marketplace_entries`, 'u'));
    assert.match(graphQuery, new RegExp(`${kind}_marketplace_releases`, 'u'));
    assert.match(graphQuery, new RegExp(`${kind}_marketplace_release_dependencies`, 'u'));
    for (const other of ['plugin', 'theme', 'language'].filter(candidate => candidate !== kind)) {
      assert.doesNotMatch(graphQuery, new RegExp(`${other}_marketplace_`, 'u'));
    }
  });

  test(`${kind} approval fails before mutation when an exact dependency release is unavailable`, async () => {
    const { repository, sql } = scenario(kind, [row('root', '1.0.0', 'missing', '2.1.0', null)]);

    await assert.rejects(
      repository.review(actor, '10', 'approved', '', {}),
      (error: unknown) => error instanceof MarketplaceConflictError
        && error.message === 'The release requires unavailable dependency missing@2.1.0.',
    );

    assert.equal(sql.some(statement => statement.startsWith(`UPDATE ${kind}_marketplace_releases`)), false);
  });

  test(`${kind} approval rejects a dependency cycle before mutation`, async () => {
    const { repository, sql } = scenario(kind, [
      row('root', '1.0.0', 'dependency', '2.0.0', '20'),
      row('dependency', '2.0.0', 'root', '1.0.0', null),
    ]);

    await assert.rejects(
      repository.review(actor, '10', 'approved', '', {}),
      (error: unknown) => error instanceof MarketplaceConflictError
        && error.message === 'The release dependency graph contains a cycle involving root.',
    );

    assert.equal(sql.some(statement => statement.startsWith(`UPDATE ${kind}_marketplace_releases`)), false);
  });
}

test('approval rejects a graph that requires two exact versions of one dependency', async () => {
  const { repository, sql } = scenario('plugin', [
    row('root', '1.0.0', 'shared', '1.0.0', '20'),
    row('root', '1.0.0', 'branch', '1.0.0', '30'),
    row('branch', '1.0.0', 'shared', '2.0.0', '40'),
  ]);

  await assert.rejects(
    repository.review(actor, '10', 'approved', '', {}),
    (error: unknown) => error instanceof MarketplaceConflictError
      && error.message === 'The release dependency graph requires incompatible versions of shared.',
  );

  assert.equal(sql.some(statement => statement.startsWith('UPDATE plugin_marketplace_releases')), false);
});

test('approval fails closed when the dependency graph exceeds its edge bound', async () => {
  const graph = Array.from({ length: 4_097 }, () => row('root', '1.0.0', 'shared', '1.0.0', '20'));
  const { repository, sql } = scenario('plugin', graph);

  await assert.rejects(repository.review(actor, '10', 'approved', '', {}), /supported edge limit/u);

  assert.equal(sql.some(statement => statement.startsWith('UPDATE plugin_marketplace_releases')), false);
});

test('approval fails closed when the dependency graph exceeds its extension bound', async () => {
  const graph = Array.from({ length: 512 }, (_, index) => row('root', '1.0.0', `dependency-${index}`, '1.0.0', String(index + 20)));
  const { repository, sql } = scenario('plugin', graph);

  await assert.rejects(repository.review(actor, '10', 'approved', '', {}), /supported extension limit/u);

  assert.equal(sql.some(statement => statement.startsWith('UPDATE plugin_marketplace_releases')), false);
});

test('approval fails closed when the dependency graph exceeds its depth bound', async () => {
  const edge = { ...row('parent', '1.0.0', 'dependency', '1.0.0', '20'), depth: 64, continues: true };
  const { repository, sql } = scenario('plugin', [edge]);

  await assert.rejects(repository.review(actor, '10', 'approved', '', {}), /supported depth limit/u);

  assert.equal(sql.some(statement => statement.startsWith('UPDATE plugin_marketplace_releases')), false);
});

test('rejection does not require dependency availability', async () => {
  const { repository, sql } = scenario('plugin', [row('root', '1.0.0', 'missing', '2.1.0', null)]);

  const release = await repository.review(actor, '10', 'rejected', 'Not suitable.', {});

  assert.equal(release.status, 'rejected');
  assert.equal(sql.some(statement => statement.includes('WITH RECURSIVE dependency_graph')), false);
});

function row(extensionKey: string, version: string, dependencyKey: string, versionRequirement: string, dependencyReleaseId: string | null): GraphRow {
  return {
    extension_key: extensionKey,
    version,
    dependency_key: dependencyKey,
    version_requirement: versionRequirement,
    dependency_release_id: dependencyReleaseId,
    depth: 1,
    cycle: false,
    continues: false,
  };
}

function scenario(kind: Kind, graph: readonly GraphRow[]) {
  const sql: string[] = [];
  const run: MarketplaceTransactionRunner = async (_context, operation) => operation({
    async query<Row>(statement: string, values?: readonly unknown[]) {
      const normalized = statement.replace(/\s+/gu, ' ').trim();
      sql.push(normalized);
      if (normalized.includes('FOR UPDATE OF entry')) {
        return { rows: [{ entry_id: '1', extension_key: 'root', version: '1.0.0' } as Row] };
      }
      if (normalized.endsWith('FOR UPDATE')) return { rows: [{ version: '1.0.0' } as Row] };
      if (normalized.startsWith(`SELECT version FROM ${kind}_marketplace_releases`)) return { rows: [] };
      if (normalized.startsWith('WITH RECURSIVE dependency_graph')) return { rows: [...graph] as Row[] };
      if (normalized.startsWith(`UPDATE ${kind}_marketplace_releases`)) {
        return {
          rows: [{
            id: '10',
            [`${kind}_id`]: '1',
            version: '1.0.0',
            source_provider: 'upload',
            artifact_sha256: 'a'.repeat(64),
            artifact_size: 100,
            manifest: {},
            status: values?.[1] as 'approved' | 'rejected',
            review_note: null,
            submitted_at: new Date(0).toISOString(),
            reviewed_at: new Date(0).toISOString(),
          } as Row],
        };
      }
      if (normalized.startsWith(`UPDATE ${kind}_marketplace_entries`)) return { rows: [] };
      throw new Error(`Unexpected query: ${normalized}`);
    },
  } satisfies MarketplaceDatabaseClient);
  const repository = kind === 'plugin'
    ? new PostgreSQLPluginMarketplaceRepository(run)
    : kind === 'theme'
      ? new PostgreSQLThemeMarketplaceRepository(run)
      : new PostgreSQLLanguageMarketplaceRepository(run);
  return { repository, sql };
}
