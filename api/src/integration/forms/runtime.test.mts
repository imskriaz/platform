import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { assertFieldSubmissionSchemaSupported, createFieldDefinition, createFieldGroupDefinition, fieldSubmissionProvenance, fieldValueLockIdentity, flattenFields, InvalidFieldSubmissionError, type FieldSubmissionPersistedState, type NormalizedFieldSubmissionAnswer } from '@platform/field';
import { fieldValueLockedOccurrences } from '../../core/field/value-locks.ts';
import { FormsInactiveError } from '@platform/forms/server/errors';
import type { FormsFieldValueValidator, FormsFieldValidationContext } from '@platform/forms/server/types';

const source = await readFile(new URL('../../core/forms-runtime.ts', import.meta.url), 'utf8');
const schema = { context_key: 'form' as const, schema_key: 'runtime', revision: 'A'.repeat(43), groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [
  { ...createFieldDefinition({ key: 'name', label: 'Name', input: { edit_lock: 'after_first_save' } }), id: '11' },
] })] };
const input = [{ field_key: 'name', occurrence_path: [], value: 'Accepted' }];
const normalized: NormalizedFieldSubmissionAnswer[] = [{ field_id: '11', field_key: 'name', occurrence_path: [], value_kind: 'text', value: 'Accepted' }];

// Run the actual host adapter body with injected boundaries; no database opens.
function adapter(availableSources = true) {
  const parsed = ts.createSourceFile('forms-runtime.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const registration = parsed.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === 'createFormsRegistration');
  assert.ok(registration?.body);
  const statements = [...registration.body.statements];
  const declares = (node: ts.Statement, name: string) => ts.isVariableStatement(node) && node.declarationList.declarations.some((item) => ts.isIdentifier(item.name) && item.name.text === name);
  const start = statements.findIndex((node) => declares(node, 'field')); const end = statements.findIndex((node) => declares(node, 'hooks'));
  assert.ok(start >= 0 && end > start);
  const helpers = parsed.statements.filter((node) => ts.isFunctionDeclaration(node) && ['fieldAnswer', 'storedAnswer', 'scalarString', 'invalidNormalized'].includes(node.name?.text ?? ''));
  const javascript = ts.transpileModule([...statements.slice(start, end), ...helpers].map((node) => node.getText(parsed)).join('\n') + '\nreturn values;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const writes: unknown[][] = []; const owners: unknown[] = []; const processed: unknown[][] = []; const recovered: unknown[][] = []; const queried: unknown[][] = [];
  let provenance = fieldSubmissionProvenance(schema); let dependencyFailure: Error | undefined; let sourceChecks = 0;
  const markers: Record<string, number> = {};
  const client = { query: async (sql: string, values: unknown[]) => {
    assert.match(sql, /owner_user_id=\$5::BIGINT AND expires_at > clock_timestamp\(\)/u);
    assert.deepEqual(values, ['3', '31', '7', Buffer.alloc(32, 7), '101']);
    return { rows: [{ draft_answers: [{ field_key: 'name', occurrence_path: [], value: 'Previous' }], draft_provenance: provenance }] };
  } };
  class Locks {
    async serialize(_client: unknown, owner: unknown) { assert.equal(_client, client); owners.push(owner); }
    async snapshot(_client: unknown, owner: unknown, answers: readonly NormalizedFieldSubmissionAnswer[]): Promise<FieldSubmissionPersistedState> {
      assert.equal(_client, client); owners.push(owner); return { now: 10_000, first_saved: { ...markers }, answers };
    }
    async record(...args: unknown[]) { writes.push(args); for (const answer of args[2] as NormalizedFieldSubmissionAnswer[]) markers[fieldValueLockIdentity(answer.field_id!, answer.occurrence_path)] ??= 10_000; }
  }
  const field = {
    processSubmission: async (...args: unknown[]) => { processed.push(args); if (dependencyFailure) throw dependencyFailure; return normalized; },
    recoverSubmission: async (...args: unknown[]) => { recovered.push(args); if (dependencyFailure) throw dependencyFailure; return normalized; },
    querySource: async (...args: unknown[]) => { queried.push(args); const options = args[3] as { signal?: AbortSignal }; options.signal?.throwIfAborted(); if (dependencyFailure) throw dependencyFailure; return { revision: schema.revision, choices: [], records: [], values: {} }; },
  };
  const values = new Function('sharedField', 'FieldRuntime', 'coreHooks', 'PostgreSQLFieldValueLocks', 'sources', 'flattenFields', 'fieldSubmissionProvenance', 'assertFieldSubmissionSchemaSupported', 'fieldValueLockedOccurrences', 'FormsInactiveError', 'InvalidFieldSubmissionError', javascript)(
    field, class {}, {}, Locks, availableSources ? { assertSupported: () => { sourceChecks++; } } : undefined,
    flattenFields, fieldSubmissionProvenance, assertFieldSubmissionSchemaSupported, fieldValueLockedOccurrences, FormsInactiveError, InvalidFieldSubmissionError,
  ) as FormsFieldValueValidator;
  const context: FormsFieldValidationContext = { tenant: { network_id: '3', site_id: '31' } as never, actor: { userId: '101', networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false }, client: client as never,
    formId: '7', draftKeyHash: Buffer.alloc(32, 7), operation: 'save' };
  return { values, context, writes, owners, processed, recovered, queried, get sourceChecks() { return sourceChecks; }, stale() { provenance = {}; }, fail(error: Error) { dependencyFailure = error; } };
}

test('Forms runtime normalizes without writes, explicitly records persisted saves and restores scoped prior values', async () => {
  const fixture = adapter();
  await assert.rejects(fixture.values.validateDraft(schema, input, {}, undefined), /trusted Forms value context/u);
  const accepted = await fixture.values.validateDraft(schema, input, { roles: ['member'] }, fixture.context);
  assert.equal(accepted[0]?.valueText, 'Accepted'); assert.equal(fixture.writes.length, 0);
  await assert.rejects(fixture.values.recordDraft!(accepted, { ...fixture.context, operation: 'read' }), /trusted Forms draft save context/u);
  await assert.rejects(fixture.values.recordDraft!(accepted, { ...fixture.context, draftKeyHash: undefined }), /trusted Forms draft save context/u);
  await fixture.values.recordDraft!(accepted, fixture.context);
  assert.equal(fixture.writes.length, 1); assert.deepEqual(fixture.writes[0]?.[2], normalized);
  assert.equal(fixture.writes[0]?.[0], fixture.context.client);
  assert.deepEqual(fixture.owners[0], { context: 'form_draft', resourceKey: Buffer.alloc(32, 7).toString('hex'), userId: '101', networkId: '3', siteId: '31' });
  const runtimeContext = fixture.processed[0]?.[2] as Record<string, unknown>;
  assert.equal(runtimeContext.tenant, fixture.context.tenant); assert.equal(runtimeContext.actor, fixture.context.actor); assert.equal(runtimeContext.operation, 'forms.save');
  const options = fixture.processed[0]?.[3] as { partial: boolean; capabilities: Record<string, boolean>; persisted: FieldSubmissionPersistedState };
  assert.equal(options.partial, true); assert.deepEqual(options.capabilities, { files: true, edit_locks: true }); assert.equal(options.persisted.now, 10_000);
  assert.deepEqual(options.persisted.answers, [{ field_id: '11', field_key: 'name', occurrence_path: [], value_kind: 'text', value: 'Previous' }]);
  assert.deepEqual(await fixture.values.lockedOccurrences!(schema, fixture.context, accepted), [{ field_key: 'name', occurrence_path: [] }]);
  const restricted = structuredClone(schema);
  restricted.groups[0]!.fields[0]!.visibility = [{ audience: 'role', values: ['other'], access: 'hidden' }];
  assert.deepEqual(await fixture.values.lockedOccurrences!(restricted, fixture.context, accepted, { roles: ['member'] }), [{ field_key: 'name', occurrence_path: [] }]);
  assert.deepEqual(await fixture.values.lockedOccurrences!(restricted, fixture.context, accepted, { roles: ['other'] }), []);
  await fixture.values.validateDraft(schema, input, {}, { ...fixture.context, operation: 'read' });
  await fixture.values.recoverDraft!(schema, input, {}, { ...fixture.context, operation: 'read' });
  await fixture.values.validate(schema, input, {}, { ...fixture.context, operation: 'submit' });
  assert.equal(fixture.writes.length, 1); assert.equal(fixture.recovered.length, 1);
  fixture.stale(); await fixture.values.validateDraft(schema, input, {}, { ...fixture.context, operation: 'read' });
  assert.deepEqual((fixture.processed.at(-1)?.[3] as { persisted: FieldSubmissionPersistedState }).persisted.answers, []);
});

test('Forms runtime source reads pass exact requester, revision, lifetime and persisted draft locks without marker writes', async () => {
  const fixture = adapter(); const controller = new AbortController();
  const input = { revision: schema.revision, field_key: 'name', purpose: 'suggestions' as const };
  await fixture.values.assertSupported(schema); assert.equal(fixture.sourceChecks, 1);
  await fixture.values.source!(schema, input, { tenant: fixture.context.tenant, actor: fixture.context.actor, audience: { roles: ['member'] } }, controller.signal, { ...fixture.context, operation: 'read' });
  const [queriedSchema, queriedInput, context, options] = fixture.queried[0]!;
  assert.equal(queriedSchema, schema); assert.equal(queriedInput, input);
  assert.equal((context as Record<string, unknown>).tenant, fixture.context.tenant); assert.equal((context as Record<string, unknown>).actor, fixture.context.actor);
  assert.equal((options as { signal: AbortSignal }).signal, controller.signal); assert.equal((options as { persisted: FieldSubmissionPersistedState }).persisted.now, 10_000); assert.equal(fixture.writes.length, 0);
  controller.abort(new DOMException('Cancelled', 'AbortError'));
  await assert.rejects(fixture.values.source!(schema, input, { tenant: fixture.context.tenant, actor: fixture.context.actor, audience: {} }, controller.signal), { name: 'AbortError' });
  await assert.rejects(adapter(false).values.source!(schema, input, { tenant: fixture.context.tenant, actor: fixture.context.actor, audience: {} }), FormsInactiveError);
  fixture.fail(new Error('Provider unavailable'));
  await assert.rejects(fixture.values.validateDraft(schema, [], {}, fixture.context), /Provider unavailable/u);
  assert.equal(fixture.writes.length, 0);
});
