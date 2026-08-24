import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import {
  AccessibleNetworksRepository,
  networkPageFromRows,
  type AccessibleSiteRow,
} from './repository.ts';

test('maps Networks and their Sites to the generated access-page contract', () => {
  assert.deepEqual(networkPageFromRows([{
    id: '2', name: 'Community', primary_site_name: 'Member Site',
    url: 'https://members.example.test', can_administer: true,
  }], [{
    network_id: '2', id: '20', name: 'Member Site',
    url: 'https://members.example.test', icon_url: '/api/v1/assets/9/content',
  }], '1', { limit: 25, offset: 0 }), {
    items: [{
      id: '2', name: 'Community', primary_site_name: 'Member Site',
      url: 'https://members.example.test', can_administer: true,
      sites: [{
        id: '20', name: 'Member Site', url: 'https://members.example.test',
        icon_url: '/api/v1/assets/9/content',
      }],
    }],
    page: { limit: 25, offset: 0, total: 1 },
  });
});

test('omits unavailable optional Site and primary-Site values', () => {
  const page = networkPageFromRows([{
    id: '2', name: 'Community', primary_site_name: '', url: '', can_administer: false,
  }], [{ network_id: '2', id: '20', name: 'Site', url: 'https://site.test', icon_url: '' }],
  '1', { limit: 100, offset: 0 });
  assert.deepEqual(page.items[0], {
    id: '2', name: 'Community', can_administer: false,
    sites: [{ id: '20', name: 'Site', url: 'https://site.test' }],
  });
});

test('fails closed on unbounded or inconsistent Site rows', () => {
  const network = [{
    id: '2', name: 'Community', primary_site_name: '', url: '', can_administer: false,
  }];
  assert.throws(() => networkPageFromRows(network, [{
    network_id: '3', id: '30', name: 'Other', url: 'https://other.test', icon_url: '',
  }], '1', { limit: 100, offset: 0 }));

  const excessiveSites = Array.from({ length: 5_001 }, (_, index): AccessibleSiteRow => ({
    network_id: '2', id: String(index + 1), name: 'Site',
    url: `https://site-${index}.test`, icon_url: '',
  }));
  assert.throws(() => networkPageFromRows(network, excessiveSites, '1', {
    limit: 100, offset: 0,
  }));
});

test('Network access and administration use effective inherited memberships', async () => {
  const calls: string[] = [];
  const responses = [{ rows: [{ total: '0' }] }, { rows: [] }];
  await new AccessibleNetworksRepository().list({
    query: async (sql: string) => {
      calls.push(sql);
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient, { userId: '5', platformAdmin: false }, { limit: 20, offset: 0 });

  assert.match(calls[0] ?? '', /effective_network_membership\(network\.id, \$1::BIGINT\)/u);
  assert.match(calls[1] ?? '', /membership\.network_role = 'network_admin'/u);
});
