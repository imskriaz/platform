export type AdminContentType = 'post' | 'page';
export type AdminContentStatus = 'draft' | 'published' | 'archived';

export function contentCollectionPath(contentType: AdminContentType) {
  return `/admin/${contentType === 'page' ? 'pages' : 'posts'}`;
}

export function contentSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 180);
}

export function contentCapability(contentType: AdminContentType) {
  return contentType === 'page' ? 'core.pages' : 'core.posts';
}
