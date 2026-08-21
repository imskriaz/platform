import { createHash } from 'node:crypto';
import type {
  NetworkProfileFieldSchema,
  ProfileFieldSchema,
  UpdateNetworkProfileFieldSchemaInput,
  UpdateProfileFieldSchemaInput,
} from '@alumnicommons/api-client';
import {
  InvalidFieldSchemaError,
  validateFieldSchemaDefinition,
  validateFieldSchemaOverrides,
  type FieldDefinition,
  type FieldDefinitionOverride,
  type FieldGroupDefinition,
  type FieldSchemaOverrides,
} from '@alumnicommons/field-engine';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { ProfileFieldIdentityConflictError, ProfileFieldOverrideAuditLimitError, ProfileFieldTypeInUseError, ProfileFieldsRepository, type StoredProfileSchema } from './repository.ts';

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

  constructor(
    repository: ProfileFieldsRepositoryContract = new ProfileFieldsRepository(),
    runTransaction: ProfileFieldTransactionRunner = withTransaction,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
  }

  async getPlatform(tenant: TenantContext, actor: ProfileFieldActor): Promise<ProfileFieldSchema> {
    this.requirePlatform(actor);
    return this.runTransaction(transactionContext(tenant, actor), async (client) =>
      versioned(await this.repository.readPlatform(client)));
  }

  async updatePlatform(
    tenant: TenantContext,
    actor: ProfileFieldActor,
    input: UpdateProfileFieldSchemaInput,
  ): Promise<ProfileFieldSchema> {
    this.requirePlatform(actor);
    const candidate = validateFieldSchemaDefinition({
      context_key: 'profile',
      schema_key: 'default',
      revision: input.revision,
      groups: input.groups,
    }, { contextKey: 'profile', schemaKey: 'default' });
    if (containsReservedRoot(candidate.groups)) {
      throw new InvalidFieldSchemaError('The profile schema root is reserved.');
    }
    return this.runTransaction(transactionContext(tenant, actor), async (client) => {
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
  }

  async getNetwork(tenant: TenantContext, actor: ProfileFieldActor): Promise<NetworkProfileFieldSchema> {
    this.requireNetwork(actor);
    return this.runTransaction(transactionContext(tenant, actor), async (client) => {
      const platform = versioned(await this.repository.readPlatform(client));
      const overrides = await this.repository.readNetworkOverrides(client, tenant.network_id);
      return storedNetworkSchema(platform, overrides);
    });
  }

  async updateNetwork(
    tenant: TenantContext,
    actor: ProfileFieldActor,
    input: UpdateNetworkProfileFieldSchemaInput,
  ): Promise<NetworkProfileFieldSchema> {
    this.requireNetwork(actor);
    return this.runTransaction(transactionContext(tenant, actor), async (client) => {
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

function flattenFields(groups: readonly FieldGroupDefinition[]): FieldDefinition[] {
  return groups.flatMap((group) => [...group.fields, ...flattenFields(group.groups)]);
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
