'use client';

import { ApiError, useAdminContext } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import { WebsiteNotFound } from '@/components/WebsiteNotFound';
import { canAccessAdminArea } from '@/lib/adminAccess';
import { AdminPermissionWorkspace, AdminPlaceholderWorkspace } from './AdminPlaceholderWorkspace';
import { AdminDashboard } from './AdminDashboard';
import {
  type AdminArea,
  type AdminDestination,
} from './adminNavigation';
import { AdminShell } from './AdminShell';
import { DatabaseWorkspace } from './DatabaseWorkspace';
import { MediaWorkspace } from './MediaWorkspace';
import { ModulesWorkspace } from './ModulesWorkspace';
import { PlatformNetworksWorkspace } from './PlatformWorkspaces';
import { PlatformSettingsWorkspace } from './PlatformSettingsWorkspace';
import { RolesWorkspace } from './RolesWorkspace';
import { NetworkUsersWorkspace, PlatformUsersWorkspace } from './UserWorkspaces';

export function AdminEntry({
  area = 'site',
  destination = 'dashboard',
  roleKey,
}: {
  area?: AdminArea;
  destination?: AdminDestination;
  roleKey?: string;
}) {
  const context = useAdminContext();

  if (context.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-500">
        Loading administration…
      </div>
    );
  }

  if (
    context.error instanceof ApiError
    && [401, 403, 404].includes(context.error.status)
  ) {
    return <WebsiteNotFound />;
  }

  if (context.error || !context.data) {
    return (
      <div className="p-8">
        <ErrorState title="Administration unavailable" onRetry={() => context.refetch()} />
      </div>
    );
  }

  if (!canAccessAdminArea(context.data, area)) {
    return <WebsiteNotFound />;
  }

  const content = area === 'platform'
    ? platformContent(destination, roleKey)
    : area === 'network'
      ? networkContent(destination, roleKey)
      : siteContent(destination, roleKey);

  return (
    <AdminShell
      area={area}
      destination={destination}
      user={context.data.user}
      platformAdmin={context.data.platform_admin}
    >
      {content}
    </AdminShell>
  );
}

function siteContent(destination: AdminDestination, roleKey?: string) {
  if (destination === 'modules') {
    return <ModulesWorkspace scopeType="site" />;
  }
  if (destination === 'roles') {
    return <RolesWorkspace area="site" roleKey={roleKey} />;
  }
  if (destination === 'media') {
    return <MediaWorkspace />;
  }
  const copies: Partial<Record<AdminDestination, readonly [string, string]>> = {
    dashboard: ['Site Dashboard', 'Manage publishing, people, appearance, and Site capabilities.'],
    posts: ['Posts', 'Create and manage news, stories, and other dated Site content.'],
    pages: ['Pages', 'Manage the permanent pages and navigation content for this Site.'],
    settings: ['Site Settings', 'Configure the presentation and behavior of the current Site.'],
  };
  const copy = copies[destination];
  if (!copy) {
    return <AdminPermissionWorkspace title="Site workspace unavailable" description="This destination does not belong to Site administration." />;
  }
  return <AdminPlaceholderWorkspace title={copy[0]} description={copy[1]} area="site" />;
}

function networkContent(destination: AdminDestination, roleKey?: string) {
  if (destination === 'modules') {
    return <ModulesWorkspace scopeType="network" />;
  }
  if (destination === 'users') {
    return <NetworkUsersWorkspace />;
  }
  if (destination === 'roles') {
    return <RolesWorkspace area="network" roleKey={roleKey} />;
  }
  if (destination === 'dashboard') {
    return (
      <AdminPlaceholderWorkspace
        title="Network Dashboard"
        description="Manage shared Network capabilities, people, roles, Sites, and settings."
        area="network"
      />
    );
  }
  const copies: Partial<Record<AdminDestination, readonly [string, string]>> = {
    sites: ['Network Sites', 'Manage the Sites that belong to the current Network.'],
    settings: ['Network Settings', 'Configure defaults and behavior for the current Network.'],
  };
  const copy = copies[destination];
  if (!copy) {
    return <AdminPermissionWorkspace title="Network workspace unavailable" description="This destination does not belong to Network administration." />;
  }
  return <AdminPlaceholderWorkspace title={copy[0]} description={copy[1]} area="network" />;
}

function platformContent(destination: AdminDestination, roleKey?: string) {
  const workspaces: Partial<Record<AdminDestination, React.ReactNode>> = {
    dashboard: <AdminDashboard />,
    networks: <PlatformNetworksWorkspace />,
    users: <PlatformUsersWorkspace />,
    packages: <ModulesWorkspace scopeType="platform" workspaceKind="packages" />,
    modules: <ModulesWorkspace scopeType="platform" />,
    roles: <RolesWorkspace area="platform" roleKey={roleKey} />,
    database: <DatabaseWorkspace />,
    settings: <PlatformSettingsWorkspace />,
  };
  const workspace = workspaces[destination];
  if (workspace) {
    return workspace;
  }
  return (
    <AdminPermissionWorkspace
      title="Platform workspace unavailable"
      description="This capability does not yet have an authoritative data contract and is not available for management."
    />
  );
}
