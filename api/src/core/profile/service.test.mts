import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaOverrides } from '@alumnicommons/field-engine';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  ProfileFieldDefinitionConflictError,
  ProfileFieldRevisionConflictError,
  ProfileFieldsService,
  type ProfileFieldsRepositoryContract,
} from './service.ts';
import type { StoredProfileSchema } from './repository.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', surface: 'website',
  access_mode: 'public',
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
  overrides: FieldSchemaOverrides = { fields: {} },
  platformSchema: StoredProfileSchema = platform,
) {
  let storedOverrides = overrides;
  const repository: ProfileFieldsRepositoryContract = {
    lockPlatform: async () => undefined,
    lockNetwork: async () => undefined,
    readPlatform: async () => platformSchema,
    replacePlatform: async (_client, groups) => ({ ...platformSchema, groups: [...groups] }),
    readNetworkOverrides: async () => storedOverrides,
    readAllNetworkOverrides: async () => new Map([['2', storedOverrides]]),
    replaceNetworkOverrides: async (_client, _networkId, value) => {
      storedOverrides = value;
      return storedOverrides;
    },
  };
  return new ProfileFieldsService(repository, async (_context, operation) => operation({} as PoolClient));
}

test('returns Platform, effective, and sparse Network override views', async () => {
  const profileFields = service({ fields: { name: { general: { label: 'Network name' }, input: { read_only: true } } } });
  const result = await profileFields.getNetwork(tenant, actor);
  assert.equal(result.platform.groups[0]?.fields[0]?.general.label, 'Name');
  assert.equal(result.effective.groups[0]?.fields[0]?.general.label, 'Network name');
  assert.equal(result.effective.groups[0]?.fields[0]?.input.read_only, true);
  assert.deepEqual(result.overrides, { fields: { name: { general: { label: 'Network name' }, input: { read_only: true } } } });
  assert.match(result.revision, /^[A-Za-z0-9_-]{43}$/u);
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
    overrides: { fields: { name: { general: { placeholder: 'Your full name' } } } },
  });
  assert.equal(updated.effective.groups[0]?.fields[0]?.general.placeholder, 'Your full name');
});

test('allows Platform removal of a field whose own Network override is deleted during replacement', async () => {
  const profileFields = service({ fields: { name: { input: { read_only: true } } } });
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
  const profileFields = service({ fields: { name: { conditions: [{
    key: 'nickname_visibility', match: 'all',
    rules: [{ field_key: 'nickname', operator: 'is_not_empty' }],
    impacts: [{ setting: 'display.visible', value: true }],
  }] } } }, twoFieldPlatform);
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
  let storedOverrides: FieldSchemaOverrides = { fields: { name: { input: { edit_lock: 'none', edit_lock_seconds: null } } } };
  const repository: ProfileFieldsRepositoryContract = {
    lockPlatform: async () => undefined,
    lockNetwork: async () => undefined,
    readPlatform: async () => timedPlatform,
    replacePlatform: async () => timedPlatform,
    readNetworkOverrides: async () => storedOverrides,
    readAllNetworkOverrides: async () => new Map([['2', storedOverrides]]),
    replaceNetworkOverrides: async (_client, _networkId, value) => (storedOverrides = value),
  };
  const profileFields = new ProfileFieldsService(repository, async (_context, operation) => operation({} as PoolClient));
  const result = await profileFields.getNetwork(tenant, actor);
  assert.equal(result.effective.groups[0]?.fields[0]?.input.edit_lock, 'none');
  assert.equal(result.effective.groups[0]?.fields[0]?.input.edit_lock_seconds, undefined);
});
