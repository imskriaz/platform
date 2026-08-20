const DEFAULT_BODY_LIMIT = 16 * 1024;

export class InvalidRequestError extends Error {}

export async function readStrictJSONObject(
  request: Request,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[],
  bodyLimit = DEFAULT_BODY_LIMIT,
): Promise<Record<string, unknown>> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && (!/^\d+$/u.test(declaredLength) || Number(declaredLength) > bodyLimit)) {
    throw new InvalidRequestError('The request body is too large.');
  }

  const body = await request.text();
  if (Buffer.byteLength(body, 'utf8') > bodyLimit) {
    throw new InvalidRequestError('The request body is too large.');
  }

  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    throw new InvalidRequestError('The request body is invalid.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidRequestError('The request body must be an object.');
  }

  const record = value as Record<string, unknown>;
  const allowed = new Set(allowedKeys);
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new InvalidRequestError('The request body contains an unknown field.');
  }
  if (requiredKeys.some((key) => !Object.hasOwn(record, key))) {
    throw new InvalidRequestError('The request body is incomplete.');
  }
  return record;
}
