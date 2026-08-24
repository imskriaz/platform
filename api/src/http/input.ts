const DEFAULT_BODY_LIMIT = 16 * 1024;

export class InvalidRequestError extends Error {}

export async function readStrictJSONObject(
  request: Request,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[],
  bodyLimit = DEFAULT_BODY_LIMIT,
): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new InvalidRequestError('The request content type is invalid.');
  }
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && (!/^\d+$/u.test(declaredLength) || Number(declaredLength) > bodyLimit)) {
    throw new InvalidRequestError('The request body is too large.');
  }

  const body = await readBoundedBody(request, bodyLimit);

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

async function readBoundedBody(request: Request, bodyLimit: number): Promise<string> {
  if (!Number.isSafeInteger(bodyLimit) || bodyLimit < 1) {
    throw new InvalidRequestError('The request body limit is invalid.');
  }
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0;
  let body = '';
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) {
        body += decoder.decode();
        break;
      }
      total += next.value.byteLength;
      if (total > bodyLimit) {
        await reader.cancel();
        throw new InvalidRequestError('The request body is too large.');
      }
      body += decoder.decode(next.value, { stream: true });
    }
  } catch (error) {
    if (error instanceof InvalidRequestError) throw error;
    throw new InvalidRequestError('The request body is invalid.');
  } finally {
    reader.releaseLock();
  }
  return body;
}
