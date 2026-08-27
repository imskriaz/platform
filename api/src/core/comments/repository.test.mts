import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgreSQLCommentRepository } from './repository.ts';
import type { CommentTransactionRunner } from './types.ts';

type CapturedQuery = { sql: string; values: readonly unknown[] };

test('the unfiltered moderation queue excludes the explicit Spam and Trash buckets', async () => {
  const unfiltered = await captureAdminList();
  assert.equal(unfiltered[0]?.values[3], '');
  assert.equal(unfiltered[0]?.values.length, 7);
  assert.match(unfiltered[0]?.sql ?? '', /comment\.status IN \('pending', 'approved'\)/u);
  assert.match(unfiltered[0]?.sql ?? '', /post\.post_type = ANY\(\$7::VARCHAR\[\]\)/u);
  assert.match(unfiltered[1]?.sql ?? '', /NULLIF\(\$8, ''\)::BIGINT/u);
  assert.deepEqual(unfiltered[1]?.values[6], expectPostTypes());
  assert.equal(unfiltered[1]?.values[7], '3');

  const spam = await captureAdminList('spam');
  assert.equal(spam[0]?.values[3], 'spam');
  assert.match(spam[0]?.sql ?? '', /OR comment\.status = \$4/u);
});

async function captureAdminList(status?: 'spam'): Promise<CapturedQuery[]> {
  const queries: CapturedQuery[] = [];
  const client = {
    query: async (sql: string, values: readonly unknown[]) => {
      queries.push({ sql, values });
      return { rows: queries.length === 1 ? [{ total: '0' }] : [] };
    },
  };
  const runTransaction: CommentTransactionRunner = async (_context, operation) => (
    operation(client as never)
  );
  const repository = new PostgreSQLCommentRepository(runTransaction);
  await repository.adminList(
    { network_id: '1', site_id: '2' } as never,
    { userId: '3', transactionContext: {} as never },
    { ...(status ? { status } : {}), limit: 20, offset: 0 },
    ['post'],
  );
  return queries;
}

function expectPostTypes(): readonly string[] {
  return ['post'];
}
