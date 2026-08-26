import assert from 'node:assert/strict';
import test from 'node:test';
import { membershipsManifest, membershipsRoleContribution } from './manifest.ts';

test('Memberships Plugin is Network-only and contributes focused management actions', () => {
  assert.deepEqual(membershipsManifest.allowedScopes, ['network']);
  assert.deepEqual(membershipsManifest.dependencies, []);
  assert.deepEqual(
    membershipsRoleContribution.capabilities[0]?.actions.map(({ key }) => key),
    ['view', 'manage_plans', 'manage_memberships'],
  );
});
