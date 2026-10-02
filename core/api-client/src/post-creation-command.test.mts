import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostCommandKey, postCommandExpiry, postCreationCommandPolicy, postMutationBodyLimitBytes } from './post-creation-command.ts';

test('creation identity pins its immutable deadline and preserves UUID randomness', () => {
  const now = Date.now();
  const keys = Array.from({ length: 1_000 }, () => createPostCommandKey(now));
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) {
    assert.match(key, /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u);
    assert.equal(postCommandExpiry(key, now), now + postCreationCommandPolicy.lifetimeMs);
    assert.equal(postCommandExpiry(key, now + postCreationCommandPolicy.lifetimeMs), null);
  }
  assert.equal(postCommandExpiry(createPostCommandKey(now + postCreationCommandPolicy.futureSkewMs + 1), now), null);
  for (const key of [null, {}, '', crypto.randomUUID(), keys[0]!.toUpperCase()]) assert.equal(postCommandExpiry(key, now), null);
  assert.equal(postCommandExpiry(keys[0], Number.NaN), null);
  assert.throws(() => createPostCommandKey(-1));
  assert.throws(() => createPostCommandKey(2 ** 48));
});


test('Post JSON bound admits maximum escaped content and bounded taxonomy metadata', () => {
  const content = JSON.stringify({ body_markdown: '\u0000'.repeat(32_768), title: '\u0000'.repeat(300),
    excerpt: '\u0000'.repeat(1_000), slug: 's'.repeat(180),
    category_term_ids: Array(100).fill('9223372036854775807'), tag_term_ids: Array(100).fill('9223372036854775807'),
    expected_category_term_ids: Array(100).fill('9223372036854775807'), expected_tag_term_ids: Array(100).fill('9223372036854775807'),
    distribution_site_ids: Array(100).fill('9223372036854775807') });
  assert.ok(Buffer.byteLength(content) > 16 * 1_024);
  assert.ok(Buffer.byteLength(content) < postMutationBodyLimitBytes);
  assert.equal(postCreationCommandPolicy.maximumBrowserCommandBytes, postMutationBodyLimitBytes);
});
