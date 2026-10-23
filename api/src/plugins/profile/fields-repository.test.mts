import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldDefinition, FieldGroupDefinition } from '@platform/field';
import type { PoolClient, QueryResult } from 'pg';
import { ProfileFieldsRepository } from './fields-repository.ts';

const settings = {
  general: {
    render_type: 'text_input' as const,
    description: '',
    placeholder: '',
    description_placement: 'after' as const,
    size: 'medium' as const,
    label_visibility: 'visible' as const,
    width: 12 as const,
    break_before: false,
  },
  input: {
    mask: '',
    read_only: false,
    password: false,
    edit_lock: 'none' as const,
    redact: false,
    moderation: false,
    remove_field: false,
  },
  conditions: [],
  conditions_enabled: false,
  visibility: [],
};

const field: FieldDefinition = {
  key: 'alias',
  field_type: 'text',
  value_kind: 'text',
  sort_order: 0,
  general: { label: 'Alias', ...settings.general },
  input: { required: false, ...settings.input },
  conditions: [],
  conditions_enabled: false,
  visibility: [],
  repeat: { minimum_items: 1, initial_items: 2, maximum_items: 5 },
};

const group: FieldGroupDefinition = {
  key: 'identity',
  label: 'Identity',
  description: '',
  sort_order: 0,
  groups: [{
    key: 'former-names',
    label: 'Former names',
    description: '',
    sort_order: 0,
    repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 },
    groups: [],
    fields: [],
  }],
  fields: [field],
};

test('round-trips typed repeat definitions without duplicating them in field metadata', async () => {
  const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
  let groupInsertCount = 0;
  const client = clientWith(async (sql, values) => {
    writes.push({ sql, values });
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('INSERT INTO field_groups')) {
      groupInsertCount += 1;
      return rows([{ id: groupInsertCount === 1 ? '1' : groupInsertCount === 2 ? '2' : '4' }]);
    }
    if (sql.includes('SELECT id::TEXT AS id, group_key')) {
      return rows([{ id: '1', group_key: 'profile' }]);
    }
    if (sql.includes('SELECT id::TEXT AS id, field_key, field_type, value_kind')) return rows([]);
    if (sql.includes('INSERT INTO fields')) return rows([{ id: '3' }]);
    if (sql.includes('INSERT INTO field_meta')) return rows([]);
    if (sql.includes('DELETE FROM field_meta') || sql.includes('UPDATE fields') || sql.includes('UPDATE field_groups')) {
      return rows([]);
    }
    if (sql.includes('FROM field_groups') && sql.includes('ORDER BY sort_order')) {
      return rows([
        groupRow('1', null, 'profile', null),
        groupRow('2', '1', 'identity', null),
        groupRow('4', '2', 'former-names', [0, 1, 3]),
      ]);
    }
    if (sql.includes('JOIN field_meta AS meta')) {
      return rows([{
        id: '3', field_group_id: '2', field_key: 'alias', label: 'Alias',
        field_type: 'text', value_kind: 'text', is_required: false,
        repeat_minimum_items: 1, repeat_initial_items: 2, repeat_maximum_items: 5,
        sort_order: 0, settings,
      }]);
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  const stored = await new ProfileFieldsRepository().replacePlatform(client, [group]);

  assert.deepEqual(stored.groups[0]?.groups[0]?.repeat, group.groups[0]?.repeat);
  assert.deepEqual(stored.groups[0]?.fields[0]?.repeat, field.repeat);
  assert.equal(stored.groups[0]?.fields[0]?.conditions_enabled, false);
  const groupWrite = writes.filter((write) => write.sql.includes('INSERT INTO field_groups'))[2];
  assert.ok(groupWrite?.sql.includes('repeat_minimum_items'));
  assert.deepEqual(groupWrite?.values.slice(9, 12), [0, 1, 3]);
  const fieldWrite = writes.find((write) => write.sql.includes('INSERT INTO fields'));
  assert.ok(fieldWrite?.sql.includes('repeat_minimum_items'));
  assert.deepEqual(fieldWrite?.values.slice(7, 10), [1, 2, 5]);
  const metaWrite = writes.find((write) => write.sql.includes('INSERT INTO field_meta'));
  assert.deepEqual(JSON.parse(String(metaWrite?.values[2])), settings);
});

test('persists the same typed repeat contract for Network Profile definitions', async () => {
  const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
  let groupInsertCount = 0;
  const client = clientWith(async (sql, values) => {
    writes.push({ sql, values });
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('INSERT INTO field_groups')) {
      groupInsertCount += 1;
      return rows([{ id: groupInsertCount === 1 ? '10' : groupInsertCount === 2 ? '20' : '40' }]);
    }
    if (sql.includes('SELECT id::TEXT AS id, group_key')) {
      return rows([{ id: '10', group_key: 'profile' }]);
    }
    if (sql.includes('SELECT id::TEXT AS id, field_key, field_type, value_kind')) return rows([]);
    if (sql.includes('INSERT INTO fields')) return rows([{ id: '30' }]);
    if (sql.includes('INSERT INTO field_meta')) return rows([]);
    if (sql.includes('UPDATE fields') || sql.includes('UPDATE field_groups')) return rows([]);
    if (sql.includes('network_ancestor_chain') && sql.includes('depth')) {
      return rows([{ network_id: '7', depth: 0 }]);
    }
    if (sql.includes('FROM field_groups') && sql.includes('network_id::TEXT AS network_id')) {
      return rows([
        { ...groupRow('10', null, 'profile', null), network_id: '7' },
        { ...groupRow('20', '10', 'identity', null), network_id: '7' },
        { ...groupRow('40', '20', 'former-names', [0, 1, 3]), network_id: '7' },
      ]);
    }
    if (sql.includes('field.root_group_id::TEXT AS root_group_id')) {
      return rows([{
        id: '30', root_group_id: '10', field_group_id: '20', field_key: 'alias', label: 'Alias',
        field_type: 'text', value_kind: 'text', is_required: false,
        repeat_minimum_items: 1, repeat_initial_items: 2, repeat_maximum_items: 5,
        sort_order: 0, settings,
      }]);
    }
    if (sql.includes('meta.network_id::TEXT AS network_id')
      || sql.includes('meta.field_group_id::TEXT AS field_group_id')) return rows([]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  const stored = await new ProfileFieldsRepository().replaceNetworkDefinition(client, '7', [group]);

  assert.deepEqual(stored.groups[0]?.groups[0]?.repeat, group.groups[0]?.repeat);
  assert.deepEqual(stored.groups[0]?.fields[0]?.repeat, field.repeat);
  const groupWrite = writes.filter((write) => write.sql.includes('INSERT INTO field_groups'))[2];
  assert.deepEqual(groupWrite?.values.slice(10, 13), [0, 1, 3]);
  const fieldWrite = writes.find((write) => write.sql.includes('INSERT INTO fields'));
  assert.deepEqual(fieldWrite?.values.slice(7, 10), [1, 2, 5]);
  const metaWrite = writes.find((write) => write.sql.includes('INSERT INTO field_meta'));
  assert.deepEqual(JSON.parse(String(metaWrite?.values[3])), settings);
});

function groupRow(
  id: string,
  parent: string | null,
  key: string,
  repeat: readonly [number, number, number] | null,
) {
  return {
    id,
    parent_group_id: parent,
    group_key: key,
    label: key,
    description: '',
    step_key: null,
    step_label: null,
    step_sort_order: null,
    repeat_minimum_items: repeat?.[0] ?? null,
    repeat_initial_items: repeat?.[1] ?? null,
    repeat_maximum_items: repeat?.[2] ?? null,
    sort_order: 0,
  };
}

function clientWith(
  query: (sql: string, values: readonly unknown[]) => Promise<QueryResult<never>>,
): PoolClient {
  return {
    query: (sql: string, values: readonly unknown[] = []) => query(sql, values),
  } as unknown as PoolClient;
}

function rows<T extends object>(resultRows: T[]): QueryResult<never> {
  return { rows: resultRows, rowCount: resultRows.length } as unknown as QueryResult<never>;
}
