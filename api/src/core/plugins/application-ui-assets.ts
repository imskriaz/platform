import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { PLUGIN_UI_MAX_BYTES } from '@platform/extensions';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { PluginApplicationService } from './application-service.ts';
import type { MarketplacePluginRegistration } from './registry.ts';
import { PluginApplicationConflictError, PluginApplicationForbiddenError, PluginApplicationUnavailableError } from './application-settings.ts';

export class PluginUiAssetUnavailableError extends Error {}

export function pluginUiAssetConfiguration(environment: NodeJS.ProcessEnv = process.env) {
  const maximumReads = Number(environment.PLUGIN_UI_MAX_READS ?? 16);
  if (!Number.isSafeInteger(maximumReads) || maximumReads < 1 || maximumReads > 128) throw new Error('PLUGIN_UI_MAX_READS is outside its bounds.');
  return Object.freeze({ maximumReads });
}

/** Serve bytes only from the signed, verified installation snapshot. Executable
 * UI is reviewed same-origin code; hashing does not make it a sandbox. */
export class PluginUiAssetService {
  readonly #applications: Pick<PluginApplicationService, 'descriptor'>;
  readonly #registrations: ReadonlyMap<string, MarketplacePluginRegistration>;
  readonly #configuration: ReturnType<typeof pluginUiAssetConfiguration>;
  #activeReads = 0;

  constructor(applications: Pick<PluginApplicationService, 'descriptor'>,
    registrations: readonly MarketplacePluginRegistration[], configuration = pluginUiAssetConfiguration()) {
    this.#applications = applications;
    this.#registrations = new Map(registrations.map((registration) => [registration.manifest.key, registration]));
    this.#configuration = configuration;
  }

  async get(context: AdminRequestContext, key: string, generation: string, signal?: AbortSignal): Promise<Response> {
    if (!/^[a-f0-9]{64}$/u.test(generation)) throw new TypeError('The UI generation is invalid.');
    signal?.throwIfAborted();
    const descriptor = await this.#applications.descriptor(context, key);
    const metadata = this.#registrations.get(key)?.ui;
    if (!descriptor.ui || !metadata) throw new PluginApplicationUnavailableError();
    if (metadata.generation !== generation || descriptor.ui.generation !== generation
      || descriptor.ui.sha256 !== metadata.sha256 || descriptor.ui.bytes !== metadata.bytes) throw new PluginApplicationConflictError();
    if (!Number.isSafeInteger(metadata.bytes) || metadata.bytes < 1 || metadata.bytes > PLUGIN_UI_MAX_BYTES
      || !/^[a-f0-9]{64}$/u.test(metadata.sha256)) throw new PluginUiAssetUnavailableError();
    if (this.#activeReads >= this.#configuration.maximumReads) throw new PluginUiAssetUnavailableError();
    this.#activeReads += 1;
    let file: Awaited<ReturnType<typeof fs.open>> | undefined;
    try {
      const root = await fs.realpath(metadata.sourceRoot);
      const entry = await fs.realpath(metadata.entryPath);
      if (!entry.startsWith(`${root}${path.sep}`)) throw new PluginUiAssetUnavailableError();
      const link = await fs.lstat(metadata.entryPath);
      if (!link.isFile() || link.isSymbolicLink()) throw new PluginUiAssetUnavailableError();
      file = await fs.open(entry, 'r');
      const stat = await file.stat();
      if (!stat.isFile() || stat.size !== metadata.bytes) throw new PluginUiAssetUnavailableError();
      const bytes = Buffer.alloc(metadata.bytes);
      let offset = 0;
      while (offset < bytes.byteLength) {
        signal?.throwIfAborted();
        const read = await file.read(bytes, offset, Math.min(64 * 1024, bytes.byteLength - offset), offset);
        if (read.bytesRead === 0) throw new PluginUiAssetUnavailableError();
        offset += read.bytesRead;
      }
      signal?.throwIfAborted();
      if (createHash('sha256').update(bytes).digest('hex') !== metadata.sha256) throw new PluginUiAssetUnavailableError();
      // Re-check activation/removal/version after asynchronous IO. A stale
      // snapshot cannot authorize serving code after a lifecycle mutation.
      const current = await this.#applications.descriptor(context, key);
      if (!current.ui || current.ui.generation !== generation || current.ui.sha256 !== metadata.sha256) throw new PluginApplicationConflictError();
      return new Response(new Uint8Array(bytes), { headers: {
        'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'private, no-store',
        'Content-Length': String(bytes.byteLength), 'X-Content-Type-Options': 'nosniff',
      } });
    } catch (error) {
      if (error instanceof PluginApplicationConflictError || error instanceof PluginApplicationForbiddenError
        || error instanceof PluginApplicationUnavailableError) throw error;
      throw new PluginUiAssetUnavailableError();
    } finally {
      try { await file?.close(); } finally { this.#activeReads -= 1; }
    }
  }
}
