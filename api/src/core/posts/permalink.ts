import type { ActiveLanguage, PostTypeDefinition } from '@alumnicommons/api-client';
import type { PublishedPostRecord } from './types.ts';

const DEFAULT_CATEGORY_SLUG = 'uncategorized';

export class InvalidPublishedPostError extends Error {}

export function publishedPostPermalink(
  post: PublishedPostRecord,
  definition: PostTypeDefinition,
  permalinkStructure: string,
  activeLanguages: readonly ActiveLanguage[],
): string {
  const localePrefix = languagePrefix(post, activeLanguages);
  if (definition.rewrite_base) {
    return `${localePrefix}/${definition.rewrite_base}/${post.slug}/`;
  }
  if (!permalinkStructure) return `${localePrefix}/?p=${post.id}`;

  const published = post.publishedAt;
  const replacements: Readonly<Record<string, string>> = {
    '%year%': String(published.getUTCFullYear()).padStart(4, '0'),
    '%monthnum%': String(published.getUTCMonth() + 1).padStart(2, '0'),
    '%day%': String(published.getUTCDate()).padStart(2, '0'),
    '%hour%': String(published.getUTCHours()).padStart(2, '0'),
    '%minute%': String(published.getUTCMinutes()).padStart(2, '0'),
    '%second%': String(published.getUTCSeconds()).padStart(2, '0'),
    '%post_id%': post.id,
    '%postname%': post.slug,
    '%category%': post.primaryCategorySlug || DEFAULT_CATEGORY_SLUG,
    '%author%': post.authorSlug || post.authorUserId,
  };
  let path = permalinkStructure;
  for (const [token, value] of Object.entries(replacements)) {
    path = path.replaceAll(token, value);
  }
  return `${localePrefix}/${path.replace(/^\/+|\/+$/gu, '')}/`;
}

function languagePrefix(
  post: PublishedPostRecord,
  activeLanguages: readonly ActiveLanguage[],
): string {
  if (post.locale === post.primaryLocale) return '';
  const language = activeLanguages.find((candidate) => candidate.locale === post.locale);
  if (!language) {
    throw new InvalidPublishedPostError(
      `Published post ${post.id} uses an inactive locale.`,
    );
  }
  return `/${language.path_segment}`;
}
