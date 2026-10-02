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
      webBundler: 'vite',
      webDevelopmentMemoryMB: 768,
      webRuntimeMemoryMB: 1024,
      webBuildMemoryMB: 2048,
    };
  }

  return {
    name,
    webBundler: 'vite',
    webDevelopmentMemoryMB: 1536,
    webRuntimeMemoryMB: 768,
    webBuildMemoryMB: 4096,
  };
}
