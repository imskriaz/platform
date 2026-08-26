import type { FieldValueMap } from '@alumnicommons/field';
import { decodeFieldValueKey } from '@alumnicommons/ui/form-occurrences';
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

export function formatSubmissionTime(value: string): string {
  return formatMediumDateTime(value);
}
