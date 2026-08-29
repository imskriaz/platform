import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../db/migrations/00049_background_tasks.sql', import.meta.url), 'utf8');

test('central background task queue is bounded, leased, deduplicated, and forced-RLS', () => {
  assert.match(migration, /CREATE TABLE background_tasks/u);
  assert.match(migration, /jsonb_typeof\(payload\) = 'object'/u);
  assert.match(migration, /octet_length\(payload::text\) <= 65536/u);
  assert.match(migration, /background_tasks_active_dedup_idx/u);
  assert.match(migration, /ALTER TABLE background_tasks FORCE ROW LEVEL SECURITY/u);
  assert.match(migration, /background_task_attempts/u);
  assert.match(migration, /pg_notify\('platform_tasks'/u);
});

test('task queue permissions separate producer inserts from worker lifecycle access', () => {
  assert.match(migration, /background_tasks_worker_access ON background_tasks FOR ALL/u);
  assert.match(migration, /background_tasks_producer_insert ON background_tasks FOR INSERT/u);
  assert.match(migration, /app_is_task_worker\(\)/u);
  assert.match(migration, /app_is_task_producer\(\)/u);
});
