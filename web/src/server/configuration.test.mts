import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnosticConfiguration } from '@platform/api/diagnostics';
import { requestLifetimeConfiguration } from '@platform/api/request-configuration';
import { webConfiguration } from './configuration.ts';

test('web host consumes canonical request deadlines and diagnostic bounds', () => {
  const environment = { WEB_REQUEST_TIMEOUT_MS: '4000', LOG_LEVEL: 'warn', LOG_MAX_EVENTS_PER_SECOND: '32', LOG_MAX_BUFFERED_BYTES: '2048' };
  const configuration = webConfiguration(environment);
  assert.equal(configuration.requestTimeoutMs, requestLifetimeConfiguration(environment).timeoutMs);
  assert.deepEqual(configuration.diagnostics, diagnosticConfiguration(environment));
  for (const override of [{ WEB_REQUEST_TIMEOUT_MS: '999' }, { LOG_LEVEL: 'unknown' }, { LOG_MAX_EVENTS_PER_SECOND: '0' }]) {
    assert.throws(() => webConfiguration({ ...environment, ...override }));
  }
});
