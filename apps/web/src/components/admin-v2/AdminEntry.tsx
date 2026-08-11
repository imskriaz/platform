'use client';

import { ApiError, useAdminContext } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import { LoginRedirect } from '@/components/LoginRedirect';
import { AdminPermissionWorkspace, AdminPlaceholderWorkspace } from './AdminPlaceholderWorkspace';
import { AdminDashboard } from './AdminDashboard';
import {
  type AdminArea,
  type AdminDestination,
  adminPath,
} from './adminNavigation';
import { AdminShell } from './AdminShell';
import { DatabaseWorkspace } from './DatabaseWorkspace';
import { ModulesWorkspace } from './ModulesWorkspace';
import { PlatformNetworksWorkspace } from './PlatformWorkspaces';
import { PlatformSettingsWorkspace } from './PlatformSettingsWorkspace';
import { RolesWorkspace } from './RolesWorkspace';
import { NetworkUsersWorkspace, PlatformUsersWorkspace } from './UserWorkspaces';

export function AdminEntry({
  area = 'site',
  destination = 'dashboard',
}: {
  area?: AdminArea;
  destination?: AdminDestination;
}) {
  const context = useAdminContext();
  const next = adminPath(area, destination);

  if (context.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-500">
        Loading administration…
      </div>
    );
  }

  if (context.error instanceof ApiError && context.error.status === 401) {
    return <LoginRedirect next={next} />;
  }

  if (context.error || !context.data) {
    return (
      <div className="p-8">
        <ErrorState title="Administration unavailable" onRetry={() => context.refetch()} />
      </div>
    );
  }

  const canAccess = area === 'platform'
    ? context.data.platform_admin && context.data.platform_site
    : context.data.platform_admin || context.data.network_admin;

  if (!canAccess) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-bold">Administration access required</h1>
          <p className="mt-2 text-sm text-slate-500">
            {area === 'platform'
              ? 'Platform administration is available only to a Platform administrator on the configured Platform URL.'
              : 'This account cannot manage this Network.'}
          </p>
        </div>
      </div>
    );
  }

  const content = area === 'platform'
    ? platformContent(destination)
    : area === 'network'
      ? networkContent(destination)
      : siteContent(destination);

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

function siteContent(destination: AdminDestination) {
  if (destination === 'modules') {
    return <ModulesWorkspace scopeType="site" />;
  }
  const copies: Partial<Record<AdminDestination, readonly [string, string]>> = {
    dashboard: ['Site Dashboard', 'Manage publishing, people, appearance, and Site capabilities.'],
    posts: ['Posts', 'Create and manage news, stories, and other dated Site content.'],
    pages: ['Pages', 'Manage the permanent pages and navigation content for this Site.'],
    media: ['Media', 'Manage the images and files available to Site content.'],
    settings: ['Site Settings', 'Configure the presentation and behavior of the current Site.'],
  };
  const copy = copies[destination];
  if (!copy) {
    return <AdminPermissionWorkspace title="Site workspace unavailable" description="This destination does not belong to Site administration." />;
  }
  return <AdminPlaceholderWorkspace title={copy[0]} description={copy[1]} area="site" />;
}

function networkContent(destination: AdminDestination) {
  if (destination === 'modules') {
    return <ModulesWorkspace scopeType="network" />;
  }
  if (destination === 'users') {
    return <NetworkUsersWorkspace />;
  }
  if (destination === 'roles') {
    return <RolesWorkspace area="network" />;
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

function platformContent(destination: AdminDestination) {
  const workspaces: Partial<Record<AdminDestination, React.ReactNode>> = {
    dashboard: <AdminDashboard />,
    networks: <PlatformNetworksWorkspace />,
    users: <PlatformUsersWorkspace />,
    packages: <ModulesWorkspace scopeType="platform" workspaceKind="packages" />,
    modules: <ModulesWorkspace scopeType="platform" />,
    roles: <RolesWorkspace area="platform" />,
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
