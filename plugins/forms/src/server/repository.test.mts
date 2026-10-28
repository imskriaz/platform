import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import type { FieldSchemaDefinition } from '@platform/field';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '@platform/api/tenancy';
import { FormRevisionConflictError, FormSubmissionConflictError, FormDraftConflictError, FormDraftNotFoundError, FormDraftExpiredError, FormNotFoundError, FormReceiptUnavailableError } from './errors.ts';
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
const formRow = { opens_at: null, closes_at: null, response_limit: null,
  id: '7', field_group_id: '70', name: 'Example', view_count: '0', status: 'published',
  description: '', submit_label: 'Submit', save_and_continue: false, confirmation_message: 'Received.',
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

test('owner withdrawal serializes exact token ownership, rejects stale versions and replays missing deletion safely', async () => {
  const hash = Buffer.alloc(32, 7); let version: string | undefined = 'A'.repeat(43); let deletes = 0; let authorized = false;
  const client = clientWith(async (sql, values) => {
    assert.equal(authorized, true);
    if (sql.includes('pg_advisory_xact_lock')) { assert.deepEqual(values, ['form-draft:3:31:101']); return rows([]); }
    if (sql.includes('SELECT version FROM form_draft')) { assert.deepEqual(values, ['3', '31', '7', '101', hash]); return rows(version ? [{ version }] : []); }
    if (sql.includes('DELETE FROM form_draft')) { assert.deepEqual(values, ['3', '31', '7', '101', hash, 'A'.repeat(43)]); deletes += 1; version = undefined; return rows([]); }
    throw new Error('Unexpected withdrawal SQL');
  });
  const repo = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const remove = (candidate: string) => repo.deleteOwnDraft(tenant, context, '7', hash, candidate, async () => { authorized = true; });
  await assert.rejects(remove('B'.repeat(43)), FormDraftConflictError); assert.equal(deletes, 0);
  await remove('A'.repeat(43)); await remove('A'.repeat(43)); assert.equal(deletes, 1);
  authorized = false;
  await assert.rejects(repo.deleteOwnDraft(tenant, context, '7', hash, 'A'.repeat(43), async () => { throw new Error('Membership revoked'); }), /Membership revoked/u);
});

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
    if (sql.includes('DELETE FROM form_meta')) return rows([]);
    if (sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('clock_timestamp())*1000')) return rows([{now_ms:String(Date.now())}]);
    if (sql.includes('SELECT command_action,request_fingerprint')) return rows([]);
    if (sql.includes('DELETE FROM form_creation_command')) return rows([]);
    if (sql.includes('COUNT(*)::TEXT AS total FROM form_creation_command')) return rows([{total:'0'}]);
    if (sql.includes('INSERT INTO form_creation_command')) return rows([{command_key:'accepted'}]);
    if (sql.includes('FROM form')) return rows([{ ...formRow, status: 'draft' }]);
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const repository = new PostgreSQLFormsRepository(store, runner(client));
  const created = await repository.create(tenant, context, { name: 'Example',command_key:createFormCreationCommandKey() },async()=>undefined);
  assert.deepEqual(groups, [{
    key: 'page_1', label: 'Page 1', description: '', sort_order: 0, groups: [], fields: [],
    step: { key: 'page_1_step', label: 'Page 1', sort_order: 0 },
  }]);
  assert.equal(metaWrites, 8);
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
    published.revision, 'f'.repeat(64), async () => undefined, async () => [answer],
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
  }, frozenReceipt());
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repository.getPublished(tenant, context, '7');
  const receipt = await repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000',
    'Z'.repeat(43), 'f'.repeat(64), async () => undefined, async () => { throw new Error('Current values must not be revalidated on replay'); },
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
  }, frozenReceipt('e'.repeat(64)));
  const repository = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repository.getPublished(tenant, context, '7');
  await assert.rejects(repository.submit(
    tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000',
    published.revision, 'f'.repeat(64), async () => undefined, async () => [answer],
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
    'Z'.repeat(43), 'f'.repeat(64), async () => undefined, async () => { prepared = true; return [answer]; },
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

function clientWith(query: (sql: string, values: readonly unknown[]) => Promise<QueryResult<never>>, accepted?: ReturnType<typeof frozenReceipt>, historical = false): PoolClient {
  return { query: (sql: string, values: readonly unknown[] = []) => {
    if (sql.includes('SELECT form_submission_availability(')) return Promise.resolve(rows([{reason:'open'}]));
    if (sql.includes('SELECT lock_published_form(')) return Promise.resolve(rows([{locked:true}]));
    if (sql.includes('SELECT receipt.request_fingerprint, receipt.confirmation, receipt.submitted_at')) return Promise.resolve(rows(accepted ? [accepted] : []));
    if (/^\s*SELECT state FROM form_submission_lifecycle\b/u.test(sql)) return Promise.resolve(rows([]));
    if (sql.includes('SELECT record_form_submission(')) return Promise.resolve(rows([]));
    if (sql.includes('INSERT INTO form_submission_receipt')) return Promise.resolve(rows([{submitted_at:timestamp}]));
    if (sql.includes('SELECT id FROM form_data')) return Promise.resolve(rows(historical ? [{id:'1'}] : []));
    return query(sql, values);
  } } as unknown as PoolClient;
}
function frozenReceipt(fingerprint = 'f'.repeat(64)) {
  return {request_fingerprint:fingerprint,confirmation:{type:'message',message:'Frozen accepted confirmation'},submitted_at:timestamp};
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
    }, scenario === 'replay' ? frozenReceipt() : undefined);
    const run: FormsTransactionRunner = async (scope, operation) => { assert.equal(scope.notificationDelivery, true); return operation(client); };
    const repository = new PostgreSQLFormsRepository(schemaStore(), run, async (candidate, scope, current, receipt, snapshot) => {
      assert.equal(candidate, client); assert.equal(scope, tenant); assert.equal(current.id, '7'); assert.equal(receipt.replayed, false); assert.deepEqual(snapshot, [answer]);
      assert.equal(inserted, 1); queued++;
      if (scenario === 'failure') throw new Error('queue full');
    });
    // This helper read uses the ordinary request context, so compute revision
    // with the unmodified repository rather than asserting delivery privileges.
    const published = await new PostgreSQLFormsRepository(schemaStore(), runner(client)).getPublished(tenant, context, '7');
    const submit = repository.submit(tenant, context, '7', '550e8400-e29b-41d4-a716-446655440000', published.revision, 'f'.repeat(64), async () => undefined, async () => [answer]);
    if (scenario === 'failure') await assert.rejects(submit, /queue full/);
    else assert.equal((await submit).replayed, scenario === 'replay');
    assert.equal(queued, scenario === 'replay' ? 0 : 1);
  }
});


test('draft writes bind owner, immutable expiry and optimistic version; failures never return a receipt', async () => {
  const expires = new Date(Date.now() + 86_400_000);
  const tokenHash = Buffer.alloc(32, 3);
  let allowed = true;
  let persistedVersion = '';
  let calls = 0;
  let completed = 0;
  const client = clientWith(async (sql, values) => {
    if (sql.includes('INSERT INTO form_draft')) {
      calls++;
      assert.deepEqual(values.slice(0, 5), ['3', '31', '7', tokenHash, published.revision]);
      assert.equal(values[6], '101'); assert.equal(values[7], expires);
      assert.equal(values[9], persistedVersion); assert.equal(values[10], 100);
      const serialized = JSON.parse(values[5] as string);
      assert.deepEqual(serialized, [{field_key:'email', occurrence_path:[], value:'member@example.test'}]);
      assert.match(sql, /form_draft.version = \$10::TEXT OR form_draft.version = EXCLUDED.version/u);
      assert.doesNotMatch(sql, /DO UPDATE SET[\s\S]*expires_at =/u);
      if (!allowed) return rows([]);
      persistedVersion = values[8] as string;
      return rows([{ version:persistedVersion, revision:values[4], expires_at:expires, updated_at:timestamp }]);
    }
    if (sql.includes('FROM form_draft') || sql.includes('pg_advisory_xact_lock')) return rows([]);
    if (sql.includes('FROM form')) return rows([{...formRow, save_and_continue:true}]);
    if (sql.includes('UPDATE form SET view_count')) return rows([]);
    throw new Error('Unexpected SQL');
  });
  const repo = new PostgreSQLFormsRepository(schemaStore(), runner(client));
  const published = await repo.getPublished(tenant, context, '7');
  const write = () => repo.saveDraft(tenant, context, '7', tokenHash, published.revision, persistedVersion, expires, async () => [answer], async () => undefined, async (savedSchema, answers, savedClient) => {
    assert.equal(calls, completed + 1); assert.notEqual(persistedVersion, ''); assert.equal(savedSchema, schema); assert.deepEqual(answers, [answer]); assert.equal(savedClient, client); completed++;
  });
  const saved = await write();
  assert.match(saved.version,/^[A-Za-z0-9_-]{43}$/u);
  assert.equal((await write()).version, saved.version);
  allowed = false;
  await assert.rejects(write(), FormDraftConflictError);
  assert.equal(calls,3);
  assert.equal(completed,2);
  allowed = true;
  await assert.rejects(repo.saveDraft(tenant, context, '7', tokenHash, published.revision, persistedVersion, expires, async () => [answer], async () => undefined, async () => { throw new Error('Lock storage failed'); }), /Lock storage failed/u);
});

test('draft reads fail closed for disabled, absent, expired and stale responses before validating values', async () => {
  for (const state of ['disabled','missing','expired','stale','available']) {
    let verified = 0;
    const client = clientWith(async (sql, values) => {
      if (sql.includes('FROM form_draft')) {
        assert.deepEqual(values, ['3','31','7',Buffer.alloc(32, 4),'101']);
        return rows(state === 'missing' ? [] : [{version:'D'.repeat(43), revision:state === 'stale' ? 'Z'.repeat(43) : published.revision,
          draft_answers:[], expires_at:new Date(Date.now()+86_400_000), updated_at:timestamp, expired:state === 'expired'}]);
      }
      if (sql.includes('UPDATE form SET view_count')) return rows([]);
      if (sql.includes('FROM form')) return rows([{...formRow,save_and_continue:state !== 'disabled'}]);
      throw new Error('Unexpected SQL');
    });
    const repo = new PostgreSQLFormsRepository(schemaStore(),runner(client));
    const published = await repo.getPublished(tenant,context,'7');
    const read = repo.getDraft(tenant,context,'7',Buffer.alloc(32,4),async (_schema,answers, candidate) => {
      assert.equal(candidate,client); assert.deepEqual(answers,[]); verified++;
    },async () => undefined);
    if (state === 'available') assert.equal((await read).version,'D'.repeat(43));
    else if (state === 'stale') {
      const recovered = await read;
      assert.equal(recovered.currentRevision, published.revision);
      assert.equal(recovered.omittedAnswerCount, 0);
    } else await assert.rejects(read,{disabled:FormNotFoundError,missing:FormDraftNotFoundError,expired:FormDraftExpiredError}[state]!);
    assert.equal(verified,state === 'available' || state === 'stale' ? 1 : 0);
  }
});

test('new submissions fence and delete their current draft; receipt replay preserves later progress', async () => {
  for (const replay of [false,true]) {
    let deleted = 0;
    let ownerLocked = false;
    const hash = Buffer.alloc(32,9);
    const client = clientWith(async (sql, values) => {
      if (sql.includes('pg_advisory_xact_lock') && values[0] === 'form-draft:3:31:101') { ownerLocked = true; return rows([]); }
      if (sql.includes('DELETE FROM form_draft')) { deleted++; assert.deepEqual(values,['3','31','7','101',hash,'A'.repeat(43)]); return rows([]); }
      if (sql.includes('SELECT version, draft_revision AS revision FROM form_draft')) return rows([{version:'A'.repeat(43), revision: published.revision}]);
      if (sql.includes('JOIN fields AS field')) return rows(replay ? [storedAnswer(answer.valueText!)] : []);
      if (sql.includes('UPDATE form SET view_count') || sql.includes('pg_advisory_xact_lock')) return rows([]);
      if (sql.includes('FROM form')) return rows([formRow]);
      if (sql.includes('INSERT INTO form_data')) return rows([{submitted_at:timestamp}]);
      throw new Error('Unexpected SQL');
    }, replay ? frozenReceipt() : undefined);
    const repo = new PostgreSQLFormsRepository(schemaStore(),runner(client));
    const published = await repo.getPublished(tenant,context,'7');
    const receipt = await repo.submit(tenant,context,'7','550e8400-e29b-41d4-a716-446655440000',published.revision,'f'.repeat(64),async()=>undefined,async()=>{ assert.equal(ownerLocked,true,'Draft owner lock must precede value-history validation'); return [answer]; },hash,'A'.repeat(43));
    assert.equal(receipt.replayed,replay); assert.equal(deleted,replay ? 0 : 1);
    assert.equal(ownerLocked,!replay);
  }
});


test('historical owner response has no invented receipt or confirmation', async () => {
  const client=clientWith(async(sql)=>{if(sql.includes('pg_advisory_xact_lock'))return rows([]);throw new Error('Current schema must not be read');},undefined,true);
  const repo=new PostgreSQLFormsRepository(schemaStore(),runner(client));
  await assert.rejects(repo.submit(tenant,context,'7','550e8400-e29b-41d4-a716-446655440000','A'.repeat(43),'f'.repeat(64),async()=>undefined,async()=>[answer]),FormReceiptUnavailableError);
  await assert.rejects(repo.getReceipt(tenant,context,'7','550e8400-e29b-41d4-a716-446655440000',async()=>undefined),FormReceiptUnavailableError);
});
