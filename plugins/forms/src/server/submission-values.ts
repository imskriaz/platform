import type { FieldValue, FieldValueMap } from '@platform/field';
import { InvalidStoredFormError } from './errors.ts';
import type { FormAnswerInput, NormalizedFormAnswer } from './types.ts';

export function answerInput(answer: NormalizedFormAnswer): FormAnswerInput {
  return {
    field_key: answer.fieldKey,
    occurrence_path: [...answer.occurrencePath],
    value: answer.valueText ?? answer.valueInteger ?? answer.valueDecimal ?? answer.valueBoolean ?? answer.valueTimestamp ?? answer.valueJson,
  };
}

/** Conditions and merge tags consume the same accepted, typed occurrence values. */
export function submissionValues(answers: readonly NormalizedFormAnswer[]): FieldValueMap {
  const values: Record<string, FieldValue | undefined> = Object.create(null);
  for (const answer of [...answers].sort((left, right) => {
    const a = left.occurrencePath.join('/'); const b = right.occurrencePath.join('/');
    return a < b ? -1 : a > b ? 1 : 0;
  })) {
    let value: FieldValue;
    if (answer.valueKind === 'integer' || answer.valueKind === 'decimal') {
      const numeric = answer.valueInteger ?? answer.valueDecimal;
      if (numeric === null || !Number.isFinite(Number(numeric))) throw new InvalidStoredFormError();
      value = answer.valueKind === 'integer' && !Number.isSafeInteger(Number(numeric)) ? numeric : Number(numeric);
    } else if (answer.valueKind === 'json') {
      if (!Array.isArray(answer.valueJson) || answer.valueJson.some((item) => item !== null && !['string', 'number', 'boolean'].includes(typeof item))) throw new InvalidStoredFormError();
      value = answer.valueJson;
    } else value = answer.valueKind === 'boolean' ? answer.valueBoolean : answer.valueKind === 'timestamp' ? answer.valueTimestamp : answer.valueText;
    const existing = values[answer.fieldKey];
    values[answer.fieldKey] = existing === undefined ? value : [existing, value].flat() as FieldValue;
  }
  return values;
}
