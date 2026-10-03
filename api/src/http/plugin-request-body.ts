/** One bounded JSON-body authority for Plugin application and resource writes. */
import { pluginOperationCommandPolicy } from '@platform/api-client/plugin-operation-command';
export const PLUGIN_REQUEST_MAX_BYTES = pluginOperationCommandPolicy.maximumRequestBodyBytes;
export async function readPluginBody(request: Request, keys: readonly string[], optionalKeys: readonly string[] = []): Promise<Record<string, unknown>> {
  if (!(request.headers.get('content-type') ?? '').split(';')[0]?.trim().match(/^application\/json$/iu)) throw new TypeError('JSON is required.');
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^[0-9]+$/u.test(declared) || Number(declared) > PLUGIN_REQUEST_MAX_BYTES)) throw new TypeError('The Plugin request is too large.');
  if (!request.body) throw new TypeError('A Plugin request body is required.');
  request.signal.throwIfAborted();
  const reader = request.body.getReader();
  const abort = () => { void reader.cancel().catch(() => undefined); };
  request.signal.addEventListener('abort', abort, { once: true });
  let buffer = Buffer.alloc(0);
  let size = 0;
  try {
    while (true) {
      request.signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > PLUGIN_REQUEST_MAX_BYTES) throw new TypeError('The Plugin request is too large.');
      if (size + value.byteLength > buffer.byteLength) {
        const capacity = Math.min(PLUGIN_REQUEST_MAX_BYTES, Math.max(1024, buffer.byteLength * 2, size + value.byteLength));
        const grown = Buffer.allocUnsafe(capacity); buffer.copy(grown, 0, 0, size); buffer = grown;
      }
      buffer.set(value, size); size += value.byteLength;
    }
  } catch (error) { void reader.cancel().catch(() => undefined); throw error; }
  finally { request.signal.removeEventListener('abort', abort); reader.releaseLock(); }
  request.signal.throwIfAborted();
  const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)));
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => !keys.includes(key) && !optionalKeys.includes(key))
    || keys.some((key) => !Object.hasOwn(body, key))) throw new TypeError('The Plugin request is invalid.');
  return body as Record<string, unknown>;
}
