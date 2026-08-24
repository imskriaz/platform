import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = async (name) => readFile(new URL(`../db/migrations/${name}`, import.meta.url), 'utf8');

test('Network writes have one database-managed monotonic revision', async () => {
  const schema = await migration('00023_network_revision.sql');
  assert.match(schema, /ADD COLUMN revision BIGINT NOT NULL DEFAULT 1/u);
  assert.match(schema, /NEW\.revision = OLD\.revision \+ 1/u);
  assert.match(schema, /BEFORE UPDATE ON networks/u);
});

test('taxonomy parent integrity is serialized and cycle-safe in PostgreSQL', async () => {
  const schema = await migration('00024_taxonomy_parent_integrity.sql');
  assert.match(schema, /pg_advisory_xact_lock/u);
  assert.match(schema, /parent\.taxonomy = NEW\.taxonomy/u);
  assert.match(schema, /WITH RECURSIVE ancestors/u);
  assert.match(schema, /term parent would create a cycle/u);
  assert.match(schema, /BEFORE INSERT OR UPDATE OF parent_term_id, taxonomy ON term/u);
});

test('nearest Member Type state masks a more distant default of the same key', async () => {
  const schema = await migration('00025_effective_member_type_default.sql');
  assert.match(schema, /SELECT DISTINCT ON \(candidate\.member_type_key\) candidate\.\*/u);
  assert.match(schema, /ORDER BY candidate\.member_type_key, candidate\.distance/u);
  assert.match(schema, /WHERE effective\.definition_state = 'defined'[\s\S]*effective\.is_default/u);
});

test('automatic membership expiry is bounded, concurrent, and role-provenance safe', async () => {
  const schema = await migration('00026_user_membership_expiry.sql');
  assert.match(schema, /batch_limit < 1 OR batch_limit > 500/u);
  assert.match(schema, /LIMIT batch_limit[\s\S]*FOR UPDATE OF membership SKIP LOCKED/u);
  assert.match(schema, /assignment\.source_user_membership_id = candidate\.id/u);
  assert.match(schema, /SET status = 'expired', ended_at = membership\.expires_at/u);
  assert.match(schema, /GRANT EXECUTE ON FUNCTION expire_due_user_memberships\(INTEGER\) TO app_runtime/u);
});
