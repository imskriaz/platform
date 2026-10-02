import { apiRequest, type PluginRecordSnapshot, type PluginRecordPage, type PluginRecordDeletion } from '@platform/api-client';
import type { PluginRecordClient } from '@platform/plugin-ui-sdk/v1';
import { validExtensionKey, validExtensionVersion, validPluginCommandIdentity, validPluginActivationGeneration, PLUGIN_PERSISTENCE_LIMITS } from '@platform/extensions';

/** One owner/version/lifetime façade; extension code cannot supply scope or URLs. */
export function createPluginRecordClient(owner: string, version: string, generation: string, lifetime: AbortSignal,
  transport: typeof apiRequest = apiRequest): PluginRecordClient {
  if (!validExtensionKey(owner) || !validExtensionVersion(version)) throw new TypeError('The Plugin record owner is invalid.');
  if (!validPluginActivationGeneration(generation)) throw new TypeError('The Plugin activation generation is invalid.');
  const tablePath = (table: string) => {
    if (table.length > PLUGIN_PERSISTENCE_LIMITS.nameLength || table.trim() !== table || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(table)) throw new TypeError('The record table is invalid.');
    return `/api/v1/extensions/${encodeURIComponent(owner)}/records/${encodeURIComponent(table)}`;
  };
  const recordPath = (table: string, id: string) => {
    if (!validPluginCommandIdentity(id)) throw new TypeError('The record identity is invalid.');
    return `${tablePath(table)}/${encodeURIComponent(id)}`;
  };
  const translationPath = (table: string, id: string, locale: string, field: string) => {
    if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale) || locale.trim() !== locale
      || field.length > PLUGIN_PERSISTENCE_LIMITS.nameLength || field.trim() !== field || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(field)) throw new TypeError('The record translation identity is invalid.');
    return `${recordPath(table, id)}/translations/${encodeURIComponent(locale)}/${encodeURIComponent(field)}`;
  };
  const send = <T>(path: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> => {
    lifetime.throwIfAborted(); signal.throwIfAborted();
    return transport<T>(path, { method, signal: AbortSignal.any([signal, lifetime]),
      headers: { 'X-Plugin-Version': version, 'X-Plugin-Activation-Generation': generation, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).then((result) => {
        lifetime.throwIfAborted(); signal.throwIfAborted(); return result;
      });
  };
  return Object.freeze({
    list(table, input, signal) {
      const query = new URLSearchParams();
      if (input.locale !== undefined) query.set('locale', input.locale);
      if (input.fields !== undefined) query.set('fields', input.fields.join(','));
      if (input.afterId !== undefined) query.set('after_id', input.afterId);
      if (input.limit !== undefined) query.set('limit', String(input.limit));
      const path = tablePath(table);
      return send<PluginRecordPage>(query.size ? `${path}?${query}` : path, signal);
    },
    get(table, id, locale, signal) { return send<PluginRecordSnapshot>(recordPath(table, id)
      + (locale === undefined ? '' : `?locale=${encodeURIComponent(locale)}`), signal); },
    create(table, input, signal) { return send<PluginRecordSnapshot>(tablePath(table), signal, 'POST', input); },
    replace(table, id, input, signal) { return send<PluginRecordSnapshot>(recordPath(table, id), signal, 'PUT', input); },
    delete(table, id, revision, signal) { return send<PluginRecordDeletion>(`${recordPath(table, id)}?revision=${encodeURIComponent(revision)}`, signal, 'DELETE'); },
    translate(table, id, locale, field, input, signal) { return send<PluginRecordSnapshot>(translationPath(table, id, locale, field), signal, 'PUT', input); },
    reset(table, id, locale, field, revision, signal) { return send<PluginRecordSnapshot>(`${translationPath(table, id, locale, field)}?revision=${encodeURIComponent(revision)}`, signal, 'DELETE'); },
  } satisfies PluginRecordClient);
}
