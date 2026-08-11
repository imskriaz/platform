import assert from 'node:assert/strict';
import test from 'node:test';
import { projectSurfaceRole } from './surfaceRoles.ts';

test('projects higher authority to the current administration surface', () => {
  assert.equal(projectSurfaceRole('platform', 'platform'), 'platform');
  assert.equal(projectSurfaceRole('platform', 'network'), 'network');
  assert.equal(projectSurfaceRole('platform', 'site'), 'admin');
  assert.equal(projectSurfaceRole('network', 'site'), 'admin');
});

test('does not reveal signed-in authority in ordinary UI', () => {
  for (const role of ['platform', 'network', 'admin', 'user'] as const) {
    assert.equal(projectSurfaceRole(role, 'user'), 'user');
  }
  assert.equal(projectSurfaceRole('guest', 'user'), 'guest');
});
