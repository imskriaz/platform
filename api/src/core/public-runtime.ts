import { FieldGroupsService } from './fields/service.ts';
import { ProfileFieldsService } from './profile/index.ts';
import { ActiveLanguagesService } from './languages/service.ts';
import { AccessibleNetworksService } from './networks/service.ts';
import { compiledPackageCatalog } from './packages/catalog.ts';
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

export type PublicRuntime = ReturnType<typeof createPublicRuntime>;

let runtime: PublicRuntime | undefined;

export function publicRuntime(): PublicRuntime {
  runtime ??= createPublicRuntime();
  return runtime;
}

function createPublicRuntime() {
  const catalog = compiledPackageCatalog();
  const hooks = createCoreHooks();
  const languages = new ActiveLanguagesService(catalog.languages());
  const roleRegistry = new RoleCapabilityRegistry(catalog.roleContributions());
  const authorization = new RoleAuthorizationService(roleRegistry, new PostgreSQLRolePolicyStore());
  const forms = createFormsRegistration(authorization, hooks);
  const adminRoles = new AdminRoleService(roleRegistry, new PostgreSQLAdminRoleRepository());
  return Object.freeze({
    users: new UserDirectoryService(),
    networks: new AccessibleNetworksService(),
    fields: new FieldGroupsService(),
    profileFields: new ProfileFieldsService(),
    languages,
    posts: new PublicPostService(new PublishedPostRepository(), catalog, languages, hooks),
    notifications: new NotificationService(new NotificationRepository(), hooks),
    forms: forms.service,
    authorization,
    settings: new SettingsService(new SettingsRepository()),
    adminPosts: new DefaultAdminPostService(
      new PostgresAdminPostRepository(),
      authorization,
      catalog,
      languages,
    ),
    adminTerms: new DefaultAdminTermService(new PostgresAdminTermRepository(), authorization),
    dashboard: new PlatformDashboardService(),
    databaseReport: new PlatformDatabaseReportService(),
    platformUsers: new PlatformUserDirectoryService(undefined, adminRoles),
    networkManagement: new NetworkManagementService(),
    assets: new AdminAssetMutationService(),
    networkSites: new AdminNetworkSiteReadService(),
    adminRoles,
    adminPackages: new AdminPackageService(catalog, new PostgreSQLAdminPackageRepository()),
  });
}
