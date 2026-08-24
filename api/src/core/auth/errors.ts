const authenticationErrorCodes = [
  'invalid_credentials',
  'too_many_attempts',
  'otp_request_throttled',
  'otp_request_limited',
  'otp_delivery_unavailable',
  'authentication_busy',
  'invalid_browser_flow',
  'browser_authentication_required',
  'browser_access_denied',
  'browser_flow_throttled',
] as const;

export type AuthenticationErrorCode = typeof authenticationErrorCodes[number];

class AuthenticationError extends Error {
  readonly authenticationErrorCode: AuthenticationErrorCode;

  constructor(authenticationErrorCode: AuthenticationErrorCode, message = '') {
    super(message);
    this.name = new.target.name;
    this.authenticationErrorCode = authenticationErrorCode;
  }
}

export class InvalidCredentialsError extends AuthenticationError {
  constructor(message = '') { super('invalid_credentials', message); }
}

export class TooManyAttemptsError extends AuthenticationError {
  constructor(message = '') { super('too_many_attempts', message); }
}

export class OtpRequestThrottledError extends AuthenticationError {
  constructor(message = '') { super('otp_request_throttled', message); }
}

export class OtpRequestLimitedError extends AuthenticationError {
  constructor(message = '') { super('otp_request_limited', message); }
}

export class OtpDeliveryUnavailableError extends AuthenticationError {
  constructor(message = '') { super('otp_delivery_unavailable', message); }
}

export class AuthenticationBusyError extends AuthenticationError {
  constructor(message = '') { super('authentication_busy', message); }
}

export class InvalidBrowserFlowError extends AuthenticationError {
  constructor(message = '') { super('invalid_browser_flow', message); }
}

export class BrowserAuthenticationRequiredError extends AuthenticationError {
  constructor(message = '') { super('browser_authentication_required', message); }
}

export class BrowserAccessDeniedError extends AuthenticationError {
  constructor(message = '') { super('browser_access_denied', message); }
}

export class BrowserFlowThrottledError extends AuthenticationError {
  constructor(message = '') { super('browser_flow_throttled', message); }
}

export function getAuthenticationErrorCode(error: unknown): AuthenticationErrorCode | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { authenticationErrorCode?: unknown }).authenticationErrorCode;
  return authenticationErrorCodes.find((candidate) => candidate === code);
}
