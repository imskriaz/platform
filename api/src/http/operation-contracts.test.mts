import assert from 'node:assert/strict';
import test from 'node:test';
import { matchImplementedOperation } from './operation-contracts.ts';

test('matches static operations without accepting extra segments or methods', () => {
  assert.equal(matchImplementedOperation('GET', ['info'])?.contract.operationId, 'getApiInfo');
  assert.equal(matchImplementedOperation('POST', ['info']), undefined);
  assert.equal(matchImplementedOperation('GET', ['info', 'extra']), undefined);
});
