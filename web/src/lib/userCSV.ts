import type {
  NetworkAdminUserSummary,
  PlatformUserSummary,
} from '@platform/api-client';
import { buildCSV } from '@platform/ui/csv';

const headers = ['Name', 'Email', 'Role', 'Networks', 'Status', 'Registered'];

export function buildPlatformUserCSV(users: PlatformUserSummary[]): string {
  return buildCSV(
    headers,
    users.map((user) => [
      user.display_name,
      user.email,
      user.platform_admin ? 'Platform Admin' : 'User',
      user.membership_count,
      user.status,
      user.created_at,
    ]),
  );
}

export function buildNetworkUserCSV(users: NetworkAdminUserSummary[]): string {
  return buildCSV(
    ['Name', 'Username', 'Email', 'Role', 'Status', 'Joined'],
    users.map((user) => [
      user.display_name,
      user.member_slug,
      user.email,
      user.role === 'network_admin' ? 'Network Admin' : 'User',
      user.status,
      user.joined_at,
    ]),
  );
}
