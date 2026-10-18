const pluginCodes = [
  'worker.shutting_down', 'worker.overloaded', 'worker.restart_backoff', 'worker.start_timeout',
  'worker.start_failed', 'worker.unavailable', 'worker.exited', 'worker.send_failed',
  'worker.heartbeat_timeout', 'worker.stop_timeout', 'worker.entry_invalid', 'worker.input_invalid',
  'worker.protocol_invalid', 'worker.registration_changed', 'invocation.cancelled', 'invocation.timeout',
  'invocation.failed', 'invocation.invalid', 'credential.failed', 'host.unavailable',
  'transaction.query_invalid', 'transaction.result_too_large', 'transaction.rolled_back',
] as const;
const postgresCodes = ['08000', '08001', '08003', '08004', '08006', '08007', '08P01', '28P01', '28000',
  '3D000', '3F000', '42501', '42P01', '42703', '23503', '23505', '23514', '40001', '40P01',
  '53100', '53200', '53300', '53400', '55000', '55P03', '57014', '57P01', '57P02', '57P03', '58030'] as const;
const lifecycleCodes = ['cancelled', 'timeout', 'callback_failed', 'migration_ledger_conflict', 'downgrade_not_supported', 'uninstall_required'] as const;

export type WorkerStartupFailureCode = typeof pluginCodes[number] | `postgres.${typeof postgresCodes[number]}` | `lifecycle.${typeof lifecycleCodes[number]}` | 'startup.failed';
const allowedCodes: ReadonlySet<unknown> = new Set<WorkerStartupFailureCode>([
  ...pluginCodes, ...postgresCodes.map((code) => `postgres.${code}` as const),
  ...lifecycleCodes.map((code) => `lifecycle.${code}` as const), 'startup.failed',
]);

export function isWorkerStartupFailureCode(value: unknown): value is WorkerStartupFailureCode {
  return allowedCodes.has(value);
}

function ownValue(value: object, key: string): unknown {
  try { return Object.getOwnPropertyDescriptor(value, key)?.value; }
  catch { return undefined; }
}

/** Inspect bounded data-only causes; messages, accessors and arbitrary codes never reach output. */
export function workerStartupFailureCode(error: unknown): WorkerStartupFailureCode {
  const seen = new Set<object>();
  let result: WorkerStartupFailureCode = 'startup.failed';
  for (let depth = 0; depth < 8 && error !== null && typeof error === 'object' && !seen.has(error); depth++) {
    seen.add(error);
    const diagnostic = ownValue(error, 'diagnosticCode');
    if (typeof diagnostic === 'string' && (pluginCodes as readonly string[]).includes(diagnostic)) result = diagnostic as WorkerStartupFailureCode;
    const code = ownValue(error, 'code');
    if (typeof code === 'string') {
      if ((postgresCodes as readonly string[]).includes(code)) result = `postgres.${code}` as WorkerStartupFailureCode;
      else if ((lifecycleCodes as readonly string[]).includes(code)) result = `lifecycle.${code}` as WorkerStartupFailureCode;
    }
    error = ownValue(error, 'cause');
  }
  return result;
}
