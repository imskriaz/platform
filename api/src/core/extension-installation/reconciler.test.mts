import assert from 'node:assert/strict';
import test from 'node:test';
import type { LanguageManifest } from '@platform/extensions';
import {
  ExtensionReleaseLoadError,
  reconcileExtensionReleases,
  type ExtensionReconciliationTransactionRunner,
} from './reconciler.ts';

test('activates staged releases in dependency order and returns the final active snapshot', async () => {
  const database = new MemoryReleaseDatabase([
    release('2', languageManifest('application', '2.0.0', [{ key: 'dependency', version: '1.0.0' }]), 'staged'),
    release('1', languageManifest('dependency', '1.0.0'), 'staged'),
  ]);

  const result = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: [],
    load: async ({ key }) => ({ key }),
    runTransaction: database.runTransaction,
  });

  assert.deepEqual(database.activations, ['dependency', 'application']);
  assert.deepEqual(result.map(({ release }) => `${release.key}@${release.version}`), ['application@2.0.0', 'dependency@1.0.0']);
  assert.deepEqual(database.rows.map(({ key, state }) => `${key}:${state}`).sort(), ['application:active', 'dependency:active']);
});

test('quarantines a staged load failure without replacing the active release', async () => {
  const database = new MemoryReleaseDatabase([
    release('1', languageManifest('sample', '1.0.0'), 'active'),
    release('2', languageManifest('sample', '2.0.0'), 'staged'),
  ]);

  const result = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: [],
    load: async ({ version }) => {
      if (version === '2.0.0') throw new ExtensionReleaseLoadError('catalog.invalid', 'The MO catalog is invalid.');
      return version;
    },
    runTransaction: database.runTransaction,
  });

  assert.equal(database.rows.find(({ id }) => id === '1')?.state, 'active');
  assert.equal(database.rows.find(({ id }) => id === '2')?.state, 'quarantined');
  assert.equal(database.rows.find(({ id }) => id === '2')?.diagnostic_code, 'catalog.invalid');
  assert.deepEqual(result.map(({ release }) => release.version), ['1.0.0']);
});

test('transient worker failures preserve active and staged releases for reconciliation retry', async () => {
  for (const failingState of ['active', 'staged'] as const) {
    const database = new MemoryReleaseDatabase([
      release('1', languageManifest('sample', '1.0.0'), 'active'),
      release('2', languageManifest('sample', '2.0.0'), 'staged'),
    ]);
    const transient = Object.assign(new Error('Resource admission is full.'), { retryable: true });
    await assert.rejects(reconcileExtensionReleases({
      family: 'language', baseManifests: [], runTransaction: database.runTransaction,
      load: async ({ state, version }) => {
        if (state === failingState) throw new ExtensionReleaseLoadError('worker.overloaded', 'Temporarily unavailable.', { cause: transient });
        return version;
      },
    }), /Temporarily unavailable/u);
    assert.deepEqual(database.rows.map(({ state }) => state), ['active', 'staged']);
    assert.deepEqual(database.activations, []);
    const recovered = await reconcileExtensionReleases({ family: 'language', baseManifests: [],
      runTransaction: database.runTransaction, load: async ({ version }) => version });
    assert.deepEqual(recovered.map(({ release }) => release.version), ['2.0.0']);
  }
});

test('storage and database outages defer reconciliation rather than quarantine signed releases', async () => {
  for (const code of ['ENOSPC', 'ENOENT', 'EIO', '53300', '08006', '55P03']) {
    const database = new MemoryReleaseDatabase([release('1', languageManifest('sample', '1.0.0'), 'active')]);
    await assert.rejects(reconcileExtensionReleases({ family: 'language', baseManifests: [], runTransaction: database.runTransaction,
      load: async () => { throw new ExtensionReleaseLoadError('catalog.unavailable', 'Unavailable.', { cause: Object.assign(new Error(), { code }) }); },
    }), /Unavailable/u);
    assert.equal(database.rows[0]?.state, 'active');
  }
});

test('restores the newest loadable retired release after active artifact corruption', async () => {
  const database = new MemoryReleaseDatabase([
    release('1', languageManifest('sample', '1.0.0'), 'retired'),
    release('2', languageManifest('sample', '2.0.0'), 'active'),
  ]);

  const result = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: [],
    load: async ({ version }) => {
      if (version === '2.0.0') throw new Error('corrupt artifact');
      return version;
    },
    runTransaction: database.runTransaction,
  });

  assert.equal(database.rows.find(({ id }) => id === '2')?.state, 'quarantined');
  assert.equal(database.rows.find(({ id }) => id === '2')?.diagnostic_code, 'artifact.invalid');
  assert.equal(database.rows.find(({ id }) => id === '1')?.state, 'active');
  assert.deepEqual(result.map(({ release }) => release.version), ['1.0.0']);
});

test('leaves a valid staged release pending while its exact dependency is unavailable', async () => {
  const database = new MemoryReleaseDatabase([
    release('1', languageManifest('sample', '1.0.0', [{ key: 'missing', version: '1.0.0' }]), 'staged'),
  ]);

  const result = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: [],
    load: async ({ key }) => key,
    runTransaction: database.runTransaction,
  });

  assert.equal(database.rows[0]?.state, 'staged');
  assert.deepEqual(result, []);
});

test('rechecks exact active dependencies inside the serialized activation transaction', async () => {
  const alpha = languageManifest('alpha', '1.0.0');
  const beta = languageManifest('beta', '1.0.0', [{ key: 'alpha', version: '1.0.0' }]);
  const database = new MemoryReleaseDatabase([release('1', alpha, 'active'), release('2', beta, 'staged')]);
  database.hideActiveDependencies = true;
  const result = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: [],
    load: async (item) => item.key,
    runTransaction: database.runTransaction,
  });
  assert.deepEqual(result.map(({ release: item }) => item.key), ['alpha']);
  assert.equal(database.rows.find(({ key }) => key === 'beta')?.state, 'staged');
});

test('quarantines a staged release that conflicts with the complete runtime snapshot', async () => {
  const first = languageManifest('alpha', '1.0.0');
  const second = { ...languageManifest('beta', '1.0.0'), locale: first.locale, pathSegment: 'be' } as LanguageManifest;
  const database = new MemoryReleaseDatabase([release('1', first, 'staged'), release('2', second, 'staged')]);
  const snapshots: string[][] = [];

  const result = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: [],
    load: async ({ manifest }) => manifest,
    validateSnapshot: (manifests) => {
      snapshots.push(manifests.map(({ key }) => key));
      if (new Set(manifests.map(({ locale }) => locale)).size !== manifests.length) throw new Error('duplicate locale');
    },
    runTransaction: database.runTransaction,
  });

  assert.deepEqual(snapshots, [['alpha'], ['alpha', 'beta'], ['alpha']]);
  assert.deepEqual(result.map(({ release }) => release.key), ['alpha']);
  assert.equal(database.rows.find(({ key }) => key === 'beta')?.state, 'quarantined');
  assert.equal(database.rows.find(({ key }) => key === 'beta')?.diagnostic_code, 'registry.conflict');
});

type MutableReleaseRow = {
  id: string;
  key: string;
  marketplace_release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: LanguageManifest;
  state: 'staged' | 'active' | 'quarantined' | 'retired';
  installed_by_user_id: string;
  diagnostic_code?: string;
};

class MemoryReleaseDatabase {
  readonly rows: MutableReleaseRow[];
  readonly activations: string[] = [];
  readonly runTransaction: ExtensionReconciliationTransactionRunner;
  hideActiveDependencies = false;

  constructor(rows: MutableReleaseRow[]) {
    this.rows = rows;
    this.runTransaction = (async <T,>(_context: unknown, operation: (client: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[]; rowCount: number }> }) => Promise<T>) => operation({
      query: (sql, values = []) => this.query(sql, values),
    }) as Promise<T>) as unknown as ExtensionReconciliationTransactionRunner;
  }

  async query(sql: string, values: readonly unknown[]): Promise<{ rows: unknown[]; rowCount: number }> {
    const normalized = sql.replace(/\s+/gu, ' ').trim();
    if (normalized.includes('FROM language_installation_releases AS release') && normalized.includes('release.state = ANY')) {
      const states = values[0] as readonly MutableReleaseRow['state'][];
      const rows = this.rows.filter(({ state }) => states.includes(state)).sort((left, right) => left.key.localeCompare(right.key) || Number(left.id) - Number(right.id));
      return { rows, rowCount: rows.length };
    }
    if (normalized.includes('FROM language_installation_releases AS release') && normalized.includes("release.state = 'retired'")) {
      const rows = this.rows.filter(({ key, state }) => key === values[0] && state === 'retired').sort((left, right) => Number(right.id) - Number(left.id));
      return { rows, rowCount: rows.length };
    }
    if (normalized.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
    if (normalized.startsWith('SELECT language_key AS key, version FROM language_installation_releases')) {
      if (this.hideActiveDependencies) return { rows: [], rowCount: 0 };
      const keys = values[0] as readonly string[];
      const rows = this.rows.filter(({ key, state }) => keys.includes(key) && state === 'active').map(({ key, version }) => ({ key, version }));
      return { rows, rowCount: rows.length };
    }
    if (normalized.startsWith('SELECT state FROM language_installation_releases')) {
      const row = this.rows.find(({ key, id }) => key === values[0] && id === values[1]);
      return { rows: row ? [{ state: row.state }] : [], rowCount: row ? 1 : 0 };
    }
    if (normalized.startsWith("UPDATE language_installation_releases SET state = 'retired'")) {
      let count = 0;
      for (const row of this.rows) if (row.key === values[0] && row.id !== values[1] && row.state === 'active') { row.state = 'retired'; count += 1; }
      return { rows: [], rowCount: count };
    }
    if (normalized.startsWith("UPDATE language_installation_releases SET state = 'active'")) {
      const row = this.rows.find(({ key, id, state }) => key === values[0] && id === values[1] && state === values[2]);
      if (!row) return { rows: [], rowCount: 0 };
      row.state = 'active';
      row.diagnostic_code = undefined;
      this.activations.push(row.key);
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith("UPDATE language_installation_releases SET state = 'quarantined'")) {
      const sourceStates = values[3] as readonly MutableReleaseRow['state'][];
      const row = this.rows.find(({ key, id, state }) => key === values[0] && id === values[1] && sourceStates.includes(state));
      if (!row) return { rows: [], rowCount: 0 };
      row.state = 'quarantined';
      row.diagnostic_code = values[2] as string;
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith('UPDATE language_installations SET updated_at')) return { rows: [], rowCount: 1 };
    throw new Error(`Unexpected SQL: ${normalized}`);
  }
}

function release(id: string, manifest: LanguageManifest, state: MutableReleaseRow['state']): MutableReleaseRow {
  return {
    id,
    key: manifest.key,
    marketplace_release_id: id,
    version: manifest.version,
    artifact_object_key: `${id.padStart(2, '0').slice(-2)}/${id.repeat(62).slice(0, 62)}`,
    artifact_sha256: id.repeat(64).slice(0, 64),
    manifest,
    state,
    installed_by_user_id: '1',
  };
}

function languageManifest(key: string, version: string, dependencies: LanguageManifest['dependencies'] = []): LanguageManifest {
  return {
    key,
    name: key,
    summary: `${key} language`,
    author: 'Publisher',
    version,
    hostApi: 1,
    allowedScopes: ['platform'],
    dependencies,
    catalogs: [],
    locale: key === 'dependency' ? 'de' : key === 'application' ? 'fr' : 'es',
    flagEmoji: key === 'dependency' ? '🇩🇪' : key === 'application' ? '🇫🇷' : '🇪🇸',
    pathSegment: key === 'dependency' ? 'de' : key === 'application' ? 'fr' : 'es',
  };
}
