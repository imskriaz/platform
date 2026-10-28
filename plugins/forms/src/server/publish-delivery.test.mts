import assert from 'node:assert/strict';
import test from 'node:test';
import type { TenantContext } from '@platform/api/tenancy';
import { FormsService } from './service.ts';
import { InvalidFormInputError } from './errors.ts';
import { PostgreSQLFormsRepository } from './repository.ts';

test('publishing enabled delivery requires the owning sensitive channel while draft authoring remains available', async () => {
  const tenant = { network_id: '3', site_id: '31' } as TenantContext;
  const actor = { userId: '101', networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false };
  const input = { name: 'Example', status: 'published', description: '', submit_label: 'Submit', confirmation_message: 'Received.',
    revision: 'B'.repeat(43), schema: { context_key: 'form', schema_key: 'test', revision: 'A'.repeat(43), groups: [] },
    notifications: [{ key: 'notice', enabled: true, to: ['recipient@example.test'], subject: 'Received', body: 'Thank you' }],
    opens_at: null, closes_at: null, response_limit: null };
  let saved = 0; let ready = false;
  const requests: { type: string; sensitive?: boolean }[] = [];
  const repository = new PostgreSQLFormsRepository({
    async lockForRead() {}, async lockForWrite() {}, async create() { return { rootGroupId: 'unused', schema: input.schema }; },
    async read() { return input.schema; }, async replace() { return input.schema; },
  }, async () => assert.fail('Publishing readiness must not perform database I/O in this fixture.'));
  repository.replace = async (_tenant, _context, id, value) => {
    saved++; return { ...value, id, view_count: 0, submission_count: 0, created_at: '2026-10-24T00:00:00Z', updated_at: '2026-10-24T00:00:00Z' };
  };
  const service = new FormsService(repository, { async assertActive() {} }, { async allowed() { return true; } },
    { async assertSupported() {}, async validate() { return []; }, async validateDraft() { return []; } },
    { async resolve() { return { context: {}, networkMember: true }; } }, undefined, undefined,
    { async available(_tenant, type, sensitive) { requests.push({ type, sensitive }); return ready; } });
  await assert.rejects(service.replace(tenant, actor, '7', input), InvalidFormInputError);
  assert.equal(saved, 0);
  await service.replace(tenant, actor, '7', { ...input, status: 'draft' });
  assert.equal(saved, 1);
  ready = true;
  await service.replace(tenant, actor, '7', input);
  assert.equal(saved, 2);
  assert.deepEqual(requests, [{ type: 'mail', sensitive: true }, { type: 'mail', sensitive: true }]);
});
