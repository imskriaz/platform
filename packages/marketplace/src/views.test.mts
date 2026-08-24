import assert from 'node:assert/strict';
import test from 'node:test';
import type { MarketplacePackage, MarketplacePage } from './types.ts';
import { renderMarketplaceDirectory, renderMarketplacePackage } from './views.ts';

const item: MarketplacePackage = {
  id: '1', package_key: 'member-directory', slug: 'member-directory', package_type: 'module',
  owner_user_id: '101', owner_name: 'Community Builder', name: 'Member Directory',
  summary: 'A focused directory for active members.', description: 'Help members find one another.',
  status: 'published', latest_version: '1.2.0', latest_release_id: '7', updated_at: '2026-08-23T00:00:00Z',
};

test('Marketplace directory renders search, filters, cards, and trust copy', () => {
  const result: MarketplacePage = { items: [item], page: { limit: 20, offset: 0, total: 1 } };
  const html = renderMarketplaceDirectory(result, new URL('https://market.alumnicommons.com/marketplace?type=module'));
  assert.match(html, /Extend your community, your way\./u);
  assert.match(html, /role="search"/u);
  assert.match(html, /Modules<\/a>/u);
  assert.match(html, /Member Directory/u);
  assert.match(html, /independently published/u);
});

test('Marketplace directory provides a useful filtered empty state', () => {
  const result: MarketplacePage = { items: [], page: { limit: 20, offset: 0, total: 0 } };
  const html = renderMarketplaceDirectory(result, new URL('https://market.alumnicommons.com/marketplace?type=theme&search=classic'));
  assert.match(html, /Results for “classic”/u);
  assert.match(html, /No themes found/u);
  assert.match(html, /browse another package type/u);
});

test('Marketplace detail escapes publisher content and exposes the real download action', () => {
  const html = renderMarketplacePackage({ ...item, owner_name: '<Publisher>' });
  assert.doesNotMatch(html, /<Publisher>/u);
  assert.match(html, /&lt;Publisher&gt;/u);
  assert.match(html, /\/api\/v1\/marketplace\/member-directory\/download/u);
  assert.match(html, /Review permissions before activating third-party code\./u);
});
