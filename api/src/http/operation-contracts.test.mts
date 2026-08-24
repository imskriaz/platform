import assert from 'node:assert/strict';
import test from 'node:test';
import { matchImplementedOperation } from './operation-contracts.ts';

test('matches static operations without accepting extra segments or methods', () => {
  assert.equal(matchImplementedOperation('GET', ['info'])?.contract.operationId, 'getApiInfo');
  assert.equal(matchImplementedOperation('POST', ['info']), undefined);
  assert.equal(matchImplementedOperation('GET', ['info', 'extra']), undefined);
});

test('keeps managed connection routes generic and parameterized', () => {
  assert.equal(matchImplementedOperation('GET', ['info'])?.contract.operationId, 'getApiInfo');
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'platform', 'channels', '12', 'connections', 'provider.web'])?.contract.operationId,
    'getPlatformManagedChannelConnection',
  );
});

test('does not expose an arbitrary Platform database query operation', () => {
  assert.equal(
    matchImplementedOperation('POST', ['admin', 'platform', 'database', 'query']),
    undefined,
  );
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'platform', 'database', 'tables', 'users'])?.contract.operationId,
    'getPlatformDatabaseTable',
  );
});
