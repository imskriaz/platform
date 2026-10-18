import assert from 'node:assert/strict';
import test from 'node:test';
import { postCreationCommandPolicy, createPostCommandKey } from '@platform/api-client/post-creation-command';
import { beginPostCreation, pendingPostCreation, completePostCreation, samePostCreation, discardPostCreation, PostCreationRecoveryError } from './postCreationRecovery.ts';

function storage() {
  const entries = new Map<string, string>();
  return { entries, getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); }, removeItem: (key: string) => { entries.delete(key); } };
}
const draft = { post_type: 'post', locale: 'en', parent_post_id: null, menu_order: 0,
  translation_post_id: null, visibility: 'public' as const, title: 'Draft', slug: 'draft',
  body_markdown: 'Body', category_term_ids: [], tag_term_ids: [], distribution_site_ids: [] };

test('offline, unknown results, refresh and later edits retry the original command without duplicate identity', () => {
  const store = storage();
  const first = beginPostCreation('user:site:new:en', draft, store);
  const changed = { ...draft, title: 'Later edit', category_term_ids: ['4'] };
  assert.deepEqual(beginPostCreation('user:site:new:en', changed, store), first);
  assert.deepEqual(pendingPostCreation('user:site:new:en', store), first);
  assert.equal(samePostCreation(first, draft), true);
  assert.equal(samePostCreation(first, changed), false);
  assert.equal(samePostCreation(first, { ...draft, distribution_site_ids: ['8'] }), false);
  assert.equal(pendingPostCreation('different-user:site:new:en', store), null);
  completePostCreation('user:site:new:en', createPostCommandKey(), store);
  assert.deepEqual(pendingPostCreation('user:site:new:en', store), first);
  completePostCreation('user:site:new:en', first.command_key, store);
  assert.equal(pendingPostCreation('user:site:new:en', store), null);
  assert.notEqual(beginPostCreation('user:site:new:en', changed, store).command_key, first.command_key);
});

test('corrupt, oversized, expired and storage-full commands fail before network admission and keep recovery data', () => {
  const store = storage();
  const key = 'platform.postCreation.scope';
  for (const text of ['{', 'null', '[]', JSON.stringify({ ...draft, command_key: crypto.randomUUID() }),
    JSON.stringify({ ...draft, command_key: createPostCommandKey(Date.now() - postCreationCommandPolicy.lifetimeMs) }),
    ...[{ parent_post_id: undefined }, { parent_post_id: '0' }, { translation_post_id: {} },
      { category_term_ids: ['9223372036854775808'] }, { locale: '' }, { locale: 'en_US' }, { locale: 'EN' }, { locale: 'en-usa' }, { locale: 3 }, { excerpt: 5 }, { template_key: {} },
      { post_format: null }, { extra: true }].map((corruption) => JSON.stringify({ ...draft, command_key: createPostCommandKey(), ...corruption })),
    'x'.repeat(postCreationCommandPolicy.maximumBrowserCommandBytes + 1)]) {
    store.setItem(key, text);
    assert.throws(() => beginPostCreation('scope', draft, store));
    assert.equal(store.getItem(key), text);
  }
  discardPostCreation('scope', store);
  assert.equal(store.getItem(key), null);
  assert.ok(beginPostCreation('scope', draft, store).command_key);
  const full = { ...storage(), setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); } };
  assert.throws(() => beginPostCreation('scope', draft, full), { name: 'QuotaExceededError' });
  const ignoredWrites = { ...storage(), setItem: () => undefined };
  assert.throws(() => beginPostCreation('scope', draft, ignoredWrites), /storage is unavailable/u);
});

test('invalid stored locales fail closed as explicit creation recovery', () => {
  const store = storage();
  const key = 'platform.postCreation.scope';
  for (const locale of ['', ' ', 'en_US', 'EN', 'en-usa', 3]) {
    const text = JSON.stringify({ ...draft, locale, command_key: createPostCommandKey() });
    store.setItem(key, text);
    assert.throws(() => pendingPostCreation('scope', store), PostCreationRecoveryError);
    assert.equal(store.getItem(key), text);
    discardPostCreation('scope', store);
    assert.equal(store.getItem(key), null);
  }
});

test('failed recovery cleanup retains the committed command for exact retry', () => {
  for (const removeItem of [() => undefined, () => { throw new DOMException('Unavailable', 'SecurityError'); }]) {
    const store = { ...storage(), removeItem };
    const command = beginPostCreation('scope', draft, store);
    assert.throws(() => completePostCreation('scope', command.command_key, store));
    assert.deepEqual(pendingPostCreation('scope', store), command);
    assert.deepEqual(beginPostCreation('scope', { ...draft, title: 'Later edit' }, store), command);
  }
});
