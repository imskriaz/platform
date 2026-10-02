import assert from 'node:assert/strict';
import test from 'node:test';
import { registerPluginUi } from './registry.ts';

test('installed module registrations are owner-scoped, complete, frozen after registration and revocable', () => {
  const screen = () => null;
  let captured: Parameters<import('@platform/plugin-ui-sdk/v1').PluginUiModule['register']>[0] | undefined;
  const registry = registerPluginUi({ sdkVersion: 1, register(scope: NonNullable<typeof captured>) { captured = scope; scope.registerScreen('sample.screen', screen); } }, 'sample', ['sample.screen']);
  assert.equal(registry.screen('sample.screen'), screen);
  assert.throws(() => captured!.registerScreen('sample.screen', screen), /closed/u);
  registry.revoke(); registry.revoke();
  assert.equal(captured!.signal.aborted, true);
  assert.equal(registry.screen('sample.screen'), undefined);
  for (const module of [
    { sdkVersion: 2, register() {} }, { sdkVersion: 1, register() {} },
    { sdkVersion: 1, register(scope: NonNullable<typeof captured>) { scope.registerScreen('other.screen', screen); } },
    { sdkVersion: 1, register(scope: NonNullable<typeof captured>) { scope.registerScreen('sample.screen', screen); scope.registerScreen('sample.screen', screen); } },
  ]) assert.throws(() => registerPluginUi(module, 'sample', ['sample.screen']));
});
