import type { PublicPostListInput } from './types.ts';
import { InvalidQueryError, readIntegerQuery, readKnownQuery } from '../../http/query.ts';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 120;
const ARCHIVE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function readPublicPostListQuery(request: Request): PublicPostListInput {
  const query = readKnownQuery(request, ['limit', 'offset', 'locale', 'post_id', 'search', 'category', 'tag', 'author']);
  const page = {
    limit: readIntegerQuery(query, 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT),
    offset: readIntegerQuery(query, 'offset', 0, 0, 10_000),
  };
  const locale = query.get('locale') ?? undefined;
  if (locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) {
    throw new InvalidQueryError('locale is invalid.');
  }
  const selectors = ['search', 'category', 'tag', 'author'] as const;
  const selected = selectors.filter((name) => query.has(name));
  const postId = query.get('post_id');
  if (postId !== null) {
    if (!/^[1-9][0-9]{0,18}$/u.test(postId) || BigInt(postId) > 9223372036854775807n || selected.length > 0) throw new InvalidQueryError('post_id is invalid.');
    return { ...page, ...(locale === undefined ? {} : { locale }), post_id: postId };
  }
  if (selected.length > 1) throw new InvalidQueryError('Post archive filters are mutually exclusive.');
  const name = selected[0];
  if (!name) return locale === undefined ? page : { ...page, locale };
  const raw = query.get(name) ?? '';
  const value = name === 'search' ? raw.trim() : raw;
  if (
    value.length < 1
    || [...value].length > MAX_SEARCH_LENGTH
    || /[\0\r\n\t]/u.test(value)
    || (name !== 'search' && !ARCHIVE_SLUG_PATTERN.test(value))
  ) throw new InvalidQueryError(`${name} is invalid.`);
  return { ...page, ...(locale === undefined ? {} : { locale }), [name]: value };
}
