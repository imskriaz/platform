import assert from 'node:assert/strict';
import test from 'node:test';
import { RoleCapabilityRegistry } from '../../core/roles/registry.ts';
import type { ProfileActivation } from './activation.ts';
import type { ProfileEligibilityReader } from './eligibility.ts';
import type { ProfileFieldsService } from './fields-service.ts';
import { profileManifest, profileRoleContribution } from './manifest.ts';
import type { MemberTypeService } from './member-type-service.ts';
import type { MemberDirectoryService } from './directory-service.ts';
import { registerProfile } from './register.ts';

test('declares the Platform and Network Profile Plugin with namespaced capabilities', () => {
  assert.equal(profileManifest.key, 'profile');
  assert.equal(profileManifest.version, '1.1.0');
  assert.deepEqual(profileManifest.allowedScopes, ['platform', 'network']);

  const registry = new RoleCapabilityRegistry([profileRoleContribution]);
  assert.deepEqual(
    registry.capabilities().filter(({ key }) => key.startsWith('profile.')).map(({ key }) => key),
    ['profile.fields', 'profile.profiles', 'profile.types'],
  );
  assert.equal(registry.defaultAllowed('user', 'profile.profiles', 'edit_own'), true);
});

test('exposes one immutable Profile registration entry point', () => {
  const services = {
    activation: {} as ProfileActivation,
    eligibility: {} as ProfileEligibilityReader,
    profileFields: {} as ProfileFieldsService,
    directory: {} as MemberDirectoryService,
    memberProfile: {} as never,
    profileValues: {} as never,
    connections: {} as never,
    memberTypes: {} as MemberTypeService,
  };
  const registration = registerProfile(() => services);

  assert.equal(registration.manifest, profileManifest);
  assert.equal(registration.roleContribution, profileRoleContribution);
  assert.equal(registration.profileFields, services.profileFields);
  assert.equal(registration.directory, services.directory);
  assert.equal(registration.memberTypes, services.memberTypes);
  assert.equal(registration.eligibility, services.eligibility);
  assert.equal(registration.activation, services.activation);
  assert.equal(Object.isFrozen(registration), true);
});

test('registers Profile callbacks before exposing the frozen Plugin hook contract', async () => {
  let filtered = false;
  const registration = registerProfile(() => ({
    activation: {} as ProfileActivation,
    eligibility: {} as ProfileEligibilityReader,
    profileFields: {} as ProfileFieldsService,
    directory: {} as MemberDirectoryService,
    memberProfile: {} as never,
    profileValues: {} as never,
    connections: {} as never,
    memberTypes: {} as MemberTypeService,
  }), [
    (hooks) => hooks.addFilter('profile.fields.platform.get', (schema) => {
      filtered = true;
      return schema;
    }),
  ]);

  await registration.hooks.applyFilters(
    'profile.fields.platform.get',
    { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] },
    {} as never,
    {} as never,
  );
  assert.equal(filtered, true);
  assert.equal(registration.hooks.isFrozen, true);
});
