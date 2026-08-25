'use client';

import { ApiError, useAdminEnvironment, useAdminPackage } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import dynamic from 'next/dynamic';
import { WebsiteNotFound } from '@/components/WebsiteNotFound';
import { canAccessAdminArea } from '@/lib/adminAccess';
import {
  networkSubscriptionAdminService,
  userMembershipAdminService,
} from '@/features/memberships/services';
import { memberTypeAdminService } from '@/features/profile/services';
import type { AdminWorkspaceAccess } from './adminWorkspaceTypes';
import {
  adminDestinationPackage,
  type AdminArea,
  type AdminDestination,
} from './adminNavigation';
import { AdminShell } from './AdminShell';

const AdminPermissionWorkspace = dynamic(() => import('./AdminPermissionWorkspace').then((module) => module.AdminPermissionWorkspace), { loading: WorkspaceLoading });
const AdminDashboard = dynamic(() => import('./AdminDashboard').then((module) => module.AdminDashboard), { loading: WorkspaceLoading });
const ContentEditorWorkspace = dynamic(() => import('./ContentWorkspace').then((module) => module.ContentEditorWorkspace), { loading: WorkspaceLoading });
const ContentListWorkspace = dynamic(() => import('./ContentWorkspace').then((module) => module.ContentListWorkspace), { loading: WorkspaceLoading });
const CustomiserWorkspace = dynamic(() => import('./CustomiserWorkspace').then((module) => module.CustomiserWorkspace), { loading: WorkspaceLoading });
const DatabaseWorkspace = dynamic(() => import('./DatabaseWorkspace').then((module) => module.DatabaseWorkspace), { loading: WorkspaceLoading });
const FormEditorWorkspace = dynamic(() => import('@/features/forms/FormEditorWorkspace').then((module) => module.FormEditorWorkspace), { loading: WorkspaceLoading });
const FormsWorkspace = dynamic(() => import('@/features/forms/FormsWorkspace').then((module) => module.FormsWorkspace), { loading: WorkspaceLoading });
const FormSubmissionsWorkspace = dynamic(() => import('@/features/forms/FormSubmissionsWorkspace').then((module) => module.FormSubmissionsWorkspace), { loading: WorkspaceLoading });
const MediaWorkspace = dynamic(() => import('./MediaWorkspace').then((module) => module.MediaWorkspace), { loading: WorkspaceLoading });
const NetworkMemberTypesWorkspace = dynamic(() => import('@/features/profile/MemberTypesWorkspace').then((module) => module.NetworkMemberTypesWorkspace), { loading: WorkspaceLoading });
const NetworkUserMembershipPlansWorkspace = dynamic(() => import('@/features/memberships/UserMembershipPlansWorkspace').then((module) => module.NetworkUserMembershipPlansWorkspace), { loading: WorkspaceLoading });
const NetworkUserMembershipsWorkspace = dynamic(() => import('@/features/memberships/UserMembershipsWorkspace').then((module) => module.NetworkUserMembershipsWorkspace), { loading: WorkspaceLoading });
const NetworkSettingsWorkspace = dynamic(() => import('./NetworkSettingsWorkspace').then((module) => module.NetworkSettingsWorkspace), { loading: WorkspaceLoading });
const NotificationDeliveryWorkspace = dynamic(() => import('./NotificationDeliveryWorkspace').then((module) => module.NotificationDeliveryWorkspace), { loading: WorkspaceLoading });
const NetworkSitesWorkspace = dynamic(() => import('./NetworkSitesWorkspace').then((module) => module.NetworkSitesWorkspace), { loading: WorkspaceLoading });
const NetworkUsersWorkspace = dynamic(() => import('./UserWorkspaces').then((module) => module.NetworkUsersWorkspace), { loading: WorkspaceLoading });
const PackagesWorkspace = dynamic(() => import('./PackagesWorkspace').then((module) => module.PackagesWorkspace), { loading: WorkspaceLoading });
const PermalinkSettingsWorkspace = dynamic(() => import('./PermalinkSettingsWorkspace').then((module) => module.PermalinkSettingsWorkspace), { loading: WorkspaceLoading });
const PlatformNetworksWorkspace = dynamic(() => import('./PlatformWorkspaces').then((module) => module.PlatformNetworksWorkspace), { loading: WorkspaceLoading });
const PlatformMemberTypesWorkspace = dynamic(() => import('@/features/profile/MemberTypesWorkspace').then((module) => module.PlatformMemberTypesWorkspace), { loading: WorkspaceLoading });
const PlatformNetworkSubscriptionsWorkspace = dynamic(() => import('@/features/memberships/NetworkSubscriptionsWorkspace').then((module) => module.PlatformNetworkSubscriptionsWorkspace), { loading: WorkspaceLoading });
const PlatformSitesWorkspace = dynamic(() => import('./PlatformWorkspaces').then((module) => module.PlatformSitesWorkspace), { loading: WorkspaceLoading });
const PlatformSettingsWorkspace = dynamic(() => import('./PlatformSettingsWorkspace').then((module) => module.PlatformSettingsWorkspace), { loading: WorkspaceLoading });
const ProfileFieldsWorkspace = dynamic(() => import('@/features/profile/ProfileFieldsWorkspace').then((module) => module.ProfileFieldsWorkspace), { loading: WorkspaceLoading });
const PlatformUsersWorkspace = dynamic(() => import('./UserWorkspaces').then((module) => module.PlatformUsersWorkspace), { loading: WorkspaceLoading });
const RolesWorkspace = dynamic(() => import('./RolesWorkspace').then((module) => module.RolesWorkspace), { loading: WorkspaceLoading });
const ScopedDashboard = dynamic(() => import('./ScopedDashboard').then((module) => module.ScopedDashboard), { loading: WorkspaceLoading });
const SiteSettingsWorkspace = dynamic(() => import('./SiteSettingsWorkspace').then((module) => module.SiteSettingsWorkspace), { loading: WorkspaceLoading });
const SiteUsersWorkspace = dynamic(() => import('./SiteUsersWorkspace').then((module) => module.SiteUsersWorkspace), { loading: WorkspaceLoading });
const TaxonomyWorkspace = dynamic(() => import('./TaxonomyWorkspace').then((module) => module.TaxonomyWorkspace), { loading: WorkspaceLoading });
const UserEditorWorkspace = dynamic(() => import('./UserEditorWorkspaces').then((module) => module.UserEditorWorkspace), { loading: WorkspaceLoading });

function WorkspaceLoading() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading workspace">
      <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
      <div className="h-24 animate-pulse rounded border border-slate-200 bg-white" />
    </div>
  );
}

export function AdminEntry({
  area = 'site',
  destination = 'dashboard',
  roleKey,
  userId,
  contentId,
  postType,
  createContent = false,
  taxonomy,
  formId,
  formsSection = 'definition',
  settingsSection = 'general',
}: {
  area?: AdminArea;
  destination?: AdminDestination;
  roleKey?: string;
  userId?: string;
  contentId?: string;
  postType?: string;
  createContent?: boolean;
  taxonomy?: 'category' | 'tag';
  formId?: string;
  formsSection?: 'definition' | 'submissions';
  settingsSection?: SettingsSection;
}) {
  const environment = useAdminEnvironment();
  const profilePackage = useAdminPackage(
    'profile',
    area === 'platform' ? { scope_type: 'platform' } : { scope_type: 'network' },
    { enabled: area === 'platform' || area === 'network', retry: false },
  );
  const membershipsPackage = useAdminPackage(
    'memberships',
    { scope_type: 'network' },
    { enabled: area === 'network', retry: false },
  );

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

  const adminAccess: AdminWorkspaceAccess = area === 'platform'
    ? {
        canView: environment.data.platform_admin && environment.data.platform_site,
        canManage: environment.data.platform_admin && environment.data.platform_site,
      }
    : {
        canView: environment.data.platform_admin || environment.data.network_admin,
        canManage: environment.data.platform_admin || environment.data.network_admin,
      };

  const profileEnabled = profilePackage.data?.effective_state === 'enabled';
  const membershipsEnabled = membershipsPackage.data?.effective_state === 'enabled';

  const destinationPackage = adminDestinationPackage(destination);
  const content = destinationPackage === 'profile' && (area === 'platform' || area === 'network')
    ? packageWorkspace(
        {
          loading: profilePackage.isLoading,
          error: profilePackage.data ? null : profilePackage.error,
          enabled: profileEnabled,
          unavailableTitle: 'Profiles unavailable',
          inactiveDescription: 'Activate the Profile package for this scope to manage Types and Fields.',
          onRetry: () => profilePackage.refetch(),
          workspace: () => area === 'platform'
          ? platformContent(destination, roleKey, settingsSection, adminAccess)
          : networkContent(destination, roleKey, settingsSection, adminAccess),
        },
      )
    : destinationPackage === 'memberships' && area === 'network'
      ? packageWorkspace(
          {
            loading: membershipsPackage.isLoading,
            error: membershipsPackage.data ? null : membershipsPackage.error,
            enabled: membershipsEnabled,
            unavailableTitle: 'Membership unavailable',
            inactiveDescription: 'Activate the Membership package for this Network to manage Plans and Memberships.',
            onRetry: () => membershipsPackage.refetch(),
            workspace: () => networkContent(destination, roleKey, settingsSection, adminAccess),
          },
        )
    : userId && destination === 'users'
    ? <UserEditorWorkspace area={area} userId={userId} />
    : area === 'platform'
    ? platformContent(destination, roleKey, settingsSection, adminAccess)
    : area === 'network'
      ? networkContent(destination, roleKey, settingsSection, adminAccess)
      : siteContent(destination, roleKey, contentId, createContent, taxonomy, settingsSection, formId, formsSection, postType);

  return (
    <AdminShell
      area={area}
      destination={destination}
      postType={postType}
      environment={environment.data}
      profileEnabled={profileEnabled}
      membershipsEnabled={membershipsEnabled}
    >
      {content}
    </AdminShell>
  );
}

function packageWorkspace({
  loading,
  error,
  enabled,
  unavailableTitle,
  inactiveDescription,
  onRetry,
  workspace,
}: {
  loading: boolean;
  error: Error | null;
  enabled: boolean;
  unavailableTitle: string;
  inactiveDescription: string;
  onRetry: () => void;
  workspace: () => React.ReactNode;
}): React.ReactNode {
  if (loading) return <WorkspaceLoading />;
  if (error) {
    return (
      <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5">
        <ErrorState className="my-0" title={`${unavailableTitle} — package status could not be loaded`} onRetry={onRetry} />
      </main>
    );
  }
  if (enabled) return workspace();
  return <AdminPermissionWorkspace title={unavailableTitle} description={inactiveDescription} />;
}

type SettingsSection = 'general' | 'permalinks' | 'notifications';

function siteContent(destination: AdminDestination, roleKey?: string, contentId?: string, createContent = false, taxonomy?: 'category' | 'tag', settingsSection: SettingsSection = 'general', formId?: string, formsSection: 'definition' | 'submissions' = 'definition', postType?: string) {
  if (destination === 'posts' || destination === 'pages') {
    if (destination === 'posts' && taxonomy) return <TaxonomyWorkspace taxonomy={taxonomy} />;
    const contentType = postType || (destination === 'pages' ? 'page' : 'post');
    return contentId || createContent
      ? <ContentEditorWorkspace contentType={contentType} postId={contentId} />
      : <ContentListWorkspace contentType={contentType} />;
  }
  if (destination === 'dashboard') {
    return <ScopedDashboard area="site" />;
  }
  if (destination === 'forms') {
    if (!formId) return <FormsWorkspace />;
    return formsSection === 'submissions'
      ? <FormSubmissionsWorkspace formId={formId} />
      : <FormEditorWorkspace formId={formId} />;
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

function networkContent(destination: AdminDestination, roleKey: string | undefined, settingsSection: SettingsSection, adminAccess: AdminWorkspaceAccess) {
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
  if (destination === 'profile-fields') {
    return <ProfileFieldsWorkspace area="network" />;
  }
  if (destination === 'member-types') {
    return <NetworkMemberTypesWorkspace access={adminAccess} service={memberTypeAdminService} />;
  }
  if (destination === 'membership-plans') {
    return <NetworkUserMembershipPlansWorkspace access={adminAccess} service={userMembershipAdminService} />;
  }
  if (destination === 'memberships') {
    return <NetworkUserMembershipsWorkspace access={adminAccess} service={userMembershipAdminService} />;
  }
  if (destination === 'sites') {
    return <NetworkSitesWorkspace />;
  }
  if (destination === 'settings') {
    if (settingsSection === 'notifications') return <NotificationDeliveryWorkspace area="network" />;
    return <NetworkSettingsWorkspace />;
  }
  return <AdminPermissionWorkspace title="Network workspace unavailable" description="This destination does not belong to Network administration." />;
}

function platformContent(destination: AdminDestination, roleKey: string | undefined, settingsSection: SettingsSection, adminAccess: AdminWorkspaceAccess) {
  const workspaces: Partial<Record<AdminDestination, React.ReactNode>> = {
    dashboard: <AdminDashboard />,
    networks: <PlatformNetworksWorkspace />,
    sites: <PlatformSitesWorkspace />,
    users: <PlatformUsersWorkspace />,
    'member-types': <PlatformMemberTypesWorkspace access={adminAccess} service={memberTypeAdminService} />,
    packages: <PackagesWorkspace scopeType="platform" />,
    roles: <RolesWorkspace area="platform" roleKey={roleKey} />,
    'profile-fields': <ProfileFieldsWorkspace area="platform" />,
    'network-subscriptions': <PlatformNetworkSubscriptionsWorkspace access={adminAccess} service={networkSubscriptionAdminService} />,
    database: <DatabaseWorkspace />,
    settings: settingsSection === 'notifications'
        ? <NotificationDeliveryWorkspace area="platform" />
        : <PlatformSettingsWorkspace />,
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
