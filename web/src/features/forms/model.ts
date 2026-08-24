import type { FieldValueMap } from '@alumnicommons/field';
import { decodeFieldValueKey } from '@alumnicommons/ui/form-occurrences';
import type { FormAnswer, FormStatus } from './types';

export function formSlug(value: string): string {
  return value
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 160);
}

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
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? 'Unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
