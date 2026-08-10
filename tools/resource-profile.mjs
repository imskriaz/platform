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
      goBuildMaxProcs: Math.max(1, Math.min(2, logicalCPUs)),
      apiMaxProcs: Math.max(1, Math.min(2, logicalCPUs)),
      apiMemoryMB: 128,
      webBundler: 'turbopack',
      webDevelopmentMemoryMB: 768,
      webRuntimeMemoryMB: 384,
    };
  }

  return {
    name,
    goBuildParallelism: Math.max(2, Math.min(4, logicalCPUs - 1)),
    goBuildMaxProcs: Math.max(2, Math.min(4, logicalCPUs - 1)),
    apiMaxProcs: Math.max(2, Math.min(4, logicalCPUs - 1)),
    apiMemoryMB: 256,
    webBundler: 'turbopack',
    webDevelopmentMemoryMB: 1536,
    webRuntimeMemoryMB: 768,
  };
}
