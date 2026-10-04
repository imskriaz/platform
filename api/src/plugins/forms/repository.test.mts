import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@platform/field';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FormRevisionConflictError, FormSubmissionConflictError } from './errors.ts';
import { PostgreSQLFormsRepository } from './repository.ts';
import type {
  FormsFieldSchemaStore,
  FormsTransactionRunner,
  NormalizedFormAnswer,
} from './types.ts';

const tenant: TenantContext = {
  network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public', origin: 'http://example.test', path_prefix: '/',
};
const timestamp = new Date('2026-08-22T00:00:00.000Z');
const schema: FieldSchemaDefinition = {
  context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [],
};
const formRow = {
  id: '7', field_group_id: '70', name: 'Example', view_count: '0', status: 'published',
  description: '', submit_label: 'Submit', confirmation_message: 'Received.',
  submission_count: '0', schema_updated_at: timestamp, created_at: timestamp, updated_at: timestamp,
};
const answer: NormalizedFormAnswer = {
  fieldId: '11', fieldKey: 'email', occurrencePath: [], valueKind: 'text', valueText: 'member@example.test',
  valueInteger: null, valueDecimal: null, valueBoolean: null,
  valueTimestamp: null, valueJson: null,
};
const context = {
  actor: {
    userId: '101', platformAdmin: false, networkAdmin: false, siteAdmin: false,
    networkMember: true,
  },
  transactionContext: { networkId: '3', siteId: '31', userId: '101' },
};

test('creates a draft with one default page and bounded default metadata', async () => {
  let groups: readonly unknown[] | undefined;
  let metaWrites = 0;
  const store = schemaStore();
  store.create = async (_client, scope, _schemaKey, candidateGroups) => {
    assert.deepEqual(scope, { networkId: '3', siteId: '31' });
    groups = candidateGroups;
    return { rootGroupId: '70', schema };
  };
  const client = clientWith(async (sql) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    if (sql.includes('INSERT INTO form (')) return rows([{ id: '7' }]);
    if (sql.includes('INSERT INTO form_meta')) {
      metaWrites += 1;
      return rows([]);
    }
    if (sql.includes('FROM form')) return rows([{ ...formRow, status: 'draft' }]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(store, runner(client));
  const created = await repository.create(tenant, context, { name: 'Example' });
  assert.deepEqual(groups, [{
    key: 'page_1', label: 'Page 1', description: '', sort_order: 0, groups: [], fields: [],
    step: { key: 'page_1_step', label: 'Page 1', sort_order: 0 },
  }]);
  assert.equal(metaWrites, 5);
  assert.equal(created.status, 'draft');
});

test('applies identical bounded status and escaped search filters to count and list queries', async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const client = clientWith(async (sql, values) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    calls.push({ sql, values });
    if (sql.includes('COUNT(*)::TEXT AS total')) return rows([{ total: '1' }]);
    if (sql.includes('FROM form')) return rows([formRow]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const page = await repository.list(tenant, context, {
    status: 'published', search: 'Event_100%', limit: 20, offset: 40,
  });
  assert.equal(page.page.total, 1);
  assert.equal(page.items[0]?.revision.length, 43);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0]?.values, ['3', '31', 'published', '%Event\\_100\\%%']);
  assert.deepEqual(calls[1]?.values, ['3', '31', 'published', '%Event\\_100\\%%', 20, 40]);
  assert.match(calls[1]?.sql ?? '', /ORDER BY form\.id DESC/u);
});

test('stores one or more answers atomically with Site-bounded queries', async () => {
  const queries: string[] = [];
  let insertedOccurrencePaths: unknown;
  let insertCount = 0;
  const client = clientWith(async (sql, values) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    queries.push(sql);
    if (sql.includes('JOIN fields AS field')) return rows([]);
    if (sql.includes('FROM form')) return rows([formRow]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('INSERT INTO form_data')) {
      insertCount += 1;
      insertedOccurrencePaths = values[6];
      return rows([{ submitted_at: timestamp }]);
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  let transactionCount = 0;
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client, () => { transactionCount += 1; }));
  const published = await repository.getPublished(tenant, context, '7');
  queries.length = 0;
  const receipt = await repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000',
    published.revision, async () => undefined, async () => [answer],
  );
  assert.equal(receipt.replayed, false);
  assert.equal(insertCount, 1);
  assert.deepEqual(insertedOccurrencePaths, ['{}']);
  assert.equal(transactionCount, 2);
  for (const sql of queries.filter((value) => value.includes('FROM form') || value.includes('form_data'))) {
    if (sql.includes('INSERT INTO form_data')) {
      assert.match(sql, /network_id, site_id/u);
      assert.match(sql, /\$1::BIGINT, \$2::BIGINT/u);
    } else {
      assert.match(sql, /network_id = \$[12]::BIGINT/u);
      assert.match(sql, /site_id = \$[23]::BIGINT/u);
    }
  }
});

test('returns an exact replay without inserting or emitting a second durable write', async () => {
  let insertCount = 0;
  const stored = storedAnswer('member@example.test');
  const client = clientWith(async (sql) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    if (sql.includes('JOIN fields AS field')) return rows([stored]);
    if (sql.includes('FROM form')) return rows([formRow]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('INSERT INTO form_data')) {
      insertCount += 1;
      return rows([{ submitted_at: timestamp }]);
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repository.getPublished(tenant, context, '7');
  const receipt = await repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000',
    published.revision, async () => undefined, async () => [answer],
  );
  assert.equal(receipt.replayed, true);
  assert.equal(insertCount, 0);
});

test('includes the stable occurrence path in idempotent replay identity', async () => {
  const occurrence = '550e8400-e29b-41d4-a716-446655440010';
  const repeatedAnswer: NormalizedFormAnswer = {
    ...answer,
    occurrencePath: [occurrence],
  };
  const stored = storedAnswer('member@example.test', [occurrence]);
  const client = clientWith(async (sql) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    if (sql.includes('JOIN fields AS field')) return rows([stored]);
    if (sql.includes('FROM form')) return rows([formRow]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repository.getPublished(tenant, context, '7');
  const receipt = await repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440011',
    published.revision, async () => undefined, async () => [repeatedAnswer],
  );
  assert.equal(receipt.replayed, true);

  await assert.rejects(repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440011',
    published.revision, async () => undefined, async () => [{
      ...repeatedAnswer,
      occurrencePath: ['550e8400-e29b-41d4-a716-446655440012'],
    }],
  ), FormSubmissionConflictError);
});

test('treats equivalent JSON object key order as the same idempotent replay', async () => {
  const stored = {
    ...storedAnswer('member@example.test'),
    field_key: 'preferences',
    field_id: '12',
    value_kind: 'json' as const,
    value_text: null,
    value_json: { locale: 'en', notifications: { email: true, sms: false } },
  };
  const answerWithDifferentOrder: NormalizedFormAnswer = {
    fieldId: '12', fieldKey: 'preferences', occurrencePath: [], valueKind: 'json', valueText: null,
    valueInteger: null, valueDecimal: null, valueBoolean: null,
    valueTimestamp: null,
    valueJson: { notifications: { sms: false, email: true }, locale: 'en' },
  };
  let insertCount = 0;
  const client = clientWith(async (sql) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    if (sql.includes('JOIN fields AS field')) return rows([stored]);
    if (sql.includes('FROM form')) return rows([formRow]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('INSERT INTO form_data')) { insertCount += 1; return rows([{ submitted_at: timestamp }]); }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repository.getPublished(tenant, context, '7');
  const receipt = await repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440001',
    published.revision, async () => undefined, async () => [answerWithDifferentOrder],
  );
  assert.equal(receipt.replayed, true);
  assert.equal(insertCount, 0);
});

test('rejects a different payload using the same idempotency key', async () => {
  const client = clientWith(async (sql) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    if (sql.includes('JOIN fields AS field')) return rows([storedAnswer('different@example.test')]);
    if (sql.includes('FROM form')) return rows([formRow]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repository.getPublished(tenant, context, '7');
  await assert.rejects(repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000',
    published.revision, async () => undefined, async () => [answer],
  ), FormSubmissionConflictError);
});

test('rejects a stale Form revision before validating or inserting answers', async () => {
  let prepared = false;
  const client = clientWith(async (sql) => {
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    if (sql.includes('FROM form')) return rows([formRow]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  await assert.rejects(repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000',
    'Z'.repeat(43), async () => undefined, async () => { prepared = true; return [answer]; },
  ), FormRevisionConflictError);
  assert.equal(prepared, false);
});

function schemaStore(): FormsFieldSchemaStore {
  return {
    lockForRead: async () => undefined,
    lockForWrite: async () => undefined,
    create: async () => ({ rootGroupId: '70', schema }),
    read: async () => schema,
    replace: async () => schema,
  };
}

function storedAnswer(value: string, occurrencePath: string[] = []) {
  return {
    field_id: '11', field_key: 'email', occurrence_path: occurrencePath,
    submitted_by_user_id: '101', value_kind: 'text',
    value_text: value, value_integer: null, value_decimal: null, value_boolean: null,
    value_timestamp: null, value_json: null, submitted_at: timestamp,
  };
}

function runner(client: PoolClient, onRun: () => void = () => undefined): FormsTransactionRunner {
  return async (_transactionContext, operation) => {
    onRun();
    return operation(client);
  };
}

function clientWith(query: (sql: string, values: readonly unknown[]) => Promise<QueryResult<never>>): PoolClient {
  return { query: (sql: string, values: readonly unknown[] = []) => query(sql, values) } as unknown as PoolClient;
}

function rows<T extends object>(resultRows: T[]): QueryResult<never> {
  return { rows: resultRows, rowCount: resultRows.length } as unknown as QueryResult<never>;
}


test('notification reservation shares submission commit, replay skips it and failures abort', async () => {
  for (const scenario of ['new', 'replay', 'failure']) {
    let queued = 0;
    let inserted = 0;
    const client = clientWith(async (sql) => {
      if (sql.includes('UPDATE form SET view_count')) return rows([]);
      if (sql.includes('JOIN fields AS field')) return rows(scenario === 'replay' ? [storedAnswer(answer.valueText!)] : []);
      if (sql.includes('FROM form')) return rows([formRow]);
      if (sql.includes('pg_advisory_xact_lock')) return rows([]);
      if (sql.includes('INSERT INTO form_data')) { inserted++; return rows([{ submitted_at: timestamp }]); }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    const run: FormsTransactionRunner = async (scope, operation) => { assert.equal(scope.notificationDelivery, true); return operation(client); };
    const repository = new PostgreSQLFormsRepository(schemaStore(), run, async (candidate, scope, current, receipt, snapshot) => {
      assert.equal(candidate, client); assert.equal(scope, tenant); assert.equal(current.id, '7'); assert.equal(receipt.replayed, false); assert.deepEqual(snapshot, [answer]);
      assert.equal(inserted, 1); queued++;
      if (scenario === 'failure') throw new Error('queue full');
    });
    // This helper read uses the ordinary request context, so compute revision
    // with the unmodified repository rather than asserting delivery privileges.
    const published = await new PostgreSQLFormsRepository(schemaStore(), runner(client)).getPublished(tenant, context, '7');
    const submit = repository.submit(tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000', published.revision, async () => undefined, async () => [answer]);
    if (scenario === 'failure') await assert.rejects(submit, /queue full/);
    else assert.equal((await submit).replayed, scenario === 'replay');
    assert.equal(queued, scenario === 'replay' ? 0 : 1);
  }
});
