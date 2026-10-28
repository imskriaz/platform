import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Client, PoolClient } from 'pg';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { createFieldDefinition, flattenFields, InvalidFieldSubmissionError, processFieldSubmission, type FieldSchemaDefinition } from '@platform/field';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { TransactionContext } from '../../database/pool.ts';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { FormDraftNotFoundError, FormNotFoundError, FormSubmissionConflictError, FormSubmissionNotFoundError, InvalidFormInputError } from '@platform/forms/server/errors';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { submissionRequestFingerprint } from '@platform/forms/server/submission-receipts';
import type { FormAnswerInput, FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';

test('PostgreSQL reusable month and searchable choices persist through schema, draft and immutable response paths', {
  skip: process.env.DATABASE_URL ? false : 'PostgreSQL is required for reusable field acceptance.', timeout: 45_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const client = fixture.runtime;
  let serial = 0;
  const transact: FormsTransactionRunner = async (context, operation) => {
    const point = `reusable_${++serial}`;
    await client.query(`SAVEPOINT ${point}`);
    try {
      await authority(client, context);
      const result = await operation(client as unknown as PoolClient);
      await client.query(`RELEASE SAVEPOINT ${point}`);
      return result;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${point}`);
      await client.query(`RELEASE SAVEPOINT ${point}`);
      throw error;
    }
  };
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await authority(client, { platformAdmin: true });
    const suffix = randomUUID();
    const network = (await client.query("INSERT INTO networks(name) VALUES('Reusable fields') RETURNING id::TEXT")).rows[0].id;
    const site = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Reusable fields',$2,true,'public') RETURNING id::TEXT", [network, `https://reusable-${suffix}.example.test`])).rows[0].id;
    const otherSite = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Other scope',$2,false,'public') RETURNING id::TEXT", [network, `https://reusable-other-${suffix}.example.test`])).rows[0].id;
    const owner = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Reusable owner') RETURNING id::TEXT", [`reusable-${suffix}@example.test`])).rows[0].id;
    const other = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Reusable other') RETURNING id::TEXT", [`reusable-other-${suffix}@example.test`])).rows[0].id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())", [network, owner, other]);
    const context = { networkId: network, siteId: site, userId: owner };
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const request: FormsRequestContext = { transactionContext: context, actor: { userId: owner, networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false } };
    const admin = { ...request, transactionContext: { ...context, platformAdmin: true }, actor: { ...request.actor!, platformAdmin: true } };
    const permit = async () => undefined;
    const schemas = new SiteFieldSchemaRepository('form');
    const repo = new PostgreSQLFormsRepository(schemas, transact);
    const created = await repo.create(tenant, admin, { name: 'Reusable fields', command_key: createFormCreationCommandKey() }, permit);
    const month = createFieldDefinition({ key: 'started', label: 'Started', field_type: 'month', input: { required: true }, default: { type: 'custom', value: '0001-01' } });
    const choices = createFieldDefinition({ key: 'topics', label: 'Topics', field_type: 'checkbox', render_type: 'searchable_multiselect', options: { type: 'entries', entries: [{ value: 'work', label: 'Work' }, { value: 'study', label: 'Study' }] } });
    const saved = await repo.replace(tenant, admin, created.id, { ...created, status: 'published', save_and_continue: true, spam_protection: { honeypot: true }, schema: { ...created.schema, groups: [{ ...created.schema.groups[0]!, fields: [month, choices] }] } });
    const restored = await repo.get(tenant, admin, created.id);
    assert.deepEqual(restored.schema, saved.schema);
    const fields = flattenFields(restored.schema.groups);
    assert.equal(fields[0]!.field_type, 'month');
    assert.equal(fields[0]!.general.render_type, 'month_picker');
    assert.deepEqual(fields[0]!.default, month.default);
    assert.equal(fields[1]!.general.render_type, 'searchable_multiselect');
    assert.deepEqual(fields[1]!.options, choices.options);
    const edited = await repo.replace(tenant, admin, saved.id, { ...saved, schema: { ...saved.schema, groups: [{ ...saved.schema.groups[0]!, fields: fields.map(field => ({ ...field, general: { ...field.general, label: `${field.general.label} edited` } })) }] } });
    const definition = await repo.getPublished(tenant, request, saved.id);
    assert.deepEqual(definition.schema, edited.schema);
    const answers: FormAnswerInput[] = [{ field_key: 'started', occurrence_path: [], value: '0099-12' }, { field_key: 'topics', occurrence_path: [], value: ['study', 'work'] }];
    const expected = processFieldSubmission(definition.schema as FieldSchemaDefinition, answers);
    const blank = { occurrencePath: [], valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null };
    // Fixed fixture values follow an asserted Core result, rather than copying
    // the production normalization/storage adapter into acceptance code.
    const stored: NormalizedFormAnswer[] = [
      { ...blank, fieldId: fields[0]!.id!, fieldKey: 'started', valueKind: 'text', valueText: '0099-12', valueJson: null },
      { ...blank, fieldId: fields[1]!.id!, fieldKey: 'topics', valueKind: 'json', valueText: null, valueJson: ['study', 'work'] },
    ];
    const prepare = async (schema: FieldSchemaDefinition) => { assert.deepEqual(processFieldSubmission(schema, answers), expected); return stored; };
    const counts = () => transact(admin.transactionContext, async connection => ({
      responses: (await connection.query('SELECT id FROM form_data WHERE form_id=$1', [saved.id])).rowCount,
      receipts: (await connection.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1', [saved.id])).rowCount,
      drafts: (await connection.query('SELECT id FROM form_draft WHERE form_id=$1', [saved.id])).rowCount,
      audit: (await connection.query('SELECT id FROM form_submission_audit WHERE form_id=$1', [saved.id])).rowCount,
    }));
    const initial = await counts();
    await assert.rejects(repo.submit(tenant, request, saved.id, randomUUID(), definition.revision, fingerprintFor(definition.revision, answers), permit, prepare, undefined, undefined, 'filled-by-bot'), InvalidFormInputError);
    assert.deepEqual(await counts(), initial);
    for (const invalid of ['2024-13', '0000-01', '10000-01', '2024-01-01', ['unknown'], ['work', 'work']]) {
      const badAnswers = typeof invalid === 'string' ? [{ ...answers[0]!, value: invalid }, answers[1]!] : [answers[0]!, { ...answers[1]!, value: invalid }];
      const badPrepare = async (schema: FieldSchemaDefinition) => { processFieldSubmission(schema, badAnswers); return stored; };
      await assert.rejects(repo.submit(tenant, request, saved.id, randomUUID(), definition.revision, submissionRequestFingerprint({ revision: definition.revision, answers: badAnswers }), permit, badPrepare), InvalidFieldSubmissionError);
      await assert.rejects(repo.saveDraft(tenant, request, saved.id, createHash('sha256').update(randomUUID()).digest(), definition.revision, '', new Date(Date.now() + 86_400_000), badPrepare, permit), InvalidFieldSubmissionError);
      assert.deepEqual(await counts(), initial);
    }
    const hash = createHash('sha256').update(randomUUID()).digest();
    const draft = await repo.saveDraft(tenant, request, saved.id, hash, definition.revision, '', new Date(Date.now() + 86_400_000), prepare, permit);
    const verify = async (schema: FieldSchemaDefinition, raw: FormAnswerInput[]) => { assert.deepEqual(processFieldSubmission(schema, raw), expected); };
    assert.deepEqual((await repo.getDraft(tenant, request, saved.id, hash, verify, permit)).answers, answers);
    const foreign = { ...request, actor: { ...request.actor!, userId: other }, transactionContext: { ...context, userId: other } };
    await assert.rejects(repo.getDraft(tenant, foreign, saved.id, hash, verify, permit), FormDraftNotFoundError);
    const wrongTenant = { ...tenant, site_id: otherSite };
    const wrongRequest = { ...request, transactionContext: { ...context, siteId: wrongTenant.site_id } };
    await assert.rejects(repo.getPublished(wrongTenant, wrongRequest, saved.id), FormNotFoundError);
    const key = randomUUID();
    const fingerprint = submissionRequestFingerprint({ revision: definition.revision, answers });
    const receipt = await repo.submit(tenant, request, saved.id, key, definition.revision, fingerprint, permit, prepare, hash, draft.version);
    assert.deepEqual((await repo.getSubmission(tenant, admin, saved.id, key)).answers.map(({ field_key, occurrence_path, value_kind, value }) => ({ field_key, occurrence_path, value_kind, value })), [
      { field_key: 'started', occurrence_path: [], value_kind: 'text', value: '0099-12' },
      { field_key: 'topics', occurrence_path: [], value_kind: 'json', value: ['study', 'work'] },
    ]);
    const accepted = await counts();
    assert.equal(accepted.responses, 2); assert.equal(accepted.receipts, 1); assert.equal(accepted.drafts, 0); assert.equal(accepted.audit, 1);
    const replay = await repo.submit(tenant, request, saved.id, key, definition.revision, fingerprint, permit, async () => { throw new Error('Replay must not normalize or store again'); });
    assert.deepEqual(replay, { ...receipt, replayed: true });
    await assert.rejects(repo.submit(tenant, foreign, saved.id, key, definition.revision, fingerprint, permit, prepare), FormSubmissionConflictError);
    await assert.rejects(repo.getReceipt(tenant, foreign, saved.id, key, permit), FormSubmissionNotFoundError);
    await assert.rejects(repo.getReceipt(wrongTenant, wrongRequest, saved.id, key, permit), FormSubmissionNotFoundError);
    assert.deepEqual(await counts(), accepted);
    assert.deepEqual((await repo.getSubmission(tenant, admin, saved.id, key)).answers.map(({ field_key, field_label }) => ({ field_key, field_label })), [
      { field_key: 'started', field_label: 'Started edited' }, { field_key: 'topics', field_label: 'Topics edited' },
    ]);
    const renamed = await repo.replace(tenant, admin, saved.id, { ...edited, schema: { ...edited.schema,
      groups: edited.schema.groups.map((group) => ({ ...group, fields: group.fields.map((field) => ({ ...field, general: { ...field.general, label: `${field.general.label} renamed` } })) })),
    } });
    const retained = await repo.getSubmission(tenant, admin, saved.id, key);
    assert.equal(retained.answers[0]!.field_label, 'Started edited renamed', 'Entry labels follow the canonical field, without claiming a submission-time snapshot.');
    await repo.replace(tenant, admin, saved.id, { ...renamed, schema: { ...renamed.schema,
      groups: renamed.schema.groups.map((group) => ({ ...group, fields: group.fields.filter((field) => field.key !== 'started') })),
    } });
    assert.deepEqual((await repo.getSubmission(tenant, admin, saved.id, key)).answers, retained.answers, 'Retiring a field retains its last label and stored answer.');
    await assert.rejects(repo.getSubmission(wrongTenant, wrongRequest, saved.id, key), FormNotFoundError);
  } finally { await client.query('ROLLBACK').catch(() => undefined); await fixture.close(); }
});

async function authority(client: Client, context: TransactionContext) {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true),set_config('app.task_worker',$7,true)", [String(context.platformAdmin ?? false), String(context.networkAdmin ?? false), String(context.siteAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.taskWorker ?? false)]);
}

function fingerprintFor(revision: string, answers: FormAnswerInput[]): string {
  return submissionRequestFingerprint({ revision, answers });
}
