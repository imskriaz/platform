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
import { PlatformNetworksWorkspace, PlatformSitesWorkspace } from './PlatformWorkspaces';
import { PlatformSettingsWorkspace } from './PlatformSettingsWorkspace';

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

  if (!context.data.platform_admin && !context.data.network_admin) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-bold">Administration access required</h1>
          <p className="mt-2 text-sm text-slate-500">This account cannot manage this Network.</p>
        </div>
      </div>
    );
  }

  const content = area === 'network'
    ? networkContent(destination, context.data.platform_admin)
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
    users: ['Users', 'Manage people who can access and contribute to this Site.'],
    settings: ['Site Settings', 'Configure the presentation and behavior of the current Site.'],
  };
  const copy = copies[destination];
  if (!copy) {
    return <AdminPermissionWorkspace title="Site workspace unavailable" description="This destination does not belong to Site administration." />;
  }
  return <AdminPlaceholderWorkspace title={copy[0]} description={copy[1]} area="site" />;
}

function networkContent(destination: AdminDestination, platformAdmin: boolean) {
  if (destination === 'modules') {
    return <ModulesWorkspace scopeType="network" />;
  }
  if (platformAdmin) {
    const platformWorkspaces: Partial<Record<AdminDestination, React.ReactNode>> = {
      dashboard: <AdminDashboard />,
      networks: <PlatformNetworksWorkspace />,
      sites: <PlatformSitesWorkspace />,
      database: <DatabaseWorkspace />,
      settings: <PlatformSettingsWorkspace />,
    };
    const platformContent = platformWorkspaces[destination];
    if (platformContent) {
      return platformContent;
    }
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
  if (['networks', 'sites', 'database', 'settings'].includes(destination)) {
    return (
      <AdminPermissionWorkspace
        title="Platform administrator access required"
        description="This Network administration workspace changes Platform-wide infrastructure and is available only to Platform administrators."
      />
    );
  }
  const copies: Partial<Record<AdminDestination, readonly [string, string]>> = {
    users: ['Network Users', 'Manage people with access to the current Network.'],
    membership: ['Membership', 'Manage Network membership policies and requests.'],
    roles: ['Roles', 'Manage Network roles and their permitted responsibilities.'],
  };
  const copy = copies[destination];
  if (!copy) {
    return <AdminPermissionWorkspace title="Network workspace unavailable" description="This destination does not belong to Network administration." />;
  }
  return <AdminPlaceholderWorkspace title={copy[0]} description={copy[1]} area="network" />;
}
