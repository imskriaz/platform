import type { NormalizedPageInput } from '../core/pagination.ts';

export class InvalidQueryError extends Error {}
export const MAXIMUM_OFFSET = 10_000;

export function readPageQuery(
  request: Request,
  maximumLimit: number,
  defaultLimit = 100,
): NormalizedPageInput {
  if (!Number.isSafeInteger(maximumLimit) || maximumLimit < 1) {
    throw new Error('Pagination maximum must be a positive integer.');
  }
  const query = readKnownQuery(request, ['limit', 'offset']);
  return {
    limit: readIntegerQuery(query, 'limit', defaultLimit, 1, maximumLimit),
    offset: readIntegerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

export function assertNoQuery(request: Request): void {
  readKnownQuery(request, []);
}

export function readKnownQuery(
  request: Request,
  allowedNames: readonly string[],
): URLSearchParams {
  const query = new URL(request.url).searchParams;
  const allowed = new Set(allowedNames);
  for (const name of new Set(query.keys())) {
    if (!allowed.has(name) || query.getAll(name).length !== 1) {
      throw new InvalidQueryError('The request query is invalid.');
    }
  }
  return query;
}

export function readIntegerQuery(
  query: URLSearchParams,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = query.get(name);
  if (raw === null) return fallback;
  if (!/^(?:0|[1-9][0-9]*)$/u.test(raw)) throw new InvalidQueryError('The request query is invalid.');
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new InvalidQueryError('The request query is invalid.');
  }
  return value;
}
