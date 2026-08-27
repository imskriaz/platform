import type { PublicPostListInput } from './types.ts';
import { InvalidQueryError, readIntegerQuery, readKnownQuery } from '../../http/query.ts';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 50;

export function readPublicPostListQuery(request: Request): PublicPostListInput {
  const query = readKnownQuery(request, ['limit', 'offset', 'locale']);
  const page = {
    limit: readIntegerQuery(query, 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT),
    offset: readIntegerQuery(query, 'offset', 0, 0, 10_000),
  };
  const locale = query.get('locale') ?? undefined;
  if (locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) {
    throw new InvalidQueryError('locale is invalid.');
  }
  return locale === undefined ? page : { ...page, locale };
}
