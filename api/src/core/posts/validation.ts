import type { PublicPostListInput } from './types.ts';
import { readPageQuery } from '../../http/query.ts';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 50;

export function readPublicPostListQuery(request: Request): PublicPostListInput {
  return readPageQuery(request, MAX_LIMIT, DEFAULT_LIMIT);
}
