import { FieldGroupsService, FieldRuntime } from './field/index.ts';
import { ActiveLanguagesService } from './languages/service.ts';
import { AdminLanguageService } from './languages/admin-service.ts';
import { compiledLanguageRegistry } from './languages/registry.ts';
import { LanguageCatalogService } from './languages/catalog-service.ts';
import { AccessibleNetworksService } from './networks/service.ts';
import { compiledPluginRegistry } from './plugins/registry.ts';
import { AdminPluginService } from './plugins/admin-service.ts';
import { compiledThemeRegistry } from './themes/registry.ts';
import { AdminThemeService } from './themes/admin-service.ts';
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
import { AdminRoleService, PostgreSQLAdminRoleRepository } from './admin-control/index.ts';
import { createFormsRegistration } from '../plugins/forms/runtime.ts';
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
import { createProfileRegistration } from '../plugins/profile/runtime.ts';
import { createMembershipsRegistration } from '../plugins/memberships/runtime.ts';
import { createLanguageMarketplaceClientService, createPluginMarketplaceClientService, createThemeMarketplaceClientService } from './extension-installation/runtime.ts';
import { CommentsService, PostgreSQLCommentRepository } from './comments/index.ts';
import { DefaultFeaturedMediaService, PostgresFeaturedMediaRepository } from './featured-media/index.ts';
import { PostFieldValuesService, SitePostTypeService } from './post-type/index.ts';
import { TranslationService } from './languages/translation-service.ts';

export type PublicRuntime = Awaited<ReturnType<typeof createPublicRuntime>>;

type PublicRuntimeState = typeof globalThis & {
  platformPublicRuntime?: Promise<PublicRuntime>;
};

export function publicRuntime(): Promise<PublicRuntime> {
  const state = globalThis as PublicRuntimeState;
  state.platformPublicRuntime ??= createPublicRuntime();
  return state.platformPublicRuntime;
}

async function createPublicRuntime() {
  const plugins = compiledPluginRegistry();
  const themes = compiledThemeRegistry();
  const languageRegistry = compiledLanguageRegistry();
  const hooks = createCoreHooks(plugins.coreHookRegistrations());
  const field = new FieldRuntime(hooks);
  const languages = new ActiveLanguagesService(languageRegistry.manifests(), undefined, undefined, hooks);
  const roleRegistry = new RoleCapabilityRegistry(plugins.roleContributions());
  const authorization = new RoleAuthorizationService(roleRegistry, new PostgreSQLRolePolicyStore());
  const pluginManifests = plugins.manifests();
  const forms = createFormsRegistration(authorization, hooks, pluginManifests);
  const profile = createProfileRegistration(authorization, field, pluginManifests);
  const memberships = createMembershipsRegistration(authorization, pluginManifests, profile.eligibility);
  const pluginMarketplace = createPluginMarketplaceClientService();
  const themeMarketplace = createThemeMarketplaceClientService();
  const languageMarketplace = createLanguageMarketplaceClientService();
  const sitePostTypes = new SitePostTypeService(plugins);
  const blocks = new DefaultBlockService(new PostgresBlockRepository(), plugins.blocks(), plugins, authorization, hooks, sitePostTypes);
  const adminRoles = new AdminRoleService(roleRegistry, new PostgreSQLAdminRoleRepository());
  const channelDrivers = coreNotificationDrivers(plugins.notificationDriverRegistrations(), process.env);
  const channelConnections = managedChannelConnections(plugins.managedConnectionRegistrations(), process.env);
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
    translations: new TranslationService(),
    languageCatalogs: new LanguageCatalogService(languages, languageRegistry),
    posts: new PublicPostService(new PublishedPostRepository(), plugins, languages, hooks, sitePostTypes),
    comments: new CommentsService(
      new PostgreSQLCommentRepository(),
      authorization,
      plugins,
      notificationDelivery,
      {
        filterPublicList: (value, tenant, postId, input) => hooks.applyFilters('core.comments.public.list', value, tenant, postId, input),
        filterBeforeSubmit: (value, tenant, actor, postId) => hooks.applyFilters('core.comments.before_submit', value, tenant, actor, postId),
        commentSubmitted: (tenant, actor, comment) => hooks.doAction('core.comments.submitted', tenant, actor, comment),
        commentUpdated: (tenant, actor, comment) => hooks.doAction('core.comments.updated', tenant, actor, comment),
        commentModerated: (tenant, actor, comment) => hooks.doAction('core.comments.moderated', tenant, actor, comment),
        commentDeleted: (tenant, actor, commentId) => hooks.doAction('core.comments.deleted', tenant, actor, commentId),
      },
      sitePostTypes,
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
    pluginMarketplace,
    themeMarketplace,
    languageMarketplace,
    authorization,
    settings: new SettingsService(new SettingsRepository(), hooks),
    adminPosts: new DefaultAdminPostService(
      new PostgresAdminPostRepository(),
      authorization,
      plugins,
      languages,
      hooks,
      sitePostTypes,
    ),
    sitePostTypes,
    postFieldValues: new PostFieldValuesService(sitePostTypes, authorization, field),
    adminTerms: new DefaultAdminTermService(new PostgresAdminTermRepository(), authorization, languages, hooks),
    featuredMedia: new DefaultFeaturedMediaService(
      new PostgresFeaturedMediaRepository(),
      plugins,
      authorization,
      {
        filterGet: (value, tenant, actor, postId) => hooks.applyFilters('core.featured_media.get', value, tenant, actor, postId),
        filterBeforeSave: (value, tenant, actor, postId) => hooks.applyFilters('core.featured_media.before_save', value, tenant, actor, postId),
        saved: (tenant, actor, media) => hooks.doAction('core.featured_media.saved', tenant, actor, media),
        deleted: (tenant, actor, postId) => hooks.doAction('core.featured_media.deleted', tenant, actor, postId),
      },
      sitePostTypes,
    ),
    blocks,
    dashboard: new PlatformDashboardService(),
    databaseReport: new PlatformDatabaseReportService(),
    platformUsers: new PlatformUserDirectoryService(undefined, adminRoles),
    networkManagement: new NetworkManagementService(),
    assets: new AdminAssetMutationService(),
    networkSites: new AdminNetworkSiteReadService(),
    adminRoles,
    adminPlugins: new AdminPluginService(plugins, undefined, hooks),
    adminThemes: new AdminThemeService(themes.manifests(), undefined, hooks),
    adminLanguages: new AdminLanguageService(languageRegistry.manifests(), undefined, hooks),
  });
}
