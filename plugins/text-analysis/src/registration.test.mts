import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginApplication, PluginApplicationHandlers, PluginApplicationOperationContext, PluginRuntimeRegistrationScope, PluginHost, PluginHostInputs, PluginHostOutputs } from '@platform/extensions';
import { registration } from './registration.ts';

function registered() {
  let descriptor: PluginApplication | undefined;
  let handlers: PluginApplicationHandlers | undefined;
  registration.registerApplication({ register(application, implementation) { descriptor = application; handlers = implementation; } });
  assert.ok(descriptor && handlers);
  return { descriptor, handlers };
}

test('reference operation applies declared filters and actions without persisting text', async () => {
  const { descriptor, handlers } = registered();
  const actions: unknown[] = [];
  const saved: unknown[] = [];
  const queued: unknown[] = [];
  const signal = new AbortController().signal;
  const context: PluginApplicationOperationContext = {
    settings: { word_limit: 2, heading: '' }, signal, idempotencyKey: '12345678-1234-4123-8123-123456789abc',
    host: { async call<Service extends keyof PluginHostInputs>(service: Service, input: PluginHostInputs[Service]): Promise<PluginHostOutputs[Service]> {
      if (service === 'plugin.records.create') {
        saved.push(input);
        const response: PluginHostOutputs['plugin.records.create'] = { id: '12345678-1234-4123-8123-123456789abc', revision: '1', primary_locale: 'en', locale: 'en',
          values: (input as PluginHostInputs['plugin.records.create']).values, translation_state: { note: 'primary' } };
        return response as unknown as PluginHostOutputs[Service];
      }
      assert.equal(service, 'plugin.tasks.enqueue'); queued.push(input);
      return { accepted: true } as PluginHostOutputs[Service];
    } },
    applyFilters: async (key, value) => {
      assert.ok(descriptor.hooks.some((hook) => hook.key === key && hook.kind === 'filter'));
      return handlers.hooks![key]!(value, { signal });
    },
    doAction: async (key, value) => {
      assert.ok(descriptor.hooks.some((hook) => hook.key === key && hook.kind === 'action'));
      actions.push(value);
      await handlers.hooks![key]!(value, { signal });
    },
  };
  const result = await handlers.operations['text-analysis.analyze']!({ text: '  one\n two three  ' }, context);
  assert.deepEqual(result, { words: 3, characters: 18, within_limit: false });
  assert.deepEqual(actions, [result]);
  assert.deepEqual(saved, [{ tableKey: 'analyses', values: { words: 3, characters: 18, within_limit: false, note: '' } }]);
  assert.deepEqual(queued, [{ key: 'text-analysis.verify', payload: { words: 3, characters: 18 }, deduplicationKey: `analysis:${context.idempotencyKey}` }]);
  assert.deepEqual(await handlers.operations['text-analysis.analyze']!({ text: '' }, context), { words: 0, characters: 0, within_limit: true });
  assert.deepEqual(await handlers.operations['text-analysis.analyze']!({ text: '🙂' }, context), { words: 1, characters: 1, within_limit: true });
});

test('aborted work and malformed hook results fail before reporting success', async () => {
  const { handlers } = registered();
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  const context: PluginApplicationOperationContext = { settings: { word_limit: 2, heading: '' }, signal: controller.signal,
    idempotencyKey: '12345678-1234-4123-8123-123456789abc',
    applyFilters: async () => [], doAction: async () => undefined };
  await assert.rejects(() => Promise.resolve(handlers.operations['text-analysis.analyze']!({ text: 'one' }, context)), /cancelled/u);
  await assert.rejects(() => Promise.resolve(handlers.operations['text-analysis.analyze']!({ text: 'one' }, {
    ...context, signal: new AbortController().signal, applyFilters: async () => [3],
  })), /invalid result/u);
});

test('reference scheduled task uses safe host services and the task idempotency identity', async () => {
  let handlers: Parameters<PluginRuntimeRegistrationScope['register']>[1] | undefined;
  registration.registerRuntime({ register(descriptor, implementation) {
    assert.equal(descriptor.tasks[0]!.key, 'text-analysis.verify'); handlers = implementation;
  } });
  const calls: string[] = [];
  const host: PluginHost = { async call<Service extends keyof PluginHostInputs>(service: Service, _input: PluginHostInputs[Service]): Promise<PluginHostOutputs[Service]> {
    calls.push(service);
    return (service === 'core.clock.read' ? { now: '2026-10-01T00:00:00.000Z' } : { revision: 'a'.repeat(64), values: { word_limit: 2, heading: '' } }) as PluginHostOutputs[Service];
  } };
  assert.deepEqual(await handlers!.tasks['text-analysis.verify']!({ words: 3, characters: 16 }, { host, signal: new AbortController().signal, idempotencyKey: 'schedule:1' }),
    { within_limit: false, checked_at: '2026-10-01T00:00:00.000Z' });
  assert.deepEqual(calls, ['core.clock.read', 'plugin.settings.read']);
});

test('reference published hooks reorder authorized IDs and validate redacted post events without host services', async () => {
  let implementation: Parameters<PluginRuntimeRegistrationScope['register']>[1] | undefined;
  registration.registerRuntime({ register(_descriptor, handlers) { implementation = handlers; } });
  const context = { signal: new AbortController().signal };
  assert.deepEqual(await implementation!.hooks['text-analysis.post-order']!({ ids: ['1', '2'] }, context), { ids: ['2', '1'] });
  assert.equal(await implementation!.hooks['text-analysis.post-change']!({ change: 'deleted', post_id: '1' }, context), undefined);
  assert.throws(() => implementation!.hooks['text-analysis.post-change']!({ change: 'deleted', post_id: '1', actor: 'secret' } as never, context), /invalid/u);
});
