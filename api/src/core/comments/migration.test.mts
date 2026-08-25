import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = new URL('../../../db/migrations/00029_comments.sql', import.meta.url);

test('comments migration keeps scope, threading, lifecycle, and idempotency typed', async () => {
  const sql = await readFile(migration, 'utf8');
  assert.match(sql, /CREATE TABLE comment \(/u);
  assert.match(sql, /FOREIGN KEY \(post_id, network_id, site_id\)[\s\S]*REFERENCES post\(id, network_id, site_id\)/u);
  assert.match(sql, /FOREIGN KEY \(parent_comment_id, network_id, site_id, post_id\)/u);
  assert.match(sql, /NEW\.parent_comment_id IS DISTINCT FROM OLD\.parent_comment_id/u);
  assert.match(sql, /status IN \('pending', 'approved', 'spam', 'trash'\)/u);
  assert.match(sql, /network_id, site_id, post_id, author_user_id, idempotency_key_hash/u);
  assert.match(sql, /comment thread depth exceeds eight replies/u);
});

test('comments migration isolates private meta and permits only approved public reads', async () => {
  const sql = await readFile(migration, 'utf8');
  assert.match(sql, /CREATE POLICY comment_read[\s\S]*status = 'approved'/u);
  assert.match(sql, /CREATE POLICY comment_meta_admin_access/u);
  assert.doesNotMatch(sql, /CREATE POLICY comment_meta_public/u);
  assert.match(sql, /CREATE POLICY comment_owner_update[\s\S]*INTERVAL '15 minutes'/u);
  assert.match(sql, /comment moderation fields require an administrator/u);
  for (const table of ['comment', 'comment_meta', 'comment_reaction', 'comment_subscription']) {
    assert.match(sql, new RegExp(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`, 'u'));
  }
});

test('engagement facts use typed tables and the canonical asset authority', async () => {
  const sql = await readFile(migration, 'utf8');
  assert.match(sql, /CREATE TABLE comment_reaction/u);
  assert.match(sql, /CONSTRAINT comment_reaction_unique UNIQUE \(comment_id, user_id\)/u);
  assert.match(sql, /CREATE TABLE comment_subscription/u);
  assert.match(sql, /UNIQUE NULLS NOT DISTINCT[\s\S]*post_id, comment_id, user_id/u);
  assert.match(sql, /REFERENCES assets\(id, network_id, site_id\)/u);
});
