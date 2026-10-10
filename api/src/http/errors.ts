import { AuthenticationRequiredError } from '../core/auth/principal.ts';
import { ContractValidationError } from '@platform/api-client/validation';
import { InvalidRequestError } from './input.ts';
import { InvalidQueryError } from './query.ts';
import { RequestExpiredError } from '../core/platform/request-lifetime.ts';
import { apiError } from './response.ts';

/** Map only shared typed failures. Domain-specific codes stay at their owner. */
export function requestErrorResponse(error: unknown): Response | undefined {
  if (error instanceof AuthenticationRequiredError) return apiError(401, 'authentication_required', 'Sign in to continue.');
  if (error instanceof ContractValidationError && error.kind === 'request'
    || error instanceof InvalidRequestError || error instanceof InvalidQueryError) {
    return apiError(400, 'invalid_request', 'Check the request and try again.');
  }
  if (error instanceof ContractValidationError || error instanceof RequestExpiredError
    || error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name)) {
    return apiError(503, 'api_unavailable', 'The service is temporarily unavailable.');
  }
  return undefined;
}
