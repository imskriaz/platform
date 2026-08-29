'use client';

import { ApiError, useAdminEnvironment, useAdminPlugin } from '@platform/api-client';
import { ErrorState } from '@platform/ui';
import dynamic from 'next/dynamic';
import { WebsiteNotFound } from '@/components/WebsiteNotFound';
import { canAccessAdminArea } from '@/lib/adminAccess';
import {
  networkSubscriptionAdminService,
  userMembershipAdminService,
} from '@/features/memberships/services';
import { memberTypeAdminService } from '@/features/profile/services';
import type { AdminWorkspaceAccess } from './adminWorkspaceTypes';
import { useAdminTranslations } from './adminLocalization';
import {
  adminDestinationPlugin,
  type AdminArea,
  type AdminDestination,
} from './adminNavigation';
import { AdminShell } from './AdminShell';

const AdminPermissionWorkspace = dynamic(() => import('./AdminPermissionWorkspace').then((loaded) => loaded.AdminPermissionWorkspace), { loading: WorkspaceLoading });
const AdminDashboard = dynamic(() => import('./AdminDashboard').then((loaded) => loaded.AdminDashboard), { loading: WorkspaceLoading });
const ContentEditorWorkspace = dynamic(() => import('./ContentWorkspace').then((loaded) => loaded.ContentEditorWorkspace), { loading: WorkspaceLoading });
const ContentListWorkspace = dynamic(() => import('./ContentWorkspace').then((loaded) => loaded.ContentListWorkspace), { loading: WorkspaceLoading });
const CommentsWorkspace = dynamic(() => import('@/comments/CommentsWorkspace').then((loaded) => loaded.CommentsWorkspace), { loading: WorkspaceLoading });
const CustomiserWorkspace = dynamic(() => import('./CustomiserWorkspace').then((loaded) => loaded.CustomiserWorkspace), { loading: WorkspaceLoading });
const DatabaseWorkspace = dynamic(() => import('./DatabaseWorkspace').then((loaded) => loaded.DatabaseWorkspace), { loading: WorkspaceLoading });
const TaskQueueWorkspace = dynamic(() => import('./TaskQueueWorkspace').then((loaded) => loaded.TaskQueueWorkspace), { loading: WorkspaceLoading });
const FormEditorWorkspace = dynamic(() => import('@/features/forms/FormEditorWorkspace').then((loaded) => loaded.FormEditorWorkspace), { loading: WorkspaceLoading });
const FormsWorkspace = dynamic(() => import('@/features/forms/FormsWorkspace').then((loaded) => loaded.FormsWorkspace), { loading: WorkspaceLoading });
const FormSubmissionsWorkspace = dynamic(() => import('@/features/forms/FormSubmissionsWorkspace').then((loaded) => loaded.FormSubmissionsWorkspace), { loading: WorkspaceLoading });
const MediaWorkspace = dynamic(() => import('./MediaWorkspace').then((loaded) => loaded.MediaWorkspace), { loading: WorkspaceLoading });
const NetworkMemberTypesWorkspace = dynamic(() => import('@/features/profile/MemberTypesWorkspace').then((loaded) => loaded.NetworkMemberTypesWorkspace), { loading: WorkspaceLoading });
const NetworkUserMembershipPlansWorkspace = dynamic(() => import('@/features/memberships/UserMembershipPlansWorkspace').then((loaded) => loaded.NetworkUserMembershipPlansWorkspace), { loading: WorkspaceLoading });
const NetworkUserMembershipsWorkspace = dynamic(() => import('@/features/memberships/UserMembershipsWorkspace').then((loaded) => loaded.NetworkUserMembershipsWorkspace), { loading: WorkspaceLoading });
const NetworkSettingsWorkspace = dynamic(() => import('./NetworkSettingsWorkspace').then((loaded) => loaded.NetworkSettingsWorkspace), { loading: WorkspaceLoading });
const NotificationDeliveryWorkspace = dynamic(() => import('./NotificationDeliveryWorkspace').then((loaded) => loaded.NotificationDeliveryWorkspace), { loading: WorkspaceLoading });
const NetworkSitesWorkspace = dynamic(() => import('./NetworkSitesWorkspace').then((loaded) => loaded.NetworkSitesWorkspace), { loading: WorkspaceLoading });
const NetworkUsersWorkspace = dynamic(() => import('./UserWorkspaces').then((loaded) => loaded.NetworkUsersWorkspace), { loading: WorkspaceLoading });
const PluginsWorkspace = dynamic(() => import('./PluginsWorkspace').then((loaded) => loaded.PluginsWorkspace), { loading: WorkspaceLoading });
const ThemesWorkspace = dynamic(() => import('./ThemesWorkspace').then((loaded) => loaded.ThemesWorkspace), { loading: WorkspaceLoading });
const LanguagesWorkspace = dynamic(() => import('./LanguagesWorkspace').then((loaded) => loaded.LanguagesWorkspace), { loading: WorkspaceLoading });
const PermalinkSettingsWorkspace = dynamic(() => import('./PermalinkSettingsWorkspace').then((loaded) => loaded.PermalinkSettingsWorkspace), { loading: WorkspaceLoading });
const PostTypesWorkspace = dynamic(() => import('./PostTypesWorkspace').then((loaded) => loaded.PostTypesWorkspace), { loading: WorkspaceLoading });
const PostFieldsWorkspace = dynamic(() => import('./PostFieldsWorkspace').then((loaded) => loaded.PostFieldsWorkspace), { loading: WorkspaceLoading });
const PlatformNetworksWorkspace = dynamic(() => import('./PlatformWorkspaces').then((loaded) => loaded.PlatformNetworksWorkspace), { loading: WorkspaceLoading });
const PlatformMemberTypesWorkspace = dynamic(() => import('@/features/profile/MemberTypesWorkspace').then((loaded) => loaded.PlatformMemberTypesWorkspace), { loading: WorkspaceLoading });
const PlatformNetworkSubscriptionsWorkspace = dynamic(() => import('@/features/memberships/NetworkSubscriptionsWorkspace').then((loaded) => loaded.PlatformNetworkSubscriptionsWorkspace), { loading: WorkspaceLoading });
const PlatformSitesWorkspace = dynamic(() => import('./PlatformWorkspaces').then((loaded) => loaded.PlatformSitesWorkspace), { loading: WorkspaceLoading });
const PlatformSettingsWorkspace = dynamic(() => import('./PlatformSettingsWorkspace').then((loaded) => loaded.PlatformSettingsWorkspace), { loading: WorkspaceLoading });
const ProfileFieldsWorkspace = dynamic(() => import('@/features/profile/ProfileFieldsWorkspace').then((loaded) => loaded.ProfileFieldsWorkspace), { loading: WorkspaceLoading });
const PlatformUsersWorkspace = dynamic(() => import('./UserWorkspaces').then((loaded) => loaded.PlatformUsersWorkspace), { loading: WorkspaceLoading });
const RolesWorkspace = dynamic(() => import('./RolesWorkspace').then((loaded) => loaded.RolesWorkspace), { loading: WorkspaceLoading });
const ScopedDashboard = dynamic(() => import('./ScopedDashboard').then((loaded) => loaded.ScopedDashboard), { loading: WorkspaceLoading });
const SiteSettingsWorkspace = dynamic(() => import('./SiteSettingsWorkspace').then((loaded) => loaded.SiteSettingsWorkspace), { loading: WorkspaceLoading });
const SiteBehaviorSettingsWorkspace = dynamic(() => import('./SiteBehaviorSettingsWorkspace').then((loaded) => loaded.SiteBehaviorSettingsWorkspace), { loading: WorkspaceLoading });
const SiteInformationalSettingsWorkspace = dynamic(() => import('./SiteBehaviorSettingsWorkspace').then((loaded) => loaded.SiteInformationalSettingsWorkspace), { loading: WorkspaceLoading });
const SiteConnectionsWorkspace = dynamic(() => import('./SiteConnectionsWorkspace').then((loaded) => loaded.SiteConnectionsWorkspace), { loading: WorkspaceLoading });
const LanguageSettingsWorkspace = dynamic(() => import('./LanguageSettingsWorkspace').then((loaded) => loaded.LanguageSettingsWorkspace), { loading: WorkspaceLoading });
const SiteUsersWorkspace = dynamic(() => import('./SiteUsersWorkspace').then((loaded) => loaded.SiteUsersWorkspace), { loading: WorkspaceLoading });
const TaxonomyWorkspace = dynamic(() => import('./TaxonomyWorkspace').then((loaded) => loaded.TaxonomyWorkspace), { loading: WorkspaceLoading });
const UserEditorWorkspace = dynamic(() => import('./UserEditorWorkspaces').then((loaded) => loaded.UserEditorWorkspace), { loading: WorkspaceLoading });

function WorkspaceLoading() {
  const __ = useAdminTranslations();
  return (
    <div className="space-y-3" aria-busy="true" aria-label={__('Loading workspace')}>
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
  const profilePlugin = useAdminPlugin(
    'profile',
    area === 'platform' ? { scope_type: 'platform' } : { scope_type: 'network' },
    { enabled: area === 'platform' || area === 'network', retry: false },
  );
  const membershipsPlugin = useAdminPlugin(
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
  // Use the platform interaction instead of nesting another shell around the iframe.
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

  const profileEnabled = profilePlugin.data?.effective_state === 'enabled';
  const membershipsEnabled = membershipsPlugin.data?.effective_state === 'enabled';

  const destinationPlugin = adminDestinationPlugin(destination);
  const content = destinationPlugin === 'profile' && (area === 'platform' || area === 'network')
    ? pluginWorkspace(
        {
          loading: profilePlugin.isLoading,
          error: profilePlugin.data ? null : profilePlugin.error,
          enabled: profileEnabled,
          unavailableTitle: 'Profiles unavailable',
          inactiveDescription: 'Activate the Profile Plugin for this scope to manage Types and Fields.',
          onRetry: () => profilePlugin.refetch(),
          workspace: () => area === 'platform'
          ? platformContent(destination, roleKey, settingsSection, adminAccess)
          : networkContent(destination, roleKey, settingsSection, adminAccess),
        },
      )
    : destinationPlugin === 'memberships' && area === 'network'
      ? pluginWorkspace(
          {
            loading: membershipsPlugin.isLoading,
            error: membershipsPlugin.data ? null : membershipsPlugin.error,
            enabled: membershipsEnabled,
            unavailableTitle: 'Membership unavailable',
            inactiveDescription: 'Activate the Membership Plugin for this Network to manage Plans and Memberships.',
            onRetry: () => membershipsPlugin.refetch(),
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

function pluginWorkspace({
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
      <PluginWorkspaceError unavailableTitle={unavailableTitle} onRetry={onRetry} />
    );
  }
  if (enabled) return workspace();
  return <AdminPermissionWorkspace title={unavailableTitle} description={inactiveDescription} />;
}

function PluginWorkspaceError({ unavailableTitle, onRetry }: { unavailableTitle: string; onRetry: () => void }) {
  const __ = useAdminTranslations();
  return (
    <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5">
      <ErrorState className="my-0" title={__('{title} — Plugin status could not be loaded', { title: __(unavailableTitle) })} onRetry={onRetry} />
    </main>
  );
}

type SettingsSection = 'general' | 'writing' | 'reading' | 'discussion' | 'media' | 'privacy' | 'language' | 'permalinks' | 'notifications';

function siteContent(destination: AdminDestination, roleKey?: string, contentId?: string, createContent = false, taxonomy?: 'category' | 'tag', settingsSection: SettingsSection = 'general', formId?: string, formsSection: 'definition' | 'submissions' = 'definition', postType?: string) {
  if (destination === 'comments') return <CommentsWorkspace />;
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
  if (destination === 'plugins') return <PluginsWorkspace scopeType="site" />;
  if (destination === 'themes') return <ThemesWorkspace scopeType="site" />;
  if (destination === 'languages') return <LanguagesWorkspace scopeType="site" />;
  if (destination === 'roles') {
    return <RolesWorkspace area="site" roleKey={roleKey} />;
  }
  if (destination === 'media') {
    return <MediaWorkspace />;
  }
  if (destination === 'users') {
    return <SiteUsersWorkspace />;
  }
  if (destination === 'post-types') return <PostTypesWorkspace />;
  if (destination === 'post-fields') return <PostFieldsWorkspace />;
  if (destination === 'connections') return <SiteConnectionsWorkspace />;
  if (destination === 'settings') {
    if (settingsSection === 'writing' || settingsSection === 'reading' || settingsSection === 'discussion') return <SiteBehaviorSettingsWorkspace section={settingsSection} />;
    if (settingsSection === 'media' || settingsSection === 'privacy') return <SiteInformationalSettingsWorkspace section={settingsSection} />;
    if (settingsSection === 'permalinks') return <PermalinkSettingsWorkspace />;
    if (settingsSection === 'language') return <LanguageSettingsWorkspace />;
    return <SiteSettingsWorkspace />;
  }
  return <AdminPermissionWorkspace title="Site workspace unavailable" description="This destination does not belong to Site administration." />;
}

function networkContent(destination: AdminDestination, roleKey: string | undefined, settingsSection: SettingsSection, adminAccess: AdminWorkspaceAccess) {
  if (destination === 'dashboard') {
    return <ScopedDashboard area="network" />;
  }
  if (destination === 'plugins') return <PluginsWorkspace scopeType="network" />;
  if (destination === 'themes') return <ThemesWorkspace scopeType="network" />;
  if (destination === 'languages') return <LanguagesWorkspace scopeType="network" />;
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
    plugins: <PluginsWorkspace scopeType="platform" />,
    themes: <ThemesWorkspace scopeType="platform" />,
    languages: <LanguagesWorkspace scopeType="platform" />,
    roles: <RolesWorkspace area="platform" roleKey={roleKey} />,
    'profile-fields': <ProfileFieldsWorkspace area="platform" />,
    'network-subscriptions': <PlatformNetworkSubscriptionsWorkspace access={adminAccess} service={networkSubscriptionAdminService} />,
    database: <DatabaseWorkspace />,
    tasks: <TaskQueueWorkspace />,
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
