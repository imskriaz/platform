const DEFAULT_BODY_LIMIT = 16 * 1024;

export class InvalidRequestError extends Error {}
export class RequestBodyTooLargeError extends InvalidRequestError {}

/** Bound native multipart parsing before it can materialize files or many parts. */
export async function readStrictMultipart(
  request: Request,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[],
  bodyLimit: number,
): Promise<FormData> {
  if (!Number.isSafeInteger(bodyLimit) || bodyLimit < 1) throw new InvalidRequestError('The request body limit is invalid.');
  const contentType = request.headers.get('content-type') ?? '';
  const boundaries = [...contentType.matchAll(/;\s*boundary=(?:"([0-9A-Za-z'()+_,\-./:=? ]{1,70})"|([0-9A-Za-z'()+_,\-./:=?]{1,70}))\s*(?=;|$)/giu)];
  const boundary = boundaries[0]?.[1] ?? boundaries[0]?.[2];
  if (contentType.split(';', 1)[0]?.trim().toLowerCase() !== 'multipart/form-data' || boundaries.length !== 1 || !boundary || boundary.endsWith(' ') || !request.body || !allowedKeys.length) throw new InvalidRequestError('The upload content type is invalid.');
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/u.test(declared) || !Number.isSafeInteger(Number(declared)))) throw new InvalidRequestError('The request body length is invalid.');
  if (declared !== null && Number(declared) > bodyLimit) throw new RequestBodyTooLargeError('The request body is too large.');
  const marker = Buffer.from(`\r\n--${boundary}`);
  let tail = Buffer.from('\r\n');
  let bytes = 0;
  let delimiters = 0;
  request.signal.throwIfAborted();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined = request.body.getReader();
  let finished = false;
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const finish = (cancelUpstream = false, reason?: unknown) => {
    if (finished) return;
    finished = true;
    request.signal.removeEventListener('abort', abort);
    if (cancelUpstream) void reader?.cancel(reason).catch(() => {});
    reader?.releaseLock();
    reader = undefined;
  };
  const abort = () => {
    if (finished) return;
    controller.error(request.signal.reason);
    finish(true, request.signal.reason);
  };
  const bounded = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
      request.signal.addEventListener('abort', abort, { once: true });
      if (request.signal.aborted) abort();
    },
    async pull(value) {
      if (finished) return;
      try {
        request.signal.throwIfAborted();
        const next = await reader!.read();
        if (finished) return;
        request.signal.throwIfAborted();
        if (next.done) { value.close(); finish(); return; }
        const chunk = next.value;
        if (!(chunk instanceof Uint8Array)) throw new InvalidRequestError('The upload body is invalid.');
        bytes += chunk.byteLength;
        if (bytes > bodyLimit) throw new RequestBodyTooLargeError('The request body is too large.');
        const scan = Buffer.concat([tail, chunk]);
        for (let index = scan.indexOf(marker); index !== -1; index = scan.indexOf(marker, index + 1)) {
          const end = index + marker.length + 2;
          if (end <= tail.length || end > scan.length) continue;
          const suffix = scan.subarray(end - 2, end).toString('ascii');
          if ((suffix === '\r\n' || suffix === '--') && ++delimiters > allowedKeys.length + 1) throw new InvalidRequestError('The upload contains too many parts.');
        }
        tail = Buffer.from(scan.subarray(Math.max(0, scan.length - marker.length - 1)));
        value.enqueue(chunk);
      } catch (error) {
        if (!finished) { value.error(error); finish(true, error); }
      }
    },
    cancel(reason) { finish(true, reason); },
  }, { highWaterMark: 0 });
  if (!finished) void reader!.closed.catch((error: unknown) => {
    if (!finished) { controller.error(error); finish(true, error); }
  });
  try {
    const form = await new Request(request.url, {
      method: 'POST', headers: { 'content-type': contentType }, body: bounded,
      ...({ duplex: 'half' } as RequestInit),
    }).formData();
    request.signal.throwIfAborted();
    if (declared !== null && Number(declared) !== bytes) throw new InvalidRequestError('The request body is incomplete.');
    const keys = new Set<string>();
    for (const [key] of (form as FormData & { entries(): IterableIterator<[string, FormDataEntryValue]> }).entries()) {
      if (!allowedKeys.includes(key) || keys.has(key)) throw new InvalidRequestError('The upload contains an unknown or duplicate field.');
      keys.add(key);
    }
    if (requiredKeys.some((key) => !keys.has(key))) throw new InvalidRequestError('The upload is incomplete.');
    return form;
  } catch (error) {
    request.signal.throwIfAborted();
    if (error instanceof InvalidRequestError) throw error;
    throw new InvalidRequestError('The upload body is invalid.');
  } finally {
    finish(true);
  }
}

export async function readStrictJSONObject(
  request: Request,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[],
  bodyLimit = DEFAULT_BODY_LIMIT,
): Promise<Record<string, unknown>> {
  const record = await readJSONObject(request, bodyLimit);
  const allowed = new Set(allowedKeys);
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new InvalidRequestError('The request body contains an unknown field.');
  }
  if (requiredKeys.some((key) => !Object.hasOwn(record, key))) {
    throw new InvalidRequestError('The request body is incomplete.');
  }
  return record;
}

/** The generated contract owns fields; this reader owns transport and byte limits. */
export async function readJSONObject(request: Request, bodyLimit = DEFAULT_BODY_LIMIT): Promise<Record<string, unknown>> {
  request.signal.throwIfAborted();
  if (!Number.isSafeInteger(bodyLimit) || bodyLimit < 1) throw new InvalidRequestError('The request body limit is invalid.');
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new InvalidRequestError('The request content type is invalid.');
  }
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null && (!/^\d+$/u.test(declaredLength) || !Number.isSafeInteger(Number(declaredLength)))) {
    throw new InvalidRequestError('The request body length is invalid.');
  }
  if (declaredLength !== null && Number(declaredLength) > bodyLimit) throw new RequestBodyTooLargeError('The request body is too large.');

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

  return value as Record<string, unknown>;
}

async function readBoundedBody(request: Request, bodyLimit: number): Promise<string> {
  if (!Number.isSafeInteger(bodyLimit) || bodyLimit < 1) {
    throw new InvalidRequestError('The request body limit is invalid.');
  }
  if (!request.body) return '';
  request.signal.throwIfAborted();
  const reader = request.body.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  request.signal.addEventListener('abort', abort, { once: true });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0;
  let body = '';
  try {
    while (true) {
      request.signal.throwIfAborted();
      const next = await reader.read();
      request.signal.throwIfAborted();
      if (next.done) {
        body += decoder.decode();
        break;
      }
      total += next.value.byteLength;
      if (total > bodyLimit) {
        throw new RequestBodyTooLargeError('The request body is too large.');
      }
      body += decoder.decode(next.value, { stream: true });
    }
    const declared = request.headers.get('content-length');
    if (declared !== null && Number(declared) !== total) throw new InvalidRequestError('The request body is incomplete.');
  } catch (error) {
    void reader.cancel().catch(() => {});
    request.signal.throwIfAborted();
    if (error instanceof InvalidRequestError) throw error;
    throw new InvalidRequestError('The request body is invalid.');
  } finally {
    request.signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
  return body;
}
