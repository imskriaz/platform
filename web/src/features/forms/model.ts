import { compareNumericValues, fieldConditionValueKinds, flattenFields, processFieldSubmission, resolveEffectiveFieldState, type FieldSchemaDefinition, type FieldValueMap, type FieldValue } from '@platform/field';
import { decodeFieldValueKey, encodeFieldValueKey, valuesForOccurrence } from '@platform/ui/form-occurrences';
import { formatMediumDateTime } from '../../lib/dateFormat.ts';
import type { FormAnswer, FormStatus } from './types';

export function formStatusLabel(status: FormStatus): string {
  return { draft: 'Draft', published: 'Published', archived: 'Archived' }[status];
}

export function formAnswers(values: FieldValueMap): FormAnswer[] {
  return Object.entries(values)
    .filter((entry): entry is [string, NonNullable<typeof entry[1]>] => entry[1] !== undefined)
    .map(([valueKey, value]) => {
      const identity = decodeFieldValueKey(valueKey);
      return {
        field_key: identity.fieldKey,
        occurrence_path: identity.occurrencePath,
        value,
      };
    });
}

/** Shared with the respondent preview; Core owns normalization and validation. */
export function prepareFormResponse(schema: FieldSchemaDefinition, values: FieldValueMap, partial = false): { answers: FormAnswer[]; values: FieldValueMap } {
  const fields = new Map(flattenFields(schema.groups).map((field) => [field.key, field]));
  const kinds = fieldConditionValueKinds([...fields.values()]);
  const candidates = formAnswers(values).filter((answer) => {
    const field = fields.get(answer.field_key);
    if (!field) return true;
    const state = resolveEffectiveFieldState(field, valuesForOccurrence(values, answer.occurrence_path), undefined, kinds);
    return state.visible && state.access === 'editable' && !state.field.input.read_only;
  });
  const normalized = processFieldSubmission(schema, candidates, { partial, capabilities: { files: true } });
  const normalizedValues: Record<string, FieldValue | undefined> = Object.create(null);
  for (const answer of normalized) {
    const numeric = answer.value_kind === 'integer' || answer.value_kind === 'decimal';
    const number = numeric ? Number(answer.value) : NaN;
    const value = numeric && (answer.value_kind !== 'integer' || Number.isSafeInteger(number)) && compareNumericValues(answer.value, number) === 0 ? number : answer.value;
    normalizedValues[encodeFieldValueKey(answer.field_key, answer.occurrence_path)] = value;
  }
  return { answers: normalized.map(({ field_key, occurrence_path, value }) => ({ field_key, occurrence_path, value })), values: normalizedValues };
}

export function formConditionValues(values: FieldValueMap): FieldValueMap {
  const aggregated: Record<string, FieldValue | undefined> = Object.create(null);
  for (const [key, value] of Object.entries(values).sort(([left], [right]) => left.localeCompare(right))) {
    const { fieldKey } = decodeFieldValueKey(key);
    const existing = aggregated[fieldKey];
    aggregated[fieldKey] = existing === undefined ? value : [existing, value].flat() as FieldValue;
  }
  return aggregated;
}

export function formatSubmissionTime(value: string): string {
  return formatMediumDateTime(value);
}
