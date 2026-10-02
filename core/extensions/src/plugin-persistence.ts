/** Installed Plugins declare typed relational facts; executable code never sends
 * SQL, tenant context, relation names, or DDL to the host. Migrations are an
 * immutable append-only prefix applied transactionally before release activation. */
import { validPluginText } from './plugin-application.ts';
export const PLUGIN_PERSISTENCE_LIMITS = Object.freeze({ migrations: 32, tables: 8, columns: 16, nameLength: 32, textLength: 4096, pageSize: 100 });
export type PluginColumn = Readonly<
  | { key: string; kind: 'integer'; minimum: number; maximum: number; default: number }
  | { key: string; kind: 'boolean'; default: boolean }
  | { key: string; kind: 'text'; maxLength: number; default: string; translatable: boolean }
>;
export type PluginTablePermission = Readonly<{ capabilityKey: string; action: string }>;
export type PluginTable = Readonly<{ key: string; scope: 'site' | 'user'; removal: 'purge' | 'retain'; columns: readonly PluginColumn[];
  permissions: Readonly<{ read: PluginTablePermission; write: PluginTablePermission }> }>;
export type PluginSchemaMigration = Readonly<{ id: string; changes: readonly (
  | Readonly<{ kind: 'createTable'; table: PluginTable }>
  | Readonly<{ kind: 'addColumns'; tableKey: string; columns: readonly PluginColumn[] }>
)[] }>;
export type PluginPersistence = Readonly<{ sdkVersion: 1; migrations: readonly PluginSchemaMigration[] }>;

const NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u;
const RESERVED = new Set(['id', 'network_id', 'site_id', 'user_id', 'revision', 'created_at', 'updated_at', 'deleted_at', 'locale', 'primary_locale']);
function invalid(): never { throw new TypeError('The Plugin persistence declaration is invalid.'); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !keys.includes(key))) invalid();
  return value as Record<string, unknown>;
}
function name(value: unknown): string {
  if (typeof value !== 'string' || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)
    || !NAME.test(value) || value.length > PLUGIN_PERSISTENCE_LIMITS.nameLength || RESERVED.has(value)) invalid();
  return value;
}
function list(value: unknown, maximum: number): unknown[] { if (!Array.isArray(value) || !value.length || value.length > maximum) invalid(); return value; }
function integer(value: unknown, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || Number(value) < minimum || Number(value) > maximum) invalid(); return Number(value);
}
function column(value: unknown): PluginColumn {
  const input = object(value, ['key', 'kind', 'minimum', 'maximum', 'default', 'maxLength', 'translatable']);
  const key = name(input.key);
  if (input.kind === 'integer') {
    if (input.maxLength !== undefined || input.translatable !== undefined) invalid();
    const minimum = integer(input.minimum, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
    const maximum = integer(input.maximum, minimum, Number.MAX_SAFE_INTEGER);
    return Object.freeze({ key, kind: 'integer', minimum, maximum, default: integer(input.default, minimum, maximum) });
  }
  if (input.kind === 'boolean') {
    if (typeof input.default !== 'boolean' || input.minimum !== undefined || input.maximum !== undefined || input.maxLength !== undefined || input.translatable !== undefined) invalid();
    return Object.freeze({ key, kind: 'boolean', default: input.default });
  }
  if (input.kind === 'text') {
    if (input.minimum !== undefined || input.maximum !== undefined || typeof input.translatable !== 'boolean') invalid();
    const maxLength = integer(input.maxLength, 1, PLUGIN_PERSISTENCE_LIMITS.textLength);
    if (!validPluginText(input.default, maxLength)
      || (input.translatable && input.default !== '')) invalid();
    return Object.freeze({ key, kind: 'text', maxLength, default: input.default, translatable: input.translatable });
  }
  return invalid();
}
function columns(value: unknown): readonly PluginColumn[] {
  const result = list(value, PLUGIN_PERSISTENCE_LIMITS.columns).map(column);
  if (new Set(result.map(({ key }) => key)).size !== result.length) invalid();
  return Object.freeze(result);
}
function permission(value: unknown, owner: string): PluginTablePermission {
  const input = object(value, ['capabilityKey', 'action']);
  if (typeof input.capabilityKey !== 'string' || input.capabilityKey.length > 113 || !input.capabilityKey.startsWith(`${owner}.`)
    || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(input.capabilityKey.slice(owner.length + 1))
    || typeof input.action !== 'string' || !NAME.test(input.action) || input.action.length > 48) invalid();
  return Object.freeze({ capabilityKey: input.capabilityKey, action: input.action });
}

export function parsePluginPersistence(value: unknown, owner: string): PluginPersistence {
  const input = object(value, ['sdkVersion', 'migrations']);
  if (input.sdkVersion !== 1 || owner.trim() !== owner || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(owner) || owner.length > 64) invalid();
  const tables = new Map<string, PluginTable>();
  const ids = new Set<string>();
  const migrations = list(input.migrations, PLUGIN_PERSISTENCE_LIMITS.migrations).map((value) => {
    const migration = object(value, ['id', 'changes']);
    if (typeof migration.id !== 'string' || !migration.id.startsWith(`${owner}.`)
      || migration.id.trim() !== migration.id || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(migration.id) || migration.id.length > 160 || ids.has(migration.id)) invalid();
    ids.add(migration.id);
    const changes = list(migration.changes, PLUGIN_PERSISTENCE_LIMITS.tables).map((value): PluginSchemaMigration['changes'][number] => {
      const change = object(value, ['kind', 'table', 'tableKey', 'columns']);
      if (change.kind === 'createTable') {
        if (change.tableKey !== undefined || change.columns !== undefined) invalid();
        const table = object(change.table, ['key', 'scope', 'removal', 'columns', 'permissions']);
        const key = name(table.key);
        if (key.endsWith('_translations') || tables.has(key) || tables.size >= PLUGIN_PERSISTENCE_LIMITS.tables
          || typeof table.scope !== 'string' || !['site', 'user'].includes(table.scope)
          || typeof table.removal !== 'string' || !['purge', 'retain'].includes(table.removal)) invalid();
        const permissions = object(table.permissions, ['read', 'write']);
        const definition: PluginTable = Object.freeze({ key, scope: table.scope as 'site' | 'user', removal: table.removal as 'purge' | 'retain', columns: columns(table.columns),
          permissions: Object.freeze({ read: permission(permissions.read, owner), write: permission(permissions.write, owner) }) });
        tables.set(key, definition);
        return Object.freeze({ kind: 'createTable', table: definition });
      }
      if (change.kind === 'addColumns') {
        if (change.table !== undefined) invalid();
        const tableKey = name(change.tableKey); const table = tables.get(tableKey); const added = columns(change.columns);
        if (!table || table.columns.length + added.length > PLUGIN_PERSISTENCE_LIMITS.columns
          || added.some(({ key }) => table.columns.some((existing) => existing.key === key))) invalid();
        tables.set(tableKey, Object.freeze({ ...table, columns: Object.freeze([...table.columns, ...added]) }));
        return Object.freeze({ kind: 'addColumns', tableKey, columns: added });
      }
      return invalid();
    });
    return Object.freeze({ id: migration.id, changes: Object.freeze(changes) });
  });
  return Object.freeze({ sdkVersion: 1, migrations: Object.freeze(migrations) });
}

export function pluginPersistenceTables(persistence: PluginPersistence): readonly PluginTable[] {
  const tables = new Map<string, PluginTable>();
  for (const migration of persistence.migrations) for (const change of migration.changes) {
    if (change.kind === 'createTable') tables.set(change.table.key, change.table);
    else {
      const table = tables.get(change.tableKey);
      if (!table) invalid();
      tables.set(change.tableKey, Object.freeze({ ...table, columns: Object.freeze([...table.columns, ...change.columns]) }));
    }
  }
  return Object.freeze([...tables.values()]);
}

export function validatePluginRecord(table: PluginTable, value: unknown): Readonly<Record<string, string | number | boolean>> {
  const input = object(value, table.columns.map(({ key }) => key));
  const result: Record<string, string | number | boolean> = Object.create(null);
  for (const definition of table.columns) {
    const value = input[definition.key];
    if (definition.kind === 'integer') result[definition.key] = integer(value, definition.minimum, definition.maximum);
    else if (definition.kind === 'boolean') { if (typeof value !== 'boolean') invalid(); result[definition.key] = value; }
    else { if (!validPluginText(value, definition.maxLength)) invalid(); result[definition.key] = value; }
  }
  return Object.freeze(result);
}
