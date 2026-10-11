import assert from 'node:assert/strict';
import test from 'node:test';
import { and, eq, sql } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import { transactionOrm, executeOrm } from './orm.ts';
import { termTable } from '../core/admin-content/term-table.ts';

test('ORM builds parameterized Terms mutations without acquiring or querying another client', async () => {
  const calls: { text: string; params: unknown[] }[] = [];
  const result = { rows: [{ id: '9223372036854775807', created_at: new Date('2026-01-01Z') }], rowCount: 1 };
  const client = { query: async (text: string, params: unknown[]) => { calls.push({ text, params }); return result; } } as unknown as PoolClient;
  const db = transactionOrm(client);
  assert.equal(db.$client, client);
  const id = '9223372036854775807';
  const value: typeof termTable.$inferInsert = { networkId: id, parentTermId: null, taxonomy: 'category', locale: 'en',
    translationGroupId: id, name: "'); DROP TABLE term; --", slug: 'safe', description: null, sortOrder: 0 };
  const insert = db.insert(termTable).values(value).returning({ id: sql<string>`${termTable.id}::TEXT` });
  const update = db.update(termTable).set({ name: value.name, description: null, status: 'inactive' })
    .where(and(eq(termTable.networkId, id), eq(termTable.id, id)));
  const remove = db.delete(termTable).where(and(eq(termTable.networkId, id), eq(termTable.id, id)));
  for (const query of [insert, update, remove]) {
    const compiled = query.toSQL();
    assert.equal(calls.length, 0);
    assert.doesNotMatch(compiled.sql, /DROP TABLE|9223372036854775807/u);
    assert.ok(compiled.params.includes(id));
    if (query !== remove) assert.ok(compiled.params.includes(value.name));
  }
  assert.equal(await executeOrm(client, insert), result);
  assert.equal(result.rows[0].id, id);
  assert.ok(result.rows[0].created_at instanceof Date);
  assert.deepEqual(calls[0], { text: insert.toSQL().sql, params: insert.toSQL().params });
  assert.deepEqual(calls[0].params, [id, null, 'category', 'en', id, value.name, 'safe', null, 0]);
  assert.match(calls[0].text, /"id".*default.*returning "id"::TEXT/u);
  await executeOrm(client, update);
  await executeOrm(client, remove);
  assert.equal(calls.length, 3);
  assert.match(calls[1].text, /where \("term"\."network_id" = \$\d+ and "term"\."id" = \$\d+\)/u);
  assert.match(calls[2].text, /where \("term"\."network_id" = \$1 and "term"\."id" = \$2\)/u);
});

test('ORM preserves native database failure identity and adds no retries or parameter logging', async () => {
  for (const code of ['23503', '23505', '23514', '53100', '53200', '57014', '08006', '40001', '40P01']) {
    const failure = Object.assign(new Error('Native PostgreSQL failure'), { code });
    let calls = 0;
    const client = { query: async () => { calls++; throw failure; } } as unknown as PoolClient;
    const query = transactionOrm(client).delete(termTable).where(eq(termTable.id, '1'));
    await assert.rejects(executeOrm(client, query), error => error === failure);
    assert.equal(calls, 1);
    assert.equal('params' in failure, false);
  }
});

test('ORM compilation failure reaches no database operation', () => {
  let queries = 0;
  const client = { query: () => { queries++; } } as unknown as PoolClient;
  const failure = new Error('Invalid builder');
  assert.throws(() => executeOrm(client, { toSQL: () => { throw failure; } }), error => error === failure);
  assert.equal(queries, 0);
});
