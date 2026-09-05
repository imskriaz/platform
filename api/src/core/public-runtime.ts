import { FieldGroupsService, FieldRuntime } from './field/index.ts';
import { ActiveLanguagesService } from './languages/service.ts';
import { AdminLanguageService } from './languages/admin-service.ts';
import { reconciledLanguageRegistry, type LanguageRegistry } from './languages/registry.ts';
import { LanguageCatalogService } from './languages/catalog-service.ts';
import { AccessibleNetworksService } from './networks/service.ts';
import { reconciledPluginRegistry, type CompiledPluginRegistry } from './plugins/registry.ts';
import { PostgreSQLPluginActivationRepository } from './plugins/activation.ts';
import { AdminPluginService } from './plugins/admin-service.ts';
import { reconciledThemeRegistry, type ThemeRegistry } from './themes/registry.ts';
import { AdminThemeService } from './themes/admin-service.ts';
import { PublishedPostRepository } from './posts/repository.ts';
import { PublicPostService } from './posts/service.ts';
import { createCoreHooks } from './extensions/core-hooks.ts';
import { NotificationRepository, NotificationService } from './notifications/index.ts';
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

export type PublicRuntime = Awaited<ReturnType<typeof createPublicRuntime>>;

const EXTENSION_RUNTIME_REFRESH_INTERVAL_MS = 60_000;
const EXTENSION_RUNTIME_REFRESH_RETRY_MS = 5_000;

type ExtensionRuntimeSnapshot = Readonly<{
  plugins: CompiledPluginRegistry;
  themes: ThemeRegistry;
  languages: LanguageRegistry;
  fingerprint: string;
}>;

type InstalledPublicRuntime = Readonly<{
  runtime: PublicRuntime;
  fingerprint: string;
}>;

type PublicRuntimeState = typeof globalThis & {
  platformPublicRuntime?: Promise<InstalledPublicRuntime>;
  platformPublicRuntimeRefresh?: Promise<void>;
  platformPublicRuntimeRefreshAt?: number;
};

export async function publicRuntime(): Promise<PublicRuntime> {
  const state = globalThis as PublicRuntimeState;
  if (!state.platformPublicRuntime) {
    const pending = initializePublicRuntime();
    state.platformPublicRuntime = pending;
    pending.catch(() => {
      if (state.platformPublicRuntime === pending) state.platformPublicRuntime = undefined;
    });
  }
  const installed = await state.platformPublicRuntime;
  schedulePublicRuntimeRefresh(state);
  return installed.runtime;
}

async function initializePublicRuntime(): Promise<InstalledPublicRuntime> {
  const snapshot = await loadExtensionRuntimeSnapshot();
  const runtime = await createPublicRuntime(snapshot);
  installNotificationDelivery(runtime.notificationDelivery);
  const state = globalThis as PublicRuntimeState;
  state.platformPublicRuntimeRefreshAt = Date.now() + EXTENSION_RUNTIME_REFRESH_INTERVAL_MS;
  return Object.freeze({ runtime, fingerprint: snapshot.fingerprint });
}

function schedulePublicRuntimeRefresh(state: PublicRuntimeState): void {
  if (state.platformPublicRuntimeRefresh || Date.now() < (state.platformPublicRuntimeRefreshAt ?? 0)) return;
  state.platformPublicRuntimeRefreshAt = Date.now() + EXTENSION_RUNTIME_REFRESH_INTERVAL_MS;
  const refresh = refreshPublicRuntime(state).catch(() => {
    state.platformPublicRuntimeRefreshAt = Date.now() + EXTENSION_RUNTIME_REFRESH_RETRY_MS;
    console.error('Extension runtime refresh failed; the last-known-good snapshot remains active.');
  }).finally(() => {
    if (state.platformPublicRuntimeRefresh === refresh) state.platformPublicRuntimeRefresh = undefined;
  });
  state.platformPublicRuntimeRefresh = refresh;
}

async function refreshPublicRuntime(state: PublicRuntimeState): Promise<void> {
  const snapshot = await loadExtensionRuntimeSnapshot();
  const current = await state.platformPublicRuntime!;
  if (snapshot.fingerprint === current.fingerprint) return;
  const runtime = await createPublicRuntime(snapshot);
  const installed = Object.freeze({ runtime, fingerprint: snapshot.fingerprint });
  state.platformPublicRuntime = Promise.resolve(installed);
  installNotificationDelivery(runtime.notificationDelivery);
}

async function loadExtensionRuntimeSnapshot(): Promise<ExtensionRuntimeSnapshot> {
  const plugins = await reconciledPluginRegistry();
  const themes = await reconciledThemeRegistry();
  const languages = await reconciledLanguageRegistry();
  return Object.freeze({
    plugins,
    themes,
    languages,
    fingerprint: extensionRuntimeFingerprint(
      plugins.manifests(),
      themes.manifests(),
      languages.manifests(),
    ),
  });
}

export function extensionRuntimeFingerprint(
  plugins: ReadonlyArray<Readonly<{ key: string; version: string }>>,
  themes: ReadonlyArray<Readonly<{ key: string; version: string }>>,
  languages: ReadonlyArray<Readonly<{ key: string; version: string }>>,
): string {
  return JSON.stringify([plugins, themes, languages].map((manifests) => (
    manifests.map(({ key, version }) => [key, version]).sort(([left], [right]) => left!.localeCompare(right!))
  )));
}

async function createPublicRuntime(snapshot: ExtensionRuntimeSnapshot) {
  const { plugins, themes, languages: languageRegistry } = snapshot;
  const hooks = createCoreHooks(plugins.coreHookRegistrations());
  const field = new FieldRuntime(hooks);
  const languages = new ActiveLanguagesService(languageRegistry.manifests(), undefined, undefined, hooks);
  const roleRegistry = new RoleCapabilityRegistry(plugins.roleContributions());
  const authorization = new RoleAuthorizationService(roleRegistry, new PostgreSQLRolePolicyStore());
  const pluginManifests = plugins.manifests();
  const pluginActivation = new PostgreSQLPluginActivationRepository(pluginManifests);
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
  const authentication = new AuthenticationService(
    undefined,
    process.env,
    undefined,
    () => notificationDelivery,
  );
  return Object.freeze({
    profileDirectory: profile.directory,
    profileMember: profile.memberProfile,
    profileValues: profile.profileValues,
    profileConnections: profile.connections,
    networks: new AccessibleNetworksService(undefined, undefined, hooks),
    fields: new FieldGroupsService(undefined, undefined, hooks),
    field,
    profileFields: profile.profileFields,
    profileActivation: profile.activation,
    languages,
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
    pluginContracts: plugins.contracts(),
    pluginLifecycle: plugins.lifecycle(),
    settings: new SettingsService(new SettingsRepository(undefined, languageRegistry.manifests()), pluginActivation, hooks),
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
    networkManagement: new NetworkManagementService(undefined, undefined, languageRegistry.manifests()),
    assets: new AdminAssetMutationService(),
    networkSites: new AdminNetworkSiteReadService(),
    adminRoles,
    adminPlugins: new AdminPluginService(plugins, undefined, hooks),
    adminThemes: new AdminThemeService(themes.manifests(), undefined, hooks),
    adminLanguages: new AdminLanguageService(languageRegistry.manifests(), undefined, hooks),
  });
}
