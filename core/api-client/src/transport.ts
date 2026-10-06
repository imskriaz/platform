export type ApiClientOptions = {
  baseUrl: string;
  accessToken?: () => string | undefined | Promise<string | undefined>;
  sitePath?: () => string | undefined;
  credentials?: RequestCredentials;
  requestTimeoutMs?: number;
  /** Trusted server dispatch or a test transport; browser defaults to fetch. */
  transport?: typeof fetch;
};

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
export const MAX_API_RESPONSE_BYTES = 8 * 1024 * 1024;

export type ApiDownloadOptions = {
  maximumBytes: number;
  expectedBytes: number;
  mimeType: string;
  signal?: AbortSignal;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export class ApiClient {
  private readonly options: ApiClientOptions;

  constructor(options: ApiClientOptions) {
    this.options = options;
  }

  async request<T>(path: string, options?: RequestInit): Promise<T> {
    return this.execute(path, options, async (response, signal) => {
      if (response.status === 204) return undefined as T;
      const payload = await responseJSON(response, MAX_API_RESPONSE_BYTES, signal);
      if (!response.ok) throw apiError(response, payload);
      return payload as T;
    });
  }

  async download(path: string, options: ApiDownloadOptions): Promise<Blob> {
    if (!Number.isSafeInteger(options.maximumBytes) || options.maximumBytes < 1
      || !Number.isSafeInteger(options.expectedBytes) || options.expectedBytes < 1
      || options.expectedBytes > options.maximumBytes || !/^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/.test(options.mimeType)) {
      throw new ApiError(0, 'invalid_response', 'The file metadata is invalid.');
    }
    return this.execute(path, { signal: options.signal }, async (response, signal) => {
      if (!response.ok) throw apiError(response, await responseJSON(response, MAX_API_RESPONSE_BYTES, signal));
      const mimeType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (mimeType !== options.mimeType.toLowerCase()) {
        void response.body?.cancel().catch(() => {});
        throw new Error('The file type is invalid.');
      }
      const bytes = await responseBytes(response, options.maximumBytes, signal);
      if (bytes.byteLength !== options.expectedBytes) throw new Error('The file size is invalid.');
      return new Blob([bytes], { type: mimeType });
    });
  }

  private async execute<T>(path: string, options: RequestInit | undefined, read: (response: Response, signal: AbortSignal) => Promise<T>): Promise<T> {
    const headers = new Headers(options?.headers);
    const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;
    if (options?.body !== undefined && !isFormData && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const sitePath = this.options.sitePath?.();
    if (sitePath) headers.set('X-Platform-Site-Path', sitePath);
    const accessToken = await this.options.accessToken?.();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

    const requestController = new AbortController();
    let timedOut = false;
    const abortFromCaller = () => requestController.abort(options?.signal?.reason);
    if (options?.signal?.aborted) abortFromCaller();
    else options?.signal?.addEventListener('abort', abortFromCaller, { once: true });
    const timeoutId = setTimeout(() => {
      timedOut = true;
      requestController.abort();
    }, this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);
    let receivedResponse = false;
    try {
      const response = await (this.options.transport ?? fetch)(`${this.options.baseUrl}${path}`, {
        ...options,
        headers,
        credentials: this.options.credentials,
        signal: requestController.signal,
      });
      receivedResponse = true;
      return await read(response, requestController.signal);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (timedOut) throw new ApiError(0, 'request_timeout', 'The request timed out. Try again.');
      if (options?.signal?.aborted) throw new ApiError(0, 'request_cancelled', 'The request was cancelled.');
      if (!receivedResponse) throw new ApiError(0, 'network_unavailable', 'The service is temporarily unavailable. Try again.');
      throw new ApiError(0, 'invalid_response', 'The service returned an invalid response. Try again.');
    } finally {
      clearTimeout(timeoutId);
      options?.signal?.removeEventListener('abort', abortFromCaller);
    }
  }
}

function apiError(response: Response, value: unknown): ApiError {
  let code = 'http_error';
  let message = response.statusText || 'The request failed.';
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const body = value as { error?: { code?: unknown; message?: unknown } };
    if (typeof body.error?.code === 'string') code = body.error.code;
    if (typeof body.error?.message === 'string') message = body.error.message;
  }
  return new ApiError(response.status, code, message);
}

async function responseJSON(response: Response, maximumBytes: number, signal: AbortSignal): Promise<unknown> {
  const content = await responseBytes(response, maximumBytes, signal);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content)) as unknown;
}

async function responseBytes(response: Response, maximumBytes: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted();
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    const declaredSize = Number(declaredLength);
    if (!Number.isSafeInteger(declaredSize) || declaredSize < 0 || declaredSize > maximumBytes) {
      void response.body?.cancel().catch(() => {});
      throw new Error('API response size is invalid.');
    }
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('API response body is unavailable.');
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      if (!next.value) continue;
      total += next.value.byteLength;
      if (total > maximumBytes) {
        void reader.cancel().catch(() => {});
        throw new Error('API response is too large.');
      }
      chunks.push(next.value);
    }
    signal.throwIfAborted();
    if (declaredLength !== null && total !== Number(declaredLength)) throw new Error('API response size is invalid.');
    const content = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      content.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return content;
  } catch {
    throw new Error('API response is invalid.');
  } finally {
    signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}
