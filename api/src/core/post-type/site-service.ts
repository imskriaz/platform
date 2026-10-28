import { createHash } from 'node:crypto';
import type { PostTypeDefinition } from '@platform/api-client';
import { validateFieldSchemaDefinition, type FieldGroupDefinition } from '@platform/field';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { SiteFieldSchemaRepository } from '../field/schema-repository.ts';
import { FieldRuntime } from '../field/runtime.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { createPostTypeRegistry } from './registry.ts';
import { configurationFromRow, SitePostTypeRepository } from './site-repository.ts';
import type { PostFieldSchema, PutSitePostTypeInput, SitePostTypeConfiguration, SitePostTypeConfigurationPage } from './site-types.ts';
import type { InstalledPluginContributions } from '../plugins/contributions.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { RoleAuthorizationService, RoleCapabilityRegistry, PostgreSQLRolePolicyStore, type RoleActor } from '../roles/index.ts';
import { AdminPolicyForbiddenError } from '../admin-control/errors.ts';

const POST_TYPE_KEY = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;
const FEATURE_KEY = /^[a-z][a-z0-9]*(?:[-.][a-z0-9]+)*$/u;
const MAXIMUM_ARRAY_ITEMS = 32;

export interface CompiledPostTypeCatalog { types(): readonly PostTypeDefinition[] }
export class InvalidSitePostTypeInputError extends Error {}
export class SitePostTypeNotFoundError extends Error {}
export class SitePostTypeInUseError extends Error {}
export class SitePostFieldConflictError extends Error {}

export class SitePostTypeService {
  readonly #compiled: CompiledPostTypeCatalog;
  readonly #repository: SitePostTypeRepository;
  readonly #schemas: SiteFieldSchemaRepository;
  readonly #contributions?: InstalledPluginContributions;
  readonly #authorization: Pick<RoleAuthorizationService,'allowed'>;
  readonly #runTransaction: typeof withTransaction;
  readonly #field: FieldRuntime;

  constructor(compiled: CompiledPostTypeCatalog, repository = new SitePostTypeRepository(), schemas = new SiteFieldSchemaRepository('post', 'Post fields'), contributions?: InstalledPluginContributions, authorization?: Pick<RoleAuthorizationService,'allowed'>, runTransaction: typeof withTransaction = withTransaction, field = new FieldRuntime()) {
    this.#compiled = compiled;
    this.#repository = repository;
    this.#schemas = schemas;
    this.#contributions = contributions;
    this.#authorization = authorization ?? new RoleAuthorizationService(new RoleCapabilityRegistry(), new PostgreSQLRolePolicyStore(undefined, contributions));
    this.#runTransaction = runTransaction;
    this.#field = field;
  }

  async effectiveTypes(tenant: TenantContext, client?: PoolClient): Promise<readonly PostTypeDefinition[]> {
    return (await this.list(tenant, client)).items.filter((item) => item.active).map((item) => item.definition);
  }

  async list(tenant: TenantContext, suppliedClient?: PoolClient): Promise<SitePostTypeConfigurationPage> {
    const operation = async (client: PoolClient) => {
      const live = this.#contributions ? await this.#contributions.available({ scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, client) : new Map();
      const installed = new Set(this.#contributions?.manifests.map(({ key }) => key) ?? []);
      const rows = await this.#repository.list(client, tenant);
      const overrides = new Map(rows.map((row) => [row.post_type, configurationFromRow(row)]));
      const items: SitePostTypeConfiguration[] = [];
      for (const definition of this.#compiled.types()) {
        if (installed.has(definition.owner) && !live.has(definition.owner)) { overrides.delete(definition.key); continue; }
        const override = overrides.get(definition.key);
        if (override && (override.definition.owner !== definition.owner || override.definition.capability_key !== definition.capability_key)) throw new SitePostTypeNotFoundError();
        items.push(override ?? { definition, source: 'code', overridden: false, active: true, revision: null });
        overrides.delete(definition.key);
      }
      items.push(...[...overrides.values()].filter((item) => item.definition.owner === 'site'));
      items.sort((left, right) => left.definition.menu_order - right.definition.menu_order || left.definition.labels.name.localeCompare(right.definition.labels.name));
      return { items };
    };
    return suppliedClient ? operation(suppliedClient) : withTransaction(transactionContext(tenant), operation);
  }

  async put(tenant: TenantContext, actor: RoleActor, postType: string, input: PutSitePostTypeInput): Promise<SitePostTypeConfiguration> {
    assertPostTypeKey(postType);
    const normalized = normalizeSitePostTypeInput(postType, input);
    const compiled = this.#compiled.types().find((candidate) => candidate.key === postType);
    return this.#runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.authorizeMutation(client, tenant, actor);
      await this.guardDefinition(tenant, postType, compiled, client);
      return configurationFromRow(await this.#repository.put(client, tenant, postType, compiled, normalized));
    });
  }

  async reset(tenant: TenantContext, actor: RoleActor, postType: string, revision: string): Promise<void> {
    assertPostTypeKey(postType);
    if (!revision) throw new InvalidSitePostTypeInputError();
    const compiled = this.#compiled.types().find((candidate) => candidate.key === postType);
    await this.#runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.authorizeMutation(client, tenant, actor);
      await this.guardDefinition(tenant, postType, compiled, client);
      await lockSchemaIdentity(client, tenant, postType, false);
      if (!compiled) {
        const posts = await client.query<{ exists: boolean }>(`SELECT EXISTS (SELECT 1 FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3) AS exists`, [tenant.network_id, tenant.site_id, postType]);
        if (posts.rows[0]?.exists) throw new SitePostTypeInUseError();
        await client.query(`DELETE FROM field_groups WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND context_key = 'post' AND schema_key = $3 AND parent_group_id IS NULL`, [tenant.network_id, tenant.site_id, postType]);
      }
      await this.#repository.reset(client, tenant, postType, revision);
    });
  }

  async fieldSchema(tenant: TenantContext, postType: string, suppliedClient?: PoolClient): Promise<PostFieldSchema> {
    assertPostTypeKey(postType);
    const operation = async (client: PoolClient) => {
      await this.requireEffectiveType(tenant, postType, client);
      await lockSchemaIdentity(client, tenant, postType, true);
      const rootId = await schemaRootId(client, tenant, postType);
      if (rootId) {
        await this.#schemas.lockForRead(client, rootId);
        return this.#schemas.read(client, rootId) as Promise<PostFieldSchema>;
      }
      return emptySchema(postType);
    };
    return suppliedClient ? operation(suppliedClient) : withTransaction(transactionContext(tenant), operation);
  }

  async replaceFieldSchema(tenant: TenantContext, actor: RoleActor, postType: string, revision: string, groups: readonly FieldGroupDefinition[]): Promise<PostFieldSchema> {
    assertPostTypeKey(postType);
    const candidate = validateFieldSchemaDefinition({ context_key: 'post', schema_key: postType, revision, groups }, { contextKey: 'post', schemaKey: postType });
    this.#field.assertSupported(candidate);
    return this.#runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.authorizeMutation(client, tenant, actor);
      await this.requireEffectiveType(tenant, postType, client);
      await lockSchemaIdentity(client, tenant, postType, false);
      const rootId = await schemaRootId(client, tenant, postType);
      if (!rootId) {
        if (revision !== emptySchema(postType).revision) throw new SitePostFieldConflictError();
        return (await this.#schemas.create(client, scope(tenant), postType, candidate.groups)).schema as PostFieldSchema;
      }
      await this.#schemas.lockForWrite(client, rootId);
      const current = await this.#schemas.read(client, rootId);
      if (current.revision !== revision) throw new SitePostFieldConflictError();
      const replaced = await this.#schemas.replace(client, rootId, candidate.groups) as PostFieldSchema;
      const conflict = await client.query<{ exists: boolean }>(`
        SELECT EXISTS (
          SELECT 1
          FROM post_field_value AS value
          JOIN fields AS field ON field.id = value.field_id
          WHERE field.root_group_id = $1::BIGINT
            AND (field.status <> 'active' OR field.value_kind <> value.value_kind)
        ) AS exists
      `, [rootId]);
      if (conflict.rows[0]?.exists) throw new SitePostFieldConflictError();
      return replaced;
    });
  }

  private async requireEffectiveType(tenant: TenantContext, postType: string, client?: PoolClient): Promise<void> {
    if (!(await this.effectiveTypes(tenant, client)).some((definition) => definition.key === postType)) throw new SitePostTypeNotFoundError();
  }
  private async authorizeMutation(client: PoolClient, tenant: TenantContext, actor: RoleActor): Promise<void> {
    const { current, context } = await currentSiteRequester(client, tenant, actor, () => new AdminPolicyForbiddenError());
    if (!await this.#authorization.allowed(current, { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, 'core.settings', 'manage', context, client)) throw new AdminPolicyForbiddenError();
    await client.query("SELECT set_config('app.is_site_admin','true',true)");
  }
  private async guardDefinition(tenant: TenantContext, postType: string, compiled: PostTypeDefinition | undefined, client: PoolClient): Promise<void> {
    const installedOwner = this.#contributions?.manifests.find(({ key }) => postType.startsWith(`${key}.`));
    if (compiled) {
      if (installedOwner && !(await this.#contributions!.available({ scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, client)).has(installedOwner.key)) throw new SitePostTypeNotFoundError();
    } else if (installedOwner) throw new SitePostTypeNotFoundError();
    else {
      const current = await this.#repository.list(client, tenant);
      if (current.some((row) => row.post_type === postType && row.code_owner !== null)) throw new SitePostTypeNotFoundError();
    }
  }
}

export function normalizeSitePostTypeInput(postType: string, input: PutSitePostTypeInput): PutSitePostTypeInput {
  if (!input || (input.revision !== null && (typeof input.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(input.revision)))) throw new InvalidSitePostTypeInputError();
  const booleans = [input.active, input.public, input.hierarchical, input.show_ui, input.show_in_menu, input.show_in_nav_menus, input.show_in_admin_bar, input.show_in_rest, input.has_archive];
  if (!booleans.every((value) => typeof value === 'boolean')) throw new InvalidSitePostTypeInputError();
  if (!Number.isInteger(input.menu_order) || input.menu_order < 0 || input.menu_order > 1_000_000) throw new InvalidSitePostTypeInputError();
  if (typeof input.description !== 'string' || [...input.description].length > 4_000) throw new InvalidSitePostTypeInputError();
  if (input.menu_icon !== null && (typeof input.menu_icon !== 'string' || [...input.menu_icon].length > 512)) throw new InvalidSitePostTypeInputError();
  const labelKeys = ['name', 'singular_name', 'add_new_item', 'edit_item', 'view_item', 'search_items', 'not_found'] as const;
  if (!input.labels || Object.keys(input.labels).length !== labelKeys.length || labelKeys.some((key) => {
    const value = input.labels[key];
    return typeof value !== 'string' || !value.trim() || [...value].length > 120;
  })) throw new InvalidSitePostTypeInputError();
  if (!Array.isArray(input.editor_features) || !Array.isArray(input.taxonomies)) throw new InvalidSitePostTypeInputError();
  if (input.editor_features.length > MAXIMUM_ARRAY_ITEMS || input.taxonomies.length > MAXIMUM_ARRAY_ITEMS) throw new InvalidSitePostTypeInputError();
  if (![...input.editor_features, ...input.taxonomies].every((key) => FEATURE_KEY.test(key))) throw new InvalidSitePostTypeInputError();
  try {
    const definition = createPostTypeRegistry('site').register_post_type(postType, {
      labels: Object.fromEntries(Object.entries(input.labels).map(([key, value]) => [key, value.trim()])) as PutSitePostTypeInput['labels'], description: input.description.trim(), public: input.public,
      hierarchical: input.hierarchical, rewrite: input.rewrite_base || false,
      supports: [...new Set(input.editor_features)], taxonomies: [...new Set(input.taxonomies)],
      menu_position: input.menu_order, show_ui: input.show_ui, show_in_menu: input.show_in_menu,
      show_in_nav_menus: input.show_in_nav_menus, show_in_admin_bar: input.show_in_admin_bar,
      show_in_rest: input.show_in_rest, rest_base: input.rest_base, menu_icon: input.menu_icon,
      has_archive: input.has_archive,
    });
    return {
      revision: input.revision, active: Boolean(input.active), labels: definition.labels,
      description: definition.description ?? '', public: definition.public,
      hierarchical: definition.hierarchical, rewrite_base: definition.rewrite_base,
      editor_features: definition.editor_features, taxonomies: definition.taxonomies,
      menu_order: definition.menu_order, show_ui: definition.show_ui ?? false,
      show_in_menu: definition.show_in_menu === true, show_in_nav_menus: definition.show_in_nav_menus ?? false,
      show_in_admin_bar: definition.show_in_admin_bar ?? false, show_in_rest: definition.show_in_rest ?? false,
      rest_base: definition.rest_base ?? postType, menu_icon: definition.menu_icon ?? null,
      has_archive: definition.has_archive === true,
    };
  } catch {
    throw new InvalidSitePostTypeInputError();
  }
}

async function schemaRootId(client: PoolClient, tenant: TenantContext, postType: string): Promise<string | undefined> {
  const result = await client.query<{ id: string }>(`SELECT id::TEXT AS id FROM field_groups WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND context_key = 'post' AND schema_key = $3 AND parent_group_id IS NULL AND status = 'active' LIMIT 1`, [tenant.network_id, tenant.site_id, postType]);
  return result.rows[0]?.id;
}

async function lockSchemaIdentity(client: PoolClient, tenant: TenantContext, postType: string, shared: boolean): Promise<void> {
  const lock = shared ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock';
  await client.query(`SELECT ${lock}(hashtextextended($1::TEXT, 0))`, [`post-field-schema:${tenant.network_id}:${tenant.site_id}:${postType}`]);
}

function assertPostTypeKey(postType: string): void {
  if (!POST_TYPE_KEY.test(postType) || postType.length > 60) throw new InvalidSitePostTypeInputError();
}

function transactionContext(tenant: TenantContext, actor?: RoleActor): TransactionContext { return { networkId: tenant.network_id, siteId: tenant.site_id, ...(actor ? { userId: actor.userId, platformAdmin: actor.platformAdmin ?? false, networkAdmin: actor.networkAdmin ?? false, siteAdmin: false } : { siteAdmin: true }) }; }
function scope(tenant: TenantContext) { return { networkId: tenant.network_id, siteId: tenant.site_id }; }
function emptySchema(postType: string): PostFieldSchema {
  const document = { context_key: 'post' as const, schema_key: postType, groups: [] };
  return { ...document, revision: createHash('sha256').update(JSON.stringify(document)).digest('base64url') };
}
