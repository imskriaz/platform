import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../db/migrations/00007_notification_delivery.sql', import.meta.url), 'utf8');
const subjectPrivacy = await readFile(new URL('../db/migrations/00086_sensitive_notification_subject.sql', import.meta.url), 'utf8');

test('sensitive subject privacy migrates existing metadata and enforces future writes', () => {
  assert.match(subjectPrivacy, /UPDATE notifications SET title = 'Sensitive notification'/u);
  assert.match(subjectPrivacy, /WHERE sensitive AND title <> 'Sensitive notification'/u);
  assert.match(subjectPrivacy, /CHECK \(NOT sensitive OR title = 'Sensitive notification'\)/u);
  assert.match(subjectPrivacy, /COALESCE\(previous_admin, 'false'\)/u);
  assert.doesNotMatch(subjectPrivacy, /UPDATE notification_meta|SET request_hash/u);
});

test('delivery retention delete remains exact-Network and delivery-only under RLS', () => {
  assert.match(migration, /CREATE POLICY notifications_delivery_delete ON notifications FOR DELETE/u);
  assert.match(migration, /app_is_notification_delivery\(\)[\s\S]*app_network_matches\(network_id\)[\s\S]*visibility = 'delivery_only'/u);
  assert.match(migration, /delivery_status IN \('sent', 'delivered', 'failed'\)/u);
});

test('outbox schema keeps scoped idempotency and separate indexed lifecycle facts', () => {
  assert.match(migration, /UNIQUE NULLS NOT DISTINCT \(network_id, site_id, idempotency_key\)/u);
  assert.match(migration, /notifications_delivery_pending_global_idx[\s\S]*\(next_attempt_at, network_id, id\)/u);
  assert.match(migration, /notifications_delivery_lease_global_idx[\s\S]*\(delivery_lease_expires_at, network_id, id\)/u);
  assert.match(migration, /notifications_delivery_retention_global_idx[\s\S]*\(updated_at, network_id, id\)/u);
  assert.match(migration, /meta_key <> 'delivery_payload'[\s\S]*OCTET_LENGTH\(value_text\) <= 65536/u);
});

test('notification worker can discover active Network ids without tenant scope', () => {
  assert.match(migration, /CREATE POLICY networks_notification_worker_discovery ON networks FOR SELECT/u);
  assert.match(migration, /USING \(app_is_notification_worker\(\)\)/u);
});
