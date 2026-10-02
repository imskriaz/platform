import { parsePluginManifest } from '@platform/extensions';
import { ExtensionReleaseLoadError, type InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { withTransaction } from '../../database/pool.ts';
import type { PluginTransactionRunner } from './types.ts';

/** The privileged database executor reads the signed stored declaration itself;
 * callers pass only the immutable installation release identity. */
export async function applyInstalledPluginSchema(release: InstalledExtensionRelease,
  runTransaction: PluginTransactionRunner = withTransaction): Promise<void> {
  parsePluginManifest(release.manifest);
  if (!/^[1-9][0-9]{0,18}$/u.test(release.id)) throw new TypeError('The Plugin release identity is invalid.');
  try {
    await runTransaction({ platformAdmin: true }, async (client) => {
      await client.query('SELECT plugin_schema_apply($1::BIGINT)', [release.id]);
    });
  } catch (cause) {
    throw new ExtensionReleaseLoadError('schema.apply_failed', 'The Plugin schema could not be applied.', { cause });
  }
}
