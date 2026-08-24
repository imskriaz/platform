import assert from 'node:assert/strict';
import test from 'node:test';
import { publicMarketplaceDetailSlug } from './routing.ts';

test('public package details do not capture authenticated Marketplace routes', () => {
  assert.equal(publicMarketplaceDetailSlug('/api/v1/marketplace/example-module'), 'example-module');
  assert.equal(publicMarketplaceDetailSlug('/api/v1/marketplace/submission-access'), undefined);
  assert.equal(publicMarketplaceDetailSlug('/api/v1/marketplace/submissions'), undefined);
});
