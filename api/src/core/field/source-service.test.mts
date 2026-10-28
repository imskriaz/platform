import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition, createFieldSchemaDocument, fieldValueLockIdentity, InvalidFieldSourceError, type FieldDefinition, type FieldSource, type FieldSourceRecord } from '@platform/field';
import type { CoreFieldContext } from '../extensions/core-hooks.ts';
import type { PublicPostReferenceServiceContract } from '../posts/service.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { FieldRuntime } from './runtime.ts';
import { FieldSourceService } from './source-service.ts';
import { createCoreHooks } from '../extensions/core-hooks.ts';

const source: FieldSource = { type: 'query', provider_key: 'core.content', query: { resource: 'published_posts', label_field: 'title', value_field: 'id', limit: 20 } };
const tenant: TenantContext = { network_id: '1', network_name: 'Source Network', site_id: '2', site_name: 'Source Site', site_icon_url: null,
  url: 'https://sources.example.test', scope: 'site', status: 'public', origin: 'https://sources.example.test', path_prefix: '' };
const context: CoreFieldContext = { operation: 'test', contextKey: 'form', schemaKey: 'sample', tenant, actor: { userId: '7' }, audience: { roles: [] } };
function schema(fields: FieldDefinition[]) {
  return { ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'sample', groups: [createFieldGroupDefinition({ key: 'details', label: 'Details', fields })] }), revision: 'A'.repeat(43) };
}
function fixture() {
  const posts = [{ id: '1', title: 'First', slug: 'first', post_type: 'page' }, { id: '2', title: 'Second', slug: 'second', post_type: 'page' }];
  const calls: unknown[] = [];
  let sources: FieldSourceService;
  const runtime = new FieldRuntime(undefined, {
    materialize: (...args) => sources.materialize(...args), query: (...args) => sources.query(...args), assertSupported: (schema) => sources.assertSupported(schema),
  });
  sources = new FieldSourceService({ listPublishedReferences: async (tenant, input) => {
    assert.equal(tenant.site_id, '2'); calls.push(input);
    return posts.filter((post) => (!input.post_id || post.id === input.post_id) && (!input.search || post.title.includes(input.search))).slice(0, input.limit);
  } } satisfies PublicPostReferenceServiceContract, runtime);
  return { runtime, sources, posts, calls };
}
const answer = (field_key: string, value: unknown, occurrence_path: string[] = []) => ({ field_key, value, occurrence_path });

test('real registered content materializes choices, delegated options and defaults without table access', async () => {
  const { runtime, sources, calls } = fixture();
  const definition = schema([
    createFieldDefinition({ key: 'selected', label: 'Selected', field_type: 'select', options: source }),
    createFieldDefinition({ key: 'copied', label: 'Copied', field_type: 'radio', options: { type: 'delegate', delegate_field_key: 'selected' } }),
    createFieldDefinition({ key: 'defaulted', label: 'Defaulted', default: source }),
  ]);
  runtime.assertSupported(definition);
  const result = await runtime.processSubmission(definition, [answer('selected', '2'), answer('copied', '1')], context);
  assert.deepEqual(result.map((answer) => answer.value), ['2', '1', '1']);
  assert.equal(calls.length, 1);
  const queried = await sources.query(definition, { revision: definition.revision, field_key: 'copied', purpose: 'options' }, context);
  assert.deepEqual(queried.choices, [{ value: '1', label: 'First' }, { value: '2', label: 'Second' }]);
  await assert.rejects(() => sources.resolve({ ...source, query: { ...source.query!, resource: 'users' } }, context), InvalidFieldSourceError);
  const narrow = schema([
    createFieldDefinition({ key: 'selected', label: 'Selected', field_type: 'select', options: { ...source, query: { ...source.query!, limit: 1 } } }),
    createFieldDefinition({ key: 'copied', label: 'Copied', field_type: 'radio', options: { type: 'delegate', delegate_field_key: 'selected' } }),
  ]);
  assert.equal((await runtime.processSubmission(narrow, [answer('copied', '2')], context))[0]?.value, '2');
});

test('selected values cannot escape source filters, survive deleted content or forge an absent identity', async () => {
  const { sources, runtime, posts } = fixture();
  const fixed = { ...source, query: { ...source.query!, filters: [{ field: 'id', operator: 'equals' as const, value: '1' }] } };
  await assert.rejects(() => sources.resolve(fixed, context, { selected: '2' }), InvalidFieldSourceError);
  const definition = schema([createFieldDefinition({ key: 'selected', label: 'Selected', field_type: 'select', options: source })]);
  posts.splice(1, 1);
  await assert.rejects(() => runtime.processSubmission(definition, [answer('selected', '2')], context), InvalidFieldSourceError);
  await assert.rejects(() => sources.resolve(source, { ...context, actor: undefined }), InvalidFieldSourceError);
  for (const input of [null, {}, { revision: definition.revision, purpose: 'options', field_key: 'selected', occurrence_path: {} }]) {
    await assert.rejects(() => sources.query(definition, input as never, context));
  }
});

test('an empty resolved provider set accepts an optional empty response while required fields still enforce', async () => {
  const { runtime, posts } = fixture(); posts.length = 0;
  const selected = createFieldDefinition({ key: 'selected', label: 'Selected', field_type: 'select', options: source });
  assert.deepEqual(await runtime.processSubmission(schema([selected]), [], context), []);
  selected.input.required = true;
  await assert.rejects(() => runtime.processSubmission(schema([selected]), [], context));
});

test('Suggestions recompute approved values on the server and reject hidden or locked targets', async () => {
  const { sources, runtime } = fixture();
  const selected = createFieldDefinition({ key: 'selected', label: 'Selected', suggestions: { enabled: true, mode: 'auto_fill', source, mappings: [{ source_field: 'title', target_field_key: 'title' }] } });
  const title = { ...createFieldDefinition({ key: 'title', label: 'Title' }), id: '11' };
  const definition = schema([selected, title]);
  const target = definition.groups[0]!.fields[1]!;
  const result = await runtime.processSubmission(definition, [answer('selected', '2'), answer('title', 'Forged')], context);
  assert.equal(result.find((answer) => answer.field_key === 'title')?.value, 'Second');
  const input = { revision: definition.revision, field_key: 'selected', purpose: 'suggestions' as const, selected: '2' };
  assert.deepEqual((await sources.query(definition, input, context)).values, { selected: '2', title: 'Second' });
  target.input.edit_lock = 'after_first_save';
  const persisted = { now: 2_000, first_saved: { [fieldValueLockIdentity('11', [])]: 1_000 },
    answers: [{ field_id: '11', field_key: 'title', occurrence_path: [], value_kind: 'text' as const, value: 'First' }] };
  await assert.rejects(() => sources.query(definition, input, context, { persisted }), InvalidFieldSourceError);
  await assert.rejects(() => runtime.processSubmission(definition, [answer('selected', '2'), answer('title', 'First')], context, { capabilities: { edit_locks: true }, persisted }));
  target.input.edit_lock = 'none'; target.input.redact = true;
  await assert.rejects(() => sources.query(definition, input, context), InvalidFieldSourceError);
});

test('repeated Suggestions stay within their occurrence and disabled source groups make no requests', async () => {
  const { runtime, sources, calls } = fixture();
  const selected = createFieldDefinition({ key: 'selected', label: 'Selected', suggestions: { enabled: true, mode: 'auto_fill', source, mappings: [{ source_field: 'title', target_field_key: 'title' }] } });
  const definition = schema([]);
  definition.groups[0]!.groups.push(createFieldGroupDefinition({ key: 'rows', label: 'Rows', repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 }, fields: [selected, createFieldDefinition({ key: 'title', label: 'Title' })] }));
  const first = ['123e4567-e89b-12d3-a456-426614174000']; const second = ['123e4567-e89b-12d3-a456-426614174001'];
  const result = await runtime.processSubmission(definition, [answer('selected', '1', first), answer('selected', '2', second)], context);
  assert.deepEqual(result.filter((answer) => answer.field_key === 'title').map((answer) => answer.value), ['First', 'Second']);
  const before = calls.length;
  await sources.resolve({ ...source, enabled: false }, context);
  assert.equal(calls.length, before);
});

test('permanently removed fields do not resolve providers during validation, while conditional restoration remains active', async () => {
  const { runtime, calls } = fixture();
  const removed = createFieldDefinition({ key: 'removed', label: 'Removed', field_type: 'select', options: source,
    default: source, input: { remove_field: true }, suggestions: { enabled: true, mode: 'auto_fill', source, mappings: [] } });
  assert.deepEqual(await runtime.processSubmission(schema([removed]), [], context), []);
  const staticRemoved = createFieldDefinition({ key: 'static_removed', label: 'Removed static choices', field_type: 'select',
    options: { type: 'entries', entries: [{ value: 'one', label: 'One' }] }, input: { remove_field: true } });
  assert.deepEqual(await runtime.processSubmission(schema([staticRemoved]), [], context), []);
  assert.equal(calls.length, 0);
  removed.conditions = [{ key: 'restore', match: 'all', rules: [{ field_key: 'show', operator: 'equals', value: 'yes' }],
    impacts: [{ setting: 'input.remove_field', value: false }] }];
  const result = await runtime.processSubmission(schema([createFieldDefinition({ key: 'show', label: 'Show' }), removed]), [answer('show', 'yes')], context);
  assert.equal(result.find((value) => value.field_key === 'removed')?.value, '1');
  assert.ok(calls.length > 0);
});

test('source hooks cannot forge provider identities or expose extra projection fields', async () => {
  const posts = { listPublishedReferences: async () => [{ id: '1', title: 'First', slug: 'first', post_type: 'page' }] };
  const records: FieldSourceRecord[] = [{ id: '2', title: 'Forged', slug: 'forged', post_type: 'page' }, { id: '1', title: 'First', slug: 'first', post_type: 'page', private: 'Leak' }];
  for (const record of records) {
    const runtime = new FieldRuntime(createCoreHooks([(scope) => scope.addFilter('core.field.source.records', () => [record])]));
    const sources = new FieldSourceService(posts, runtime);
    await assert.rejects(() => sources.resolve(source, context), InvalidFieldSourceError);
  }
});

test('busy provider slots stay bounded until underlying work settles and then recover', async () => {
  const releases: (() => void)[] = []; let blocked = true;
  const posts = { listPublishedReferences: async () => {
    if (blocked) await new Promise<void>((resolve) => releases.push(resolve));
    return [];
  } };
  const sources = new FieldSourceService(posts, new FieldRuntime());
  const pending = Array.from({ length: 4 }, () => sources.resolve(source, context));
  await assert.rejects(() => sources.resolve(source, context), InvalidFieldSourceError);
  blocked = false; releases.forEach((release) => release()); await Promise.all(pending);
  assert.deepEqual(await sources.resolve(source, context), []);
});

test('five hundred static Suggestions and delegated choices preserve search and selected identities', async () => {
  const { sources, runtime, calls } = fixture();
  const entries = Array.from({ length: 500 }, (_, index) => ({ value: 'option_' + index, label: 'Entry ' + String(index).padStart(3, '0') }));
  const staticSource = { type: 'entries' as const, entries };
  const definition = schema([
    createFieldDefinition({ key: 'choice', label: 'Choice', field_type: 'select', options: staticSource }),
    createFieldDefinition({ key: 'delegated', label: 'Delegated', field_type: 'radio', options: { type: 'delegate', delegate_field_key: 'choice' } }),
    createFieldDefinition({ key: 'suggested', label: 'Suggested', suggestions: { enabled: true, mode: 'auto_fill', source: staticSource, mappings: [{ source_field: 'label', target_field_key: 'label' }] } }),
    createFieldDefinition({ key: 'label', label: 'Label' }),
  ]);
  const query = { revision: definition.revision, field_key: 'suggested', purpose: 'suggestions' as const };
  const all = await sources.query(definition, query, context);
  assert.equal(all.records.length, 500); assert.equal(all.choices.length, 500);
  assert.deepEqual((await sources.query(definition, { ...query, search: 'ENTRY 499' }, context)).choices, [{ value: 'option_499', label: 'Entry 499' }]);
  assert.deepEqual((await sources.query(definition, { ...query, selected: 'option_499' }, context)).values, { suggested: 'option_499', label: 'Entry 499' });
  assert.equal((await sources.query(definition, { ...query, field_key: 'delegated', purpose: 'options' }, context)).choices.length, 500);
  const submitted = await runtime.processSubmission(definition, [answer('delegated', 'option_499'), answer('suggested', 'option_499')], context);
  assert.equal(submitted.find((answer) => answer.field_key === 'label')?.value, 'Entry 499');
  await assert.rejects(() => sources.query(definition, { ...query, selected: 'forged' }, context), InvalidFieldSourceError);
  await assert.rejects(() => sources.query(definition, { ...query, search: 'x'.repeat(161) }, context), InvalidFieldSourceError);
  assert.equal(calls.length, 0, 'Static sources never dispatch the content provider.');
});

test('static hooks cannot create unauthorized values, duplicate identities or expose extra projections', async () => {
  const staticSource = { type: 'entries' as const, entries: [{ value: 'approved', label: 'Approved' }] };
  const cases: readonly (readonly FieldSourceRecord[])[] = [
    [{ value: 'forged', label: 'Forged' }],
    [{ value: 'approved', label: 'Approved', private: 'Leak' }],
    [{ value: 'approved', label: 'One' }, { value: 'approved', label: 'Two' }],
  ];
  for (const records of cases) {
    const runtime = new FieldRuntime(createCoreHooks([(scope) => scope.addFilter('core.field.source.records', () => records)]));
    const sources = new FieldSourceService({ listPublishedReferences: async () => assert.fail('Static source dispatched a provider.') }, runtime);
    await assert.rejects(() => sources.resolve(staticSource, context), InvalidFieldSourceError);
  }
});
