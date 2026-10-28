import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '@platform/api/tenancy';
import { FormsService } from './service.ts';
import { FormsForbiddenError, InvalidFormInputError } from './errors.ts';
import type { FormsRepositoryContract, FormsFieldValueValidator, FormsAuthorizer, FormsAudienceResolver } from './types.ts';

const tenant = { network_id: '3', site_id: '31' } as TenantContext;
const actor = { userId: '101', networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false };

test('export validates identity/filter and rechecks activation and view permission on its exact transaction', async () => {
  const client = {} as PoolClient;
  const checks: (PoolClient | undefined)[] = [];
  let allowed = true;
  let calls = 0;
  const authorization: FormsAuthorizer = { async allowed(_actor, _scope, capability, action, _context, transaction) {
    assert.equal(capability, 'forms.submissions'); assert.equal(action, 'view');
    checks.push(transaction); return allowed;
  } };
  const controller = new AbortController();
  const repository = { async exportSubmissions(scope, context, id, search, authorize) {
    calls++;
    assert.equal(scope, tenant); assert.equal(id, '7'); assert.equal(search, 'member');
    assert.equal(context.transactionContext.signal, controller.signal);
    await authorize(client);
    return { csv: 'header', submission_count: 0 };
  } } satisfies Pick<FormsRepositoryContract, 'exportSubmissions'>;
  const activationChecks: (PoolClient | undefined)[] = [];
  const service = new FormsService(repository as FormsRepositoryContract, { async assertActive(_tenant, transaction) { activationChecks.push(transaction); } }, authorization, {} as FormsFieldValueValidator, {} as FormsAudienceResolver);
  assert.deepEqual(await service.exportSubmissions(tenant, actor, '7', 'member', controller.signal), { csv: 'header', submission_count: 0 });
  assert.deepEqual(checks, [undefined, client]);
  assert.deepEqual(activationChecks, [undefined, client]);
  allowed = false;
  await assert.rejects(service.exportSubmissions(tenant, actor, '7', 'member'), FormsForbiddenError);
  allowed = true;
  for (const id of ['0', '../7', '9223372036854775808']) await assert.rejects(service.exportSubmissions(tenant, actor, id, 'member'), InvalidFormInputError);
  await assert.rejects(service.exportSubmissions(tenant, actor, '7', 'x'.repeat(201)), InvalidFormInputError);
  assert.equal(calls, 1);
});
