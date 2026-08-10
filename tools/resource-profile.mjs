import os from 'node:os';

const gibibyte = 1024 ** 3;

export function resolveResourceProfile(requested = 'auto', system = {}) {
  const totalMemoryBytes = system.totalMemoryBytes ?? os.totalmem();
  const logicalCPUs = system.logicalCPUs ?? os.availableParallelism();
  if (!['auto', 'constrained', 'balanced'].includes(requested)) {
    throw new Error('PLATFORM_RESOURCE_PROFILE must be auto, constrained, or balanced');
  }

  const name = requested === 'auto'
    ? (totalMemoryBytes <= 10 * gibibyte || logicalCPUs <= 4 ? 'constrained' : 'balanced')
    : requested;

  if (name === 'constrained') {
    return {
      name,
      goBuildParallelism: 1,
      goMaxProcs: Math.max(1, Math.min(2, logicalCPUs)),
      minimumBuildMemoryBytes: 1280 * 1024 ** 2,
      webBundler: 'turbopack',
      webMemoryMB: 1024,
    };
  }

  return {
    name,
    goBuildParallelism: Math.max(2, Math.min(4, logicalCPUs - 1)),
    goMaxProcs: Math.max(2, Math.min(4, logicalCPUs - 1)),
    minimumBuildMemoryBytes: 2 * gibibyte,
    webBundler: 'turbopack',
    webMemoryMB: 1536,
  };
}
