import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  InstalledMarketplacePackageLoader,
  loadCompiledPackageCatalog,
} from './installed-loader.ts';

const themeRelease = {
  release_id: '4', package_id: '3', package_key: 'community-theme', package_type: 'theme' as const,
  version: '1.2.0', artifact_object_key: 'aa/'.concat('a'.repeat(62)), artifact_sha256: 'a'.repeat(64),
  status: 'staged' as const,
  manifest: {
    key: 'community-theme', type: 'theme' as const, name: 'Community Theme', summary: 'A theme.',
    version: '1.2.0', hostApi: 1, allowedScopes: ['site'] as const, dependencies: [], webEntry: 'web.mjs',
  },
};

const moduleRelease = {
  ...themeRelease,
  release_id: '5', package_id: '5', package_key: 'community-module', package_type: 'module' as const,
  manifest: {
    key: 'community-module', type: 'module' as const, name: 'Community Module', summary: 'A module.',
    version: '1.2.0', hostApi: 1, allowedScopes: ['network'] as const, dependencies: [], serverEntry: 'server.mjs',
  },
};

test('quarantines an installed Theme until its verified web runtime can be compiled', async () => {
  const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
  let transactions = 0;
  const loader = new InstalledMarketplacePackageLoader(
    { async prepareInstallation() { throw new Error('must not prepare'); } },
    async (_context, operation) => {
      transactions += 1;
      return operation({
        async query(sql: string, values: readonly unknown[] = []) {
          if (sql.includes('FROM package_installations')) return { rows: [themeRelease] };
          writes.push({ sql, values });
          return { rows: [] };
        },
      } as never);
    },
  );
  const validated: unknown[] = [];
  const registrations = await loader.load({
    builtInManifests: [],
    validate(items) { validated.push(items); },
  });

  assert.equal(transactions, 2);
  assert.deepEqual(registrations, []);
  assert.equal(validated.length, 0);
  assert.match(writes[0]?.sql ?? '', /status = 'quarantined'/u);
  assert.deepEqual(writes[0]?.values, [['4'], 'web_runtime_unavailable']);
});

test('startup recovery removes only store-owned temporary artifacts before loading packages', async () => {
  let recovered = 0;
  const store = {
    async prepareInstallation() { return { release_path: 'D:/packages/community-theme' }; },
    async recoverTemporaryArtifacts() { recovered += 1; },
  };
  const loader = new InstalledMarketplacePackageLoader(
    store,
    async (_context, operation) => operation({
      async query(sql: string) {
        if (sql.includes('WHERE installation.status')) return { rows: [themeRelease] };
        return { rows: [] };
      },
    } as never),
  );

  await loader.load({ builtInManifests: [], validate() {} });

  assert.equal(recovered, 1);
});

test('quarantines an unavailable dependency using the local numeric-string release ID type', async () => {
  const release = { ...themeRelease, manifest: { ...themeRelease.manifest, dependencies: [{ key: 'forms', version: '2.0.0' }] } };
  const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
  const loader = new InstalledMarketplacePackageLoader(
    { async prepareInstallation() { throw new Error('must not prepare'); } },
    async (_context, operation) => operation({
      async query(sql: string, values: readonly unknown[] = []) {
        if (sql.includes('FROM package_installations')) return { rows: [release] };
        writes.push({ sql, values });
        return { rows: [] };
      },
    } as never),
  );

  const registrations = await loader.load({
    builtInManifests: [{ key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [] }],
    validate() { throw new Error('must not validate'); },
  });

  assert.deepEqual(registrations, []);
  assert.match(writes[0]?.sql ?? '', /status = 'quarantined'/u);
  assert.match(writes[0]?.sql ?? '', /ANY\(\$1::VARCHAR\(40\)\[\]\)/u);
  assert.deepEqual(writes[0]?.values, [['4'], 'dependency_invalid']);
});

test('quarantines a dependency cycle and an independent Theme without a web runtime', async () => {
  const alpha = { ...moduleRelease, release_id: '6', package_key: 'alpha', manifest: { ...moduleRelease.manifest, key: 'alpha', dependencies: [{ key: 'beta', version: '1.2.0' }] } };
  const beta = { ...moduleRelease, release_id: '7', package_key: 'beta', manifest: { ...moduleRelease.manifest, key: 'beta', dependencies: [{ key: 'alpha', version: '1.2.0' }] } };
  let prepared = 0;
  const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
  const loader = new InstalledMarketplacePackageLoader(
    { async prepareInstallation() { prepared += 1; return { release_path: 'D:/packages/community-theme' }; } },
    async (_context, operation) => operation({
      async query(sql: string, values: readonly unknown[] = []) {
        if (sql.includes('FROM package_installations')) return { rows: [alpha, beta, themeRelease] };
        writes.push({ sql, values });
        return { rows: [] };
      },
    } as never),
  );

  const registrations = await loader.load({ builtInManifests: [], validate() {} });
  assert.deepEqual(registrations, []);
  assert.equal(prepared, 0);
  assert.deepEqual(writes[0]?.values, [['6', '7'], 'dependency_invalid']);
  assert.deepEqual(writes[1]?.values, [['4'], 'web_runtime_unavailable']);
});

test('requires an installed server module to export exactly registration', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'alumnicommons-module-'));
  try {
    await writeFile(path.join(directory, 'server.mjs'), 'export const registration = {}; export const extra = true;');
    const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
    const loader = new InstalledMarketplacePackageLoader(
      { async prepareInstallation() { return { release_path: directory }; } },
      async (_context, operation) => operation({
        async query(sql: string, values: readonly unknown[] = []) {
          if (sql.includes('FROM package_installations')) return { rows: [moduleRelease] };
          writes.push({ sql, values });
          return { rows: [] };
        },
      } as never),
    );

    assert.deepEqual(await loader.load({ builtInManifests: [], validate() {} }), []);
    assert.match(writes[0]?.sql ?? '', /status = 'quarantined'/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('quarantines tenant-agnostic Core hooks from installed Modules', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'alumnicommons-module-'));
  try {
    await writeFile(path.join(directory, 'server.mjs'), 'export const registration = { registerCoreHooks() {} };');
    const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
    const loader = new InstalledMarketplacePackageLoader(
      { async prepareInstallation() { return { release_path: directory }; } },
      async (_context, operation) => operation({
        async query(sql: string, values: readonly unknown[] = []) {
          if (sql.includes('FROM package_installations')) return { rows: [moduleRelease] };
          writes.push({ sql, values });
          return { rows: [] };
        },
      } as never),
    );

    assert.deepEqual(await loader.load({ builtInManifests: [], validate() {} }), []);
    assert.deepEqual(writes[0]?.values, ['5', 'load_failed']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('catalog validation does not execute live notification package registrars', async () => {
  let driverRegistrations = 0;
  let connectionRegistrations = 0;
  const installedRegistration = {
    type: 'module' as const,
    manifest: {
      key: 'notification-probe',
      type: 'module' as const,
      name: 'Notification probe',
      summary: 'Verifies side-effect-free package validation.',
      version: '1.0.0',
      hostApi: 1,
      allowedScopes: ['network'] as const,
      dependencies: [],
    },
    registerNotificationDrivers() { driverRegistrations += 1; },
    registerManagedChannelConnections() { connectionRegistrations += 1; },
  };
  const loader = {
    async load(options: {
      validate(registrations: readonly typeof installedRegistration[]): void;
    }) {
      options.validate([installedRegistration]);
      return [installedRegistration];
    },
  };

  const catalog = await loadCompiledPackageCatalog(loader as never);

  assert.equal(driverRegistrations, 0);
  assert.equal(connectionRegistrations, 0);
  assert.equal(catalog.notificationDriverRegistrations().length, 1);
  assert.equal(catalog.managedConnectionRegistrations().length, 1);
});
