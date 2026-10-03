import assert from 'node:assert/strict';
import test from 'node:test';
import { createPluginOperationCommandKey, pluginOperationCommandPolicy } from '@platform/api-client/plugin-operation-command';
import { createOperationCommands, type OperationCommandOptions } from './operation-commands.ts';
const now = 1_800_000_000_000;
const revision = 'a'.repeat(64);
function memoryStorage() {
 const values = new Map<string, string>();
 return { values, getItem(key: string) { return values.get(key) ?? null; }, setItem(key: string, value: string) { values.set(key, value); }, removeItem(key: string) { values.delete(key); } };
}
function setup(overrides: Partial<OperationCommandOptions> = {}) {
 const storage = memoryStorage();
 const options: OperationCommandOptions = { operations: ['owner.run'], version: '1.0.0', generation: '9', scope: { plugin: 'owner', requester: '101', network: '3', site: '31' }, storage, identity: () => createPluginOperationCommandKey(now), now: () => now, ...overrides };
 return { storage, options, commands: createOperationCommands(options) };
}
test('exact original payload and revision survive refresh, canonical input order and settings changes', () => {
 const { options, commands } = setup(); const original = commands.input('owner.run', revision, { text: 'Original', flag: true });
 const restored = createOperationCommands(options);
 assert.deepEqual(restored.recover('owner.run'), original);
 assert.deepEqual(restored.input('owner.run', revision, { flag: true, text: 'Original' }), { ...original, input: { flag: true, text: 'Original' } });
 assert.throws(() => restored.input('owner.run', 'b'.repeat(64), { text: 'Changed' }), /unfinished/u);
 assert.deepEqual(restored.recover('owner.run'), original);
});
test('requester and tenant scopes are separate while old release and removed operation remain discoverable', () => {
 const { options, commands } = setup(); commands.input('owner.run', revision, { text: 'Private' });
 for (const scope of [{ ...options.scope, requester: '102' }, { ...options.scope, site: '32' }, { ...options.scope, network: '4' }]) assert.equal(createOperationCommands({ ...options, scope }).snapshot().length, 0);
 for (const change of [{ generation: '10' }, { version: '2.0.0' }, { operations: [] }]) {
  const changed = createOperationCommands({ ...options, ...change }); assert.equal(changed.snapshot().length, 1); assert.throws(() => changed.recover('owner.run'), /extension changed/u);
 }
});
test('expired and future keys cannot dispatch or refresh identity; explicit discard is required', () => {
 const { options, commands } = setup(); const original = commands.input('owner.run', revision, {});
 const expired = createOperationCommands({ ...options, now: () => now + pluginOperationCommandPolicy.lifetimeMs });
 assert.throws(() => expired.recover('owner.run'), /expired/u); assert.equal(expired.snapshot()[0]!.command.idempotency_key, original.idempotency_key);
 assert.throws(() => setup({ identity: () => createPluginOperationCommandKey(now + 30_001) }).commands.input('owner.run', revision, {}), /expired/u);
 expired.discard('owner.run'); assert.equal(expired.snapshot().length, 0);
});
test('failed or ignored persistence seals every subsequent dispatch, including the former memory bypass', () => {
 for (const mode of ['throw', 'ignore', 'read'] as const) {
  const storage = memoryStorage(); let written = false;
  const port = { getItem(key: string) { if (mode === 'read' && written) throw new Error('read'); return storage.getItem(key); }, setItem(key: string, raw: string) { written = true; if (mode === 'throw') throw new Error('quota'); if (mode !== 'ignore') storage.setItem(key, raw); }, removeItem: storage.removeItem };
  const { commands } = setup({ storage: port }); assert.throws(() => commands.input('owner.run', revision, {}), /unavailable/u); assert.throws(() => commands.input('owner.run', revision, {}), /unavailable/u); assert.ok(commands.error());
 }
});
test('result generation/version is checked before removal and ignored removal remains explicit', () => {
 const { options, commands } = setup(); const command = commands.input('owner.run', revision, {});
 assert.throws(() => commands.complete('owner.run', command, { version: '1.0.0', activation_generation: '10' }), /extension changed/u); assert.equal(commands.snapshot().length, 1);
 const ignored = createOperationCommands({ ...options, storage: { ...options.storage, removeItem() {} } });
 assert.throws(() => ignored.complete('owner.run', command, { version: '1.0.0', activation_generation: '9' }), /unavailable/u); assert.ok(ignored.error());
 assert.equal(createOperationCommands(options).snapshot().length, 1);
 commands.complete('owner.run', command, { version: '1.0.0', activation_generation: '9' }); assert.equal(commands.snapshot().length, 0);
});
test('corrupt state is discoverable and only verified explicit clearing restores admission', () => {
 const { storage, options, commands } = setup(); commands.input('owner.run', revision, {}); const key = [...storage.values.keys()][0]!; storage.setItem(key, '{partial');
 const corrupt = createOperationCommands(options); assert.ok(corrupt.error()); assert.throws(() => corrupt.input('owner.run', revision, {}), /unavailable/u);
 corrupt.clearUnavailable(); assert.equal(corrupt.error(), undefined); assert.ok(corrupt.input('owner.run', revision, {}).idempotency_key);
});
test('signed operation and aggregate storage bounds allow full text fields without unbounded growth', () => {
 const { commands } = setup(); assert.throws(() => commands.input('owner.other', revision, {}), /unavailable/u);
 assert.equal(commands.input('owner.run', revision, { text: 'x'.repeat(32768) }).input.text, 'x'.repeat(32768));
 const large = setup(); assert.throws(() => large.commands.input('owner.run', revision, { text: 'x'.repeat(pluginOperationCommandPolicy.maximumRequestBodyBytes) })); assert.equal(large.commands.snapshot().length, 0);
});

test('late completion cannot erase a newer explicit command and snapshots cannot mutate stored intent', () => {
 const { commands } = setup(); const first = commands.input('owner.run', revision, { text: 'First' });
 const snapshot = commands.snapshot(); snapshot[0]!.command.input.text = 'Tampered'; assert.equal(commands.recover('owner.run').input.text, 'First');
 commands.discard('owner.run'); const second = commands.input('owner.run', revision, { text: 'Second' });
 commands.complete('owner.run', first, { version: '1.0.0', activation_generation: '9' });
 assert.equal(commands.recover('owner.run').idempotency_key, second.idempotency_key);
});

test('aggregate storage ceiling and missing storage deny before another command is admitted', () => {
 const operations = ['owner.one', 'owner.two', 'owner.three']; const { commands } = setup({ operations });
 const input = { text: '\u0001'.repeat(32768) };
 commands.input('owner.one', revision, input); commands.input('owner.two', revision, input);
 assert.throws(() => commands.input('owner.three', revision, input), /unavailable/u); assert.equal(commands.snapshot().length, 2);
 const { options } = setup(); assert.throws(() => createOperationCommands({ ...options, storage: undefined as never }), /unavailable/u);
});

test('owning validators reject newline, oversized scope and corrupted same-UUID completion', () => {
 for (const change of [{ version: '1.0.0\n' }, { generation: '9\n' }, { scope: { plugin: 'owner', network: '3', site: '31', requester: '9223372036854775808' } }]) assert.throws(() => setup(change), /unavailable/u);
 const { commands } = setup(); const command = commands.input('owner.run', revision, { text: 'Original' });
 assert.throws(() => commands.complete('owner.run', { ...command, input: { text: 'Changed' } }, { version: '1.0.0', activation_generation: '9' }), /unfinished/u);
 assert.equal(commands.recover('owner.run').input.text, 'Original');
 assert.throws(() => commands.input('owner.run', revision + '\n', {}));
});

test('shared managers preserve other operations and notify mounted same-window owners', () => {
 const { options } = setup({ operations: ['owner.one', 'owner.two'] }); const first = createOperationCommands(options); const second = createOperationCommands(options); let notices = 0;
 const unsubscribe = second.subscribe(() => notices++);
 first.input('owner.one', revision, { text: 'One' }); assert.equal(second.snapshot().length, 1); assert.ok(notices);
 second.input('owner.two', revision, { text: 'Two' }); first.discard('owner.one');
 assert.equal(second.snapshot().length, 1); assert.equal(second.snapshot()[0]!.operation, 'owner.two'); assert.equal(createOperationCommands(options).snapshot().length, 1);
 unsubscribe();
});

test('default identity generator honors injected clock', () => {
 const { commands } = setup({ identity: undefined }); const command = commands.input('owner.run', revision, {});
 assert.equal(Number.parseInt(command.idempotency_key.slice(0, 13).replace('-', ''), 16), now);
});
