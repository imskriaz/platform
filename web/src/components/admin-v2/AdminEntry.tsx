'use client';

import { ApiError, useAdminEnvironment } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import dynamic from 'next/dynamic';
import { WebsiteNotFound } from '@/components/WebsiteNotFound';
import { canAccessAdminArea } from '@/lib/adminAccess';
import {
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
const NetworkSettingsWorkspace = dynamic(() => import('./NetworkSettingsWorkspace').then((module) => module.NetworkSettingsWorkspace), { loading: WorkspaceLoading });
const NetworkSitesWorkspace = dynamic(() => import('./NetworkSitesWorkspace').then((module) => module.NetworkSitesWorkspace), { loading: WorkspaceLoading });
const NetworkUsersWorkspace = dynamic(() => import('./UserWorkspaces').then((module) => module.NetworkUsersWorkspace), { loading: WorkspaceLoading });
const PackagesWorkspace = dynamic(() => import('./PackagesWorkspace').then((module) => module.PackagesWorkspace), { loading: WorkspaceLoading });
const PermalinkSettingsWorkspace = dynamic(() => import('./PermalinkSettingsWorkspace').then((module) => module.PermalinkSettingsWorkspace), { loading: WorkspaceLoading });
const PlatformNetworksWorkspace = dynamic(() => import('./PlatformWorkspaces').then((module) => module.PlatformNetworksWorkspace), { loading: WorkspaceLoading });
const PlatformSettingsWorkspace = dynamic(() => import('./PlatformSettingsWorkspace').then((module) => module.PlatformSettingsWorkspace), { loading: WorkspaceLoading });
const ProfileFieldsWorkspace = dynamic(() => import('./ProfileFieldsWorkspace').then((module) => module.ProfileFieldsWorkspace), { loading: WorkspaceLoading });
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
  settingsSection?: 'general' | 'permalinks' | 'profile-fields';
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
    ? platformContent(destination, roleKey, settingsSection)
    : area === 'network'
      ? networkContent(destination, roleKey, settingsSection)
      : siteContent(destination, roleKey, contentId, createContent, taxonomy, settingsSection, formId, formsSection, postType);

  return (
    <AdminShell
      area={area}
      destination={destination}
      postType={postType}
      environment={environment.data}
    >
      {content}
    </AdminShell>
  );
}

function siteContent(destination: AdminDestination, roleKey?: string, contentId?: string, createContent = false, taxonomy?: 'category' | 'tag', settingsSection: 'general' | 'permalinks' | 'profile-fields' = 'general', formId?: string, formsSection: 'definition' | 'submissions' = 'definition', postType?: string) {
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

function networkContent(destination: AdminDestination, roleKey?: string, settingsSection: 'general' | 'permalinks' | 'profile-fields' = 'general') {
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
    return settingsSection === 'profile-fields' ? <ProfileFieldsWorkspace area="network" /> : <NetworkSettingsWorkspace />;
  }
  return <AdminPermissionWorkspace title="Network workspace unavailable" description="This destination does not belong to Network administration." />;
}

function platformContent(destination: AdminDestination, roleKey?: string, settingsSection: 'general' | 'permalinks' | 'profile-fields' = 'general') {
  const workspaces: Partial<Record<AdminDestination, React.ReactNode>> = {
    dashboard: <AdminDashboard />,
    networks: <PlatformNetworksWorkspace />,
    users: <PlatformUsersWorkspace />,
    packages: <PackagesWorkspace scopeType="platform" />,
    roles: <RolesWorkspace area="platform" roleKey={roleKey} />,
    database: <DatabaseWorkspace />,
    settings: settingsSection === 'profile-fields' ? <ProfileFieldsWorkspace area="platform" /> : <PlatformSettingsWorkspace />,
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
