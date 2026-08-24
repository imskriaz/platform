import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(scriptDirectory, '..');

function normalizeBuildDirectory(value) {
  const normalized = value.replaceAll('\\', '/').replace(/^\.\//u, '');
  if (!normalized || path.isAbsolute(value) || normalized.split('/').includes('..')) {
    throw new Error('NEXT_DIST_DIR must be a directory inside the web workspace.');
  }
  return normalized;
}

export function createBuildTypeScriptConfig(canonicalConfig, buildDirectory) {
  if (!Array.isArray(canonicalConfig.include) || !canonicalConfig.include.every((value) => typeof value === 'string')) {
    throw new Error('The canonical web TypeScript configuration must declare an include array.');
  }
  const distDir = normalizeBuildDirectory(buildDirectory);
  return {
    extends: './tsconfig.json',
    include: [...new Set([
      ...canonicalConfig.include,
      `${distDir}/types/**/*.ts`,
      `${distDir}/dev/types/**/*.ts`,
    ])],
  };
}

export function runNextBuild(environment = process.env, arguments_ = process.argv.slice(2)) {
  const distDir = normalizeBuildDirectory(environment.NEXT_DIST_DIR || '.next');
  const canonicalConfig = JSON.parse(readFileSync(path.join(webRoot, 'tsconfig.json'), 'utf8'));
  const temporaryName = `.next-production-tsconfig-${process.pid}.json`;
  const temporaryPath = path.join(webRoot, temporaryName);
  const buildConfig = createBuildTypeScriptConfig(canonicalConfig, distDir);
  writeFileSync(temporaryPath, `${JSON.stringify(buildConfig, null, 2)}\n`, 'utf8');

  try {
    const require = createRequire(import.meta.url);
    const nextBinary = require.resolve('next/dist/bin/next');
    const result = spawnSync(process.execPath, [nextBinary, 'build', ...arguments_], {
      cwd: webRoot,
      env: { ...environment, NEXT_TSCONFIG_PATH: temporaryName },
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    return result.status ?? 1;
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runNextBuild();
}
