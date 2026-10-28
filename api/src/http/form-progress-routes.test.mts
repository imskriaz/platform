import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { FormsService } from '@platform/forms/server/service';
import { FormsForbiddenError, FormDraftConflictError } from '@platform/forms/server/errors';
import { FormExportCapacityError, submissionExportHeader } from '@platform/forms/server/export';
import type { FormsRepositoryContract, FormDefinition, FormsFieldValueValidator, NormalizedFormAnswer } from '@platform/forms/server/types';
import { routePublicOperation } from './public-routes.ts';
import { routeAdminOperation } from './admin-routes.ts';

const tenant = { network_id: '3', site_id: '31', network_name: 'Network', site_name: 'Site', site_icon_url: null, url: 'https://example.test', origin: 'https://example.test', path_prefix: '/', scope: 'site' as const, status: 'public' as const };
const token = `${Date.now()}.550e8400-e29b-41d4-a716-446655440000`;
const revision = 'A'.repeat(43); const version = 'B'.repeat(43);
const schema = { context_key: 'form' as const, schema_key: 'progress', revision, groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [{ ...createFieldDefinition({ key: 'name', label: 'Name' }), id: '11' }] })] };
const privateForm: FormDefinition = { id: '7', name: 'Progress', status: 'published', description: '', view_count: 0, submission_count: 0, revision, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  opens_at: null, closes_at: null, response_limit: null, save_and_continue: true, submit_label: 'Submit', confirmation_message: 'Received', schema,
  notifications: [{ key: 'owner', enabled: true, to: ['private@example.test'], subject: 'Private', body: 'Private' }], webhooks: [{ key: 'crm', enabled: true, destination: 'private-route', fields: ['name'] }] };
const normalized: NormalizedFormAnswer = { fieldId: '11', fieldKey: 'name', occurrencePath: [], valueKind: 'text', valueText: 'Saved', valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null };
const locked = [{ field_key: 'name', occurrence_path: [] as string[] }];

function fixture() {
  let authenticated = true; let member = true; let saved = true; let deletes = 0; let exports = 0; let exportFailure: Error | undefined; let savePersisted = false; let markersRecorded = false;
  const client = {} as never;
  const repo = {
    get: async () => privateForm, getPublished: async () => privateForm,
    saveDraft: async (_scope, context, id, _hash, candidateRevision, _expected, expiresAt, prepare, authorize, afterSave) => {
      assert.equal(context.transactionContext.userId, '101'); assert.equal(id, '7'); assert.equal(candidateRevision, revision);
      await authorize(client); assert.deepEqual(await prepare(schema, client), [normalized]);
      assert.equal(markersRecorded, false); savePersisted = true; await afterSave?.(schema, [normalized], client);
      return { version, revision, expiresAt, savedAt: new Date() };
    },
    getDraft: async (_scope, context, id, _hash, verify, authorize) => {
      assert.equal(context.transactionContext.userId, '101'); assert.equal(id, '7'); await authorize(client);
      const answers = await verify(schema, [{ field_key: 'name', occurrence_path: [], value: 'Saved' }], client, false);
      return { version, revision, currentRevision: revision, answers: [...(answers ?? [])], omittedAnswerCount: 0, expiresAt: new Date(Date.now() + 86_400_000), updatedAt: new Date() };
    },
    deleteOwnDraft: async (_scope, context, id, hash, expectedVersion, authorize) => {
      assert.equal(context.transactionContext.userId, '101'); assert.equal(id, '7'); assert.equal(hash.length, 32); await authorize(client);
      if (saved && expectedVersion !== version) throw new FormDraftConflictError(); if (saved) { saved = false; deletes++; }
    },
    exportSubmissions: async (_scope, context, id, search, authorize) => {
      assert.equal(id, '7'); assert.equal(context.transactionContext.userId, '101'); assert.equal(search, 'বাংলা');
      await authorize(client); context.transactionContext.signal?.throwIfAborted(); exports++;
      if (exportFailure) throw exportFailure;
      return { csv: submissionExportHeader, submission_count: 0 };
    },
  } satisfies Partial<FormsRepositoryContract>;
  const values: FormsFieldValueValidator = {
    assertSupported: async () => {}, validate: async () => [normalized],
    validateDraft: async (_schema, _answers, _audience, context) => { assert.ok(context); assert.equal(context.client, client); assert.ok(['save', 'read'].includes(context.operation)); return [normalized]; },
    recordDraft: async (answers, context) => { assert.equal(savePersisted, true); assert.equal(context.client, client); assert.equal(context.operation, 'save'); assert.deepEqual(answers, [normalized]); markersRecorded = true; },
    lockedOccurrences: async (_schema, context, answers, audience) => { assert.equal(context.client, client); assert.deepEqual(audience, { roles: ['member'] }); assert.deepEqual(answers, context.operation === 'save' ? [normalized] : undefined); if (context.operation === 'save') assert.equal(markersRecorded, true); return locked; },
    source: async (_schema, input) => ({ revision: input.revision, choices: [], records: [], values: {} }),
  };
  const forms = new FormsService(repo as unknown as FormsRepositoryContract, { assertActive: async () => {} }, { allowed: async () => true }, values,
    { resolve: async () => ({ networkMember: member, context: { roles: ['member'] } }) });
  const runtime = { authentication: { session: async () => authenticated ? { authenticated: true, user: { id: '101', platform_admin: false, network_member: true } } : { authenticated: false } }, forms } as never;
  return { runtime, get deletes() { return deletes; }, get exports() { return exports; }, authenticate(value: boolean) { authenticated = value; }, membership(value: boolean) { member = value; }, failExport(value: Error) { exportFailure = value; } };
}
function draftRequest(method = 'GET', candidateVersion = version, candidateToken = token, query = '') {
  return new Request(`https://example.test/api/v1/forms/7/draft${query}`, { method, headers: { 'Content-Type': 'application/json', 'X-Form-Draft-Token': candidateToken, 'X-Form-Draft-Version': candidateVersion },
    ...(method === 'POST' ? { body: JSON.stringify({ revision, answers: [{ field_key: 'name', occurrence_path: [], value: 'Saved' }] }) } : {}) });
}

test('public definitions exclude delivery configuration and saved progress exposes only its own lock metadata', async () => {
  const runtime = fixture();
  const published = await routePublicOperation('getPublishedForm', new Request('https://example.test/api/v1/forms/7'), tenant, runtime.runtime, { formId: '7' });
  assert.equal(published.status, 200); const definition = await published.json() as Record<string, unknown>;
  assert.equal(Object.hasOwn(definition, 'webhooks'), false); assert.equal(Object.hasOwn(definition, 'notifications'), false); assert.doesNotMatch(JSON.stringify(definition), /private@example|private-route/u);
  for (const [operation, request] of [['saveFormDraft', draftRequest('POST')], ['getFormDraft', draftRequest()]] as const) {
    const response = await routePublicOperation(operation, request, tenant, runtime.runtime, { formId: '7' });
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const progress = await response.json() as Record<string, unknown>; assert.deepEqual(progress.locked_occurrences, locked); assert.equal(progress.version, version);
  }
});

test('preview schema repair remains actionable before any source provider executes', async () => {
  const runtime = fixture();
  const request = new Request('https://example.test/api/v1/admin/forms/7/field-sources', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ schema: { invalid: true }, query: { revision, field_key: 'name', purpose: 'suggestions' } }) });
  const response = await routeAdminOperation('queryAdminFormFieldSource', request, tenant, { formId: '7' }, runtime.runtime);
  assert.equal(response.status, 400); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { error: { code: 'invalid_request', message: 'Check the field settings and try again.' } });
});

test('self withdrawal requires current membership and explicit version and safely repeats an accepted deletion', async () => {
  const runtime = fixture(); runtime.authenticate(false);
  assert.equal((await routePublicOperation('deleteOwnFormDraft', draftRequest('DELETE'), tenant, runtime.runtime, { formId: '7' })).status, 401);
  runtime.authenticate(true); runtime.membership(false);
  assert.equal((await routePublicOperation('deleteOwnFormDraft', draftRequest('DELETE'), tenant, runtime.runtime, { formId: '7' })).status, 403);
  runtime.membership(true);
  for (const [candidateVersion, candidateToken, query, expected] of [['', token, '', 400], [version, 'bad', '', 400], ['C'.repeat(43), token, '', 409], [version, token, '?draft_token=forbidden', 400]] as const) {
    assert.equal((await routePublicOperation('deleteOwnFormDraft', draftRequest('DELETE', candidateVersion, candidateToken, query), tenant, runtime.runtime, { formId: '7' })).status, expected);
  }
  assert.equal(runtime.deletes, 0);
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await routePublicOperation('deleteOwnFormDraft', draftRequest('DELETE'), tenant, runtime.runtime, { formId: '7' });
    assert.equal(response.status, 204); assert.equal(await response.text(), '');
  }
  assert.equal(runtime.deletes, 1);
});

test('exports preserve trusted scope, bounded search, cancellation and capacity errors without caching', async () => {
  const runtime = fixture(); const url = 'https://example.test/api/v1/admin/forms/7/submissions/export?search=' + encodeURIComponent('বাংলা');
  runtime.authenticate(false);
  assert.equal((await routeAdminOperation('exportAdminFormSubmissions', new Request(url), tenant, { formId: '7' }, runtime.runtime)).status, 401);
  assert.equal(runtime.exports, 0); runtime.authenticate(true);
  const response = await routeAdminOperation('exportAdminFormSubmissions', new Request(url), tenant, { formId: '7' }, runtime.runtime);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.deepEqual(await response.json(), { csv: submissionExportHeader, submission_count: 0 });
  assert.equal((await routeAdminOperation('exportAdminFormSubmissions', new Request(url + '&owner_user_id=foreign'), tenant, { formId: '7' }, runtime.runtime)).status, 400);
  assert.equal((await routeAdminOperation('exportAdminFormSubmissions', new Request(url + '&search=duplicate'), tenant, { formId: '7' }, runtime.runtime)).status, 400);
  runtime.failExport(new FormExportCapacityError());
  assert.equal((await routeAdminOperation('exportAdminFormSubmissions', new Request(url), tenant, { formId: '7' }, runtime.runtime)).status, 413);
  runtime.failExport(new FormsForbiddenError());
  assert.equal((await routeAdminOperation('exportAdminFormSubmissions', new Request(url), tenant, { formId: '7' }, runtime.runtime)).status, 403);
  const controller = new AbortController(); controller.abort(new DOMException('Cancelled', 'AbortError'));
  assert.equal((await routeAdminOperation('exportAdminFormSubmissions', new Request(url, { signal: controller.signal }), tenant, { formId: '7' }, runtime.runtime)).status, 503);
});
