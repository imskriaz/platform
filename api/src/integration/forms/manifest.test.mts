import assert from 'node:assert/strict';
import test from 'node:test';
import { RoleCapabilityRegistry } from '../../core/roles/registry.ts';
import { formsManifest, formsRoleContribution } from '@platform/forms/server/manifest';
import { registerForms } from '@platform/forms/server/register';
import { createFormsHooks } from '@platform/forms/server/hooks';
import { createCoreHooks } from '../../core/extensions/core-hooks.ts';
import type { FormsService } from '@platform/forms/server/service';

test('declares one Site/Network Plugin with valid namespaced capabilities', () => {
  assert.equal(formsManifest.key, 'forms');
  assert.deepEqual(formsManifest.allowedScopes, ['network', 'site']);
  const registry = new RoleCapabilityRegistry([formsRoleContribution]);
  assert.deepEqual(
    registry.capabilities('site').filter((item) => item.key.startsWith('forms.')).map((item) => item.key),
    ['forms.definitions', 'forms.submissions'],
  );
  const submissions = registry.capabilities('site').find((item) => item.key === 'forms.submissions');
  assert.deepEqual(submissions?.actions.map((action) => action.key), ['view', 'redact']);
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
  assert.equal(Object.isFrozen(registration), true);
});
