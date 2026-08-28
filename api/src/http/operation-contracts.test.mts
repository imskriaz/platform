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

test('matches generic translation override operations by object identity', () => {
  assert.equal(
    matchImplementedOperation('GET', ['admin', 'translations', 'site.setting', 'title'])?.contract.operationId,
    'getAdminTranslation',
  );
  assert.equal(
    matchImplementedOperation('PUT', ['admin', 'translations', 'post', '42'])?.contract.operationId,
    'putAdminTranslation',
  );
  assert.equal(
    matchImplementedOperation('DELETE', ['admin', 'translations', 'plugin', 'community'])?.contract.operationId,
    'deleteAdminTranslation',
  );
});
