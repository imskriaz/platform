import { adminTermFieldLimits } from '@platform/api-client/validation';

export type AdminContentType = string;
export type AdminContentStatus = 'draft' | 'published' | 'archived';

export function contentCollectionPath(contentType: AdminContentType) {
  return `/admin/${contentType === 'page' ? 'pages' : 'posts'}`;
}

export function contentSlug(value: string, maximum = 180) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maximum)
    .replace(/-$/u, '');
}

export function termSlug(value: string) {
  const slug = contentSlug(value, adminTermFieldLimits.slug);
  if (slug || !value.trim()) return slug;
  return contentSlug(`term-${[...value.trim()].map((character) => character.codePointAt(0)!.toString(16)).join('-')}`, adminTermFieldLimits.slug);
}

export function contentCapability(contentType: AdminContentType) {
  return contentType === 'page' ? 'core.pages' : 'core.posts';
}
