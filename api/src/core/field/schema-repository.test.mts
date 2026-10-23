import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldDefinition, FieldGroupDefinition } from '@platform/field';
import type { PoolClient, QueryResult } from 'pg';
import {
  SiteFieldSchemaIdentityConflictError,
  SiteFieldSchemaReadLimitError,
  SiteFieldSchemaRepository,
} from './schema-repository.ts';

const settings = {
  general: {
    render_type: 'email_input' as const,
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

const emailField: FieldDefinition = {
  id: '11',
  key: 'email',
  field_type: 'email',
  value_kind: 'text',
  sort_order: 0,
  general: { label: 'Email', ...settings.general },
  input: { required: true, ...settings.input },
  conditions: [],
  conditions_enabled: false,
  visibility: [],
  repeat: { minimum_items: 1, initial_items: 2, maximum_items: 4 },
};

const groups: FieldGroupDefinition[] = [{
  id: '10',
  key: 'contact',
  label: 'Contact',
  description: '',
  sort_order: 0,
  groups: [{
    id: '12',
    key: 'aliases',
    label: 'Aliases',
    description: '',
    sort_order: 0,
    repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 },
    groups: [],
    fields: [],
  }],
  fields: [emailField],
}];

test('reads a bounded Site-local schema with stable identities and a deterministic revision', async () => {
  const sql: string[] = [];
  const client = clientWith(async (query, values) => {
    sql.push(query);
    if (query.includes('network_id::TEXT AS network_id')) {
      assert.deepEqual(values, ['9', 'form']);
      return rows([{ id: '9', network_id: '7', site_id: '8', schema_key: 'form-example' }]);
    }
    if (query.includes('settings_bytes')) {
      return rows([{ group_count: '3', field_count: '1', settings_bytes: '800' }]);
    }
    if (query.includes('FROM field_groups') && query.includes('ORDER BY sort_order')) {
      return rows([
        groupRow('9', null, 'schema-root'),
        groupRow('10', '9', 'contact'),
        groupRow('12', '10', 'aliases'),
      ]);
    }
    if (query.includes('LEFT JOIN field_meta')) {
      return rows([{
        id: '11', field_group_id: '10', field_key: 'email', label: 'Email',
        field_type: 'email', value_kind: 'text', is_required: true, sort_order: 0,
        repeat_minimum_items: 1, repeat_initial_items: 2, repeat_maximum_items: 4,
        settings,
      }]);
    }
    throw new Error(`Unexpected SQL: ${query}`);
  });
  const repository = new SiteFieldSchemaRepository('form', 'Form');
  const first = await repository.read(client, '9');
  const second = await repository.read(client, '9');

  assert.equal(first.context_key, 'form');
  assert.equal(first.schema_key, 'form-example');
  assert.equal(first.groups[0]?.id, '10');
  assert.deepEqual(first.groups[0]?.groups[0]?.repeat, { minimum_items: 0, initial_items: 1, maximum_items: 3 });
  assert.equal(first.groups[0]?.fields[0]?.id, '11');
  assert.equal(first.groups[0]?.fields[0]?.conditions_enabled, false);
  assert.deepEqual(first.groups[0]?.fields[0]?.repeat, { minimum_items: 1, initial_items: 2, maximum_items: 4 });
  assert.match(first.revision, /^[A-Za-z0-9_-]{43}$/u);
  assert.equal(second.revision, first.revision);
  assert.ok(sql.every((query) => !query.includes('SELECT *')));
  assert.ok(sql.some((query) => query.includes('app_network_matches(network_id)')));
  assert.ok(sql.some((query) => query.includes('app_site_matches(site_id)')));
});

test('uses coordinating root locks for exact Site scope', async () => {
  const locks: string[] = [];
  const repository = new SiteFieldSchemaRepository('form');
  const client = clientWith(async (sql, values) => {
    locks.push(sql);
    assert.deepEqual(values, ['9', 'form']);
    return rows(sql.includes('lock_site_field_schema') ? [{locked:true}] : [{ id: '9' }]);
  });
  await repository.lockForRead(client, '9');
  await repository.lockForWrite(client, '9');
  assert.ok(locks[0]?.includes('lock_site_field_schema'));
  assert.ok(locks[1]?.includes('FOR UPDATE'));
  assert.ok(locks[1]?.includes('app_network_matches(network_id)'));
  assert.ok(locks[1]?.includes('app_site_matches(site_id)'));
});

test('writes definition metadata as typed Network-scoped JSON and preserves supplied IDs', async () => {
  const writes: Array<{ sql: string; values: readonly unknown[] }> = [];
  let createdRoot = false;
  let writtenGroupCount = 0;
  const client = clientWith(async (sql, values) => {
    writes.push({ sql, values });
    if (sql.includes('INSERT INTO field_groups') && sql.includes('parent_group_id') && !createdRoot) {
      createdRoot = true;
      return rows([{ id: '9' }]);
    }
    if (sql.includes('SELECT id::TEXT AS id, group_key')) {
      return rows([
        { id: '9', group_key: 'schema-root' },
        { id: '10', group_key: 'contact' },
        { id: '12', group_key: 'aliases' },
      ]);
    }
    if (sql.includes('FROM fields') && sql.includes('field_key') && !sql.includes('LEFT JOIN')) {
      return rows([{ id: '11', field_key: 'email' }]);
    }
    if (sql.includes('INSERT INTO field_groups')) {
      writtenGroupCount += 1;
      return rows([{ id: writtenGroupCount === 1 ? '10' : '12' }]);
    }
    if (sql.includes('INSERT INTO fields')) return rows([{ id: '11' }]);
    if (sql.includes('INSERT INTO field_meta')) return rows([]);
    if (sql.includes('UPDATE fields') || sql.includes('UPDATE field_groups')) return rows([]);
    if (sql.includes('network_id::TEXT AS network_id')) {
      return rows([{ id: '9', network_id: '7', site_id: '8', schema_key: 'form-example' }]);
    }
    if (sql.includes('settings_bytes')) {
      return rows([{ group_count: '3', field_count: '1', settings_bytes: '800' }]);
    }
    if (sql.includes('FROM field_groups') && sql.includes('ORDER BY sort_order')) {
      return rows([
        groupRow('9', null, 'schema-root'),
        groupRow('10', '9', 'contact'),
        groupRow('12', '10', 'aliases'),
      ]);
    }
    if (sql.includes('LEFT JOIN field_meta')) {
      return rows([{
        id: '11', field_group_id: '10', field_key: 'email', label: 'Email',
        field_type: 'email', value_kind: 'text', is_required: true, sort_order: 0,
        repeat_minimum_items: 1, repeat_initial_items: 2, repeat_maximum_items: 4, settings,
      }]);
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const stored = await new SiteFieldSchemaRepository('form', 'Form').create(
    client,
    { networkId: '7', siteId: '8' },
    'form-example',
    groups,
  );
  assert.equal(stored.rootGroupId, '9');
  const meta = writes.find((write) => write.sql.includes('INSERT INTO field_meta'));
  assert.equal(meta?.values[0], '7');
  assert.equal(meta?.values[2], 'definition');
  assert.deepEqual(JSON.parse(String(meta?.values[3])), settings);
  const groupWrite = writes.filter((write) => write.sql.includes('INSERT INTO field_groups'))[2];
  assert.ok(groupWrite?.sql.includes('repeat_minimum_items'));
  assert.deepEqual(groupWrite?.values.slice(11, 14), [0, 1, 3]);
  const fieldWrite = writes.find((write) => write.sql.includes('INSERT INTO fields'));
  assert.ok(fieldWrite?.sql.includes('repeat_minimum_items'));
  assert.deepEqual(fieldWrite?.values.slice(7, 10), [1, 2, 4]);

  const conflictClient = clientWith(async (sql) => {
    if (sql.includes('INSERT INTO field_groups')) {
      const error = Object.assign(new Error('duplicate'), { code: '23505' });
      throw error;
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  await assert.rejects(
    new SiteFieldSchemaRepository('form').create(
      conflictClient,
      { networkId: '7', siteId: '8' },
      'form-example',
      [],
    ),
    SiteFieldSchemaIdentityConflictError,
  );
});

test('rejects stored schemas beyond bounded group, field, or metadata limits before materializing rows', async () => {
  const repository = new SiteFieldSchemaRepository('form');
  const client = clientWith(async (sql) => {
    if (sql.includes('network_id::TEXT AS network_id')) {
      return rows([{ id: '9', network_id: '7', site_id: '8', schema_key: 'form-example' }]);
    }
    if (sql.includes('settings_bytes')) {
      return rows([{ group_count: '2', field_count: '501', settings_bytes: '800' }]);
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  await assert.rejects(repository.read(client, '9'), SiteFieldSchemaReadLimitError);
});

function groupRow(id: string, parent: string | null, key: string) {
  const repeat = key === 'aliases' ? [0, 1, 3] : [null, null, null];
  return {
    id, parent_group_id: parent, group_key: key, label: key,
    description: '', step_key: null, step_label: null, step_sort_order: null,
    repeat_minimum_items: repeat[0], repeat_initial_items: repeat[1],
    repeat_maximum_items: repeat[2], sort_order: 0,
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
