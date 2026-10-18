import type { CreateAdminTermInput, UpdateAdminTermInput } from '@platform/api-client';
import { readOperationQuery, validateOperationRequest, validateOperationResponse,
  adminTermFieldLimits, isContractOperation, type ContractOperationId } from '@platform/api-client/validation';
import type { AdminRequestContext } from '../core/admin-control/types.ts';
import type { AdminTermService, AdminTermListInput } from '../core/admin-content/types.ts';
import { readJSONObject, InvalidRequestError } from './input.ts';
import { jsonResponse } from './response.ts';

// A code point can occupy two JSON-escaped UTF-16 units; allow bounded envelope overhead.
const termBodyLimit = 12 * (adminTermFieldLimits.name + adminTermFieldLimits.slug + adminTermFieldLimits.description) + 1024;

export function isAdminTermOperation(operationId: string): operationId is ContractOperationId {
  return ['listAdminTerms', 'getAdminTerm', 'createAdminTerm', 'updateAdminTerm', 'deleteAdminTerm'].includes(operationId)
    && isContractOperation(operationId);
}

/** HTTP structure is generated; owner services retain normalization and policy. */
export async function routeAdminTermOperation(operationId: ContractOperationId, request: Request,
  context: AdminRequestContext, pathParameters: Readonly<Record<string, string>>, service: AdminTermService): Promise<Response> {
  context.transactionContext?.assertActive?.();
  request.signal.throwIfAborted();
  const acceptsBody = operationId === 'createAdminTerm' || operationId === 'updateAdminTerm';
  if (!acceptsBody && request.body) {
    void request.body.cancel().catch(() => {});
    throw new InvalidRequestError('This operation does not accept a request body.');
  }
  const query = readOperationQuery(operationId, new URL(request.url).searchParams);
  const body = acceptsBody ? await readJSONObject(request, termBodyLimit) : undefined;
  validateOperationRequest(operationId, { path: { ...pathParameters }, query, ...(body === undefined ? {} : { body }) }, request.signal);
  let value: unknown;
  let status = 200;
  const { tenant, actor, transactionContext } = context;
  switch (operationId) {
    case 'listAdminTerms': value = await service.list(tenant, actor, query as AdminTermListInput, transactionContext); break;
    case 'getAdminTerm': value = await service.get(tenant, actor, pathParameters.termId!, transactionContext); break;
    case 'createAdminTerm': value = await service.create(tenant, actor, body as CreateAdminTermInput, transactionContext); status = 201; break;
    case 'updateAdminTerm': value = await service.update(tenant, actor, pathParameters.termId!, body as UpdateAdminTermInput, transactionContext); break;
    case 'deleteAdminTerm': await service.delete(tenant, actor, pathParameters.termId!, query.revision as string, transactionContext); status = 204; break;
  }
  context.transactionContext?.assertActive?.();
  validateOperationResponse(operationId, status, value, request.signal);
  return status === 204 ? new Response(null, { status }) : jsonResponse(value, status);
}
