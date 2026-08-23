import { createHash } from 'node:crypto';
import type {
  NetworkProfileFieldSchema,
  ProfileFieldSchema,
  UpdateNetworkProfileFieldSchemaInput,
  UpdateProfileFieldSchemaInput,
} from '@alumnicommons/api-client';
import {
  InvalidFieldSchemaError,
  flattenFields,
  validateFieldSchemaDefinition,
  validateFieldSchemaOverrides,
  type FieldDefinition,
  type FieldDefinitionOverride,
  type FieldGroupDefinition,
  type FieldSchemaOverrides,
} from '@alumnicommons/field';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { ProfileFieldIdentityConflictError, ProfileFieldOverrideAuditLimitError, ProfileFieldTypeInUseError, ProfileFieldsRepository, type StoredProfileSchema } from './repository.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import type { FieldRuntime } from '../field/runtime.ts';

export type ProfileFieldActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
};

export type ProfileFieldsRepositoryContract = Pick<
  ProfileFieldsRepository,
  'lockPlatform' | 'lockNetwork' | 'readPlatform' | 'replacePlatform'
  | 'readNetworkOverrides' | 'readAllNetworkOverrides' | 'replaceNetworkOverrides'
>;

export type ProfileFieldTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class ProfileFieldsService {
  private readonly repository: ProfileFieldsRepositoryContract;
  private readonly runTransaction: ProfileFieldTransactionRunner;
  private readonly hooks?: CoreHooks;
  private readonly fieldRuntime?: FieldRuntime;

  constructor(
    repository: ProfileFieldsRepositoryContract = new ProfileFieldsRepository(),
    runTransaction: ProfileFieldTransactionRunner = withTransaction,
    hooks?: CoreHooks,
    fieldRuntime?: FieldRuntime,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
    this.fieldRuntime = fieldRuntime;
  }

  async getPlatform(tenant: TenantContext, actor: ProfileFieldActor): Promise<ProfileFieldSchema> {
    this.requirePlatform(actor);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) =>
      versioned(await this.repository.readPlatform(client)));
    return this.hooks ? this.hooks.applyFilters('core.profile.platform.get', result, tenant, actor) : result;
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
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.repository.lockPlatform(client);
      const current = versioned(await this.repository.readPlatform(client));
      if (current.revision !== input.revision) throw new ProfileFieldRevisionConflictError();
      const candidateProfile = profileSchema(candidate.groups, revisionFor(candidate));
      const fieldKeys = new Set(flattenFields(candidate.groups).map((field) => field.key));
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
              Object.entries(storedOverrides.fields).filter(([fieldKey]) => fieldKeys.has(fieldKey)),
            ),
          };
          const overrides = validateFieldSchemaOverrides(survivingOverrides, fieldKeys);
          networkSchema(candidateProfile, overrides);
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
    await this.hooks?.doAction('core.profile.platform.updated', tenant, actor, result);
    return result;
  }

  async getNetwork(tenant: TenantContext, actor: ProfileFieldActor): Promise<NetworkProfileFieldSchema> {
    this.requireNetwork(actor);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      const platform = versioned(await this.repository.readPlatform(client));
      const overrides = await this.repository.readNetworkOverrides(client, tenant.network_id);
      return storedNetworkSchema(platform, overrides);
    });
    return this.hooks ? this.hooks.applyFilters('core.profile.network.get', result, tenant, actor) : result;
  }

  async updateNetwork(
    tenant: TenantContext,
    actor: ProfileFieldActor,
    input: UpdateNetworkProfileFieldSchemaInput,
  ): Promise<NetworkProfileFieldSchema> {
    this.requireNetwork(actor);
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      await this.repository.lockNetwork(client, tenant.network_id);
      const platform = versioned(await this.repository.readPlatform(client));
      const currentOverrides = await this.repository.readNetworkOverrides(client, tenant.network_id);
      if (storedNetworkSchema(platform, currentOverrides).revision !== input.revision) {
        throw new ProfileFieldRevisionConflictError();
      }
      const overrides = validateFieldSchemaOverrides(
        input.overrides,
        new Set(flattenFields(platform.groups).map((field) => field.key)),
      );
      const stored = await this.repository.replaceNetworkOverrides(client, tenant.network_id, overrides);
      return networkSchema(platform, stored);
    });
    await this.hooks?.doAction('core.profile.network.updated', tenant, actor, result);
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

function networkSchema(platform: ProfileFieldSchema, overrides: FieldSchemaOverrides): NetworkProfileFieldSchema {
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
  return {
    platform,
    effective: profileSchema(effective.groups, effective.revision),
    overrides,
    revision,
  };
}

function applyGroupOverrides(
  group: FieldGroupDefinition,
  overrides: Readonly<Record<string, FieldDefinitionOverride>>,
): FieldGroupDefinition {
  return {
    ...group,
    groups: group.groups.map((nested) => applyGroupOverrides(nested, overrides)),
    fields: group.fields.map((field) => applyFieldOverride(field, overrides[field.key])),
  };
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

function storedNetworkSchema(
  platform: ProfileFieldSchema,
  overrides: FieldSchemaOverrides,
): NetworkProfileFieldSchema {
  try {
    return networkSchema(platform, overrides);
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
