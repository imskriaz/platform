import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createNextConfig } from '../next.config.mjs';
import { createBuildTypeScriptConfig } from './build-next.mjs';

test('source type checking excludes volatile development output', () => {
  const packageConfig = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const checkConfig = JSON.parse(readFileSync(new URL('../tsconfig.check.json', import.meta.url), 'utf8'));

  assert.equal(packageConfig.scripts['check-types'], 'tsc --noEmit -p tsconfig.check.json');
  assert.deepEqual(checkConfig.include, ['src/**/*.mts', 'src/**/*.ts', 'src/**/*.tsx']);
  assert.equal(checkConfig.include.some((entry) => entry.includes('.next')), false);
  assert.equal(checkConfig.compilerOptions.incremental, true);
});

test('production builds isolate generated type paths from canonical tsconfig', () => {
  const canonicalConfig = { include: ['next-env.d.ts', 'src/**/*.ts', '.next/types/**/*.ts'] };
  const buildConfig = createBuildTypeScriptConfig(canonicalConfig, '.next-production-aaaaaaaaaaaaaaaa');
  const configuration = createNextConfig({ NEXT_TSCONFIG_PATH: '.next-production-tsconfig-test.json' });

  assert.equal(configuration.typescript.tsconfigPath, '.next-production-tsconfig-test.json');
  assert.equal(configuration.typescript.ignoreBuildErrors, true);
  assert.deepEqual(buildConfig, {
    extends: './tsconfig.json',
    include: [
      'next-env.d.ts',
      'src/**/*.ts',
      '.next/types/**/*.ts',
      '.next-production-aaaaaaaaaaaaaaaa/types/**/*.ts',
      '.next-production-aaaaaaaaaaaaaaaa/dev/types/**/*.ts',
    ],
  });
  assert.equal(createNextConfig({}).typescript.tsconfigPath, 'tsconfig.json');
  assert.throws(
    () => createBuildTypeScriptConfig(canonicalConfig, '../outside'),
    /inside the web workspace/u,
  );
});

test('production delivery keeps hashed assets cacheable and optimizes icon imports', async () => {
  const configuration = createNextConfig({});

  assert.equal(configuration.compress, true);
  assert.equal(configuration.poweredByHeader, false);
  assert.deepEqual(configuration.experimental.optimizePackageImports, ['lucide-react']);
  assert.deepEqual(await configuration.headers(), [
    {
      source: '/:sitePath*/login',
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
    },
  ]);
});
