import { FieldGroupsService, FieldRuntime } from './field/index.ts';
import { ActiveLanguagesService } from './languages/service.ts';
import { AccessibleNetworksService } from './networks/service.ts';
import { loadCompiledPackageCatalog } from './package-marketplace/installed-loader.ts';
import { PublishedPostRepository } from './posts/repository.ts';
import { PublicPostService } from './posts/service.ts';
import { createCoreHooks } from './extensions/core-hooks.ts';
import { NotificationRepository, NotificationService } from './notifications/index.ts';
import { UserDirectoryService } from './users/service.ts';
import { RoleCapabilityRegistry, RoleAuthorizationService, PostgreSQLRolePolicyStore } from './roles/index.ts';
import { SettingsRepository, SettingsService } from './settings/index.ts';
import {
  DefaultAdminPostService,
  DefaultAdminTermService,
  PostgresAdminPostRepository,
  PostgresAdminTermRepository,
} from './admin-content/index.ts';
import { PlatformDashboardService } from './admin-platform/index.ts';
import { PlatformDatabaseReportService } from './admin-platform/database-report.ts';
import { PlatformUserDirectoryService } from './admin-platform/users.ts';
import { NetworkManagementService } from './admin-platform/network-management.ts';
import { AdminAssetMutationService, AdminNetworkSiteReadService } from './admin-assets-network/index.ts';
import { AdminPackageService, AdminRoleService, PostgreSQLAdminPackageRepository, PostgreSQLAdminRoleRepository } from './admin-roles-packages/index.ts';
import { createFormsRegistration } from '../modules/forms/runtime.ts';
import { DefaultBlockService, PostgresBlockRepository } from './blocks/index.ts';
import { ChannelConfigurationService } from './channels/configuration.ts';
import {
  coreNotificationDrivers,
  installNotificationDelivery,
  managedChannelConnections,
  NotificationDeliveryRepository,
  NotificationDeliveryService,
} from './channels/index.ts';
import { AuthenticationService } from './auth/service.ts';
import { createProfileRegistration } from '../modules/profile/runtime.ts';
import { createMembershipsRegistration } from '../modules/memberships/runtime.ts';
import { createMarketplaceClientService } from './package-marketplace/runtime.ts';
import { CommentsService, PostgreSQLCommentRepository } from './comments/index.ts';
import { DefaultFeaturedMediaService, PostgresFeaturedMediaRepository } from './featured-media/index.ts';

export type PublicRuntime = Awaited<ReturnType<typeof createPublicRuntime>>;

type PublicRuntimeState = typeof globalThis & {
  alumniCommonsPublicRuntime?: Promise<PublicRuntime>;
};

export function publicRuntime(): Promise<PublicRuntime> {
  const state = globalThis as PublicRuntimeState;
  state.alumniCommonsPublicRuntime ??= createPublicRuntime();
  return state.alumniCommonsPublicRuntime;
}

async function createPublicRuntime() {
  const catalog = await loadCompiledPackageCatalog();
  const hooks = createCoreHooks(catalog.coreHookRegistrations());
  const field = new FieldRuntime(hooks);
  const languages = new ActiveLanguagesService(catalog.languages(), undefined, undefined, hooks);
  const roleRegistry = new RoleCapabilityRegistry(catalog.roleContributions());
  const authorization = new RoleAuthorizationService(roleRegistry, new PostgreSQLRolePolicyStore());
  const manifests = catalog.manifests();
  const forms = createFormsRegistration(authorization, hooks, manifests);
  const profile = createProfileRegistration(authorization, field, manifests);
  const memberships = createMembershipsRegistration(authorization, manifests, profile.eligibility);
  const marketplace = createMarketplaceClientService();
  const blocks = new DefaultBlockService(new PostgresBlockRepository(), catalog.blocks(), catalog, authorization, hooks);
  const adminRoles = new AdminRoleService(roleRegistry, new PostgreSQLAdminRoleRepository());
  const channelDrivers = coreNotificationDrivers(catalog.notificationDriverRegistrations(), process.env);
  const channelConnections = managedChannelConnections(catalog.managedConnectionRegistrations(), process.env);
  const notificationDelivery = new NotificationDeliveryService(
    new NotificationDeliveryRepository(),
    channelDrivers,
    process.env,
    undefined,
    hooks,
  );
  installNotificationDelivery(notificationDelivery);
  const authentication = new AuthenticationService(
    undefined,
    process.env,
    undefined,
    () => notificationDelivery,
  );
  return Object.freeze({
    users: new UserDirectoryService(undefined, undefined, hooks),
    networks: new AccessibleNetworksService(undefined, undefined, hooks),
    fields: new FieldGroupsService(undefined, undefined, hooks),
    field,
    profileFields: profile.profileFields,
    profileActivation: profile.activation,
    languages,
    posts: new PublicPostService(new PublishedPostRepository(), catalog, languages, hooks),
    comments: new CommentsService(
      new PostgreSQLCommentRepository(),
      authorization,
      catalog,
      notificationDelivery,
      {
        filterPublicList: (value, tenant, postId, input) => hooks.applyFilters('core.comments.public.list', value, tenant, postId, input),
        filterBeforeSubmit: (value, tenant, actor, postId) => hooks.applyFilters('core.comments.before_submit', value, tenant, actor, postId),
        commentSubmitted: (tenant, actor, comment) => hooks.doAction('core.comments.submitted', tenant, actor, comment),
        commentUpdated: (tenant, actor, comment) => hooks.doAction('core.comments.updated', tenant, actor, comment),
        commentModerated: (tenant, actor, comment) => hooks.doAction('core.comments.moderated', tenant, actor, comment),
        commentDeleted: (tenant, actor, commentId) => hooks.doAction('core.comments.deleted', tenant, actor, commentId),
      },
    ),
    notifications: new NotificationService(new NotificationRepository(), hooks),
    channelConfigurations: new ChannelConfigurationService(
      undefined,
      channelDrivers,
      process.env,
      channelConnections,
    ),
    channelConnections,
    notificationDelivery,
    authentication,
    forms: forms.service,
    memberTypes: profile.memberTypes,
    networkPlans: memberships.networkPlans,
    networkSubscriptions: memberships.networkSubscriptions,
    userMembershipPlans: memberships.userMembershipPlans,
    userMemberships: memberships.userMemberships,
    marketplace,
    authorization,
    settings: new SettingsService(new SettingsRepository(), hooks),
    adminPosts: new DefaultAdminPostService(
      new PostgresAdminPostRepository(),
      authorization,
      catalog,
      languages,
      hooks,
    ),
    adminTerms: new DefaultAdminTermService(new PostgresAdminTermRepository(), authorization, hooks),
    featuredMedia: new DefaultFeaturedMediaService(
      new PostgresFeaturedMediaRepository(),
      catalog,
      authorization,
      {
        filterGet: (value, tenant, actor, postId) => hooks.applyFilters('core.featured_media.get', value, tenant, actor, postId),
        filterBeforeSave: (value, tenant, actor, postId) => hooks.applyFilters('core.featured_media.before_save', value, tenant, actor, postId),
        saved: (tenant, actor, media) => hooks.doAction('core.featured_media.saved', tenant, actor, media),
        deleted: (tenant, actor, postId) => hooks.doAction('core.featured_media.deleted', tenant, actor, postId),
      },
    ),
    blocks,
    dashboard: new PlatformDashboardService(),
    databaseReport: new PlatformDatabaseReportService(),
    platformUsers: new PlatformUserDirectoryService(undefined, adminRoles),
    networkManagement: new NetworkManagementService(),
    assets: new AdminAssetMutationService(),
    networkSites: new AdminNetworkSiteReadService(),
    adminRoles,
    adminPackages: new AdminPackageService(catalog, new PostgreSQLAdminPackageRepository(), hooks),
  });
}
