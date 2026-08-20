import { FieldGroupsService } from './fields/service.ts';
import { ActiveLanguagesService } from './languages/service.ts';
import { AccessibleNetworksService } from './networks/service.ts';
import { compiledPackageCatalog } from './packages/catalog.ts';
import { PublishedPostRepository } from './posts/repository.ts';
import { PublicPostService } from './posts/service.ts';
import { UserDirectoryService } from './users/service.ts';
import { RoleCapabilityRegistry, RoleAuthorizationService, PostgreSQLRolePolicyStore } from './roles/index.ts';

export type PublicRuntime = ReturnType<typeof createPublicRuntime>;

let runtime: PublicRuntime | undefined;

export function publicRuntime(): PublicRuntime {
  runtime ??= createPublicRuntime();
  return runtime;
}

function createPublicRuntime() {
  const catalog = compiledPackageCatalog();
  const languages = new ActiveLanguagesService(catalog.languages());
  return Object.freeze({
    users: new UserDirectoryService(),
    networks: new AccessibleNetworksService(),
    fields: new FieldGroupsService(),
    languages,
    posts: new PublicPostService(new PublishedPostRepository(), catalog, languages),
    authorization: new RoleAuthorizationService(
      new RoleCapabilityRegistry(),
      new PostgreSQLRolePolicyStore(),
    ),
  });
}
