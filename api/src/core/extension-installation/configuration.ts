export const INSTALLATION_PLAN_BYTE_BUDGET = Object.freeze({
  default: 100 * 1024 * 1024,
  minimum: 1024 * 1024,
  maximum: 1024 * 1024 * 1024,
});
export const INSTALLATION_PLAN_EXPANDED_BYTE_BUDGET = Object.freeze({
  default: 200 * 1024 * 1024,
  minimum: 1024 * 1024,
  maximum: 2 * 1024 * 1024 * 1024,
});

export const INSTALLATION_OPERATION_BOUNDS = Object.freeze({
  timeoutMs: Object.freeze({ default: 180_000, minimum: 50, maximum: 600_000 }),
  settlementGraceMs: Object.freeze({ default: 1_000, minimum: 50, maximum: 5_000 }),
  maxConcurrent: Object.freeze({ default: 2, minimum: 1, maximum: 8 }),
});

export type InstallationResourceConfiguration = Readonly<{ maxPlanBytes: number; maxPlanExpandedBytes: number; timeoutMs: number; settlementGraceMs: number; maxConcurrent: number }>;

function bounded(environment: Readonly<NodeJS.ProcessEnv>, name: string, bounds: Readonly<{ default: number; minimum: number; maximum: number }>): number {
  const raw = environment[name];
  if (raw === undefined) return bounds.default;
  if (!/^[1-9]\d{0,9}$/u.test(raw)) throw new Error(`${name} must be an integer.`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < bounds.minimum || value > bounds.maximum) throw new Error(`${name} is out of range.`);
  return value;
}

export function installationResourceConfiguration(environment: Readonly<NodeJS.ProcessEnv>): InstallationResourceConfiguration {
  return Object.freeze({
    maxPlanBytes: bounded(environment, 'EXTENSION_INSTALL_MAX_PLAN_BYTES', INSTALLATION_PLAN_BYTE_BUDGET),
    maxPlanExpandedBytes: bounded(environment, 'EXTENSION_INSTALL_MAX_EXPANDED_BYTES', INSTALLATION_PLAN_EXPANDED_BYTE_BUDGET),
    timeoutMs: bounded(environment, 'EXTENSION_INSTALL_TIMEOUT_MS', INSTALLATION_OPERATION_BOUNDS.timeoutMs),
    settlementGraceMs: bounded(environment, 'EXTENSION_INSTALL_SETTLEMENT_GRACE_MS', INSTALLATION_OPERATION_BOUNDS.settlementGraceMs),
    maxConcurrent: bounded(environment, 'EXTENSION_INSTALL_CONCURRENCY', INSTALLATION_OPERATION_BOUNDS.maxConcurrent),
  });
}
