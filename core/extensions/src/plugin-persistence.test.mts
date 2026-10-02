import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePluginPersistence, pluginPersistenceTables, validatePluginRecord } from './plugin-persistence.ts';

function declaration() {
  return { sdkVersion: 1, migrations: [{ id: 'journal.initial', changes: [{ kind: 'createTable', table: {
    key: 'entries', scope: 'user', removal: 'purge', columns: [
      { key: 'title', kind: 'text', maxLength: 160, default: '', translatable: true },
      { key: 'count', kind: 'integer', minimum: 0, maximum: 100, default: 0 },
    ], permissions: { read: { capabilityKey: 'journal.entries', action: 'read' }, write: { capabilityKey: 'journal.entries', action: 'write' } },
  } }] }] };
}

test('signed append-only declarations expose one frozen typed table and exact record validation', () => {
  const source = declaration();
  const parsed = parsePluginPersistence(source, 'journal');
  source.migrations[0]!.changes[0]!.table.columns[0]!.key = 'changed';
  const [table] = pluginPersistenceTables(parsed);
  assert.equal(table!.columns[0]!.key, 'title');
  assert.equal(Object.isFrozen(parsed.migrations[0]!.changes), true);
  assert.equal(Object.isFrozen(table!.permissions.write), true);
  assert.deepEqual({ ...validatePluginRecord(table!, { title: 'Saved', count: 3 }) }, { title: 'Saved', count: 3 });
  assert.equal(validatePluginRecord(table!, { title: 'বাংলা🙂', count: 3 }).title, 'বাংলা🙂');
  for (const values of [{ title: 'Saved' }, { title: 'Saved', count: 101 }, { title: 'x'.repeat(161), count: 1 },
    { title: 'Saved', count: 1, network_id: '2' }, { title: 'bad\0value', count: 1 }, { title: '\ud800', count: 1 }, { title: '\udfff', count: 1 }, { title: 'Saved', count: 1.5 }]) {
    assert.throws(() => validatePluginRecord(table!, values), TypeError);
  }
});

test('migration namespaces, bounded columns, reserved identities and translated defaults fail closed', () => {
  for (const modify of [
    (source: ReturnType<typeof declaration>) => { source.migrations[0]!.id = 'other.initial'; },
    (source: ReturnType<typeof declaration>) => { source.migrations[0]!.changes[0]!.table.columns[0]!.key = 'deleted_at'; },
    (source: ReturnType<typeof declaration>) => { source.migrations[0]!.changes[0]!.table.columns[0]!.default = 'Copied content'; },
    (source: ReturnType<typeof declaration>) => { source.migrations[0]!.changes[0]!.table.key = 'entries_translations'; },
    (source: ReturnType<typeof declaration>) => { source.migrations[0]!.changes[0]!.table.key = 'entries\n'; },
    (source: ReturnType<typeof declaration>) => { source.migrations[0]!.changes[0]!.table.permissions.read.capabilityKey = 'other.entries'; },
    (source: ReturnType<typeof declaration>) => { source.migrations.push(structuredClone(source.migrations[0]!)); },
  ]) {
    const source = declaration(); modify(source);
    assert.throws(() => parsePluginPersistence(source, 'journal'), TypeError);
  }
  assert.throws(() => parsePluginPersistence({ ...declaration(), sql: 'DROP TABLE post' }, 'journal'), TypeError);
  const source = declaration();
  assert.throws(() => parsePluginPersistence({ ...source, migrations: [...source.migrations,
    { id: 'journal.second', changes: [{ kind: 'addColumns', tableKey: 'missing', columns: source.migrations[0]!.changes[0]!.table.columns }] }] }, 'journal'), TypeError);
});

test('additive migration projection preserves initial columns and rejects changing an existing column', () => {
  const source = declaration();
  const added = { key: 'published', kind: 'boolean', default: false };
  const upgraded = { ...source, migrations: [...source.migrations,
    { id: 'journal.second', changes: [{ kind: 'addColumns', tableKey: 'entries', columns: [added] }] }] };
  const [table] = pluginPersistenceTables(parsePluginPersistence(upgraded, 'journal'));
  assert.deepEqual(table!.columns.map(({ key }) => key), ['title', 'count', 'published']);
  added.key = 'title';
  assert.throws(() => parsePluginPersistence(upgraded, 'journal'), TypeError);
});
