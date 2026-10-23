import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { createCoreHooks } from '../../core/extensions/core-hooks.ts';
import { FieldRuntime } from '../../core/field/runtime.ts';
import {
  ProfileFieldDefinitionConflictError,
  ProfileFieldRevisionConflictError,
  ProfileFieldsService,
  type ProfileFieldsRepositoryContract,
} from './fields-service.ts';
import type { StoredProfileSchema } from './fields-repository.ts';
import type { ProfileSchemaOverrides, StoredNetworkProfileLayer } from './fields-repository.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public',
  origin: 'http://example.test', path_prefix: '/',
};
const actor = { userId: '5', platformAdmin: true, networkAdmin: true };
const platform: StoredProfileSchema = {
  context_key: 'profile', schema_key: 'default',
  groups: [{
    id: '10', key: 'identity', label: 'Identity', description: '', sort_order: 0, groups: [],
    fields: [{
      id: '11', key: 'name', field_type: 'text', value_kind: 'text', sort_order: 0,
      general: { label: 'Name', render_type: 'text_input', description: '', placeholder: '', description_placement: 'after', size: 'medium', label_visibility: 'visible', width: 12, break_before: false },
      input: { required: true, mask: '', read_only: false, password: false, edit_lock: 'none', redact: false, moderation: false, remove_field: false },
      conditions: [], visibility: [],
    }],
  }],
};

function service(
  overrides: ProfileSchemaOverrides = { fields: {}, groups: {} },
  platformSchema: StoredProfileSchema = platform,
  fieldRuntime?: FieldRuntime,
) {
  let storedOverrides = overrides;
  let ownedSchema: StoredProfileSchema = { context_key: 'profile', schema_key: 'default', groups: [] };
  const repository: ProfileFieldsRepositoryContract = {
    lockPlatform: async () => undefined,
    lockNetwork: async () => undefined,
    readPlatform: async () => platformSchema,
    replacePlatform: async (_client, groups) => ({ ...platformSchema, groups: [...groups] }),
    readNetworkOverrides: async () => storedOverrides,
    readNetworkLayers: async () => [{ networkId: '2', schema: ownedSchema, overrides: storedOverrides }],
    readAllNetworkOverrides: async () => new Map([['2', storedOverrides]]),
    replaceNetworkDefinition: async (_client, _networkId, groups) => (ownedSchema = { ...ownedSchema, groups: [...groups] }),
    replaceNetworkOverrides: async (_client, _networkId, value) => {
      storedOverrides = value;
      return storedOverrides;
    },
  };
  return new ProfileFieldsService(
    repository,
    async (_context, operation) => operation({} as PoolClient),
    undefined,
    fieldRuntime,
  );
}

test('returns Platform, effective, and sparse Network override views', async () => {
  const profileFields = service({ fields: { '11': { general: { label: 'Network name' }, input: { read_only: true } } }, groups: {} });
  const result = await profileFields.getNetwork(tenant, actor);
  assert.equal(result.platform.groups[0]?.fields[0]?.general.label, 'Name');
  assert.equal(result.effective.groups[0]?.fields[0]?.general.label, 'Network name');
  assert.equal(result.effective.groups[0]?.fields[0]?.input.read_only, true);
  assert.deepEqual(result.overrides, { fields: { '11': { general: { label: 'Network name' }, input: { read_only: true } } }, groups: {} });
  assert.match(result.revision, /^[A-Za-z0-9_-]{43}$/u);
});

test('Network overrides preserve the condition master switch independently of rule switches', async () => {
  const configured = structuredClone(platform);
  configured.groups[0]!.fields[0]!.conditions = [
    { key: 'width', enabled: false, match: 'all', rules: [{ field_key: 'name', operator: 'is_not_empty' }], impacts: [{ setting: 'general.width', value: 6 }] },
  ];
  const overrides = { fields: { '11': { conditions_enabled: false } }, groups: {} };
  const profileFields = service(overrides, configured);
  const paused = await profileFields.getNetwork(tenant, actor);
  assert.equal(paused.effective.groups[0]!.fields[0]!.conditions_enabled, false);
  assert.equal(paused.effective.groups[0]!.fields[0]!.conditions[0]!.enabled, false);
  const resumed = await profileFields.updateNetwork(tenant, actor, {
    revision: paused.revision, overrides: { fields: { '11': { conditions_enabled: true } }, groups: {} },
  });
  assert.equal(resumed.effective.groups[0]!.fields[0]!.conditions_enabled, true);
  assert.equal(resumed.effective.groups[0]!.fields[0]!.conditions[0]!.enabled, false);
});

test('rejects stale Platform revisions before replacing definitions', async () => {
  const profileFields = service();
  await assert.rejects(() => profileFields.updatePlatform(tenant, actor, {
    revision: 'x'.repeat(43), groups: platform.groups,
  }), ProfileFieldRevisionConflictError);
});

test('updates Network overrides against the effective revision', async () => {
  const profileFields = service();
  const current = await profileFields.getNetwork(tenant, actor);
  const updated = await profileFields.updateNetwork(tenant, actor, {
    revision: current.revision,
    overrides: { fields: { '11': { general: { placeholder: 'Your full name' } } }, groups: {} },
  });
  assert.equal(updated.effective.groups[0]?.fields[0]?.general.placeholder, 'Your full name');
});

test('routes Network-owned definitions through the shared field validation hooks', async () => {
  const events: string[] = [];
  const hooks = createCoreHooks([(scope) => {
    scope.addFilter('core.field.schema.before_validate', (schema, context) => {
      events.push(`before:${context.operation}`);
      return schema;
    });
    scope.addAction('core.field.schema.validated', (_schema, context) => {
      events.push(`validated:${context.operation}`);
    });
  }]);
  const profileFields = service(undefined, undefined, new FieldRuntime(hooks));
  const current = await profileFields.getNetwork(tenant, actor);

  await profileFields.updateNetwork(tenant, actor, {
    revision: current.revision,
    groups: [],
    overrides: { fields: {}, groups: {} },
  });

  assert.deepEqual(events, [
    'before:profile.network.update',
    'validated:profile.network.update',
  ]);
});

test('allows Platform removal of a field whose own Network override is deleted during replacement', async () => {
  const profileFields = service({ fields: { '11': { input: { read_only: true } } }, groups: {} });
  const current = await profileFields.getPlatform(tenant, actor);

  const updated = await profileFields.updatePlatform(tenant, actor, {
    revision: current.revision,
    groups: [],
  });
  assert.deepEqual(updated.groups, []);
});

test('rejects Platform removal when a surviving override references the removed field', async () => {
  const twoFieldPlatform = structuredClone(platform);
  const group = twoFieldPlatform.groups[0];
  const name = group?.fields[0];
  if (!group || !name) throw new Error('Fixture group is missing.');
  group.fields.push({ ...structuredClone(name), id: '12', key: 'nickname', general: { ...name.general, label: 'Nickname' } });
  const profileFields = service({ fields: { '11': { conditions: [{
    key: 'nickname_visibility', match: 'all',
    rules: [{ field_key: 'nickname', operator: 'is_not_empty' }],
    impacts: [{ setting: 'display.visible', value: true }],
  }] } }, groups: {} }, twoFieldPlatform);
  const current = await profileFields.getPlatform(tenant, actor);
  const candidateGroups = structuredClone(current.groups);
  candidateGroups[0]!.fields = candidateGroups[0]!.fields.filter((field) => field.key !== 'nickname');
  await assert.rejects(() => profileFields.updatePlatform(tenant, actor, {
    revision: current.revision,
    groups: candidateGroups,
  }), ProfileFieldDefinitionConflictError);
});

test('uses null to remove an inherited timed-lock duration', async () => {
  const timedPlatform = structuredClone(platform);
  const timedField = timedPlatform.groups[0]?.fields[0];
  if (!timedField) throw new Error('Fixture field is missing.');
  timedField.input.edit_lock = 'timed';
  timedField.input.edit_lock_seconds = 60;
  let storedOverrides: ProfileSchemaOverrides = { fields: { '11': { input: { edit_lock: 'none', edit_lock_seconds: null } } }, groups: {} };
  const ownedSchema: StoredProfileSchema = { context_key: 'profile', schema_key: 'default', groups: [] };
  const repository: ProfileFieldsRepositoryContract = {
    lockPlatform: async () => undefined,
    lockNetwork: async () => undefined,
    readPlatform: async () => timedPlatform,
    replacePlatform: async () => timedPlatform,
    readNetworkOverrides: async () => storedOverrides,
    readNetworkLayers: async () => [{ networkId: '2', schema: ownedSchema, overrides: storedOverrides }],
    readAllNetworkOverrides: async () => new Map([['2', storedOverrides]]),
    replaceNetworkDefinition: async () => ownedSchema,
    replaceNetworkOverrides: async (_client, _networkId, value) => (storedOverrides = value),
  };
  const profileFields = new ProfileFieldsService(repository, async (_context, operation) => operation({} as PoolClient));
  const result = await profileFields.getNetwork(tenant, actor);
  assert.equal(result.effective.groups[0]?.fields[0]?.input.edit_lock, 'none');
  assert.equal(result.effective.groups[0]?.fields[0]?.input.edit_lock_seconds, undefined);
});

test('applies every ancestor layer root-to-leaf by immutable field ID', async () => {
  const renamedPlatform = structuredClone(platform);
  renamedPlatform.groups[0]!.fields[0]!.key = 'full_name';
  const parentField = structuredClone(platform.groups[0]!.fields[0]!);
  parentField.id = '31';
  parentField.key = 'graduation_year';
  parentField.general.label = 'Graduation year';
  const parentSchema: StoredProfileSchema = {
    context_key: 'profile', schema_key: 'default',
    groups: [{
      id: '30', key: 'education', label: 'Education', description: '', sort_order: 1,
      groups: [], fields: [parentField],
    }],
  };
  const layers: StoredNetworkProfileLayer[] = [
    {
      networkId: '1', schema: parentSchema,
      overrides: { fields: { '11': { general: { label: 'Parent full name' } } }, groups: {} },
    },
    {
      networkId: '2', schema: { context_key: 'profile', schema_key: 'default', groups: [] },
      overrides: { fields: { '11': { general: { placeholder: 'Child prompt' } }, '31': { input: { read_only: true } } }, groups: {} },
    },
  ];
  const repository: ProfileFieldsRepositoryContract = {
    lockPlatform: async () => undefined,
    lockNetwork: async () => undefined,
    readPlatform: async () => renamedPlatform,
    replacePlatform: async () => renamedPlatform,
    readNetworkOverrides: async () => layers[1]!.overrides,
    readNetworkLayers: async () => layers,
    readAllNetworkOverrides: async () => new Map(),
    replaceNetworkDefinition: async () => layers[1]!.schema,
    replaceNetworkOverrides: async (_client, _networkId, overrides) => overrides,
  };
  const profileFields = new ProfileFieldsService(repository, async (_context, operation) => operation({} as PoolClient));

  const response = await profileFields.getNetwork(tenant, actor);
  const result = response as typeof response & {
    inherited: { groups: StoredProfileSchema['groups'] };
    owned: { groups: StoredProfileSchema['groups'] };
  };
  const fields = result.effective.groups.flatMap((group) => group.fields);
  assert.equal(fields.find((field) => field.id === '11')?.key, 'full_name');
  assert.equal(fields.find((field) => field.id === '11')?.general.label, 'Parent full name');
  assert.equal(fields.find((field) => field.id === '11')?.general.placeholder, 'Child prompt');
  assert.equal(fields.find((field) => field.id === '31')?.input.read_only, true);
  assert.equal(result.inherited.groups.some((group) => group.id === '30'), true);
  assert.deepEqual(result.owned.groups, []);
});
