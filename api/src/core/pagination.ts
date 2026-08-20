export type PageInput = {
  limit?: number;
  offset?: number;
};

export type NormalizedPageInput = {
  limit: number;
  offset: number;
};

export function normalizePageInput(
  input: PageInput,
  maximum: number,
  defaultLimit = 100,
): NormalizedPageInput {
  if (!Number.isSafeInteger(maximum) || maximum < 1) {
    throw new Error('Pagination maximum must be a positive integer.');
  }
  if (!Number.isSafeInteger(defaultLimit) || defaultLimit < 1 || defaultLimit > maximum) {
    throw new Error('Pagination default must be within the configured maximum.');
  }
  const requestedLimit = input.limit;
  const requestedOffset = input.offset;
  return {
    limit: Number.isSafeInteger(requestedLimit) && (requestedLimit ?? 0) > 0
      ? Math.min(requestedLimit ?? defaultLimit, maximum)
      : defaultLimit,
    offset: Number.isSafeInteger(requestedOffset) && (requestedOffset ?? -1) >= 0
      ? requestedOffset ?? 0
      : 0,
  };
}
