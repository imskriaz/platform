import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidCommentInputError } from './errors.ts';
import {
  commentMeta,
  commentUpdatesInput,
  editCommentInput,
  encodeCommentUpdateCursor,
  publicCommentListInput,
  submitCommentInput,
} from './validation.ts';

test('normalizes bounded threaded submissions and pagination', () => {
  assert.deepEqual(submitCommentInput({
    parent_comment_id: '12', attachment_asset_id: null,
    body_markdown: '  Useful reply.  ', idempotency_key: 'reply:client-1',
  }), {
    parentCommentId: '12', attachmentAssetId: null,
    bodyMarkdown: 'Useful reply.', idempotencyKey: 'reply:client-1',
  });
  assert.deepEqual(publicCommentListInput({ parent_comment_id: null, after_id: '9', limit: '25' }), {
    parentCommentId: null, afterId: '9', limit: 25,
  });
  assert.throws(() => publicCommentListInput({ limit: 51 }), InvalidCommentInputError);
});

test('round trips an opaque updated-since cursor and rejects malformed revisions', () => {
  const updatedAt = new Date('2026-08-25T10:11:12.000Z');
  const cursor = encodeCommentUpdateCursor(updatedAt, '42');
  assert.deepEqual(commentUpdatesInput({
    updated_since: '2026-08-24T00:00:00.000Z', cursor, limit: 50,
  }), { updatedSince: new Date('2026-08-24T00:00:00.000Z'), cursor: { updatedAt, id: '42' }, limit: 50 });
  assert.throws(() => editCommentInput({ body_markdown: 'x', revision: 'stale' }), InvalidCommentInputError);
});

test('accepts one bounded opaque typed meta value', () => {
  assert.deepEqual(commentMeta({ key: 'plugin.sentiment', value: { kind: 'decimal', value: '0.75' } }), {
    key: 'plugin.sentiment', value: { kind: 'decimal', value: '0.75' },
  });
  assert.throws(() => commentMeta({ key: 'Bad key', value: { kind: 'text', value: 'x' } }), InvalidCommentInputError);
  assert.throws(() => commentMeta({ key: 'plugin.value', value: { kind: 'json', value: 'x'.repeat(20_000) } }), InvalidCommentInputError);
});
