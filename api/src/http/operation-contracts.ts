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

export const requestOtpOperation = Object.freeze({
  operationId: 'requestOtp',
  method: 'POST',
  path: '/auth/otp/request',
} satisfies OperationContract);

export const startBrowserAuthOperation = Object.freeze({
  operationId: 'startBrowserAuth',
  method: 'POST',
  path: '/auth/browser/start',
} satisfies OperationContract);

export const authorizeBrowserAuthOperation = Object.freeze({
  operationId: 'authorizeBrowserAuth',
  method: 'POST',
  path: '/auth/browser/authorize',
} satisfies OperationContract);

export const exchangeBrowserAuthOperation = Object.freeze({
  operationId: 'exchangeBrowserAuth',
  method: 'POST',
  path: '/auth/browser/exchange',
} satisfies OperationContract);

export const verifyOtpOperation = Object.freeze({
  operationId: 'verifyOtp',
  method: 'POST',
  path: '/auth/otp/verify',
} satisfies OperationContract);

export const getAuthSessionOperation = Object.freeze({
  operationId: 'getAuthSession',
  method: 'GET',
  path: '/auth/session',
} satisfies OperationContract);

export const logoutOperation = Object.freeze({
  operationId: 'logout',
  method: 'POST',
  path: '/auth/logout',
} satisfies OperationContract);

export const implementedOperationContracts = Object.freeze([
  getApiInfoOperation,
  requestOtpOperation,
  startBrowserAuthOperation,
  authorizeBrowserAuthOperation,
  exchangeBrowserAuthOperation,
  verifyOtpOperation,
  getAuthSessionOperation,
  logoutOperation,
]);
