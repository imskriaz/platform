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

test('permanent deletion checks replies inside the same tenant', async () => {
  const queries: CapturedQuery[] = [];
  const row = commentRow();
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes('SELECT 1 FROM comment WHERE id=') && sql.includes('FOR UPDATE')) return { rows: [{}] };
      if (sql.startsWith('SELECT 1 FROM comment\n        WHERE network_id') && sql.includes('parent_comment_id')) return { rows: [] };
      if (sql.startsWith('DELETE FROM comment WHERE')) return { rows: [] };
      if (sql.includes('FROM comment JOIN users')) return { rows: [row] };
      return { rows: [] };
    },
  };
  const runTransaction: CommentTransactionRunner = async (_context, operation) => operation(client as never);
  const repository = new PostgreSQLCommentRepository(runTransaction);
  const tenant = { network_id: '11', site_id: '22' } as never;
  const actor = { userId: '7', transactionContext: {} as never };
  const current = await repository.get(tenant, actor, row.id);
  assert.ok(current);
  await repository.delete(tenant, actor, row.id, current.revision);
  const childCheck = queries.find((query) => query.sql.startsWith('SELECT 1 FROM comment\n        WHERE network_id'));
  assert.match(childCheck?.sql ?? '', /network_id = \$1::BIGINT AND site_id = \$2::BIGINT/u);
  assert.deepEqual(childCheck?.values, ['11', '22', row.id]);
});

test('removing a reaction is tenant scoped', async () => {
  const queries: CapturedQuery[] = [];
  const row = commentRow({ status: 'approved' });
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes('FROM comment\n') && sql.includes("status='approved'")) return { rows: [{}] };
      if (sql.startsWith('DELETE FROM comment_reaction')) return { rows: [] };
      if (sql.includes('FROM comment JOIN users')) return { rows: [row] };
      return { rows: [] };
    },
  };
  const runTransaction: CommentTransactionRunner = async (_context, operation) => operation(client as never);
  const repository = new PostgreSQLCommentRepository(runTransaction);
  await repository.setReaction(
    { network_id: '11', site_id: '22' } as never,
    { userId: '7', transactionContext: {} as never },
    row.id,
    null,
  );
  const removal = queries.find((query) => query.sql.startsWith('DELETE FROM comment_reaction'));
  assert.match(removal?.sql ?? '', /network_id=\$1::BIGINT AND site_id=\$2::BIGINT/u);
  assert.deepEqual(removal?.values, ['11', '22', row.id, '7']);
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

function commentRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: '41', post_id: '9', post_type: 'post', parent_comment_id: null,
    author_user_id: '7', author_display_name: 'Author', attachment_asset_id: null,
    body_markdown: 'Comment', status: 'trash', status_before_trash: 'approved',
    moderated_by_user_id: null, moderated_at: null, edited_by_user_id: null,
    edited_at: null, created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'), reaction_counts: {},
    viewer_reaction: null, reply_count: '0', meta: [], ...overrides,
  };
}
