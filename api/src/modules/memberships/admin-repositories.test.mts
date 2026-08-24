import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('projects only the latest Network subscription in Platform lists', async () => {
  const source = await readFile(new URL('./admin-repositories.ts', import.meta.url), 'utf8');
  const listStart = source.indexOf('class PostgreSQLNetworkSubscriptionRepository');
  const listEnd = source.indexOf('\n  get(networkId:', listStart);
  const listSource = source.slice(listStart, listEnd);

  assert.match(listSource, /WITH latest_subscription AS/g);
  assert.match(listSource, /SELECT DISTINCT ON \(network_id\)/g);
  assert.match(listSource, /ORDER BY network_id, created_at DESC, id DESC/g);
  assert.doesNotMatch(listSource, /FROM network_subscriptions AS subscription/);
});
