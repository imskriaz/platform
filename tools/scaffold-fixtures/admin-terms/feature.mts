import type { operations } from '#platform/core/api-client/src/generated/openapi.ts';
import type { routeAdminOperation as AdminRoute } from '#platform/api/src/http/admin-routes.ts';
import type { AdminTransactionRunner, RoleAuthorization, ActiveLanguageProvider } from '#platform/api/src/core/admin-content/types.ts';
import type { CoreHooks } from '#platform/api/src/core/extensions/core-hooks.ts';
import { platformModule } from './.platform-tool.mjs';

const content = await platformModule('api/src/core/admin-content/index.ts') as typeof import('#platform/api/src/core/admin-content/index.ts');
const contracts = await platformModule('api/src/http/operation-contracts.ts') as typeof import('#platform/api/src/http/operation-contracts.ts');
const routes = await platformModule('api/src/http/admin-routes.ts') as typeof import('#platform/api/src/http/admin-routes.ts');

export type AdminTermsOperationId = keyof Pick<operations, 'listAdminTerms' | 'createAdminTerm' | 'getAdminTerm' | 'updateAdminTerm' | 'deleteAdminTerm'>;
export const adminTermsOperations = Object.freeze([
  contracts.listAdminTermsOperation, contracts.createAdminTermOperation, contracts.getAdminTermOperation,
  contracts.updateAdminTermOperation, contracts.deleteAdminTermOperation,
]);

export function createAdminTermsService(options: {
  runTransaction: AdminTransactionRunner;
  roles: RoleAuthorization;
  languages?: ActiveLanguageProvider;
  hooks?: CoreHooks;
}) {
  return new content.DefaultAdminTermService(new content.PostgresAdminTermRepository(options.runTransaction), options.roles, options.languages, options.hooks);
}

export function handleAdminTerms(
  operation: AdminTermsOperationId,
  request: Parameters<typeof AdminRoute>[1],
  tenant: Parameters<typeof AdminRoute>[2],
  parameters: Parameters<typeof AdminRoute>[3],
  runtime: Parameters<typeof AdminRoute>[4],
  lifetime?: Parameters<typeof AdminRoute>[5],
) {
  if (!adminTermsOperations.some(({ operationId }) => operationId === operation)) throw new TypeError('The operation is outside the selected family.');
  return routes.routeAdminOperation(operation, request, tenant, parameters, runtime, lifetime);
}
