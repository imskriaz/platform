import assert from 'node:assert/strict';
import test from 'node:test';
import { projectSurfaceRole } from './surfaceRoles.ts';

test('projects higher authority to the current administration surface', () => {
  assert.equal(projectSurfaceRole('platform_admin', 'platform'), 'platform_admin');
  assert.equal(projectSurfaceRole('platform_admin', 'network'), 'network_admin');
  assert.equal(projectSurfaceRole('platform_admin', 'site'), 'admin');
  assert.equal(projectSurfaceRole('network_admin', 'site'), 'admin');
});

test('does not reveal signed-in authority in ordinary UI', () => {
  for (const role of ['platform_admin', 'network_admin', 'admin', 'user'] as const) {
    assert.equal(projectSurfaceRole(role, 'user'), 'user');
  }
  assert.equal(projectSurfaceRole('guest', 'user'), 'guest');
});
