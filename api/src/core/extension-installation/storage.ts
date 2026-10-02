import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { FilePluginArtifactStore, FileThemeArtifactStore, FileLanguageArtifactStore,
  type ArtifactStorageControl } from '@platform/marketplace-client';
import { validatePhysicalStorageRoots } from '@platform/marketplace-client/storage';
import { reportRuntimeFailure } from '../platform/runtime-failure.ts';

export class ExtensionStorageCapacityError extends Error { readonly retryable = true; }
export class ExtensionStorageUnavailableError extends Error { readonly retryable = true; }
export type ExtensionStorageConfiguration = Readonly<{ maximumBytes: number; maximumEntries: number;
  maximumSessions: number; scanEntries: number; cleanupEntries: number; timeoutMs: number; operationTimeoutMs: number; settlementGraceMs: number }>;
export function extensionStorageConfiguration(environment: Readonly<NodeJS.ProcessEnv> = process.env): ExtensionStorageConfiguration {
  const integer = (name: string, fallback: number, minimum: number, maximum: number) => {
    const raw = environment[name];
    if (raw !== undefined && !/^[1-9][0-9]{0,12}$/u.test(raw)) throw new Error(`${name} is invalid.`);
    const value = raw === undefined ? fallback : Number(raw);
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error(`${name} is outside its bounds.`);
    return value;
  };
  const maximumEntries = integer('EXTENSION_STORAGE_MAX_ENTRIES', 100_000, 512, 1_000_000);
  return Object.freeze({ maximumBytes: integer('EXTENSION_STORAGE_MAX_BYTES', 4 * 1024 ** 3, 1024 ** 2, 1024 ** 4), maximumEntries,
    maximumSessions: integer('EXTENSION_STORAGE_MAX_SESSIONS', 8, 1, 32),
    scanEntries: maximumEntries * 2, cleanupEntries: integer('EXTENSION_STORAGE_CLEANUP_ENTRIES', 100, 1, 1000),
    timeoutMs: integer('EXTENSION_STORAGE_LOCK_TIMEOUT_MS', 2000, 50, 10_000),
    operationTimeoutMs: integer('EXTENSION_STORAGE_OPERATION_TIMEOUT_MS', 180_000, 50, 600_000),
    settlementGraceMs: integer('EXTENSION_STORAGE_SETTLEMENT_GRACE_MS', 1000, 50, 5000) });
}

type Session = { client: Client; controller: AbortController; settled: Promise<void> };
type Entry = Readonly<{ relative: string; directory: boolean; bytes: number }>;
type Reference = { family: 'plugins' | 'themes' | 'languages'; key: string; version: string; artifact_object_key: string; artifact_sha256: string };
const HASH = /^[a-f0-9]{64}$/u;
const OBJECT = /^[a-f0-9]{2}\/[a-f0-9]{62}$/u;
const UPLOAD = /^[a-f0-9]{2}\/[a-f0-9]{62}\.upload-[a-f0-9-]{36}$/u;
const RELEASE = /^installed\/(plugins|themes|languages)\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?-[a-f0-9]{64})$/u;
const TEMP = /^installed\/(plugins|themes|languages)\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*\/\.install-[a-f0-9-]{36}$/u;

/** One all-family physical authority. Dedicated connections own session
 * locks; returning a public timeout never releases live I/O reservations.
 * Every release row, including retired/quarantined, remains protected. */
export class ExtensionStorageCoordinator implements ArtifactStorageControl {
  readonly configuration: ExtensionStorageConfiguration;
  readonly #environment: Readonly<NodeJS.ProcessEnv>;
  readonly #createClient: () => Client;
  readonly #ownershipLost: () => void;
  readonly #scope = new AsyncLocalStorage<Session>();
  readonly #sessions = new Set<Session>();
  readonly #runtimePins = new Set<string>();
  readonly #runtimePinOperations = new Map<string, Promise<void>>();
  #runtimeClient: Client | undefined;
  #runtimeConnecting: Promise<Client> | undefined;
  #root: string | undefined;
  #identity: string | undefined;
  #closed = false;
  #closing: Promise<void> | undefined;
  constructor(environment: Readonly<NodeJS.ProcessEnv> = process.env,
    options: Readonly<{ createClient?: () => Client; ownershipLost?: () => void }> = {}) {
    this.#environment = environment; this.configuration = extensionStorageConfiguration(environment);
    this.#createClient = options.createClient ?? (() => new Client({ connectionString: this.#environment.DATABASE_URL,
      connectionTimeoutMillis: 5000, statement_timeout: 15_000, lock_timeout: this.configuration.timeoutMs }));
    this.#ownershipLost = options.ownershipLost ?? (() => reportRuntimeFailure('extension_storage_ownership_lost'));
  }
  async #initialize(): Promise<void> {
    if (this.#identity) return;
    const roots = await validatePhysicalStorageRoots(this.#environment);
    const root = roots.EXTENSION_STORAGE_ROOT;
    await fs.mkdir(root, { recursive: true, mode: 0o750 });
    const actual = await fs.realpath(root);
    this.#root = actual;
    this.#identity = createHash('sha256').update(process.platform === 'win32' ? actual.toLowerCase() : actual).digest('hex');
  }
  async #session<T>(exclusive: boolean, operation: (session: Session) => Promise<T>): Promise<T> {
    if (this.#closed || this.#sessions.size >= this.configuration.maximumSessions) throw new ExtensionStorageUnavailableError('Extension storage is busy.');
    await this.#initialize();
    if (this.#closed || this.#sessions.size >= this.configuration.maximumSessions) throw new ExtensionStorageUnavailableError('Extension storage is busy.');
    if (!this.#environment.DATABASE_URL) throw new ExtensionStorageUnavailableError('Extension storage database is unavailable.');
    const client = this.#createClient();
    let settle!: () => void;
    const session: Session = { client, controller: new AbortController(), settled: new Promise<void>((resolve) => { settle = resolve; }) };
    this.#sessions.add(session);
    let grace: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => {
      session.controller.abort(new ExtensionStorageUnavailableError('Extension storage operation timed out.'));
      grace = setTimeout(() => this.#ownershipLost(), this.configuration.settlementGraceMs);
    }, this.configuration.operationTimeoutMs);
    const failure = () => { session.controller.abort(new ExtensionStorageUnavailableError('Extension storage ownership was lost.'));
      this.#ownershipLost(); };
    client.on('error', failure);
    try {
      try { await client.connect(); }
      catch (cause) { throw new ExtensionStorageUnavailableError('Extension storage database is unavailable.', { cause }); }
      await client.query("SELECT set_config('app.is_platform_admin', 'true', FALSE)");
      await client.query(exclusive ? 'SELECT pg_advisory_lock(hashtextextended($1, 0))'
        : 'SELECT pg_advisory_lock_shared(hashtextextended($1, 0))', [`extension-storage:${this.#identity}`]);
      session.controller.signal.throwIfAborted();
      const result = await this.#scope.run(session, () => operation(session));
      session.controller.signal.throwIfAborted(); return result;
    } finally {
      // Physical work has settled before ending the owning session.
      clearTimeout(deadline); if (grace) clearTimeout(grace);
      await client.end().catch(() => undefined);
      this.#sessions.delete(session);
      settle();
    }
  }
  withPin<T>(operation: () => Promise<T>): Promise<T> {
    const current = this.#scope.getStore();
    if (current) { current.controller.signal.throwIfAborted(); return operation(); }
    return this.#session(false, () => operation());
  }
  /** Immutable runtime snapshots may outlive registry refreshes. Keep their
   * physical paths pinned until process shutdown, rather than guessing which
   * lazy UI/catalog consumer has finished with an older snapshot. */
  retainRuntimeRelease(releasePath: string): Promise<void> {
    return this.withPin(() => this.#retainRuntimeRelease(releasePath));
  }
  async #retainRuntimeRelease(releasePath: string): Promise<void> {
    await this.#initialize();
    const actual = await fs.realpath(releasePath);
    const relative = path.relative(this.#root!, actual).split(path.sep).join('/');
    if (!RELEASE.test(relative)) throw new ExtensionStorageUnavailableError('The runtime storage pin is invalid.');
    if (this.#runtimePins.has(relative)) return;
    const pending = this.#runtimePinOperations.get(relative);
    if (pending) return pending;
    if (this.#runtimePins.size + this.#runtimePinOperations.size >= this.configuration.maximumEntries) throw new ExtensionStorageCapacityError('Runtime storage pins are full.');
    const operation = (async () => {
    if (!this.#runtimeConnecting) this.#runtimeConnecting = (async () => {
      if (!this.#environment.DATABASE_URL) throw new ExtensionStorageUnavailableError('Extension storage database is unavailable.');
      const client = this.#createClient();
      client.on('error', () => this.#ownershipLost());
      try { await client.connect(); }
      catch (cause) { await client.end().catch(() => undefined); throw new ExtensionStorageUnavailableError('Runtime storage pin ownership is unavailable.', { cause }); }
      this.#runtimeClient = client;
      return client;
    })();
    let client: Client;
    try { client = await this.#runtimeConnecting; }
    catch (error) { this.#runtimeConnecting = undefined; throw error; }
    // Session locks are visible to every coordinator and remain owned until
    // all runtime consumers settle at process shutdown or process termination.
    await client.query('SELECT pg_advisory_lock_shared(hashtextextended($1, 0))', [`extension-storage-runtime:${this.#identity}:${relative}`]);
    this.#runtimePins.add(relative);
    })();
    this.#runtimePinOperations.set(relative, operation);
    try { await operation; } finally { this.#runtimePinOperations.delete(relative); }
  }
  async withReservation<T>(bytes: number, entries: number, operation: (assertActive: () => void) => Promise<T>): Promise<T> {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || !Number.isSafeInteger(entries) || entries < 0) throw new ExtensionStorageCapacityError('The storage reservation is invalid.');
    return this.withPin(async () => {
      const session = this.#scope.getStore()!; const id = randomUUID(); const client = session.client;
      const assertActive = () => session.controller.signal.throwIfAborted();
      let admitted = false;
      await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [`extension-storage-admission:${this.#identity}`]);
      try {
        assertActive();
        const physical = await this.#scan();
        const reserved = await client.query<{ bytes: string; entries: string }>(`SELECT COALESCE(SUM(reserved_bytes),0)::TEXT AS bytes,
          COALESCE(SUM(reserved_entries),0)::TEXT AS entries FROM extension_storage_reservation WHERE storage_identity=$1`, [this.#identity]);
        const existing = reserved.rows[0];
        const reservedBytes = Number(existing?.bytes); const reservedEntries = Number(existing?.entries);
        if (!Number.isSafeInteger(reservedBytes) || reservedBytes < 0 || !Number.isSafeInteger(reservedEntries) || reservedEntries < 0) throw new ExtensionStorageUnavailableError('Storage occupancy is invalid.');
        const physicalBytes = physical.reduce((total, entry) => total + entry.bytes, 0);
        if (physicalBytes + reservedBytes + bytes > this.configuration.maximumBytes
          || physical.length + reservedEntries + entries > this.configuration.maximumEntries) throw new ExtensionStorageCapacityError('Extension storage is full.');
        await client.query('INSERT INTO extension_storage_reservation(id,storage_identity,reserved_bytes,reserved_entries) VALUES ($1,$2,$3,$4)',
          [id, this.#identity, bytes, entries]);
        admitted = true;
      } finally {
        await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [`extension-storage-admission:${this.#identity}`]);
      }
      try { assertActive(); const result = await operation(assertActive); assertActive(); return result; }
      finally {
        // A failed cleanup leaves physical bytes counted by the next scan;
        // a failed DB settlement leaves the durable reservation fail-closed.
        if (admitted) await client.query('DELETE FROM extension_storage_reservation WHERE id=$1 AND storage_identity=$2', [id, this.#identity]);
      }
    });
  }
  async #scan(): Promise<Entry[]> {
    const root = this.#root!; const result: Entry[] = [];
    const visit = async (relative: string, depth: number) => {
      if (depth > 32) throw new ExtensionStorageUnavailableError('Extension storage depth exceeds its bounds.');
      const directory = path.join(root, ...relative.split('/').filter(Boolean));
      const stream = await fs.opendir(directory);
      try {
        for await (const entry of stream) {
          this.#scope.getStore()?.controller.signal.throwIfAborted();
          if (result.length >= this.configuration.scanEntries) throw new ExtensionStorageUnavailableError('Extension storage inventory exceeds its bounds.');
          const name = relative ? `${relative}/${entry.name}` : entry.name;
          const target = path.join(root, ...name.split('/')); const stat = await fs.lstat(target);
          if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()) || !Number.isSafeInteger(stat.size)) throw new ExtensionStorageUnavailableError('Extension storage contains an unsafe entry.');
          result.push({ relative: name, directory: stat.isDirectory(), bytes: stat.isFile() ? stat.size : 0 });
          if (stat.isDirectory()) await visit(name, depth + 1);
        }
      } finally { await stream.close().catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ERR_DIR_CLOSED') throw error; }); }
    };
    await visit('', 0); return result;
  }
  async recover(): Promise<Readonly<{ removed: number; bytes: number; entries: number }>> {
    return this.#session(true, async ({ client, controller }) => {
      // Direct lifecycle writers also acquire PostgreSQL's RowExclusive
      // relation lock. Hold SHARE until physical deletion settles so references
      // cannot be staged/purged between this read and cleanup.
      await client.query('BEGIN');
      await client.query('LOCK TABLE plugin_installation_releases, theme_installation_releases, language_installation_releases IN SHARE MODE');
      try {
      const scan = await this.#scan();
      // Exclusive physical fence proves all cooperating preparation/admission
      // sessions have settled or terminated. Reconcile occupancy from disk;
      // no reservation is released merely because a timestamp expired.
      const references = await client.query<Reference>(`SELECT 'plugins' AS family, plugin_key AS key, version, artifact_object_key, artifact_sha256 FROM plugin_installation_releases
        UNION ALL SELECT 'themes', theme_key, version, artifact_object_key, artifact_sha256 FROM theme_installation_releases
        UNION ALL SELECT 'languages', language_key, version, artifact_object_key, artifact_sha256 FROM language_installation_releases
        LIMIT $1`, [this.configuration.maximumEntries + 1]);
      if (references.rows.length > this.configuration.maximumEntries) throw new ExtensionStorageUnavailableError('Extension references exceed their bounds.');
      const protectedObjects = new Set<string>(); const protectedReleases = new Set<string>([...this.#runtimePins]);
      for (const reference of references.rows) {
        if (!OBJECT.test(reference.artifact_object_key) || !HASH.test(reference.artifact_sha256)) throw new ExtensionStorageUnavailableError('Extension reference identity is invalid.');
        const release = `installed/${reference.family}/${reference.key}/${reference.version}-${reference.artifact_sha256}`;
        if (!RELEASE.test(release)) throw new ExtensionStorageUnavailableError('Extension reference path is invalid.');
        protectedObjects.add(reference.artifact_object_key); protectedReleases.add(release);
      }
      let removed = 0;
      const doomed: string[] = [];
      for (const entry of scan) {
        const relative = entry.relative;
        if ((!entry.directory && OBJECT.test(relative) && !protectedObjects.has(relative))
          || (!entry.directory && UPLOAD.test(relative))
          || (entry.directory && TEMP.test(relative))
          || (entry.directory && RELEASE.test(relative) && !protectedReleases.has(relative))) doomed.push(relative);
      }
      for (const relative of doomed) {
        if (removed >= this.configuration.cleanupEntries) break;
        controller.signal.throwIfAborted();
        const target = path.resolve(this.#root!, ...relative.split('/'));
        if (!target.startsWith(`${this.#root!}${path.sep}`) || (process.platform === 'win32' ? (await fs.realpath(target)).toLowerCase() !== target.toLowerCase() : await fs.realpath(target) !== target)) throw new ExtensionStorageUnavailableError('Extension cleanup escaped its owning root.');
        // Revalidate all subtree entries immediately before recursive removal.
        const subtree = scan.filter((entry) => entry.relative === relative || entry.relative.startsWith(`${relative}/`));
        for (const entry of subtree) {
          const metadata = await fs.lstat(path.join(this.#root!, ...entry.relative.split('/')));
          if (metadata.isSymbolicLink() || metadata.isDirectory() !== entry.directory || (metadata.isFile() && metadata.size !== entry.bytes)) throw new ExtensionStorageUnavailableError('Extension cleanup inventory changed.');
        }
        let runtimeLocked = false;
        if (RELEASE.test(relative)) {
          const result = await client.query<{ acquired: boolean }>('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired',
            [`extension-storage-runtime:${this.#identity}:${relative}`]);
          if (result.rows[0]?.acquired !== true) continue;
          runtimeLocked = true;
        }
        try { await fs.rm(target, { recursive: true, force: true }); removed += 1; }
        finally { if (runtimeLocked) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))',
          [`extension-storage-runtime:${this.#identity}:${relative}`]); }
      }
      await client.query('DELETE FROM extension_storage_reservation WHERE storage_identity=$1', [this.#identity]);
      const remaining = await this.#scan();
      await client.query('COMMIT');
      return Object.freeze({ removed, bytes: remaining.reduce((total, entry) => total + entry.bytes, 0), entries: remaining.length });
      } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    });
  }
  close(): Promise<void> {
    if (this.#closing) return this.#closing;
    this.#closed = true;
    this.#closing = (async () => {
    await Promise.all([...this.#sessions].map((session) => session.settled));
    await this.#runtimeConnecting?.catch(() => undefined);
    await this.#runtimeClient?.end();
    this.#runtimePins.clear();
    })();
    return this.#closing;
  }
}

let coordinator: ExtensionStorageCoordinator | undefined;
let owningConfiguration: string | undefined;
export function extensionStorage(environment: Readonly<NodeJS.ProcessEnv> = process.env): ExtensionStorageCoordinator {
  const configuration = JSON.stringify([environment.EXTENSION_STORAGE_ROOT, extensionStorageConfiguration(environment)]);
  if (coordinator && owningConfiguration !== configuration) throw new ExtensionStorageUnavailableError('Extension storage configuration changed within a runtime.');
  if (!coordinator) { coordinator = new ExtensionStorageCoordinator(environment); owningConfiguration = configuration; }
  return coordinator;
}
export function managedPluginArtifacts(environment: Readonly<NodeJS.ProcessEnv> = process.env) { return new FilePluginArtifactStore(environment.EXTENSION_STORAGE_ROOT, extensionStorage(environment)); }
export function managedThemeArtifacts(environment: Readonly<NodeJS.ProcessEnv> = process.env) { return new FileThemeArtifactStore(environment.EXTENSION_STORAGE_ROOT, extensionStorage(environment)); }
export function managedLanguageArtifacts(environment: Readonly<NodeJS.ProcessEnv> = process.env) { return new FileLanguageArtifactStore(environment.EXTENSION_STORAGE_ROOT, extensionStorage(environment)); }
export async function closeExtensionStorage(): Promise<void> { await coordinator?.close(); }
