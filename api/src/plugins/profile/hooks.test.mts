import assert from 'node:assert/strict';
import test from 'node:test';
import { createProfileHooks } from './hooks.ts';

test('owns a frozen Profile hook namespace', () => {
  const hooks = createProfileHooks();

  assert.equal(hooks.isFrozen, true);
  assert.throws(
    () => hooks.addAction('core.posts.created' as never, (() => undefined) as never),
    /outside the profile\./u,
  );
  assert.throws(
    () => hooks.addFilter('core.users.list' as never, ((value: unknown) => value) as never),
    /outside the profile\./u,
  );
});
