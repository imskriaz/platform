import { submissionRequestFingerprint } from './submission-receipts.ts';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, type FieldAudienceContext, type FieldSchemaDefinition } from '@platform/field';
import type { TenantContext } from '@platform/api/tenancy';
import { FormsForbiddenError,FormRevisionConflictError,FormCreationConflictError,FormNotFoundError,InvalidFormInputError } from './errors.ts';
import { FormsService } from './service.ts';
import { createFormsHooks } from './hooks.ts';
import type {
  FormDefinition,
  FormsActor,
  FormsRepositoryContract,
  NormalizedFormAnswer,
} from './types.ts';

const tenant: TenantContext = {
  network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public', origin: 'http://example.test', path_prefix: '/',
};
const actor: FormsActor = {
  userId: '101', platformAdmin: false, networkAdmin: false, siteAdmin: false,
  networkMember: true,
};
const schema: FieldSchemaDefinition = {
  context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [],
};
const form: FormDefinition = { opens_at: null, closes_at: null, response_limit: null,
  id: '7', name: 'Example', view_count: 0, status: 'published', description: '',
  submit_label: 'Submit', confirmation_message: 'Received.', submission_count: 0,
  created_at: '2026-08-22T00:00:00.000Z', updated_at: '2026-08-22T00:00:00.000Z',
  schema, revision: 'B'.repeat(43),
};

test('template service preserves repository receiver and waits for delete settlement', async () => {
  const key = 'user-550e8400-e29b-41d4-a716-446655440000';
  let removed = false; let failure: Error | undefined;
  const repo = repository({
    async saveTemplate(_tenant, _context, input) {
      assert.equal(this, repo);
      return { key, label: input.name, description: input.description, field_count: 0, custom: true };
    },
    async deleteTemplate() { assert.equal(this, repo); await Promise.resolve(); if (failure) throw failure; return removed; },
  });
  const instance = service(repo).instance;
  assert.equal((await instance.saveTemplate(tenant, actor, { name: 'Saved', description: '', schema })).key, key);
  await assert.rejects(instance.deleteTemplate(tenant, actor, key), FormNotFoundError);
  removed = true;
  assert.deepEqual(await instance.deleteTemplate(tenant, actor, key), { deleted: true });
  failure = new Error('Deletion storage failed');
  await assert.rejects(instance.deleteTemplate(tenant, actor, key), (error: unknown) => error === failure);
  await assert.rejects(service(repo, { allowed: false }).instance.saveTemplate(tenant, actor, { name: 'Saved', description: '', schema }), FormsForbiddenError);
  await assert.rejects(service(repo, { allowed: false }).instance.deleteTemplate(tenant, actor, key), FormsForbiddenError);
});

function repository(overrides: Partial<FormsRepositoryContract> = {}): FormsRepositoryContract {
  return {
    list: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
    get: async () => form,
    getPublished: async () => form,
    create: async () => ({ ...form, status: 'draft', schema: { ...schema, groups: [] } }),
    getCreation: async()=>({...form,status:'draft'}),
    duplicate: async () => ({...form,status:'draft'}),
    replace: async () => form,
    saveDraft: async () => ({ version: 'C'.repeat(43), revision: form.revision, expiresAt: new Date('2026-10-31T00:00:00Z'), savedAt: new Date('2026-10-01T00:00:00Z') }),
    getDraft: async () => ({ version: 'C'.repeat(43), revision: form.revision, currentRevision: form.revision, omittedAnswerCount: 0, answers: [], expiresAt: new Date('2026-10-31T00:00:00Z'), updatedAt: new Date('2026-10-01T00:00:00Z') }),
    submit: async (_tenant, _context, _formId, key) => ({
      form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', confirmation: { type: 'message', message: 'Received.' }, replayed: false,
    }),
    getReceipt: async (_tenant,_context,_id,key) => ({form_id:'7',submission_key:key,submitted_at:'2026-08-22T00:00:00.000Z',replayed:true,confirmation:{type:'message',message:'Received.'}}),
    listSubmissions: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
    listDrafts: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
    deleteDraft: async () => true,
    deleteOwnDraft: async () => undefined,
    exportSubmissions: async () => ({ csv: 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\n', submission_count: 0 }),
    getSubmission: async (_tenant, _context, _formId, key) => ({
      form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z',
      submitted_by_user_id: '101', answer_count: 0, state: 'active', answers: [],
    }),
    redactSubmission: async () => 'redacted',
    listSubmissionAudit: async () => ({items: [], page: {limit: 20, offset: 0, total: 0}}),
    ...overrides,
  };
}

function service(
  formsRepository: FormsRepositoryContract,
  options: {
    allowed?: boolean;
    allowedActions?: readonly string[];
    assertSupported?: (schema: FieldSchemaDefinition) => Promise<void>;
    hook?: (event?: unknown) => Promise<void>;
    filter?: (input: import('./types.ts').SubmitFormInput) => import('./types.ts').SubmitFormInput | Promise<import('./types.ts').SubmitFormInput>;
    audience?: { context: FieldAudienceContext; networkMember: boolean };
    validatedAnswers?: (answers: readonly import('./types.ts').FormAnswerInput[]) => void;
    validate?: (audience: FieldAudienceContext) => Promise<readonly NormalizedFormAnswer[]>;
    source?: import('./types.ts').FormsFieldValueValidator['source'];
    recordDraft?: import('./types.ts').FormsFieldValueValidator['recordDraft'];
    lockedOccurrences?: import('./types.ts').FormsFieldValueValidator['lockedOccurrences'];
  } = {},
) {
  const actions: string[] = [];
  const instance = new FormsService(
    formsRepository,
    { assertActive: async () => undefined },
    { allowed: async (_actor, _scope, _capability, action) => {
      actions.push(action);
      return options.allowedActions?.includes(action) ?? options.allowed ?? true;
    } },
    {
      assertSupported: options.assertSupported ?? (async () => undefined),
      validate: async (_schema, answers, audience) => { options.validatedAnswers?.(answers); return options.validate?.(audience) ?? [normalizedAnswer()]; },
      validateDraft: async (_schema, _answers, audience) => options.validate?.(audience) ?? [],
      source: options.source,
      recordDraft: options.recordDraft,
      lockedOccurrences: options.lockedOccurrences,
    },
    {
      resolve: async () => options.audience ?? ({
        context: { roles: ['user'], member_types: ['alumni'], user_memberships: ['standard'] },
        networkMember: true,
      }),
    },
    createFormsHooks([
      (hooks) => {
        if (options.hook) hooks.addAction('forms.submission.created', options.hook);
        if (options.filter) hooks.addFilter('forms.submission.beforeValidate', (input) => options.filter!(input));
      },
    ]),
  );
  return { instance, actions };
}

test('response detail validates identity and authorizes before reading answers', async () => {
  const key = '550e8400-e29b-41d4-a716-446655440000';
  let reads = 0;
  const repo = repository({ getSubmission: async (_tenant, _context, id, selectedKey) => {
    reads++;
    assert.equal(id, '7');
    assert.equal(selectedKey, key);
    return { submission_key: key, submitted_at: form.created_at, submitted_by_user_id: '101', answer_count: 0, state: 'active', answers: [] };
  } });
  const { instance, actions } = service(repo);
  assert.equal((await instance.getSubmission(tenant, actor, '7', key)).submission_key, key);
  assert.deepEqual(actions, ['view', 'redact']);
  await assert.rejects(instance.getSubmission(tenant, actor, '7', 'invalid'));
  await assert.rejects(service(repo, { allowed: false }).instance.getSubmission(tenant, actor, '7', key), FormsForbiddenError);
  assert.equal(reads, 1);
});

test('source lookup uses the current owner draft lock snapshot without writing or returning private draft answers', async () => {
  const token = `${Date.now()}.550e8400-e29b-41d4-a716-446655440000`; const client = {} as never;
  let lookups = 0; let persisted = false; let currentRevision = form.revision;
  const instance = service(repository({ getDraft: async (_tenant, request, id, hash, verify, authorize) => {
    lookups += 1; assert.equal(request.transactionContext.userId, actor.userId); assert.equal(id, form.id); assert.equal(hash.length, 32);
    await authorize(client); await verify(schema, [{ field_key: 'private', occurrence_path: [], value: 'not returned' }], client, false);
    return { version: 'A'.repeat(43), revision: form.revision, currentRevision, omittedAnswerCount: 0, answers: [], expiresAt: new Date(Date.now() + 86_400_000), updatedAt: new Date() };
  } }), { source: async (_schema, input, _context, _signal, history) => {
    persisted = Boolean(history); if (history) { assert.equal(history.client, client); assert.equal(history.operation, 'read'); assert.equal(history.actor.userId, actor.userId); assert.equal(history.draftKeyHash?.length, 32); }
    return { revision: input.revision, choices: [], records: [], values: {} };
  } }).instance;
  const input = { revision: form.revision, field_key: 'source', purpose: 'suggestions' as const };
  assert.deepEqual(await instance.source(tenant, actor, '7', input, undefined, token), { revision: form.revision, choices: [], records: [], values: {} });
  assert.equal(persisted, true); assert.equal(lookups, 1);
  await instance.source(tenant, actor, '7', input); assert.equal(persisted, false); assert.equal(lookups, 1);
  currentRevision = 'Z'.repeat(43);
  await assert.rejects(instance.source(tenant, actor, '7', input, undefined, token), FormRevisionConflictError);
});

test('forwards bounded response search to the repository without widening scope', async () => {
  let received: import('./types.ts').FormsPageInput | undefined;
  const { instance } = service(repository({ listSubmissions: async (_tenant, _context, _formId, page) => { received = page; return { items: [], page: { limit: page.limit, offset: page.offset, total: 0 } }; } }));
  await instance.listSubmissions(tenant, actor, '7', { limit: 20, offset: 0, search: 'member' });
  assert.deepEqual(received, { limit: 20, offset: 0, search: 'member' });
});

test('creates a draft with required command identity and owning create/view gates', async () => {
  let received: unknown;
  let projectedSiteAdmin = false;
  const command_key=createFormCreationCommandKey();
  const { instance, actions } = service(repository({
    create: async (_tenant, context, input) => {
      received = input;
      projectedSiteAdmin = context.transactionContext.siteAdmin === true;
      return { ...form, status: 'draft' };
    },
  }));
  assert.equal((await instance.create(tenant, actor, { name: 'Example',command_key })).status, 'draft');
  assert.deepEqual(received, { name: 'Example',command_key });
  assert.equal(projectedSiteAdmin, true);
  assert.deepEqual(actions, ['create','view']);
});

test('starter inventory and creation require active plugin and create/view authority', async () => {
  const allowed = service(repository());
  assert.equal((await allowed.instance.listTemplates(tenant, actor)).items.length, 3);
  assert.deepEqual(allowed.actions, ['create', 'view']);
  await assert.rejects(service(repository(), { allowed: false }).instance.listTemplates(tenant, actor), FormsForbiddenError);
  let received: unknown;
  const command_key = createFormCreationCommandKey();
  await service(repository({ create: async (_tenant, _request, input) => { received = input; return form; } })).instance.create(tenant, actor, { name: 'Contact', command_key, template_key: 'contact-v1' });
  assert.deepEqual(received, { name: 'Contact', command_key, template_key: 'contact-v1' });
});

test('authorizes publish separately from ordinary edits', async () => {
  const { instance, actions } = service(repository());
  await instance.replace(tenant, actor, '7', { opens_at: null, closes_at: null, response_limit: null,
    name: 'Example', status: 'published', description: '',
    submit_label: 'Submit', confirmation_message: 'Received.',
    revision: 'B'.repeat(43), schema,
  });
  assert.deepEqual(actions, ['publish']);
});

test('checks the shared field contract before publishing', async () => {
  let replaced = false;
  let supportedSchema: FieldSchemaDefinition | undefined;
  const { instance } = service(repository({
    replace: async () => {
      replaced = true;
      return form;
    },
  }), {
    assertSupported: async (candidate) => {
      supportedSchema = candidate;
      throw new Error('unsupported schema');
    },
  });
  await assert.rejects(instance.replace(tenant, actor, '7', { opens_at: null, closes_at: null, response_limit: null,
    name: 'Example', status: 'published', description: '',
    submit_label: 'Submit', confirmation_message: 'Received.',
    revision: form.revision, schema,
  }), /unsupported schema/u);
  assert.deepEqual(supportedSchema, schema);
  assert.equal(replaced, false);
});

test('requires an authenticated Network member for published reads and submissions', async () => {
  const { instance } = service(repository());
  await assert.rejects(
    instance.getPublished(tenant, { ...actor, networkMember: false }, '7'),
    FormsForbiddenError,
  );
  await assert.rejects(
    instance.submit(tenant, { ...actor, networkMember: false }, '7',
      '550e8400-e29b-41d4-a716-446655440000', { revision: form.revision, answers: [{ field_key: 'email', occurrence_path: [], value: 'a@b.test' }] }),
    FormsForbiddenError,
  );
});

test('projects matching hidden fields out of the published schema', async () => {
  const audienceSchema: FieldSchemaDefinition = {
    ...schema,
    groups: [{
      key: 'main', label: 'Main', description: '', sort_order: 0, groups: [],
      fields: [createFieldDefinition({
        key: 'private_note', label: 'Private note',
        visibility: [{ audience: 'role', values: ['user'], access: 'hidden' }],
      })],
    }],
  };
  const { instance } = service(repository({
    getPublished: async () => ({ ...form, schema: audienceSchema }),
  }));
  const published = await instance.getPublished(tenant, actor, '7');
  assert.deepEqual(published.schema.groups[0]?.fields, []);
  assert.equal(audienceSchema.groups[0]?.fields.length, 1);
});

test('uses transaction-resolved audience facts and rejects membership loss before validation', async () => {
  let validatedAudience: FieldAudienceContext | undefined;
  const submittingRepository = repository({
    submit: async (_tenant, _context, _formId, key, _revision, _fingerprint, _assertActive, prepare) => {
      await prepare(schema, {} as never);
      return { form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', confirmation: { type: 'message', message: 'Received.' }, replayed: false };
    },
  });
  const active = service(submittingRepository, {
    validate: async (audience) => {
      validatedAudience = audience;
      return [normalizedAnswer()];
    },
  }).instance;
  await active.submit(tenant, actor, '7', '550e8400-e29b-41d4-a716-446655440000', {
    revision: form.revision, answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
  });
  assert.deepEqual(validatedAudience?.member_types, ['alumni']);

  const revoked = service(submittingRepository, {
    audience: { context: { roles: [], member_types: [], user_memberships: [] }, networkMember: false },
  }).instance;
  await assert.rejects(
    revoked.submit(tenant, actor, '7', '550e8400-e29b-41d4-a716-446655440000', {
      revision: form.revision, answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
    }),
    FormsForbiddenError,
  );
});

test('passes the idempotency header separately and emits one post-commit hook', async () => {
  let receivedKey = '';
  let receivedRevision = '';
  let hookCount = 0;
  const { instance } = service(repository({
    submit: async (_tenant, _context, _formId, key, revision, _fingerprint, assertActive, prepare) => {
      receivedKey = key;
      receivedRevision = revision;
      await assertActive({} as never);
      assert.equal((await prepare(schema, {} as never)).length, 1);
      return { form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', confirmation: { type: 'message', message: 'Received.' }, replayed: false };
    },
  }), { hook: async () => { hookCount += 1; } });
  await instance.submit(tenant, actor, '7', '550E8400-E29B-41D4-A716-446655440000', {
    revision: form.revision,
    answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
  });
  assert.equal(receivedKey, '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(receivedRevision, form.revision);
  assert.equal(hookCount, 1);
});

test('contains hook failure after the immutable submission is stored', async () => {
  const { instance } = service(repository(), { hook: async () => { throw new Error('offline'); } });
  const originalError = console.error;
  console.error = () => undefined;
  try {
    const receipt = await instance.submit(tenant, actor, '7',
      '550e8400-e29b-41d4-a716-446655440000', {
        revision: form.revision,
        answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
      });
    assert.equal(receipt.form_id, '7');
  } finally {
    console.error = originalError;
  }
});

test('fails closed when capability authorization is denied', async () => {
  const { instance } = service(repository(), { allowed: false });
  await assert.rejects(instance.list(tenant, actor), FormsForbiddenError);
});

function normalizedAnswer(): NormalizedFormAnswer {
  return {
    fieldId: '11', fieldKey: 'email', occurrencePath: [], valueKind: 'text', valueText: 'member@example.test',
    valueInteger: null, valueDecimal: null, valueBoolean: null,
    valueTimestamp: null, valueJson: null,
  };
}


test('respondent definitions never disclose admin notification destinations or rules', async () => {
  const privateForm = { ...form, notifications: [{ key: 'owner', enabled: true, to: ['private-owner@example.test'], subject: 'Private delivery', body: 'Private content', condition: { match: 'all' as const, conditions: [] } }] };
  const { instance } = service(repository({ getPublished: async () => privateForm, get: async () => privateForm }));
  for (const viewer of [actor, { ...actor, siteAdmin: true }]) {
    const published = await instance.getPublished(tenant, viewer, '7');
    assert.equal(Object.hasOwn(published, 'notifications'), false);
    assert.equal(JSON.stringify(published).includes('private-owner'), false);
    assert.equal(published.revision, privateForm.revision);
  }
  assert.deepEqual((await instance.get(tenant, actor, '7')).notifications, privateForm.notifications);
});


test('draft identity is validated before persistence and never grants ownership through input', async () => {
  const token = `${Date.now()}.550e8400-e29b-41d4-a716-446655440000`;
  let writes = 0;
  const repo = repository({saveDraft:async (_tenant,request,id,hash,revision,version,expiry,prepare,active,afterSave) => {
    writes++;
    assert.equal(request.transactionContext.userId,actor.userId);
    assert.equal(id,'7'); assert.equal(hash.length,32); assert.equal(revision,form.revision);
    assert.equal(version,''); assert.ok(expiry.getTime() > Date.now());
    const client = {} as never;
    await active(client); const answers = await prepare(schema,client); await afterSave?.(schema,answers,client);
    return {version:'C'.repeat(43),revision,expiresAt:expiry,savedAt:new Date()};
  }});
  const draftInput = {revision:form.revision,answers:[]};
  const instance = service(repo).instance;
  assert.equal((await instance.saveDraft(tenant,actor,'7',token,draftInput,'')).draft_key,token);
  for (const invalid of ['bad', `${Date.now()+60_000}.550e8400-e29b-41d4-a716-446655440000`, `${Date.now()-31*86_400_000}.550e8400-e29b-41d4-a716-446655440000`]) {
    await assert.rejects(instance.saveDraft(tenant,actor,'7',invalid,draftInput,''));
  }
  await assert.rejects(instance.saveDraft(tenant,{...actor,networkMember:false},'7',token,draftInput,''),FormsForbiddenError);
  await assert.rejects(instance.saveDraft(tenant,actor,'7',token,{...draftInput,owner_user_id:'other'},''));
  await assert.rejects(instance.saveDraft(tenant,actor,'7',token,draftInput,'bad'));
  assert.equal(writes,1);
});

test('owner withdrawal validates opaque identity and version, rechecks membership and permits expired removal', async () => {
  const token = `${Date.now() - 31 * 86_400_000}.550e8400-e29b-41d4-a716-446655440000`;
  let deletes = 0;
  const repo = repository({ deleteOwnDraft: async (_tenant, context, id, hash, version, authorize) => {
    await authorize({} as never);
    assert.equal(context.transactionContext.userId, actor.userId); assert.equal(id, '7'); assert.equal(hash.length, 32); assert.equal(version, 'A'.repeat(43)); deletes += 1;
  } });
  const instance = service(repo).instance;
  await instance.deleteOwnDraft(tenant, actor, '7', token, 'A'.repeat(43)); assert.equal(deletes, 1);
  await assert.rejects(instance.deleteOwnDraft(tenant, { ...actor, networkMember: false }, '7', token, 'A'.repeat(43)), FormsForbiddenError);
  await assert.rejects(instance.deleteOwnDraft(tenant, actor, '7', token, ''), InvalidFormInputError);
  await assert.rejects(instance.deleteOwnDraft(tenant, actor, '7', 'not-a-token', 'A'.repeat(43)), InvalidFormInputError);
  await assert.rejects(service(repo, { audience: { context: { roles: [], member_types: [], user_memberships: [] }, networkMember: false } }).instance.deleteOwnDraft(tenant, actor, '7', token, 'A'.repeat(43)), FormsForbiddenError);
  assert.equal(deletes, 1);
});

test('draft save records locks after persistence and propagates marker failure before receipt or metadata', async () => {
  const token = `${Date.now()}.550e8400-e29b-41d4-a716-446655440000`; const client = {} as never;
  const order: string[] = []; let fail = false;
  const accepted = [normalizedAnswer()]; const locked = [{ field_key: accepted[0]!.fieldKey, occurrence_path: [] as string[] }];
  const repo = repository({ saveDraft: async (_tenant, _request, _id, _hash, revision, _version, expiresAt, prepare, authorize, afterSave) => {
    await authorize(client); const answers = await prepare(schema, client); order.push('persist');
    assert.ok(afterSave); await afterSave(schema, answers, client);
    order.push('receipt'); return { version: 'C'.repeat(43), revision, expiresAt, savedAt: new Date() };
  } });
  const instance = service(repo, {
    validate: async () => { order.push('normalize'); return accepted; },
    recordDraft: async (answers, context) => {
      assert.deepEqual(answers, accepted); assert.equal(context.client, client); assert.equal(context.operation, 'save'); assert.equal(context.draftKeyHash?.length, 32);
      order.push('record'); if (fail) throw new Error('Marker storage failed');
    },
    lockedOccurrences: async (_schema, context, answers) => { assert.equal(context.client, client); assert.deepEqual(answers, accepted); order.push('metadata'); return locked; },
  }).instance;
  const result = await instance.saveDraft(tenant, actor, '7', token, { revision: form.revision, answers: [] }, '');
  assert.deepEqual(result.locked_occurrences, locked); assert.deepEqual(order, ['normalize', 'persist', 'record', 'metadata', 'receipt']);
  order.length = 0; fail = true;
  await assert.rejects(instance.saveDraft(tenant, actor, '7', token, { revision: form.revision, answers: [] }, ''), /Marker storage failed/u);
  assert.deepEqual(order, ['normalize', 'persist', 'record']);
});

test('draft save and resume recheck current membership inside their owning transaction', async () => {
  const token = `${Date.now()}.550e8400-e29b-41d4-a716-446655440000`;
  const client = {} as never;
  const repo = repository({
    saveDraft:async (_tenant,_request,_id,_hash,_revision,_version,_expires,prepare) => { await prepare(schema,client); throw new Error('must reject before persistence'); },
    getDraft:async (_tenant,_request,_id,_hash,verify) => { await verify(schema,[],client,false); throw new Error('must reject before returning'); },
  });
  const instance = service(repo,{audience:{context:{roles:[],member_types:[],user_memberships:[]},networkMember:false}}).instance;
  await assert.rejects(instance.saveDraft(tenant,actor,'7',token,{revision:form.revision,answers:[]},''),FormsForbiddenError);
  await assert.rejects(instance.getDraft(tenant,actor,'7',token),FormsForbiddenError);
});


test('original request fingerprint is frozen before filters while accepted values use filtered answers', async () => {
  const original = {revision:form.revision,answers:[{field_key:'email',occurrence_path:[],value:'original@example.test'}]};
  let filters = 0;
  const instance=service(repository({submit:async(_tenant,_context,_id,key,revision,fingerprint,active,prepare)=>{
    assert.equal(revision,original.revision);
    assert.equal(fingerprint,submissionRequestFingerprint(original));
    await active({} as never);
    assert.equal((await prepare(schema,{} as never))[0]?.valueText,'accepted@example.test');
    return {form_id:'7',submission_key:key,submitted_at:'2026-08-22T00:00:00.000Z',replayed:false,confirmation:{type:'message',message:'Server accepted@example.test'}};
  }}),{filter:(input)=>{filters++;input.answers[0]!.value='accepted@example.test';return input;},validatedAnswers:(answers)=>assert.equal(answers[0]?.value,'accepted@example.test'),validate:async()=>[{...normalizedAnswer(),valueText:'accepted@example.test'}]}).instance;
  const receipt=await instance.submit(tenant,actor,'7','550e8400-e29b-41d4-a716-446655440000',original);
  assert.equal(filters,1); assert.equal(original.answers[0]!.value,'original@example.test'); assert.equal(receipt.confirmation.message,'Server accepted@example.test');
});

test('accepted replay skips filters, current validators and expired draft tokens but rechecks current membership', async () => {
  let filters=0;
  const accepted=repository({submit:async(_tenant,_context,_id,key,_revision,_fingerprint,active)=>{
    await active({} as never);
    return {form_id:'7',submission_key:key,submitted_at:'2026-08-22T00:00:00.000Z',replayed:true,confirmation:{type:'page',page:'/accepted',message:'Frozen'}};
  }});
  const options={filter:()=>{filters++;throw new Error('Current hook must not run on replay');}};
  const instance=service(accepted,options).instance;
  const input={revision:form.revision,answers:[{field_key:'email',occurrence_path:[],value:'member@example.test'}]};
  const expiredToken=`${Date.now()-31*86400000}.550e8400-e29b-41d4-a716-446655440000`;
  assert.equal((await instance.submit(tenant,actor,'7','550e8400-e29b-41d4-a716-446655440000',input,expiredToken,'')).replayed,true);
  assert.equal(filters,0);
  await assert.rejects(service(accepted,{...options,audience:{context:{roles:[],member_types:[],user_memberships:[]},networkMember:false}}).instance.submit(tenant,actor,'7','550e8400-e29b-41d4-a716-446655440000',input),FormsForbiddenError);
});

test('receipt retrieval uses owner context and current membership without reading public definition', async () => {
  const instance=service(repository({getPublished:async()=>{throw new Error('Mutable definition must not be consulted');},getReceipt:async(_tenant,request,id,key,active)=>{
    assert.equal(request.transactionContext.userId,actor.userId); await active({} as never);
    return {form_id:id,submission_key:key,submitted_at:'2026-08-22T00:00:00.000Z',replayed:true,confirmation:{type:'message',message:''}};
  }})).instance;
  assert.equal((await instance.getReceipt(tenant,actor,'7','550e8400-e29b-41d4-a716-446655440000')).confirmation.message,'');
  await assert.rejects(instance.getReceipt(tenant,{...actor,networkMember:false},'7','550e8400-e29b-41d4-a716-446655440000'),FormsForbiddenError);
});

test('zero-answer input passes through the authoritative validator before acceptance', async () => {
  let validations = 0;
  const instance = service(repository({submit:async(_tenant,_context,_id,key,_revision,fingerprint,active,prepare)=>{
    assert.equal(fingerprint,submissionRequestFingerprint({revision:form.revision,answers:[]}));
    await active({} as never);
    assert.deepEqual(await prepare(schema,{} as never),[]);
    return {form_id:'7',submission_key:key,submitted_at:'2026-08-22T00:00:00.000Z',replayed:false,confirmation:{type:'message',message:'Received.'}};
  }}),{validatedAnswers:answers=>{validations++;assert.deepEqual(answers,[]);},validate:async()=>[]}).instance;
  assert.equal((await instance.submit(tenant,actor,'7','550e8400-e29b-41d4-a716-446655440000',{revision:form.revision,answers:[]})).replayed,false);
  assert.equal(validations,1);
});

test('duplication gates create and view both before admission and in the owning transaction', async () => {
  const client = {} as never;
  const command_key=createFormCreationCommandKey();
  let effects=0;
  const candidate=repository({duplicate:async(_tenant,request,source,key,authorize)=>{
    assert.equal(source,'7');assert.equal(key,command_key);assert.equal(request.transactionContext.siteAdmin,true);
    await authorize(client);effects++;return {...form,id:'8',status:'draft'};
  }});
  const {instance,actions}=service(candidate);
  assert.equal((await instance.duplicate(tenant,actor,'7',{command_key})).id,'8');
  assert.deepEqual(actions,['create','view','create','view']);assert.equal(effects,1);
  await assert.rejects(service(candidate,{allowed:false}).instance.duplicate(tenant,actor,'7',{command_key}),FormsForbiddenError);
  assert.equal(effects,1);
  const administrator={...actor,networkMember:false,platformAdmin:true};
  const privileged=service(repository({duplicate:async(_tenant,request,_source,_key,authorize)=>{
    assert.equal(request.actor?.networkMember,false);assert.equal(request.transactionContext.userId,administrator.userId);
    await authorize(client);return {...form,id:'9',status:'draft'};
  }})).instance;
  assert.equal((await privileged.duplicate(tenant,administrator,'7',{command_key:createFormCreationCommandKey()})).id,'9');
});


test('creation normalizes intent and rechecks create/view while owner lookup only requires view',async()=>{
  const key=createFormCreationCommandKey();let writes=0;let reads=0;
  const repo=repository({create:async(_tenant,_request,input,authorize)=>{writes++;assert.deepEqual(input,{name:'Example',command_key:key});await authorize({} as never);return form;},getCreation:async(_tenant,_request,command,authorize)=>{reads++;assert.equal(command,key);await authorize({} as never);return form;}});
  const creation=service(repo);await creation.instance.create(tenant,actor,{name:' Example ',command_key:key});assert.equal(writes,1);assert.deepEqual(creation.actions,['create','view','create','view']);
  const recovery=service(repo);await recovery.instance.getCreation(tenant,actor,key);assert.equal(reads,1);assert.deepEqual(recovery.actions,['view','view']);
  await assert.rejects(recovery.instance.getCreation(tenant,actor,'bad'),(error:unknown)=>error instanceof FormCreationConflictError);
  await assert.rejects(creation.instance.create(tenant,actor,{name:'Example',command_key:'bad'}),(error:unknown)=>error instanceof InvalidFormInputError);
  assert.equal(writes,1);assert.equal(reads,1);
  await assert.rejects(service(repo,{allowed:false}).instance.getCreation(tenant,actor,key),FormsForbiddenError);assert.equal(reads,1);
});

test('response detail projects exact redaction capability and denial never mutates answers', async () => {
  let writes = 0;
  const candidate = repository({ redactSubmission: async () => { writes++; return 'redacted'; } });
  const key = '550e8400-e29b-41d4-a716-446655440000';
  const reader = service(candidate, { allowedActions: ['view'] });
  assert.equal((await reader.instance.getSubmission(tenant, actor, '7', key)).can_redact, false);
  await assert.rejects(reader.instance.redactSubmission(tenant, actor, '7', key), FormsForbiddenError);
  assert.equal(writes, 0);
  const editor = service(candidate, { allowedActions: ['view', 'redact'] });
  assert.equal((await editor.instance.getSubmission(tenant, actor, '7', key)).can_redact, true);
  assert.deepEqual(await editor.instance.redactSubmission(tenant, actor, '7', key), { state: 'redacted' });
  assert.equal(writes, 1);
});

test('post-commit hook receives the normalized answer snapshot for trusted providers', async () => {
  let received: unknown;
  const { instance } = service(repository({ submit: async (_tenant, _context, _formId, key, _revision, _fingerprint, _assertActive, prepare) => {
    await prepare(schema, {} as never);
    return { form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', confirmation: { type: 'message', message: 'Received.' }, replayed: false };
  } }), { hook: async (event) => { received = event; } });
  await instance.submit(tenant, actor, '7', '550e8400-e29b-41d4-a716-446655440000', { revision: form.revision, answers: [] });
  assert.equal((received as { formId: string }).formId, '7');
  assert.equal(Array.isArray((received as { answers: unknown[] }).answers), true);
  assert.equal((received as { answers: unknown[] }).answers.length, 1);
});

test('partial-entry deletion reuses the redaction capability and rejects malformed identities before writes', async () => {
  let writes = 0;
  const candidate = repository({ deleteDraft: async () => { writes++; return true; } });
  const reader = service(candidate, { allowedActions: ['view'] });
  await assert.rejects(reader.instance.deleteDraft(tenant, actor, '7', '9'), FormsForbiddenError);
  assert.equal(writes, 0);
  const editor = service(candidate, { allowedActions: ['view', 'redact'] });
  await assert.rejects(editor.instance.deleteDraft(tenant, actor, '7', 'bad'), InvalidFormInputError);
  assert.equal(writes, 0);
  assert.deepEqual(await editor.instance.deleteDraft(tenant, actor, '7', '9'), { deleted: true });
  assert.equal(writes, 1);
});

test('partial-entry cleanup retry succeeds after deletion and rejects bigint overflow', async () => {
  let writes = 0;
  const editor = service(repository({ deleteDraft: async () => { writes++; return false; } }), { allowedActions: ['redact'] });
  assert.deepEqual(await editor.instance.deleteDraft(tenant, actor, '7', '9'), { deleted: true });
  assert.deepEqual(await editor.instance.deleteDraft(tenant, actor, '7', '9'), { deleted: true });
  await assert.rejects(editor.instance.deleteDraft(tenant, actor, '7', '9223372036854775808'), InvalidFormInputError);
  assert.equal(writes, 2);
});
