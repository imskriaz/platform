import type { ListPostsQuery, SiteArchiveBases } from '@platform/api-client';

export type PublicArchiveRoute = Readonly<{
  template: 'category' | 'tag' | 'author' | 'search';
  query: Pick<ListPostsQuery, 'category' | 'tag' | 'author' | 'search'>;
}>;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function publicArchiveRoute(
  path: string,
  bases: SiteArchiveBases,
): PublicArchiveRoute | undefined {
  const segments = path.split('/');
  if (segments.length !== 2) return undefined;
  const [base, rawValue] = segments;
  if (!base || !rawValue) return undefined;

  if (base === bases.search) {
    const search = rawValue.trim();
    return validSearch(search) ? { template: 'search', query: { search } } : undefined;
  }
  if (!SLUG_PATTERN.test(rawValue) || [...rawValue].length > 120) return undefined;
  if (base === bases.category) return { template: 'category', query: { category: rawValue } };
  if (base === bases.tag) return { template: 'tag', query: { tag: rawValue } };
  if (base === bases.author) return { template: 'author', query: { author: rawValue } };
  return undefined;
}

function validSearch(value: string): boolean {
  return value.length > 0 && [...value].length <= 120 && !/[\0\r\n\t]/u.test(value);
}
