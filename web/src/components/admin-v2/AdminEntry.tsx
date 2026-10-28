'use client';

import { ApiError, useAdminEnvironment, useAdminPlugin, useApiInfo, type AdminEnvironment } from '@platform/api-client';
import { ErrorState } from '@platform/ui';
import { lazy, Suspense } from 'react';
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
import { AdminThemeProvider, adminThemePersistenceScope, adminThemeStyle, installedAdminThemeRegistry, useAdminThemeSelection } from '@/extensions/admin-theme';

const AdminPermissionWorkspace = lazy(() => import('./AdminPermissionWorkspace').then((loaded) => ({ default: loaded.AdminPermissionWorkspace })));
const AdminDashboard = lazy(() => import('./AdminDashboard').then((loaded) => ({ default: loaded.AdminDashboard })));
const ContentEditorWorkspace = lazy(() => import('./ContentWorkspace').then((loaded) => ({ default: loaded.ContentEditorWorkspace })));
const ContentListWorkspace = lazy(() => import('./ContentWorkspace').then((loaded) => ({ default: loaded.ContentListWorkspace })));
const CommentsWorkspace = lazy(() => import('@/comments/CommentsWorkspace').then((loaded) => ({ default: loaded.CommentsWorkspace })));
const CustomiserWorkspace = lazy(() => import('./CustomiserWorkspace').then((loaded) => ({ default: loaded.CustomiserWorkspace })));
const DatabaseWorkspace = lazy(() => import('./DatabaseWorkspace').then((loaded) => ({ default: loaded.DatabaseWorkspace })));
const TaskQueueWorkspace = lazy(() => import('./TaskQueueWorkspace').then((loaded) => ({ default: loaded.TaskQueueWorkspace })));
const FormEditorWorkspace = lazy(() => import('@platform/forms/browser/FormEditorWorkspace').then((loaded) => ({ default: loaded.FormEditorWorkspace })));
const FormsWorkspace = lazy(() => import('@platform/forms/browser/FormsWorkspace').then((loaded) => ({ default: loaded.FormsWorkspace })));
const FormSubmissionsWorkspace = lazy(() => import('@platform/forms/browser/FormSubmissionsWorkspace').then((loaded) => ({ default: loaded.FormSubmissionsWorkspace })));
const MediaWorkspace = lazy(() => import('./MediaWorkspace').then((loaded) => ({ default: loaded.MediaWorkspace })));
const NetworkMemberTypesWorkspace = lazy(() => import('@/features/profile/MemberTypesWorkspace').then((loaded) => ({ default: loaded.NetworkMemberTypesWorkspace })));
const NetworkUserMembershipPlansWorkspace = lazy(() => import('@/features/memberships/UserMembershipPlansWorkspace').then((loaded) => ({ default: loaded.NetworkUserMembershipPlansWorkspace })));
const NetworkUserMembershipsWorkspace = lazy(() => import('@/features/memberships/UserMembershipsWorkspace').then((loaded) => ({ default: loaded.NetworkUserMembershipsWorkspace })));
const NetworkSettingsWorkspace = lazy(() => import('./NetworkSettingsWorkspace').then((loaded) => ({ default: loaded.NetworkSettingsWorkspace })));
const NotificationDeliveryWorkspace = lazy(() => import('./NotificationDeliveryWorkspace').then((loaded) => ({ default: loaded.NotificationDeliveryWorkspace })));
const NetworkSitesWorkspace = lazy(() => import('./NetworkSitesWorkspace').then((loaded) => ({ default: loaded.NetworkSitesWorkspace })));
const NetworkUsersWorkspace = lazy(() => import('./UserWorkspaces').then((loaded) => ({ default: loaded.NetworkUsersWorkspace })));
const PluginsWorkspace = lazy(() => import('./PluginsWorkspace').then((loaded) => ({ default: loaded.PluginsWorkspace })));
const ThemesWorkspace = lazy(() => import('./ThemesWorkspace').then((loaded) => ({ default: loaded.ThemesWorkspace })));
const LanguagesWorkspace = lazy(() => import('./LanguagesWorkspace').then((loaded) => ({ default: loaded.LanguagesWorkspace })));
const PermalinkSettingsWorkspace = lazy(() => import('./PermalinkSettingsWorkspace').then((loaded) => ({ default: loaded.PermalinkSettingsWorkspace })));
const PostTypesWorkspace = lazy(() => import('./PostTypesWorkspace').then((loaded) => ({ default: loaded.PostTypesWorkspace })));
const PostFieldsWorkspace = lazy(() => import('./PostFieldsWorkspace').then((loaded) => ({ default: loaded.PostFieldsWorkspace })));
const PlatformNetworksWorkspace = lazy(() => import('./PlatformWorkspaces').then((loaded) => ({ default: loaded.PlatformNetworksWorkspace })));
const PlatformMemberTypesWorkspace = lazy(() => import('@/features/profile/MemberTypesWorkspace').then((loaded) => ({ default: loaded.PlatformMemberTypesWorkspace })));
const PlatformNetworkSubscriptionsWorkspace = lazy(() => import('@/features/memberships/NetworkSubscriptionsWorkspace').then((loaded) => ({ default: loaded.PlatformNetworkSubscriptionsWorkspace })));
const PlatformSitesWorkspace = lazy(() => import('./PlatformWorkspaces').then((loaded) => ({ default: loaded.PlatformSitesWorkspace })));
const PlatformSettingsWorkspace = lazy(() => import('./PlatformSettingsWorkspace').then((loaded) => ({ default: loaded.PlatformSettingsWorkspace })));
const ProfileFieldsWorkspace = lazy(() => import('@/features/profile/ProfileFieldsWorkspace').then((loaded) => ({ default: loaded.ProfileFieldsWorkspace })));
const PlatformUsersWorkspace = lazy(() => import('./UserWorkspaces').then((loaded) => ({ default: loaded.PlatformUsersWorkspace })));
const RolesWorkspace = lazy(() => import('./RolesWorkspace').then((loaded) => ({ default: loaded.RolesWorkspace })));
const ScopedDashboard = lazy(() => import('./ScopedDashboard').then((loaded) => ({ default: loaded.ScopedDashboard })));
const SiteSettingsWorkspace = lazy(() => import('./SiteSettingsWorkspace').then((loaded) => ({ default: loaded.SiteSettingsWorkspace })));
const SiteBehaviorSettingsWorkspace = lazy(() => import('./SiteBehaviorSettingsWorkspace').then((loaded) => ({ default: loaded.SiteBehaviorSettingsWorkspace })));
const SiteInformationalSettingsWorkspace = lazy(() => import('./SiteBehaviorSettingsWorkspace').then((loaded) => ({ default: loaded.SiteInformationalSettingsWorkspace })));
const SiteConnectionsWorkspace = lazy(() => import('./SiteConnectionsWorkspace').then((loaded) => ({ default: loaded.SiteConnectionsWorkspace })));
const LanguageSettingsWorkspace = lazy(() => import('./LanguageSettingsWorkspace').then((loaded) => ({ default: loaded.LanguageSettingsWorkspace })));
const SiteUsersWorkspace = lazy(() => import('./SiteUsersWorkspace').then((loaded) => ({ default: loaded.SiteUsersWorkspace })));
const TaxonomyWorkspace = lazy(() => import('./TaxonomyWorkspace').then((loaded) => ({ default: loaded.TaxonomyWorkspace })));
const UserEditorWorkspace = lazy(() => import('./UserEditorWorkspaces').then((loaded) => ({ default: loaded.UserEditorWorkspace })));

function WorkspaceLoading() {
  const __ = useAdminTranslations();
  return (
    <div className="space-y-3" aria-busy="true" aria-label={__('Loading workspace')}>
      <div className="h-7 w-48 animate-pulse rounded-[var(--site-control-radius)] bg-[var(--surface-2)]" />
      <div className="h-24 animate-pulse rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)]" />
    </div>
  );
}

function CustomiserEntry({ environment }: { environment: AdminEnvironment }) {
  const siteInfo = useApiInfo();
  const { themeKey, selectTheme } = useAdminThemeSelection({
    registry: installedAdminThemeRegistry,
    persistenceScope: adminThemePersistenceScope({ area: 'site', networkID: environment.network_id, siteID: environment.site_id }),
  });
  return <AdminThemeProvider registry={installedAdminThemeRegistry} designSystem={siteInfo.data?.design_system} themeKey={themeKey} onSelectTheme={selectTheme}>
    <div className="contents" style={adminThemeStyle(installedAdminThemeRegistry.resolve(themeKey).theme.tokens)}>
      <Suspense fallback={<WorkspaceLoading />}><CustomiserWorkspace /></Suspense>
    </div>
  </AdminThemeProvider>;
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
      <div className="grid min-h-screen place-items-center text-sm text-[var(--text-secondary)]">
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
    return <CustomiserEntry environment={environment.data} />;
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
      <Suspense fallback={<WorkspaceLoading />}>{content}</Suspense>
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
      ? <FormSubmissionsWorkspace key={formId} formId={formId} />
      : <FormEditorWorkspace key={formId} formId={formId} />;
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
