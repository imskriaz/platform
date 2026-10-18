import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockCondition, BlockTree, BlockTypeDefinition, PostTypeDefinition, ReplaceBlocks } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { AdminTransactionRunner } from '../admin-content/types.ts';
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
const block = { client_id: 'callout', block_type: definition.key, parent_client_id: null, sort_order: 0, content: { heading: 'Authored heading', text: 'Authored body' }, metadata: {} };
const stored: BlockTree = { post_id: '1', revision, blocks: [block,
  { client_id: 'nested', block_type: core.key, parent_client_id: block.client_id, sort_order: 0, content: { text: 'Nested text' }, metadata: {} },
  { client_id: 'standalone', block_type: core.key, parent_client_id: null, sort_order: 1, content: { text: 'Public text' }, metadata: {} }] };

test('disabled Plugin public projection preserves Core metadata and rejects unsafe metadata subtrees', async () => {
  const metadata = { name: 'Authored callout', lock: { move: true, remove: true }, visibility: { mobile: false, tablet: false, desktop: true } };
  const authored = { ...stored, blocks: [{ ...block, metadata }, ...stored.blocks.slice(1)] };
  const disabled = fixture({ stored: authored }); disabled.db.options.enabled = false;
  assert.deepEqual((await disabled.service.getPublic(applicationContext.tenant, '1')).blocks[0], { ...block, metadata, content: {} });
  assert.deepEqual(await disabled.service.get(applicationContext.tenant, applicationContext.actor, '1'), authored);
  for (const metadata of [undefined, null, { lock: { move: true } }]) {
    const malformed = fixture({ stored: { ...stored, blocks: [{ ...block, metadata }, ...stored.blocks.slice(1)] } as BlockTree });
    malformed.db.options.enabled = false;
    assert.deepEqual((await malformed.service.getPublic(applicationContext.tenant, '1')).blocks, [stored.blocks[2]]);
  }
});

function fixture(options: { hookInjectInvalid?: boolean; stored?: BlockTree; conditionValue?: string; conditionMissing?: boolean } = {}) {
  const db = applicationDatabase(); let writes = 0; let clientUsed: PoolClient | undefined;
  const queries: string[] = [];
  const catalog: BlockCatalog = { types: () => [core, definition], get: (key) => [core, definition].find((item) => item.key === key) };
  const provider = new InstalledPluginBlockCatalog(catalog, [manifest], { enabled: async () => db.options.enabled,
    enabledKeys: async (_scope, client) => { assert.ok(client); return db.options.enabled ? [manifest.key] : []; } }, db.runTransaction);
  const current = options.stored ?? stored;
  const repository: BlockRepository = { get: async () => current, getPublic: async () => current,
    postOwner: async () => ({ authorUserId: applicationContext.actor.userId, postType: 'post', status: 'published' }),
    replace: async (_tenant, _postId, _revision, blocks, client, authorizeEffect) => { await authorizeEffect(client!, { author_user_id: applicationContext.actor.userId, post_type: 'post' }); clientUsed = client; writes += 1; return { ...stored, blocks: [...blocks] }; } };
  const hooks = options.hookInjectInvalid ? createCoreHooks([(scope) => scope.addFilter('core.block.before_save', (value) => ({ ...value,
    blocks: value.blocks.map((block) => ({ ...block, content: { ...block.content, private: 'undeclared' } })) }))]) : undefined;
  const transaction: AdminTransactionRunner = (context, operation) => db.runTransaction(context, client => operation(new Proxy(client, { get(target, property) {
    if (property !== 'query') return Reflect.get(target, property);
    return (sql: string, values?: unknown[]) => { queries.push(sql); return sql.includes('block_condition_source') ? Promise.resolve({ rows: [{ source: {
      post_id: values?.[0], fields: options.conditionMissing ? [] : [{ field_key: 'audience', value_kind: 'text', updated_at: '2026-01-01',
        answers: [{ occurrence_path: [], value: options.conditionValue ?? 'member', updated_at: '2026-01-01' }] }],
    } }] }) : target.query(sql, values); };
  } })));
  const service = new DefaultBlockService(repository, catalog, { types: () => [{ key: 'post', capability_key: 'core.posts' } as PostTypeDefinition] },
    { allowed: async () => true }, hooks, undefined, provider, transaction);
  return { db, provider, service, catalog, queries, writes: () => writes, clientUsed: () => clientUsed };
}

test('public repeatable-read projection checks Site visibility without a late row lock', async () => {
  const { service, queries } = fixture();
  await service.getPublic(applicationContext.tenant, '1');
  assert.ok(queries.some(query => query.includes('SELECT 1 FROM sites')));
  assert.ok(queries.every(query => !query.includes('lock_active_site(')));
});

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
test('disabled, removed and inactive Sites preserve opaque content and accept only Core metadata recovery', async () => {
  for (const state of ['disabled', 'removed', 'inactive'] as const) {
    const { db, service, writes } = fixture();
    if (state === 'disabled') db.options.enabled = false;
    if (state === 'removed') db.options.generation = null;
    if (state === 'inactive') db.options.activeSite = false;
    assert.deepEqual((await service.types(applicationContext.tenant)).items.map(({ key }) => key), [core.key]);
    assert.deepEqual(await service.get(applicationContext.tenant, applicationContext.actor, '1'), stored);
    assert.deepEqual((await service.getPublic(applicationContext.tenant, '1')).blocks, [{ ...block, content: {} }, ...stored.blocks.slice(1)]);
    assert.equal((await service.getPublic(applicationContext.tenant, '1')).content_mode, 'blocks');
    const metadata = { name: 'Recovery name', lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: true } };
    const input = { revision, blocks: [{ ...block, metadata }, ...stored.blocks.slice(1)] };
    assert.deepEqual((await service.replace(applicationContext.tenant, applicationContext.actor, '1', input)).blocks, input.blocks);
    await db.runTransaction(applicationContext.transactionContext!, async client => {
      assert.deepEqual((await service.validateDraft(applicationContext.tenant, input, client, '1')).blocks, input.blocks);
    });
    await assert.rejects(service.validateDraft(applicationContext.tenant, input), InvalidBlockInputError);
    for (const changed of [{ ...block, content: { ...block.content, text: 'Changed unavailable body' } },
      { ...block, client_id: 'new-unavailable' }, { ...block, parent_client_id: 'standalone' },
      { ...block, block_type: 'missing.other' }, { ...block, metadata: { lock: { move: true } } }]) {
      await assert.rejects(() => service.replace(applicationContext.tenant, applicationContext.actor, '1', { revision, blocks: [changed, ...stored.blocks.slice(1)] } as ReplaceBlocks), InvalidBlockInputError);
    }
    assert.equal(writes(), 1);
  }
});

test('unavailable block preservation permits known neighbor insertion and numeric order normalization without reordering surviving siblings', async () => {
  const { db, service, writes } = fixture(); db.options.enabled = false;
  const inserted = { client_id: 'new-known', block_type: core.key, parent_client_id: null, sort_order: 0, content: { text: 'Inserted before' }, metadata: {} };
  const input = { revision, blocks: [inserted, { ...block, sort_order: 1, metadata: { name: 'Renamed' } }, stored.blocks[1]!, { ...stored.blocks[2]!, sort_order: 2 }] };
  assert.deepEqual((await service.replace(applicationContext.tenant, applicationContext.actor, '1', input)).blocks, input.blocks);
  await assert.rejects(service.replace(applicationContext.tenant, applicationContext.actor, '1', { revision,
    blocks: [{ ...block, sort_order: 1 }, stored.blocks[1]!, { ...stored.blocks[2]!, sort_order: 0 }] }), InvalidBlockInputError);
  assert.equal(writes(), 1);
  const corrupted = fixture({ hookInjectInvalid: true }); corrupted.db.options.enabled = false;
  await assert.rejects(corrupted.service.replace(applicationContext.tenant, applicationContext.actor, '1', input), InvalidBlockInputError);
  assert.equal(corrupted.writes(), 0);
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

test('unavailable public placeholders preserve only validated Core visibility and restore the untouched stored tree', async () => {
  const conditions: BlockCondition[] = [{ match: 'all', rules: [{ field_key: 'audience', operator: 'equals', value: 'guest' }], visible: false }];
  const hidden: BlockTree = { ...stored, blocks: [{ ...block, content: { ...block.content, conditions, private: 'Unavailable Plugin value' } }, ...stored.blocks.slice(1)] };
  const { db, service } = fixture({ stored: hidden }); db.options.enabled = false;
  const publicTree = await service.getPublic(applicationContext.tenant, '1');
  assert.deepEqual(publicTree.blocks, [{ ...block, content: {} }, ...stored.blocks.slice(1)]);
  assert.doesNotMatch(JSON.stringify(publicTree.blocks), /audience|conditions|Unavailable Plugin value/u);
  assert.equal(publicTree.revision, hidden.revision);
  assert.deepEqual(await service.get(applicationContext.tenant, applicationContext.actor, '1'), hidden);
  for (const options of [{ conditionValue: 'guest' }, { conditionMissing: true }]) {
    const unavailable = fixture({ stored: hidden, ...options }); unavailable.db.options.enabled = false;
    assert.deepEqual((await unavailable.service.getPublic(applicationContext.tenant, '1')).blocks, [stored.blocks[2]]);
    assert.deepEqual(await unavailable.service.get(applicationContext.tenant, applicationContext.actor, '1'), hidden);
  }
  for (const malformed of [null, {}, Array.from({ length: 21 }, () => conditions[0]), [{ ...conditions[0], rules: [] }], [{ ...conditions[0], rules: [{ field_key: 'audience', operator: 'unsafe' }] }]]) {
    const invalid: BlockTree = { ...stored, blocks: [{ ...block, content: { ...block.content, conditions: malformed } }, ...stored.blocks.slice(1)] } as BlockTree;
    const unavailable = fixture({ stored: invalid }); unavailable.db.options.enabled = false;
    assert.deepEqual((await unavailable.service.getPublic(applicationContext.tenant, '1')).blocks, [stored.blocks[2]]);
    assert.deepEqual(await unavailable.service.get(applicationContext.tenant, applicationContext.actor, '1'), invalid);
  }
  const restored = fixture(); restored.db.options.enabled = false;
  await restored.service.getPublic(applicationContext.tenant, '1'); restored.db.options.enabled = true;
  assert.deepEqual((await restored.service.getPublic(applicationContext.tenant, '1')).blocks, stored.blocks);
  assert.deepEqual(await restored.service.get(applicationContext.tenant, applicationContext.actor, '1'), stored);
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
  assert.deepEqual(publicTree.blocks, [{ ...block, content: {} }]); assert.equal(publicTree.content_mode, 'blocks');
  const markdown = fixture({ stored: { ...stored, blocks: [] } });
  assert.equal((await markdown.service.getPublic(applicationContext.tenant, '1')).content_mode, 'markdown');
});
test('dependency and storage failure fail closed without a write and recover on a fresh scoped request', async () => {
  const { db, service, writes } = fixture(); db.options.failStorage = true;
  await assert.rejects(() => service.types(applicationContext.tenant), /storage unavailable/u);
  await assert.rejects(() => service.getPublic(applicationContext.tenant, '1'), /storage unavailable/u);
  await assert.rejects(() => service.replace(applicationContext.tenant, applicationContext.actor, '1', { revision, blocks: [block] }), /storage unavailable/u);
  assert.equal(writes(), 0); db.options.failStorage = false;
  assert.ok((await service.types(applicationContext.tenant)).items.some(({ key }) => key === definition.key));
});
