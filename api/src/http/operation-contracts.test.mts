import assert from 'node:assert/strict';
import test from 'node:test';
import { matchImplementedOperation } from './operation-contracts.ts';

test('matches static operations without accepting extra segments or methods', () => {
  assert.equal(matchImplementedOperation('GET', ['info'])?.contract.operationId, 'getApiInfo');
  assert.equal(matchImplementedOperation('GET', ['theme-assets'])?.contract.operationId, 'getActiveThemeAssets');
  assert.equal(matchImplementedOperation('POST', ['info']), undefined);
  assert.equal(matchImplementedOperation('GET', ['info', 'extra']), undefined);
});

test('keeps managed connection routes generic and parameterized', () => {
  assert.equal(matchImplementedOperation('GET', ['info'])?.contract.operationId, 'getApiInfo');
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'platform', 'channels', '12', 'connections', 'provider.web'])?.contract.operationId,
    'getPlatformManagedChannelConnection',
  );
  for (const area of ['platform', 'network']) {
    const segments = ['admin', area, 'channels', '12', 'connections', 'provider.web', 'recover'];
    assert.equal(matchImplementedOperation('POST', segments)?.contract.operationId,
      area === 'platform' ? 'recoverPlatformManagedChannelConnection' : 'recoverNetworkManagedChannelConnection');
    assert.equal(matchImplementedOperation('GET', segments), undefined);
    assert.equal(matchImplementedOperation('POST', [...segments, 'extra']), undefined);
  }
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

test('keeps Plugin, Theme, and Language administration as independent route families', () => {
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'plugins'])?.contract.operationId,
    'listAdminPlugins',
  );
  assert.equal(
    matchImplementedOperation('PUT', ['admin', 'themes', 'community', 'state'])?.contract.operationId,
    'updateAdminThemeState',
  );
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'languages', 'bangla'])?.contract.operationId,
    'getAdminLanguage',
  );
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'platform', 'plugins', 'marketplace'])?.contract.operationId,
    'searchPluginMarketplace',
  );
  assert.equal(
    matchImplementedOperation('PUT', ['admin', 'platform', 'languages', 'marketplace', 'bangla', 'install'])?.contract.operationId,
    'installLanguageMarketplaceRelease',
  );
});
