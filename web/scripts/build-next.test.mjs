import assert from 'node:assert/strict';
import test from 'node:test';

import { createNextConfig } from '../next.config.mjs';
import { createBuildTypeScriptConfig } from './build-next.mjs';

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
