export const RUNTIME_FAILURE_CODES = Object.freeze(['notification_handler_unresponsive', 'task_handler_unresponsive', 'plugin_worker_unresponsive', 'plugin_operation_unresponsive', 'outbound_request_unresponsive', 'extension_installation_unresponsive', 'extension_storage_ownership_lost'] as const);
export type RuntimeFailureCode = typeof RUNTIME_FAILURE_CODES[number];
type FailureState = typeof globalThis & {
  platformRuntimeFailure?: { code?: RuntimeFailureCode; handler?: (code: RuntimeFailureCode) => void };
};

function state() {
  const runtime = globalThis as FailureState;
  return runtime.platformRuntimeFailure ??= {};
}

/** Irrecoverable in-process work requires process replacement, never a retry
 * while the original handler may still mutate an external provider. */
export function reportRuntimeFailure(code: RuntimeFailureCode): void {
  const current = state();
  if (current.code) return;
  current.code = code;
  current.handler?.(code);
}

export function runtimeFailed(): boolean { return state().code !== undefined; }

export function registerRuntimeFailureHandler(handler: (code: RuntimeFailureCode) => void): () => void {
  const current = state();
  if (current.handler) throw new Error('A runtime failure supervisor is already registered.');
  current.handler = handler;
  if (current.code) handler(current.code);
  return () => { if (current.handler === handler) delete current.handler; };
}
