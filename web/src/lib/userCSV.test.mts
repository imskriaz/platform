import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNetworkUserCSV, buildPlatformUserCSV } from './userCSV.ts';

test('exports the visible Platform user fields', () => {
  assert.equal(
    buildPlatformUserCSV([
      {
        id: '7',
        display_name: 'Amina Rahman',
        email: 'amina@example.com',
        platform_admin: true,
        membership_count: 2,
        status: 'active',
        created_at: '2026-08-01T10:00:00Z',
      },
    ]),
    '"Name","Email","Role","Networks","Status","Registered"\r\n' +
      '"Amina Rahman","amina@example.com","Platform Admin","2","active","2026-08-01T10:00:00Z"\r\n',
  );
});

test('exports only the Network-projected role', () => {
  assert.equal(
    buildNetworkUserCSV([
      {
        id: '9',
        display_name: 'Network Operator',
        email: 'operator@example.com',
        member_slug: 'operator',
        role: 'network_admin',
        role_editable: true,
        status: 'active',
        joined_at: '2026-08-01T10:00:00Z',
      },
    ]),
    '"Name","Username","Email","Role","Status","Joined"\r\n' +
      '"Network Operator","operator","operator@example.com","Network Admin","active","2026-08-01T10:00:00Z"\r\n',
  );
});
