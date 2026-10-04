import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, type FieldAudienceContext, type FieldSchemaDefinition } from '@platform/field';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FormsForbiddenError } from './errors.ts';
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
const form: FormDefinition = {
  id: '7', name: 'Example', view_count: 0, status: 'published', description: '',
  submit_label: 'Submit', confirmation_message: 'Received.', submission_count: 0,
  created_at: '2026-08-22T00:00:00.000Z', updated_at: '2026-08-22T00:00:00.000Z',
  schema, revision: 'B'.repeat(43),
};

function repository(overrides: Partial<FormsRepositoryContract> = {}): FormsRepositoryContract {
  return {
    list: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
    get: async () => form,
    getPublished: async () => form,
    create: async () => ({ ...form, status: 'draft', schema: { ...schema, groups: [] } }),
    replace: async () => form,
    submit: async (_tenant, _context, _formId, key) => ({
      form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', replayed: false,
    }),
    listSubmissions: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
    getSubmission: async (_tenant, _context, _formId, key) => ({
      form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z',
      submitted_by_user_id: '101', answer_count: 0, answers: [],
    }),
    ...overrides,
  };
}

function service(
  formsRepository: FormsRepositoryContract,
  options: {
    allowed?: boolean;
    assertSupported?: (schema: FieldSchemaDefinition) => Promise<void>;
    hook?: () => Promise<void>;
    filter?: (input: import('./types.ts').SubmitFormInput) => import('./types.ts').SubmitFormInput | Promise<import('./types.ts').SubmitFormInput>;
    audience?: { context: FieldAudienceContext; networkMember: boolean };
    validate?: (audience: FieldAudienceContext) => Promise<readonly NormalizedFormAnswer[]>;
  } = {},
) {
  const actions: string[] = [];
  const instance = new FormsService(
    formsRepository,
    { assertActive: async () => undefined },
    { allowed: async (_actor, _scope, _capability, action) => {
      actions.push(action);
      return options.allowed ?? true;
    } },
    {
      assertSupported: options.assertSupported ?? (async () => undefined),
      validate: async (_schema, _answers, audience) => options.validate?.(audience) ?? [normalizedAnswer()],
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
    return { submission_key: key, submitted_at: form.created_at, submitted_by_user_id: '101', answer_count: 0, answers: [] };
  } });
  const { instance, actions } = service(repo);
  assert.equal((await instance.getSubmission(tenant, actor, '7', key)).submission_key, key);
  assert.deepEqual(actions, ['view']);
  await assert.rejects(instance.getSubmission(tenant, actor, '7', 'invalid'));
  await assert.rejects(service(repo, { allowed: false }).instance.getSubmission(tenant, actor, '7', key), FormsForbiddenError);
  assert.equal(reads, 1);
});

test('forwards bounded response search to the repository without widening scope', async () => {
  let received: import('./types.ts').FormsPageInput | undefined;
  const { instance } = service(repository({ listSubmissions: async (_tenant, _context, _formId, page) => { received = page; return { items: [], page: { limit: page.limit, offset: page.offset, total: 0 } }; } }));
  await instance.listSubmissions(tenant, actor, '7', { limit: 20, offset: 0, search: 'member' });
  assert.deepEqual(received, { limit: 20, offset: 0, search: 'member' });
});

test('creates a draft with the minimal name contract', async () => {
  let received: unknown;
  let projectedSiteAdmin = false;
  const { instance, actions } = service(repository({
    create: async (_tenant, context, input) => {
      received = input;
      projectedSiteAdmin = context.transactionContext.siteAdmin === true;
      return { ...form, status: 'draft' };
    },
  }));
  assert.equal((await instance.create(tenant, actor, { name: 'Example' })).status, 'draft');
  assert.deepEqual(received, { name: 'Example' });
  assert.equal(projectedSiteAdmin, true);
  assert.deepEqual(actions, ['create']);
});

test('authorizes publish separately from ordinary edits', async () => {
  const { instance, actions } = service(repository());
  await instance.replace(tenant, actor, '7', {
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
  await assert.rejects(instance.replace(tenant, actor, '7', {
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
    submit: async (_tenant, _context, _formId, key, _revision, _assertActive, prepare) => {
      await prepare(schema, {} as never);
      return { form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', replayed: false };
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
    submit: async (_tenant, _context, _formId, key, revision, assertActive, prepare) => {
      receivedKey = key;
      receivedRevision = revision;
      await assertActive({} as never);
      assert.equal((await prepare(schema, {} as never)).length, 1);
      return { form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', replayed: false };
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
