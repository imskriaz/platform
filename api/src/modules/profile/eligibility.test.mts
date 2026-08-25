import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgreSQLProfileEligibilityReader } from './eligibility.ts';

test('inactive Profile integration omits optional fields and values without querying Profile storage', async () => {
  let queries = 0;
  const client = {
    query: async () => {
      queries += 1;
      return { rows: [] };
    },
  } as unknown as PoolClient;
  const reader = new PostgreSQLProfileEligibilityReader(async () => false);

  assert.deepEqual(await reader.fields(client, '7'), []);
  assert.deepEqual(await reader.values(client, '7', '9'), {});
  assert.equal(queries, 0);
});

test('active Profile integration exposes effective Profile fields, Types, and values', async () => {
  const responses = [
    { rows: [{ field_key: 'graduation_year', label: 'Graduation year', value_kind: 'integer' }] },
    { rows: [{ value: 'graduate', label: 'Graduate' }] },
    { rows: [{
      field_key: 'graduation_year', value_kind: 'integer', value_text: null,
      value_integer: '2020', value_decimal: null, value_boolean: null,
      value_timestamp: null, value_json: null,
    }] },
    { rows: [{ member_type_key: 'graduate' }] },
  ];
  const client = {
    query: async () => responses.shift() ?? { rows: [] },
  } as unknown as PoolClient;
  const reader = new PostgreSQLProfileEligibilityReader(async () => true);

  const fields = await reader.fields(client, '7');
  assert.deepEqual(fields.map(({ field_key, source }) => ({ field_key, source })), [
    { field_key: 'member_type', source: 'member_type' },
    { field_key: 'graduation_year', source: 'profile' },
  ]);
  assert.deepEqual(fields[0]?.choices, [{ value: 'graduate', label: 'Graduate' }]);
  assert.ok(fields[1]?.operators.includes('greater_than'));
  assert.deepEqual(await reader.values(client, '7', '9'), {
    graduation_year: '2020',
    member_type: 'graduate',
  });
});
