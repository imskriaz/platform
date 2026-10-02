import type { Post } from '@platform/api-client';

/** Revisions are opaque. A scoped mutation receipt leads only the exact
 * pre-mutation detail; a changed server detail owns the current state. */
export function confirmedPost<T extends Pick<Post, 'id' | 'revision'>>(detail: T | undefined, receipt: T | undefined, baselineRevision?: string): T | undefined {
  if (!receipt) return detail;
  if (!detail) return receipt;
  // A confirmed translation is a distinct Post from the scoped primary route.
  // Updates to that primary do not supersede the translation's own receipt.
  if (detail.id !== receipt.id) return baselineRevision !== undefined ? receipt : detail;
  if (detail.id === receipt.id && detail.revision === receipt.revision) return detail;
  return baselineRevision !== undefined && detail.revision === baselineRevision ? receipt : detail;
}

/** Language fallback must be the declared primary member of this group,
 * including when the user switches from one translated record to another. */
export function primaryPostFallback<T extends Pick<Post, 'id' | 'locale'>>(source: (T & {
  translations: readonly Pick<Post['translations'][number], 'post_id' | 'locale'>[];
}) | undefined, primaryLocale: string | undefined, candidate: T | undefined): T | undefined {
  if (!source || !primaryLocale) return undefined;
  if (source.locale === primaryLocale) return source;
  const identity = source.translations.find((entry) => entry.locale === primaryLocale)?.post_id;
  return identity && candidate?.id === identity && candidate.locale === primaryLocale ? candidate : undefined;
}

/** Explicit authoring starts empty. The existing Post translation group owns
 * language identity; the primary record and its blocks remain read-only. */
export function newPostTranslation(source: Pick<Post, 'id'>, locale: string) {
  return { locale, translation_post_id: source.id, title: '', slug: '', excerpt: '', body_markdown: '',
    status: 'draft' as const, published_at: null, category_term_ids: [] as string[], tag_term_ids: [] as string[], distribution_site_ids: [] as string[] };
}
