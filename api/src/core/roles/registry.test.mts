import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidRoleAuthorizationInputError } from './errors.ts';
import { RoleCapabilityRegistry } from './registry.ts';

test('registers the complete compiled core capability contract', () => {
  const registry = new RoleCapabilityRegistry();

  assert.equal(registry.capabilities().length, 15);
  assert.deepEqual(registry.groups().map((group) => group.key), [
    'core.content',
    'core.people',
    'core.system',
  ]);
  assert.deepEqual(
    registry.capability('core.posts')?.actions.map((action) => action.key),
    [
      'read_own',
      'read_others',
      'read_private',
      'create',
      'edit_own',
      'edit_others',
      'delete_own',
      'delete_others',
      'publish',
    ],
  );
  assert.deepEqual(registry.capability('core.settings')?.scopes, ['platform', 'network', 'site']);
  assert.deepEqual(registry.capability('core.database')?.actions.map((action) => action.key), ['view']);
  assert.equal(registry.defaultAllowed('user', 'core.directory', 'view'), true);
  assert.equal(registry.defaultAllowed('guest', 'core.directory', 'view'), false);
  assert.deepEqual(registry.roleLineage('platform_admin'), [
    'platform_admin',
    'network_admin',
    'admin',
    'user',
    'guest',
  ]);
  assert.deepEqual(registry.visibleRoles().map((role) => role.key), ['admin', 'user', 'guest']);
});

test('accepts bounded namespaced Plugin contributions', () => {
  const registry = new RoleCapabilityRegistry([{
    owner: 'forms',
    groups: [{ key: 'forms.forms', name: 'Forms', description: 'Form workflows.', order: 400 }],
    capabilities: [{
      key: 'forms.submissions',
      groupKey: 'forms.forms',
      name: 'Submissions',
      description: 'Manage form submissions.',
      scopes: ['network', 'site'],
      actions: [{ key: 'view', name: 'View', order: 0 }],
      defaults: { user: ['view'] },
    }],
  }]);

  assert.equal(registry.capability('forms.submissions')?.name, 'Submissions');
});

test('rejects namespace, duplicate, reserved-default, and contribution-bound violations', () => {
  assert.throws(() => new RoleCapabilityRegistry([{
    owner: 'forms',
    groups: [{ key: 'surveys.forms', name: 'Forms', description: 'Form workflows.', order: 1 }],
  }]), InvalidRoleAuthorizationInputError);

  assert.throws(() => new RoleCapabilityRegistry([{
    owner: 'core',
    capabilities: [{
      key: 'core.posts',
      groupKey: 'core.content',
      name: 'Duplicate',
      description: 'Duplicate capability.',
      scopes: ['site'],
      actions: [{ key: 'view', name: 'View', order: 0 }],
    }],
  }]), /Duplicate capability/u);

  assert.throws(() => new RoleCapabilityRegistry([{
    owner: 'forms',
    groups: [{ key: 'forms.forms', name: 'Forms', description: 'Form workflows.', order: 1 }],
    capabilities: [{
      key: 'forms.forms',
      groupKey: 'forms.forms',
      name: 'Forms',
      description: 'Form workflows.',
      scopes: ['site'],
      actions: [{ key: 'view', name: 'View', order: 0 }],
      defaults: { admin: ['view'] },
    }],
  }]), /reserved role/u);

  assert.throws(
    () => new RoleCapabilityRegistry(Array.from({ length: 1_001 }, (_, index) => ({
      owner: `plugin-${index}`,
    }))),
    /exceeds 1000 contributions/u,
  );
});
