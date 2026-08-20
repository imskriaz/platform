'use client';

import { NetworkUsersWorkspace } from './UserWorkspaces';

/**
 * Site Users reuse the canonical Network-member work surface because there is
 * no separate Site membership. Only the assigned role scope changes.
 */
export function SiteUsersWorkspace() {
  return <NetworkUsersWorkspace scope="site" />;
}
