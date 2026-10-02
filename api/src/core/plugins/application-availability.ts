import { validExtensionKey, validExtensionVersion, validPluginActivationGeneration, MAX_EXTENSION_RUNTIME_RELEASES } from '@platform/extensions';
import { withReadOnlyTransaction } from '../../database/pool.ts';
import type { PluginTransactionRunner } from './types.ts';

/** One bounded metadata query; callers still authorize scope and each effect. */
export async function activePluginApplicationGenerations(identities: readonly Readonly<{ key: string; version: string }>[],
  runTransaction: PluginTransactionRunner = withReadOnlyTransaction): Promise<ReadonlyMap<string, string>> {
  if (!identities.length) return new Map();
  if (identities.length > MAX_EXTENSION_RUNTIME_RELEASES || new Set(identities.map(({ key }) => key)).size !== identities.length
    || identities.some(({ key, version }) => !validExtensionKey(key) || !validExtensionVersion(version))) throw new TypeError('Plugin availability identities are invalid.');
  return runTransaction({}, async (client) => {
    const rows = (await client.query<{ plugin_key: string; generation: string | null }>(`
      SELECT plugin_key, plugin_application_generation(plugin_key, version) AS generation
      FROM unnest($1::TEXT[], $2::TEXT[]) AS identities(plugin_key, version) LIMIT ${MAX_EXTENSION_RUNTIME_RELEASES}`,
    [identities.map(({ key }) => key), identities.map(({ version }) => version)])).rows;
    const requested = new Set(identities.map(({ key }) => key));
    const seen = new Set<string>(); const generations = new Map<string, string>();
    if (rows.length !== identities.length) throw new Error('Plugin activation metadata is invalid.');
    for (const row of rows) {
      if (!requested.has(row.plugin_key) || seen.has(row.plugin_key)
        || row.generation !== null && !validPluginActivationGeneration(row.generation)) throw new Error('Plugin activation metadata is invalid.');
      seen.add(row.plugin_key);
      if (row.generation !== null) generations.set(row.plugin_key, row.generation);
    }
    return generations;
  });
}

export async function unavailablePluginApplications(identities: readonly Readonly<{ key: string; version: string }>[],
  runTransaction: PluginTransactionRunner = withReadOnlyTransaction): Promise<ReadonlySet<string>> {
  const generations = await activePluginApplicationGenerations(identities, runTransaction);
  return new Set(identities.filter(({ key }) => !generations.has(key)).map(({ key }) => key));
}
