import type { ApiOperationId } from '@alumnicommons/api-client';

export type ApiMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT';

export type OperationContract = {
  operationId: ApiOperationId;
  method: ApiMethod;
  path: `/${string}`;
};

export const getApiInfoOperation = Object.freeze({
  operationId: 'getApiInfo',
  method: 'GET',
  path: '/info',
} satisfies OperationContract);

export const implementedOperationContracts = Object.freeze([
  getApiInfoOperation,
]);
