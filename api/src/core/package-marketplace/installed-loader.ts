import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import {
  builtInPackageRegistrations,
  CompiledPackageCatalog,
  compiledPackageCatalog,
  type CompiledModuleRegistration,
  type CompiledPackageRegistration,
} from '../packages/catalog.ts';
import type { PackageManifest } from '../admin-roles-packages/types.ts';
import {
  type MarketplaceArtifactStore,
  type MarketplaceInstallCandidate,
} from '@alumnicommons/marketplace-client';
import {
  artifactRecovery,
  ManagedMarketplaceArtifactStore,
} from './artifacts.ts';

type InstalledReleaseRow = MarketplaceInstallCandidate & { status: 'staged' | 'installed' };
type InstalledLoaderTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: import('pg').PoolClient) => Promise<T>,
) => Promise<T>;

export type InstalledMarketplaceLoaderOptions = {
  builtInManifests: readonly PackageManifest[];
  validate(registrations: readonly CompiledPackageRegistration[]): void;
};

export class InstalledMarketplacePackageLoader {
  readonly #artifacts: Pick<MarketplaceArtifactStore, 'prepareInstallation'>;
  readonly #runTransaction: InstalledLoaderTransactionRunner;

  constructor(
    artifacts: Pick<MarketplaceArtifactStore, 'prepareInstallation'> = new ManagedMarketplaceArtifactStore(),
    runTransaction: InstalledLoaderTransactionRunner = withTransaction,
  ) {
    this.#artifacts = artifacts;
    this.#runTransaction = runTransaction;
  }

  async load(options: InstalledMarketplaceLoaderOptions): Promise<readonly CompiledPackageRegistration[]> {
    const releases = await this.#installedReleases();
    await this.#recoverArtifacts();
    const availableVersions = new Map(options.builtInManifests.map((manifest) => [manifest.key, manifest.version]));
    const registrations: CompiledPackageRegistration[] = [];
    const graph = dependencyOrder(releases, options.builtInManifests);
    await this.#quarantineMany(graph.invalidReleaseIds, 'dependency_invalid');

    for (const release of graph.ordered) {
      try {
        assertCompatible(release, availableVersions);
        const { release_path: releasePath } = await this.#artifacts.prepareInstallation(release);
        const registration = release.package_type === 'module'
          ? await moduleRegistration(release, releasePath)
          : themeRegistration(release);
        options.validate([...registrations, registration]);
        registrations.push(registration);
        availableVersions.set(release.package_key, release.version);
        await this.#recordLoaded(release.release_id);
      } catch (error) {
        console.error(`Installed Marketplace package ${release.package_key} could not be loaded.`, error);
        await this.#quarantine(release.release_id, 'load_failed');
      }
    }
    return Object.freeze(registrations);
  }

  #installedReleases(): Promise<InstalledReleaseRow[]> {
    return this.#runTransaction({ platformAdmin: true }, async (client) => {
      const result = await client.query<InstalledReleaseRow>(`
        SELECT installation.marketplace_release_id AS release_id,
               installation.package_key AS package_id,
               installation.package_key, installation.package_type, installation.version,
               installation.artifact_object_key, installation.artifact_sha256,
               installation.manifest, installation.status
        FROM package_installations AS installation
        WHERE installation.status IN ('staged', 'installed')
        ORDER BY installation.package_key, installation.id
        LIMIT 1001
      `);
      if (result.rows.length > 1_000) throw new Error('Installed Marketplace package limit exceeded.');
      return result.rows;
    });
  }

  #recordLoaded(releaseId: string): Promise<void> {
    return this.#runTransaction({ platformAdmin: true }, async (client) => {
      await client.query(`
        UPDATE package_installations
        SET status = 'installed', restart_required = FALSE, loaded_at = NOW(), diagnostic_code = NULL
        WHERE marketplace_release_id = $1
      `, [releaseId]);
    });
  }

  async #recoverArtifacts(): Promise<void> {
    const recovery = artifactRecovery(this.#artifacts);
    if (!recovery) return;
    await recovery.recoverTemporaryArtifacts();
  }

  #quarantine(releaseId: string, diagnosticCode: string): Promise<void> {
    return this.#runTransaction({ platformAdmin: true }, async (client) => {
      await client.query(`
        UPDATE package_installations
        SET status = 'quarantined', restart_required = TRUE, loaded_at = NULL, diagnostic_code = $2
        WHERE marketplace_release_id = $1
      `, [releaseId, diagnosticCode]);
    });
  }

  #quarantineMany(releaseIds: readonly string[], diagnosticCode: string): Promise<void> {
    if (releaseIds.length === 0) return Promise.resolve();
    return this.#runTransaction({ platformAdmin: true }, async (client) => {
      await client.query(`
        UPDATE package_installations
        SET status = 'quarantined', restart_required = TRUE, loaded_at = NULL, diagnostic_code = $2
        WHERE marketplace_release_id = ANY($1::VARCHAR(40)[])
      `, [releaseIds, diagnosticCode]);
    });
  }
}

export async function loadCompiledPackageCatalog(
  loader = new InstalledMarketplacePackageLoader(),
): Promise<CompiledPackageCatalog> {
  const builtInCatalog = compiledPackageCatalog();
  const installed = await loader.load({
    builtInManifests: builtInCatalog.manifests(),
    validate(registrations) {
      // Notification transport registrars belong to live composition. Executing
      // them here can capture validation-only hosts in package runtime singletons
      // before the API or worker supplies its real environment and transaction runner.
      new CompiledPackageCatalog([...builtInPackageRegistrations, ...registrations]);
    },
  });
  return installed.length === 0
    ? builtInCatalog
    : new CompiledPackageCatalog([...builtInPackageRegistrations, ...installed]);
}

async function moduleRegistration(
  release: MarketplaceInstallCandidate,
  releasePath: string,
): Promise<CompiledModuleRegistration> {
  const entry = release.manifest.serverEntry;
  if (!entry) throw new Error('Installed Module has no server entry.');
  const namespace = await nativeModuleImport(pathToFileURL(path.join(releasePath, entry)).href);
  if (Object.keys(namespace).length !== 1 || !Object.hasOwn(namespace, 'registration')) {
    throw new Error('Installed Module server entry must export exactly registration.');
  }
  const rawContribution = namespace.registration;
  if (!rawContribution || typeof rawContribution !== 'object' || Array.isArray(rawContribution)) {
    throw new Error('Installed Module must export a registration object.');
  }
  const contribution = rawContribution as Record<string, unknown>;
  const allowed = [
    'roleContribution',
    'registerPostTypes',
    'registerBlocks',
    'registerCoreHooks',
    'registerNotificationDrivers',
    'registerManagedChannelConnections',
  ];
  if (Object.keys(contribution).some((key) => !allowed.includes(key))) {
    throw new Error('Installed Module registration contains an unsupported entry.');
  }
  for (const key of allowed.filter((key) => key !== 'roleContribution')) {
    const value = contribution[key];
    if (value !== undefined && typeof value !== 'function') throw new Error('Installed Module registrar is invalid.');
  }
  return {
    type: 'module',
    manifest: { ...packageManifest(release), type: 'module' },
    ...(contribution as Omit<CompiledModuleRegistration, 'type' | 'manifest'>),
  };
}

type InstalledModuleNamespace = Record<string, unknown>;

// The release is external runtime code. Keeping this import inside Node prevents
// the web bundler from replacing an absolute file URL with a build-time lookup.
const nativeModuleImport = Function(
  'specifier',
  'return import(specifier)',
) as (specifier: string) => Promise<InstalledModuleNamespace>;

function themeRegistration(release: MarketplaceInstallCandidate): CompiledPackageRegistration {
  return {
    type: 'theme',
    manifest: {
      ...packageManifest(release),
      type: 'theme',
      theme: { isDefault: false, slotApiVersion: 1 },
    },
  };
}

function packageManifest(release: MarketplaceInstallCandidate) {
  return {
    key: release.package_key,
    name: release.manifest.name,
    summary: release.manifest.summary,
    version: release.version,
    hostApi: release.manifest.hostApi,
    allowedScopes: release.manifest.allowedScopes,
    dependencies: release.manifest.dependencies ?? [],
  };
}

function assertCompatible(
  release: MarketplaceInstallCandidate,
  availableVersions: ReadonlyMap<string, string>,
): void {
  if (release.manifest.hostApi !== 1) throw new Error('Installed package requires an unsupported host API.');
  for (const dependency of release.manifest.dependencies) {
    if (availableVersions.get(dependency.key) !== dependency.version) {
      throw new Error(`Installed package dependency ${dependency.key} is unavailable.`);
    }
  }
}

function dependencyOrder(
  releases: readonly InstalledReleaseRow[],
  builtIns: readonly PackageManifest[],
): { ordered: readonly InstalledReleaseRow[]; invalidReleaseIds: readonly string[] } {
  const builtInVersions = new Map(builtIns.map((manifest) => [manifest.key, manifest.version]));
  const releasesByKey = new Map<string, InstalledReleaseRow[]>();
  for (const release of releases) {
    const matching = releasesByKey.get(release.package_key) ?? [];
    matching.push(release);
    releasesByKey.set(release.package_key, matching);
  }
  const byKey = new Map<string, InstalledReleaseRow>();
  const invalid = new Set<string>();
  for (const [key, matching] of releasesByKey) {
    if (builtInVersions.has(key) || matching.length !== 1) invalid.add(key);
    else byKey.set(key, matching[0]!);
  }

  const ordered: InstalledReleaseRow[] = [];
  const state = new Map<string, 'visiting' | 'valid' | 'invalid'>();
  const visit = (key: string, path: readonly string[]): boolean => {
    if (invalid.has(key) || state.get(key) === 'invalid') return false;
    if (state.get(key) === 'valid' || builtInVersions.has(key)) return true;
    if (state.get(key) === 'visiting') {
      const cycleStart = path.indexOf(key);
      for (const cycleKey of path.slice(cycleStart < 0 ? 0 : cycleStart)) {
        invalid.add(cycleKey);
        state.set(cycleKey, 'invalid');
      }
      return false;
    }
    const release = byKey.get(key);
    if (!release) return false;
    state.set(key, 'visiting');
    for (const dependency of [...release.manifest.dependencies].sort((left, right) => left.key.localeCompare(right.key))) {
      const builtInVersion = builtInVersions.get(dependency.key);
      if (builtInVersion !== undefined) {
        if (builtInVersion !== dependency.version) {
          invalid.add(key);
          state.set(key, 'invalid');
          return false;
        }
        continue;
      }
      const installed = byKey.get(dependency.key);
      if (!installed || installed.version !== dependency.version) {
        invalid.add(key);
        state.set(key, 'invalid');
        return false;
      }
      if (!visit(dependency.key, [...path, key])) {
        invalid.add(key);
        state.set(key, 'invalid');
        return false;
      }
    }
    state.set(key, 'valid');
    ordered.push(release);
    return true;
  };
  for (const key of [...byKey.keys()].sort()) visit(key, []);
  return {
    ordered: Object.freeze(ordered.filter((release) => state.get(release.package_key) === 'valid')),
    invalidReleaseIds: Object.freeze(releases
      .filter((release) => invalid.has(release.package_key) || state.get(release.package_key) === 'invalid')
      .map((release) => release.release_id)),
  };
}
