import { schema_PostFieldValues } from './generated/post-fields-validators.ts';
import { ContractValidationError } from './contract-validation.ts';
import type { components } from './generated/openapi.ts';

/** Loaded with Post Fields; the canonical envelope is admitted before draft reconciliation. */
export function validatePostFieldValuesResponse(value: unknown): asserts value is components['schemas']['PostFieldValues'] {
  if (!schema_PostFieldValues(value)) throw new ContractValidationError('response', 'post_field_values_receipt');
}
