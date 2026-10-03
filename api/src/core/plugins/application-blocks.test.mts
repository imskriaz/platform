import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree, BlockTypeDefinition, PostTypeDefinition, ReplaceBlocks } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { InstalledPluginBlockCatalog, pluginBlockDefinition } from './application-blocks.ts';
import { applicationManifest as manifest, applicationDatabase, applicationContext } from './application-test-fixture.mts';
import { DefaultBlockService } from '../blocks/service.ts';
import type { BlockRepository, BlockCatalog } from '../blocks/types.ts';
import { normalizeBlockTree } from '../blocks/validation.ts';
import { InvalidBlockInputError } from '../blocks/errors.ts';
import { createCoreHooks } from '../extensions/core-hooks.ts';

const revision = 'A'.repeat(43);
const definition = pluginBlockDefinition(manifest, manifest.blocks!.definitions[0]!);
const core = { key: 'core.text', owner: 'core', category: 'Content', label: 'Text', icon: 'text', supports: [], render_type: 'component' } as BlockTypeDefinition;
const block = { client_id: 'callout', block_type: definition.key, parent_client_id: null, sort_order: 0, content: { heading: 'Authored heading', text: 'Authored body' } };
const stored: BlockTree = { post_id: '1', revision, blocks: [block,
  { client_id: 'nested', block_type: core.key, parent_client_id: block.client_id, sort_order: 0, content: { text: 'Nested text' } },
  { client_id: 'standalone', block_type: core.key, parent_client_id: null, sort_order: 1, content: { text: 'Public text' } }] };

function fixture(options: { hookInjectInvalid?: boolean; stored?: BlockTree } = {}) {
  const db = applicationDatabase(); let writes = 0; let clientUsed: PoolClient | undefined;
  const catalog: BlockCatalog = { types: () => [core, definition], get: (key) => [core, definition].find((item) => item.key === key) };
  const provider = new InstalledPluginBlockCatalog(catalog, [manifest], { enabled: async () => db.options.enabled,
    enabledKeys: async (_scope, client) => { assert.ok(client); return db.options.enabled ? [manifest.key] : []; } }, db.runTransaction);
  const current = options.stored ?? stored;
  const repository: BlockRepository = { get: async () => current, getPublic: async () => current,
    postOwner: async () => ({ authorUserId: applicationContext.actor.userId, postType: 'post', status: 'published' }),
    replace: async (_tenant, _postId, _revision, blocks, client, authorizeEffect) => { await authorizeEffect(client!, { author_user_id: applicationContext.actor.userId, post_type: 'post' }); clientUsed = client; writes += 1; return { ...stored, blocks: [...blocks] }; } };
  const hooks = options.hookInjectInvalid ? createCoreHooks([(scope) => scope.addFilter('core.block.before_save', (value) => ({ ...value,
    blocks: value.blocks.map((block) => ({ ...block, content: { ...block.content, private: 'undeclared' } })) }))]) : undefined;
  const service = new DefaultBlockService(repository, catalog, { types: () => [{ key: 'post', capability_key: 'core.posts' } as PostTypeDefinition] },
    { allowed: async () => true }, hooks, undefined, provider, db.runTransaction);
  return { db, provider, service, catalog, writes: () => writes, clientUsed: () => clientUsed };
}

test('effective catalog uses the active generation and registered editor schema in a scoped transaction', async () => {
  const { service } = fixture(); const listed = await service.types(applicationContext.tenant);
  const contribution = listed.items.find(({ key }) => key === definition.key)!;
  assert.equal(contribution.presentation!.generation, '9'); assert.equal(contribution.presentation!.text_domain, 'text-analysis');
  assert.deepEqual(contribution.presentation!.defaults, { heading: '', text: '' });
  assert.equal(contribution.editor_schema!.groups[0]!.fields[0]!.general.label, 'Heading');
  assert.deepEqual(contribution.editor_schema!.groups[0]!.fields[0]!.default, { type: 'custom', value: '' });
});

test('read-only catalog mode uses plain Site visibility while write mode pins scoped active Site locks', async () => {
  const { provider, db } = fixture();
  const sql: string[] = [];
  await db.runTransaction(applicationContext.transactionContext!, async (client) => {
    const recorded = new Proxy(client, { get(target, property) {
      if (property !== 'query') return Reflect.get(target, property);
      return (query: string, values?: readonly unknown[]) => { sql.push(query); return target.query(query, values as unknown[]); };
    } });
    await provider.withCatalog(applicationContext.tenant, async (catalog) => assert.ok(catalog.get(definition.key)), { client: recorded, siteLock: 'none' });
    assert.ok(sql.some((query) => query.includes('SELECT 1 FROM sites')));
    assert.ok(sql.every((query) => !query.includes('lock_active_site(') && !query.includes('FOR SHARE OF site')));
    sql.length = 0;
    await provider.withCatalog(applicationContext.tenant, async (catalog) => assert.ok(catalog.get(definition.key)), { client: recorded });
    assert.ok(sql.some((query) => query.includes('lock_active_site(')));
    assert.ok(sql.every((query) => !query.includes('SELECT 1 FROM sites')));
  });
});
test('a missing Site context exposes no installed contribution and makes no tenant authorization assumption', async () => {
  const { provider } = fixture();
  const keys = await provider.withCatalog({} as typeof applicationContext.tenant, async (catalog) => catalog.types().map(({ key }) => key));
  assert.deepEqual(keys, [core.key]);
});
test('valid writes share the activation-fenced transaction and duplicate/retry content remains unchanged', async () => {
  const { service, writes, clientUsed } = fixture(); const input: ReplaceBlocks = { revision, blocks: [block] };
  assert.deepEqual((await service.replace(applicationContext.tenant, applicationContext.actor, '1', input)).blocks, input.blocks);
  assert.ok(clientUsed()); assert.equal(writes(), 1);
  assert.deepEqual((await service.replace(applicationContext.tenant, applicationContext.actor, '1', input)).blocks, input.blocks);
});
test('disabled, removed and inactive Sites retain editor data but redact an unavailable public subtree and reject new writes', async () => {
  for (const state of ['disabled', 'removed', 'inactive'] as const) {
    const { db, service, writes } = fixture();
    if (state === 'disabled') db.options.enabled = false;
    if (state === 'removed') db.options.generation = null;
    if (state === 'inactive') db.options.activeSite = false;
    assert.deepEqual((await service.types(applicationContext.tenant)).items.map(({ key }) => key), [core.key]);
    assert.deepEqual(await service.get(applicationContext.tenant, applicationContext.actor, '1'), stored);
    assert.deepEqual((await service.getPublic(applicationContext.tenant, '1')).blocks.map(({ client_id }) => client_id), ['standalone']);
    assert.equal((await service.getPublic(applicationContext.tenant, '1')).content_mode, 'blocks');
    await assert.rejects(() => service.replace(applicationContext.tenant, applicationContext.actor, '1', { revision, blocks: [block] }), InvalidBlockInputError);
    assert.equal(writes(), 0);
  }
});
test('typed content rejects extra/missing/oversized values, unsupported conditions and post-hook corruption before storage', async () => {
  const { catalog } = fixture();
  for (const content of [{ heading: 'Title' }, { ...block.content, raw_html: '<script>' }, { ...block.content, heading: 'x'.repeat(161) },
    { ...block.content, text: 3 }, { ...block.content, conditions: [] }]) {
    assert.throws(() => normalizeBlockTree({ revision, blocks: [{ ...block, content }] }, catalog), InvalidBlockInputError);
  }
  const { service, writes } = fixture({ hookInjectInvalid: true });
  await assert.rejects(() => service.replace(applicationContext.tenant, applicationContext.actor, '1', { revision, blocks: [block] }), InvalidBlockInputError);
  assert.equal(writes(), 0);
});
test('invalid saved content remains available to its editor while its public subtree fails closed', async () => {
  const invalid: BlockTree = { ...stored, blocks: stored.blocks.map((item) => item.client_id === block.client_id ? { ...item, content: { heading: 'missing required text' } } : item) };
  const { service } = fixture({ stored: invalid });
  assert.deepEqual(await service.get(applicationContext.tenant, applicationContext.actor, '1'), invalid);
  assert.deepEqual((await service.getPublic(applicationContext.tenant, '1')).blocks.map(({ client_id }) => client_id), ['standalone']);
});
test('redaction never changes an authored block document into Markdown fallback', async () => {
  const { db, service } = fixture({ stored: { ...stored, blocks: [block] } }); db.options.enabled = false;
  const publicTree = await service.getPublic(applicationContext.tenant, '1');
  assert.deepEqual(publicTree.blocks, []); assert.equal(publicTree.content_mode, 'blocks');
  const markdown = fixture({ stored: { ...stored, blocks: [] } });
  assert.equal((await markdown.service.getPublic(applicationContext.tenant, '1')).content_mode, 'markdown');
});
test('dependency and storage failure fail closed without a write and recover on a fresh scoped request', async () => {
  const { db, service, writes } = fixture(); db.options.failStorage = true;
  await assert.rejects(() => service.types(applicationContext.tenant), /storage unavailable/u);
  await assert.rejects(() => service.replace(applicationContext.tenant, applicationContext.actor, '1', { revision, blocks: [block] }), /storage unavailable/u);
  assert.equal(writes(), 0); db.options.failStorage = false;
  assert.ok((await service.types(applicationContext.tenant)).items.some(({ key }) => key === definition.key));
});
