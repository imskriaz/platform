import { createHash } from 'node:crypto';
import type {
  NetworkProfileFieldSchema,
  ProfileFieldSchema,
  UpdateNetworkProfileFieldSchemaInput,
  UpdateProfileFieldSchemaInput,
} from '@platform/api-client';
import {
  InvalidFieldSchemaError,
  flattenFields,
  validateFieldSchemaDefinition,
  validateFieldSchemaOverrides,
  type FieldDefinition,
  type FieldDefinitionOverride,
  type FieldGroupDefinition,
  type FieldSchemaOverrides,
} from '@platform/field';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import {
  ProfileFieldIdentityConflictError,
  ProfileFieldOverrideAuditLimitError,
  ProfileFieldTypeInUseError,
  ProfileFieldsRepository,
  type ProfileGroupOverride,
  type ProfileSchemaOverrides,
  type StoredNetworkProfileLayer,
  type StoredProfileSchema,
} from './fields-repository.ts';
import type { ProfileHooks } from './hooks.ts';
import { FieldRuntime } from '../../core/field/runtime.ts';

export type ProfileFieldActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
};

export type ProfileFieldsRepositoryContract = Pick<
  ProfileFieldsRepository,
  'lockPlatform' | 'lockNetwork' | 'readPlatform' | 'replacePlatform'
  | 'readNetworkOverrides' | 'readAllNetworkOverrides' | 'replaceNetworkOverrides'
  | 'readNetworkLayers' | 'replaceNetworkDefinition'
>;

type HierarchicalNetworkProfileFieldSchema = NetworkProfileFieldSchema & {
  inherited: ProfileFieldSchema;
  owned: ProfileFieldSchema;
  overrides: ProfileSchemaOverrides;
};

type HierarchicalNetworkProfileFieldInput = Omit<UpdateNetworkProfileFieldSchemaInput, 'groups' | 'overrides'> & {
  groups?: FieldGroupDefinition[];
  overrides: UpdateNetworkProfileFieldSchemaInput['overrides'] & {
    groups?: Record<string, ProfileGroupOverride>;
  };
};

export type ProfileFieldTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class ProfileFieldsService {
  private readonly repository: ProfileFieldsRepositoryContract;
  private readonly runTransaction: ProfileFieldTransactionRunner;
  private readonly hooks?: ProfileHooks;
  private readonly fieldRuntime?: FieldRuntime;

  constructor(
    repository: ProfileFieldsRepositoryContract = new ProfileFieldsRepository(),
    runTransaction: ProfileFieldTransactionRunner = withTransaction,
    hooks?: ProfileHooks,
    fieldRuntime?: FieldRuntime,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
    this.fieldRuntime = fieldRuntime ?? new FieldRuntime();
  }

  async getPlatform(tenant: TenantContext, actor: ProfileFieldActor): Promise<ProfileFieldSchema> {
    this.requirePlatform(actor);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) =>
      versioned(await this.repository.readPlatform(client)));
    return this.hooks ? this.hooks.applyFilters('profile.fields.platform.get', result, tenant, actor) : result;
  }

  async updatePlatform(
    tenant: TenantContext,
    actor: ProfileFieldActor,
    input: UpdateProfileFieldSchemaInput,
  ): Promise<ProfileFieldSchema> {
    this.requirePlatform(actor);
    const candidateInput = {
      context_key: 'profile',
      schema_key: 'default',
      revision: input.revision,
      groups: input.groups,
    };
    const candidate = this.fieldRuntime
      ? await this.fieldRuntime.validateSchema(candidateInput, {
        operation: 'profile.platform.update',
        contextKey: 'profile',
        schemaKey: 'default',
        tenant,
        actor: { userId: actor.userId },
      }, { contextKey: 'profile', schemaKey: 'default' })
      : validateFieldSchemaDefinition(candidateInput, { contextKey: 'profile', schemaKey: 'default' });
    if (containsReservedRoot(candidate.groups)) {
      throw new InvalidFieldSchemaError('The profile schema root is reserved.');
    }
    this.fieldRuntime!.assertSupported(candidate);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.repository.lockPlatform(client);
      const current = versioned(await this.repository.readPlatform(client));
      if (current.revision !== input.revision) throw new ProfileFieldRevisionConflictError();
      const candidateProfile = profileSchema(candidate.groups, revisionFor(candidate));
      const fields = flattenFields(candidate.groups);
      const fieldIds = new Set(fields.flatMap((field) => field.id === undefined ? [] : [field.id]));
      const fieldKeys = new Set(fields.map((field) => field.key));
      let networkOverrides: Map<string, FieldSchemaOverrides>;
      try {
        networkOverrides = await this.repository.readAllNetworkOverrides(client);
      } catch (error) {
        if (error instanceof ProfileFieldOverrideAuditLimitError) throw new ProfileFieldDefinitionConflictError();
        throw error;
      }
      for (const storedOverrides of networkOverrides.values()) {
        try {
          const survivingOverrides: FieldSchemaOverrides = {
            fields: Object.fromEntries(
              Object.entries(storedOverrides.fields).filter(([fieldId]) => fieldIds.has(fieldId)),
            ),
          };
          const overrides = validateFieldSchemaOverrides(survivingOverrides, fieldIds, fieldKeys);
          this.fieldRuntime!.assertSupported(networkSchema(candidateProfile, overrides));
        } catch (error) {
          if (error instanceof InvalidFieldSchemaError) throw new ProfileFieldDefinitionConflictError();
          throw error;
        }
      }
      try {
        return versioned(await this.repository.replacePlatform(client, candidate.groups));
      } catch (error) {
        if (error instanceof ProfileFieldIdentityConflictError) throw new ProfileFieldRevisionConflictError();
        if (error instanceof ProfileFieldTypeInUseError) throw new ProfileFieldDefinitionConflictError();
        throw error;
      }
    });
    await this.hooks?.doAction('profile.fields.platform.updated', tenant, actor, result);
    return result;
  }

  async getNetwork(tenant: TenantContext, actor: ProfileFieldActor): Promise<NetworkProfileFieldSchema> {
    this.requireNetwork(actor);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      const platform = versioned(await this.repository.readPlatform(client));
      const layers = await this.repository.readNetworkLayers(client, tenant.network_id);
      return storedNetworkHierarchy(platform, layers);
    });
    return this.hooks ? this.hooks.applyFilters('profile.fields.network.get', result, tenant, actor) : result;
  }

  /** Read the effective Network Profile schema for a public, server-side projection. */
  async getEffective(
    tenant: TenantContext,
    actor: ProfileFieldActor,
    client?: PoolClient,
  ): Promise<ProfileFieldSchema> {
    const operation = async (transactionClient: PoolClient): Promise<ProfileFieldSchema> => {
      const platform = versioned(await this.repository.readPlatform(transactionClient));
      const layers = await this.repository.readNetworkLayers(transactionClient, tenant.network_id);
      return storedNetworkHierarchy(platform, layers).effective;
    };
    const result = client
      ? await operation(client)
      : await this.runTransaction(transactionContext(tenant, actor), operation);
    return result;
  }

  async updateNetwork(
    tenant: TenantContext,
    actor: ProfileFieldActor,
    input: HierarchicalNetworkProfileFieldInput,
  ): Promise<NetworkProfileFieldSchema> {
    this.requireNetwork(actor);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.repository.lockNetwork(client, tenant.network_id);
      const platform = versioned(await this.repository.readPlatform(client));
      const layers = await this.repository.readNetworkLayers(client, tenant.network_id);
      const current = storedNetworkHierarchy(platform, layers);
      if (current.revision !== input.revision) {
        throw new ProfileFieldRevisionConflictError();
      }
      const currentLayer = layers.at(-1);
      if (!currentLayer || currentLayer.networkId !== tenant.network_id) {
        throw new InvalidStoredProfileFieldsError();
      }
      const candidateGroups = input.groups ?? currentLayer.schema.groups;
      const candidateOwned = {
        context_key: 'profile' as const,
        schema_key: 'default' as const,
        revision: revisionFor(candidateGroups),
        groups: candidateGroups,
      };
      const validatedOwned = this.fieldRuntime
        ? await this.fieldRuntime.validateSchema(candidateOwned, {
          operation: 'profile.network.update',
          contextKey: 'profile',
          schemaKey: 'default',
          tenant,
          actor: { userId: actor.userId },
        }, { contextKey: 'profile', schemaKey: 'default' })
        : validateFieldSchemaDefinition(candidateOwned, { contextKey: 'profile', schemaKey: 'default' });
      if (containsReservedRoot(validatedOwned.groups)) throw new InvalidFieldSchemaError('The profile schema root is reserved.');
      await this.repository.replaceNetworkDefinition(client, tenant.network_id, validatedOwned.groups);

      const refreshedLayers = await this.repository.readNetworkLayers(client, tenant.network_id);
      const identityView = storedNetworkHierarchy(platform, refreshedLayers.map((layer, index) =>
        index === refreshedLayers.length - 1 ? { ...layer, overrides: emptyOverrides() } : layer));
      const availableFields = flattenFields(identityView.effective.groups);
      const fieldIds = new Set(availableFields.flatMap((field) => field.id === undefined ? [] : [field.id]));
      const fieldKeys = new Set(availableFields.map((field) => field.key));
      const groupIds = new Set(flattenGroups(identityView.effective.groups)
        .flatMap((group) => group.id === undefined ? [] : [group.id]));
      const overrides = validateProfileOverrides(input.overrides, fieldIds, fieldKeys, groupIds);
      await this.repository.replaceNetworkOverrides(client, tenant.network_id, overrides);
      const updated = storedNetworkHierarchy(platform, await this.repository.readNetworkLayers(client, tenant.network_id));
      this.fieldRuntime!.assertSupported(updated.effective);
      return updated;
    });
    await this.hooks?.doAction('profile.fields.network.updated', tenant, actor, result);
    return result;
  }

  private requirePlatform(actor: ProfileFieldActor): void {
    if (!actor.platformAdmin) throw new ProfileFieldForbiddenError();
  }

  private requireNetwork(actor: ProfileFieldActor): void {
    if (!actor.platformAdmin && !actor.networkAdmin) throw new ProfileFieldForbiddenError();
  }
}

export { InvalidFieldSchemaError as InvalidProfileFieldInputError };
export class ProfileFieldForbiddenError extends Error {}
export class ProfileFieldRevisionConflictError extends Error {}
export class ProfileFieldDefinitionConflictError extends Error {}
class InvalidStoredProfileFieldsError extends Error {}

function networkSchema(platform: ProfileFieldSchema, overrides: FieldSchemaOverrides): ProfileFieldSchema {
  const effectiveWithoutRevision: StoredProfileSchema = {
    context_key: platform.context_key,
    schema_key: platform.schema_key,
    groups: platform.groups.map((group) => applyGroupOverrides(group, overrides.fields)),
  };
  const revision = revisionFor({ platform_revision: platform.revision, overrides });
  const validatedEffective = validateFieldSchemaDefinition(
    { ...effectiveWithoutRevision, revision },
    { contextKey: 'profile', schemaKey: 'default' },
  );
  const effective: ProfileFieldSchema = {
    ...validatedEffective,
    context_key: 'profile',
    schema_key: 'default',
  };
  return profileSchema(effective.groups, effective.revision);
}

function applyGroupOverrides(
  group: FieldGroupDefinition,
  overrides: Readonly<Record<string, FieldDefinitionOverride>>,
): FieldGroupDefinition {
  return {
    ...group,
    groups: group.groups.map((nested) => applyGroupOverrides(nested, overrides)),
    fields: group.fields.map((field) => applyFieldOverride(field, field.id ? overrides[field.id] : undefined)),
  };
}

function storedNetworkHierarchy(
  platform: ProfileFieldSchema,
  layers: readonly StoredNetworkProfileLayer[],
): HierarchicalNetworkProfileFieldSchema {
  if (layers.length === 0) throw new InvalidStoredProfileFieldsError();
  const current = layers.at(-1);
  if (!current) throw new InvalidStoredProfileFieldsError();
  try {
    const inherited = composeHierarchy(platform, layers.slice(0, -1));
    const effective = composeHierarchy(platform, layers);
    const owned = versioned(current.schema);
    const revision = revisionFor({
      platform_revision: platform.revision,
      layers: layers.map((layer) => ({
        network_id: layer.networkId,
        schema: layer.schema,
        overrides: layer.overrides,
      })),
    });
    return {
      platform,
      inherited,
      owned,
      effective: profileSchema(effective.groups, effective.revision),
      overrides: current.overrides,
      revision,
    };
  } catch (error) {
    if (error instanceof InvalidFieldSchemaError) throw new InvalidStoredProfileFieldsError();
    throw error;
  }
}

function composeHierarchy(
  platform: ProfileFieldSchema,
  layers: readonly StoredNetworkProfileLayer[],
): ProfileFieldSchema {
  let groups = structuredClone(platform.groups);
  for (const layer of layers) {
    groups.push(...structuredClone(layer.schema.groups));
    groups = groups.map((group) => applyHierarchyOverrides(group, layer.overrides));
  }
  const revision = revisionFor({ platform_revision: platform.revision, layers });
  const validated = validateFieldSchemaDefinition(
    { context_key: 'profile', schema_key: 'default', revision, groups },
    { contextKey: 'profile', schemaKey: 'default' },
  );
  return profileSchema(validated.groups, validated.revision);
}

function applyHierarchyOverrides(
  group: FieldGroupDefinition,
  overrides: ProfileSchemaOverrides,
): FieldGroupDefinition {
  const override = group.id ? overrides.groups[group.id] : undefined;
  const { step: stepOverride, ...properties } = override ?? {};
  const result: FieldGroupDefinition = {
    ...structuredClone(group),
    ...properties,
    groups: group.groups.map((nested) => applyHierarchyOverrides(nested, overrides)),
    fields: group.fields.map((field) =>
      applyFieldOverride(field, field.id ? overrides.fields[field.id] : undefined)),
  };
  if (stepOverride === null) delete result.step;
  else if (stepOverride !== undefined) result.step = structuredClone(stepOverride);
  return result;
}

function applyFieldOverride(field: FieldDefinition, override: FieldDefinitionOverride | undefined): FieldDefinition {
  if (!override) return structuredClone(field);
  const result: FieldDefinition = {
    ...structuredClone(field),
    general: { ...field.general, ...override.general },
    input: applyInputOverride(field.input, override.input),
  };
  applyOptional(result, override, 'options');
  applyOptional(result, override, 'default');
  applyOptional(result, override, 'suggestions');
  if (override.conditions !== undefined) result.conditions = structuredClone(override.conditions);
  if (override.conditions_enabled !== undefined) result.conditions_enabled = override.conditions_enabled;
  if (override.visibility !== undefined) result.visibility = structuredClone(override.visibility);
  return result;
}

function applyInputOverride(
  input: FieldDefinition['input'],
  override: FieldDefinitionOverride['input'],
): FieldDefinition['input'] {
  if (!override) return { ...input };
  const { edit_lock_seconds: seconds, ...settings } = override;
  const result = { ...input, ...settings };
  if (seconds === null) delete result.edit_lock_seconds;
  else if (seconds !== undefined) result.edit_lock_seconds = seconds;
  return result;
}

function applyOptional<K extends 'options' | 'default' | 'suggestions'>(
  target: FieldDefinition,
  source: FieldDefinitionOverride,
  key: K,
): void {
  const value = source[key];
  if (value === undefined) return;
  if (value === null) delete target[key];
  else Object.assign(target, { [key]: structuredClone(value) });
}

function containsReservedRoot(groups: readonly FieldGroupDefinition[]): boolean {
  return groups.some((group) => group.key === 'profile' || containsReservedRoot(group.groups));
}

function flattenGroups(groups: readonly FieldGroupDefinition[]): FieldGroupDefinition[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.groups)]);
}

function emptyOverrides(): ProfileSchemaOverrides {
  return { fields: {}, groups: {} };
}

function validateProfileOverrides(
  value: unknown,
  allowedFieldIds: ReadonlySet<string>,
  allowedFieldKeys: ReadonlySet<string>,
  allowedGroupIds: ReadonlySet<string>,
): ProfileSchemaOverrides {
  if (!isRecord(value)) throw new InvalidFieldSchemaError('Invalid Profile overrides.');
  const keys = Object.keys(value);
  if (keys.some((key) => key !== 'fields' && key !== 'groups')) {
    throw new InvalidFieldSchemaError('Invalid Profile overrides.');
  }
  const fields = validateFieldSchemaOverrides(
    { fields: value.fields ?? {} }, allowedFieldIds, allowedFieldKeys,
  ).fields;
  if (!isRecord(value.groups ?? {})) throw new InvalidFieldSchemaError('Invalid Profile group overrides.');
  const groups: Record<string, ProfileGroupOverride> = {};
  for (const [groupId, candidate] of Object.entries(value.groups ?? {})) {
    if (!allowedGroupIds.has(groupId) || !isRecord(candidate)) {
      throw new InvalidFieldSchemaError('Invalid Profile group override.');
    }
    const overrideKeys = Object.keys(candidate);
    if (overrideKeys.some((key) => !['label', 'description', 'sort_order', 'step'].includes(key))) {
      throw new InvalidFieldSchemaError('Invalid Profile group override.');
    }
    const override: ProfileGroupOverride = {};
    if (candidate.label !== undefined) override.label = boundedString(candidate.label, 1, 160);
    if (candidate.description !== undefined) override.description = boundedString(candidate.description, 0, 4_000);
    if (candidate.sort_order !== undefined) {
      if (!Number.isInteger(candidate.sort_order) || Number(candidate.sort_order) < 0 || Number(candidate.sort_order) > 100_000) {
        throw new InvalidFieldSchemaError('Invalid Profile group sort order.');
      }
      override.sort_order = Number(candidate.sort_order);
    }
    if (candidate.step === null) override.step = null;
    else if (candidate.step !== undefined) override.step = validateStepOverride(candidate.step);
    groups[groupId] = override;
  }
  return { fields, groups };
}

function validateStepOverride(value: unknown): NonNullable<FieldGroupDefinition['step']> {
  if (!isRecord(value) || Object.keys(value).some((key) => !['key', 'label', 'sort_order'].includes(key))) {
    throw new InvalidFieldSchemaError('Invalid Profile group step override.');
  }
  const key = boundedString(value.key, 1, 100);
  if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(key)) {
    throw new InvalidFieldSchemaError('Invalid Profile group step key.');
  }
  const sortOrder = Number(value.sort_order);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100_000) {
    throw new InvalidFieldSchemaError('Invalid Profile group step sort order.');
  }
  return { key, label: boundedString(value.label, 1, 160), sort_order: sortOrder };
}

function boundedString(value: unknown, minimum: number, maximum: number): string {
  if (typeof value !== 'string' || value.length < minimum || value.length > maximum) {
    throw new InvalidFieldSchemaError('Invalid Profile group override text.');
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function versioned(schema: StoredProfileSchema): ProfileFieldSchema {
  const revision = revisionFor(schema);
  try {
    const validated = validateFieldSchemaDefinition(
      { ...schema, revision },
      { contextKey: 'profile', schemaKey: 'default' },
    );
    return profileSchema(validated.groups, validated.revision);
  } catch (error) {
    if (error instanceof InvalidFieldSchemaError) throw new InvalidStoredProfileFieldsError();
    throw error;
  }
}

function profileSchema(
  groups: FieldGroupDefinition[],
  revision: string,
): ProfileFieldSchema {
  return {
    context_key: 'profile',
    schema_key: 'default',
    groups,
    revision,
  };
}

function revisionFor(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}

function transactionContext(tenant: TenantContext, actor: ProfileFieldActor): TransactionContext {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor.userId,
    platformAdmin: actor.platformAdmin,
    networkAdmin: actor.networkAdmin,
  };
}
