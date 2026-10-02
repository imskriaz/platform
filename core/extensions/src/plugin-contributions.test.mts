import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePluginContributions } from './plugin-contributions.ts';

const declaration = () => ({ sdkVersion: 1, messages: { reviewer: 'Reviewer' }, postTypes: [], roles: [{ key: 'sample.reviewer', name: 'reviewer', description: '', scopes: ['site'] }] });
test('owner roles are immutable declarations with no grants/default/admin authority and revalidate unchanged', () => {
  const parsed = parsePluginContributions(declaration(), 'sample');
  assert.deepEqual(parsePluginContributions(parsed, 'sample'), parsed);
  assert.ok(Object.isFrozen(parsed.roles[0]));
  assert.ok(Object.isFrozen(parsed.messages));
  assert.equal(parsed.roles[0]!.name, 'reviewer');
  assert.throws(()=>parsePluginContributions({...declaration(),roles:[{...declaration().roles[0],key:'custom.reviewer'}]},'custom'),TypeError);
});

test('message UTF-8 and declaration count bounds fail before registration and recover after correction', () => {
  const input = declaration();
  const exact = 'é'.repeat(60);
  assert.equal(parsePluginContributions({ ...input, messages: { reviewer: exact } }, 'sample').messages.reviewer, exact);
  for (const text of ['é'.repeat(61), ' Reviewer ', 'Reviewer\u0000', '']) assert.throws(() => parsePluginContributions({ ...input, messages: { reviewer: text } }, 'sample'), TypeError);
  assert.throws(() => parsePluginContributions({ ...input, roles: Array.from({ length: 17 }, (_, index) => ({ ...input.roles[0], key: `sample.role-${index}` })) }, 'sample'), TypeError);
  assert.throws(() => parsePluginContributions({ ...input, roles: [{ ...input.roles[0], scopes: ['site','site'] }] }, 'sample'), TypeError);
  assert.deepEqual(parsePluginContributions(input, 'sample').roles[0]?.scopes, ['site']);
});
test('foreign/protected roles, grants, duplicate entries, inactive scopes and stale messages are rejected', () => {
  for (const input of [
    { ...declaration(), roles: [{ ...declaration().roles[0], key: 'admin' }] },
    { ...declaration(), roles: [{ ...declaration().roles[0], key: 'other.reviewer' }] },
    { ...declaration(), roles: [{ ...declaration().roles[0], scopes: ['platform'] }] },
    { ...declaration(), roles: [{ ...declaration().roles[0], default: true }] },
    { ...declaration(), roles: [...declaration().roles, ...declaration().roles] },
    { ...declaration(), messages: { ...declaration().messages, stale: 'Unused' } },
  ]) assert.throws(() => parsePluginContributions(input, 'sample'), TypeError);
});

test('complete owner PostType declarations retain catalog identities and reject malformed presentation/features', () => {
  const messages = { name: 'Reviews', singular: 'Review', add: 'Add review', edit: 'Edit review', view: 'View review', search: 'Search reviews', empty: 'No reviews found' };
  const postType = { key: 'sample.review', capabilityKey: 'sample.reviews', labels: { name: 'name', singular_name: 'singular', add_new_item: 'add', edit_item: 'edit', view_item: 'view', search_items: 'search', not_found: 'empty' }, description: '', public: true, hierarchical: false, showUi: true, showInNavigation: true, rewriteBase: 'sample-reviews', hasArchive: true, supports: ['title', 'editor'], taxonomies: ['category'] };
  const input = { sdkVersion: 1, messages, postTypes: [postType], roles: [] };
  const parsed = parsePluginContributions(input, 'sample');
  assert.deepEqual(parsePluginContributions(parsed, 'sample'), parsed);
  assert.equal(parsed.postTypes[0]!.labels.name, 'name');
  for (const change of [{ key: 'core.post' }, { capabilityKey: 'core.posts' }, { supports: ['arbitrary-js'] }, { taxonomies: ['tenant-private'] }, { rewriteBase: '' }, { labels: { ...postType.labels, name: 'missing' } }]) {
    assert.throws(() => parsePluginContributions({ ...input, postTypes: [{ ...postType, ...change }] }, 'sample'), TypeError);
  }
});
