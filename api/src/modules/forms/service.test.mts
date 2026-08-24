import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@alumnicommons/field';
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
  site_icon_url: null, url: 'http://example.test', scope: 'site', surface: 'website',
  access_mode: 'public', origin: 'http://example.test', path_prefix: '/',
};
const actor: FormsActor = {
  userId: '101', platformAdmin: false, networkAdmin: false, siteAdmin: false,
  networkMember: true,
};
const schema: FieldSchemaDefinition = {
  context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [],
};
const form: FormDefinition = {
  id: '7', name: 'Example', slug: 'example', status: 'published', description: '',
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
    submit: async (_tenant, _context, _slug, key) => ({
      form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', replayed: false,
    }),
    listSubmissions: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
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
      validate: async () => [normalizedAnswer()],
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

test('creates a draft with the minimal name and slug contract', async () => {
  let received: unknown;
  let projectedSiteAdmin = false;
  const { instance, actions } = service(repository({
    create: async (_tenant, context, input) => {
      received = input;
      projectedSiteAdmin = context.transactionContext.siteAdmin === true;
      return { ...form, status: 'draft' };
    },
  }));
  assert.equal((await instance.create(tenant, actor, { name: 'Example', slug: 'example' })).status, 'draft');
  assert.deepEqual(received, { name: 'Example', slug: 'example' });
  assert.equal(projectedSiteAdmin, true);
  assert.deepEqual(actions, ['create']);
});

test('authorizes publish separately from ordinary edits', async () => {
  const { instance, actions } = service(repository());
  await instance.replace(tenant, actor, '7', {
    name: 'Example', slug: 'example', status: 'published', description: '',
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
    name: 'Example', slug: 'example', status: 'published', description: '',
    submit_label: 'Submit', confirmation_message: 'Received.',
    revision: form.revision, schema,
  }), /unsupported schema/u);
  assert.deepEqual(supportedSchema, schema);
  assert.equal(replaced, false);
});

test('requires an authenticated Network member for published reads and submissions', async () => {
  const { instance } = service(repository());
  await assert.rejects(
    instance.getPublished(tenant, { ...actor, networkMember: false }, 'example'),
    FormsForbiddenError,
  );
  await assert.rejects(
    instance.submit(tenant, { ...actor, networkMember: false }, 'example',
      '550e8400-e29b-41d4-a716-446655440000', { revision: form.revision, answers: [{ field_key: 'email', value: 'a@b.test' }] }),
    FormsForbiddenError,
  );
});

test('passes the idempotency header separately and emits one post-commit hook', async () => {
  let receivedKey = '';
  let receivedRevision = '';
  let hookCount = 0;
  const { instance } = service(repository({
    submit: async (_tenant, _context, _slug, key, revision, assertActive, prepare) => {
      receivedKey = key;
      receivedRevision = revision;
      await assertActive({} as never);
      assert.equal((await prepare(schema)).length, 1);
      return { form_id: '7', submission_key: key, submitted_at: '2026-08-22T00:00:00.000Z', replayed: false };
    },
  }), { hook: async () => { hookCount += 1; } });
  await instance.submit(tenant, actor, 'example', '550E8400-E29B-41D4-A716-446655440000', {
    revision: form.revision,
    answers: [{ field_key: 'email', value: 'member@example.test' }],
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
    const receipt = await instance.submit(tenant, actor, 'example',
      '550e8400-e29b-41d4-a716-446655440000', {
        revision: form.revision,
        answers: [{ field_key: 'email', value: 'member@example.test' }],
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
    fieldId: '11', fieldKey: 'email', valueKind: 'text', valueText: 'member@example.test',
    valueInteger: null, valueDecimal: null, valueBoolean: null,
    valueTimestamp: null, valueJson: null,
  };
}
