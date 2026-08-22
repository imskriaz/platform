import assert from 'node:assert/strict';
import test from 'node:test';
import { RoleCapabilityRegistry } from '../../core/roles/registry.ts';
import { formsManifest, formsRoleContribution } from './manifest.ts';
import { formsOperationIds, registerForms } from './register.ts';
import { createFormsHooks } from './hooks.ts';
import { createCoreHooks } from '../../core/extensions/core-hooks.ts';
import type { FormsService } from './service.ts';

test('declares one Site/Network module with valid namespaced capabilities', () => {
  assert.equal(formsManifest.key, 'forms');
  assert.equal(formsManifest.type, 'module');
  assert.deepEqual(formsManifest.allowedScopes, ['network', 'site']);
  const registry = new RoleCapabilityRegistry([formsRoleContribution]);
  assert.deepEqual(
    registry.capabilities('site').filter((item) => item.key.startsWith('forms.')).map((item) => item.key),
    ['forms.definitions', 'forms.submissions'],
  );
  const submissions = registry.capabilities('site').find((item) => item.key === 'forms.submissions');
  assert.deepEqual(submissions?.actions.map((action) => action.key), ['view']);
});

test('exposes one small deterministic registration entry point', () => {
  const service = {} as FormsService;
  const registration = registerForms(service, {
    hooks: createFormsHooks(),
    coreHooks: createCoreHooks(),
  });
  assert.equal(registration.service, service);
  assert.equal(registration.manifest, formsManifest);
  assert.equal(registration.hooks.isFrozen, true);
  assert.equal(registration.coreHooks.isFrozen, true);
  assert.equal(registration.roleContribution, formsRoleContribution);
  assert.deepEqual(registration.operationIds, formsOperationIds);
  assert.equal(Object.isFrozen(registration), true);
});
