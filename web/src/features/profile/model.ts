import type { MemberType, MemberTypeDraft } from './types';

export const PROFILE_PAGE_SIZE = 25;

export function emptyMemberType(): MemberTypeDraft {
  return {
    key: '',
    name: '',
    pluralName: '',
    description: '',
    status: 'active',
    isDefault: false,
    selfSelectable: false,
    directoryVisibility: 'visible',
    directoryFilterable: true,
    sortOrder: 0,
    existing: false,
  };
}

export function memberTypeDraft(item: MemberType): MemberTypeDraft {
  return {
    key: item.key,
    name: item.name,
    pluralName: item.pluralName,
    description: item.description,
    status: item.status,
    isDefault: item.isDefault,
    selfSelectable: item.selfSelectable,
    directoryVisibility: item.directoryVisibility,
    directoryFilterable: item.directoryFilterable,
    sortOrder: item.sortOrder,
    existing: true,
    revision: item.inherited ? undefined : item.revision,
  };
}

export function normalizedKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function automaticPlural(value: string): string {
  if (!value) return '';
  const irregular = new Map([
    ['person', 'people'],
    ['alumnus', 'alumni'],
    ['alumna', 'alumnae'],
    ['alumni', 'alumni'],
  ]);
  const replacement = irregular.get(value.toLocaleLowerCase());
  if (replacement) return /^[A-Z]/u.test(value) ? replacement.replace(/^./u, (letter) => letter.toUpperCase()) : replacement;
  if (/[^aeiou]y$/iu.test(value)) return `${value.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh)$/iu.test(value)) return `${value}es`;
  return `${value}s`;
}

export function memberTypeIsValid(draft: MemberTypeDraft): boolean {
  return Boolean(normalizedKey(draft.key) && draft.name.trim() && draft.pluralName.trim());
}
