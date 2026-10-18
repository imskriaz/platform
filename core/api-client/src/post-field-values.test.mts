import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePostFieldValuesResponse } from './post-field-values.ts';
import { ContractValidationError } from './contract-validation.ts';

test('Post Field receipts reject partial, excessive and unknown content before cache admission', () => {
  const value = { schema: { context_key: 'post', schema_key: 'page', revision: 's'.repeat(43), groups: [] }, revision: 'a'.repeat(43), answers: [] };
  validatePostFieldValuesResponse(value);
  for (const invalid of [null, { revision: value.revision }, { ...value, revision: 'bad' }, { ...value, extra: true },
    { ...value, schema: { ...value.schema, groups: null } }, { ...value, answers: Array(501).fill({ field_key: 'score', occurrence_path: [], value: 1 }) }]) {
    assert.throws(() => validatePostFieldValuesResponse(invalid), ContractValidationError);
  }
});
