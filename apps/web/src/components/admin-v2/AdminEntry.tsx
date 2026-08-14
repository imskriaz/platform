'use client';

import { ApiError, useAdminEnvironment } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import { WebsiteNotFound } from '@/components/WebsiteNotFound';
import { canAccessAdminArea } from '@/lib/adminAccess';
import { AdminPermissionWorkspace } from './AdminPermissionWorkspace';
import { AdminDashboard } from './AdminDashboard';
import {
  type AdminArea,
  type AdminDestination,
} from './adminNavigation';
import { AdminShell } from './AdminShell';
import { DatabaseWorkspace } from './DatabaseWorkspace';
import { CustomiserWorkspace } from './CustomiserWorkspace';
import { MediaWorkspace } from './MediaWorkspace';
import { PackagesWorkspace } from './PackagesWorkspace';
import { PlatformNetworksWorkspace } from './PlatformWorkspaces';
import { PlatformSettingsWorkspace } from './PlatformSettingsWorkspace';
import { RolesWorkspace } from './RolesWorkspace';
import { SiteSettingsWorkspace } from './SiteSettingsWorkspace';
import { SiteUsersWorkspace } from './SiteUsersWorkspace';
import { NetworkUsersWorkspace, PlatformUsersWorkspace } from './UserWorkspaces';
import { NetworkSitesWorkspace } from './NetworkSitesWorkspace';
import { NetworkSettingsWorkspace } from './NetworkSettingsWorkspace';
import { UserEditorWorkspace } from './UserEditorWorkspaces';
import { ContentEditorWorkspace, ContentListWorkspace } from './ContentWorkspace';
import { ScopedDashboard } from './ScopedDashboard';
import { TaxonomyWorkspace } from './TaxonomyWorkspace';
import { PermalinkSettingsWorkspace } from './PermalinkSettingsWorkspace';

export function AdminEntry({
  area = 'site',
  destination = 'dashboard',
  roleKey,
  userId,
  contentId,
  createContent = false,
  taxonomy,
  settingsSection = 'general',
}: {
  area?: AdminArea;
  destination?: AdminDestination;
  roleKey?: string;
  userId?: string;
  contentId?: string;
  createContent?: boolean;
  taxonomy?: 'category' | 'tag';
  settingsSection?: 'general' | 'permalinks';
}) {
  const environment = useAdminEnvironment();

  if (environment.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-500">
        Loading administration…
      </div>
    );
  }

  if (
    environment.error instanceof ApiError
    && [401, 403, 404].includes(environment.error.status)
  ) {
    return <WebsiteNotFound />;
  }

  if (environment.error || !environment.data) {
    return (
      <div className="p-8">
        <ErrorState title="Administration unavailable" onRetry={() => environment.refetch()} />
      </div>
    );
  }

  if (!canAccessAdminArea(environment.data, area)) {
    return <WebsiteNotFound />;
  }

  // The Customiser is a full-viewport preview surface, matching the canonical
  // WordPress interaction instead of nesting another shell around the iframe.
  if (area === 'site' && destination === 'customiser') {
    return <CustomiserWorkspace />;
  }

  const content = userId && destination === 'users'
    ? <UserEditorWorkspace area={area} userId={userId} />
    : area === 'platform'
    ? platformContent(destination, roleKey)
    : area === 'network'
      ? networkContent(destination, roleKey)
      : siteContent(destination, roleKey, contentId, createContent, taxonomy, settingsSection);

  return (
    <AdminShell
      area={area}
      destination={destination}
      environment={environment.data}
    >
      {content}
    </AdminShell>
  );
}

function siteContent(destination: AdminDestination, roleKey?: string, contentId?: string, createContent = false, taxonomy?: 'category' | 'tag', settingsSection: 'general' | 'permalinks' = 'general') {
  if (destination === 'posts' || destination === 'pages') {
    if (destination === 'posts' && taxonomy) return <TaxonomyWorkspace taxonomy={taxonomy} />;
    const contentType = destination === 'pages' ? 'page' : 'post';
    return contentId || createContent
      ? <ContentEditorWorkspace contentType={contentType} postId={contentId} />
      : <ContentListWorkspace contentType={contentType} />;
  }
  if (destination === 'dashboard') {
    return <ScopedDashboard area="site" />;
  }
  if (destination === 'packages') {
    return <PackagesWorkspace scopeType="site" />;
  }
  if (destination === 'roles') {
    return <RolesWorkspace area="site" roleKey={roleKey} />;
  }
  if (destination === 'media') {
    return <MediaWorkspace />;
  }
  if (destination === 'users') {
    return <SiteUsersWorkspace />;
  }
  if (destination === 'settings') {
    return settingsSection === 'permalinks' ? <PermalinkSettingsWorkspace /> : <SiteSettingsWorkspace />;
  }
  return <AdminPermissionWorkspace title="Site workspace unavailable" description="This destination does not belong to Site administration." />;
}

function networkContent(destination: AdminDestination, roleKey?: string) {
  if (destination === 'dashboard') {
    return <ScopedDashboard area="network" />;
  }
  if (destination === 'packages') {
    return <PackagesWorkspace scopeType="network" />;
  }
  if (destination === 'users') {
    return <NetworkUsersWorkspace />;
  }
  if (destination === 'roles') {
    return <RolesWorkspace area="network" roleKey={roleKey} />;
  }
  if (destination === 'sites') {
    return <NetworkSitesWorkspace />;
  }
  if (destination === 'settings') {
    return <NetworkSettingsWorkspace />;
  }
  return <AdminPermissionWorkspace title="Network workspace unavailable" description="This destination does not belong to Network administration." />;
}

function platformContent(destination: AdminDestination, roleKey?: string) {
  const workspaces: Partial<Record<AdminDestination, React.ReactNode>> = {
    dashboard: <AdminDashboard />,
    networks: <PlatformNetworksWorkspace />,
    users: <PlatformUsersWorkspace />,
    packages: <PackagesWorkspace scopeType="platform" />,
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
