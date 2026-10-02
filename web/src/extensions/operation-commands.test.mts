import assert from 'node:assert/strict';
import test from 'node:test';
import { createOperationCommands } from './operation-commands.ts';

const generator = () => { let next = 0; return () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`; };
function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); },
    removeItem(key: string) { values.delete(key); },
  };
}

test('unknown outcomes reuse one canonical UUID across retries and scalar object key order', () => {
  const commands = createOperationCommands(['owner.operation'], generator());
  const first = commands.input('owner.operation', 'revision', { text: 'Input', flag: true });
  const retry = commands.input('owner.operation', 'revision', { flag: true, text: 'Input' });
  assert.equal(first.idempotency_key, retry.idempotency_key);
  assert.deepEqual(first.input, { text: 'Input', flag: true });
});

test('changed input, settings revision, intentional edit and completed new action use new IDs', () => {
  const commands = createOperationCommands(['owner.operation'], generator());
  const first = commands.input('owner.operation', 'one', { text: 'Input' });
  commands.discard('owner.operation');
  const changed = commands.input('owner.operation', 'one', { text: 'Changed' });
  commands.discard('owner.operation');
  const revised = commands.input('owner.operation', 'two', { text: 'Changed' });
  assert.notEqual(first.idempotency_key, changed.idempotency_key);
  assert.notEqual(changed.idempotency_key, revised.idempotency_key);
  commands.complete('owner.operation', first.idempotency_key);
  assert.equal(commands.input('owner.operation', 'two', { text: 'Changed' }).idempotency_key, revised.idempotency_key);
  commands.complete('owner.operation', revised.idempotency_key);
  const completed = commands.input('owner.operation', 'two', { text: 'Changed' });
  assert.notEqual(completed.idempotency_key, revised.idempotency_key);
  commands.discard('owner.operation');
  assert.notEqual(commands.input('owner.operation', 'two', { text: 'Changed' }).idempotency_key, completed.idempotency_key);
});

test('unresolved operation identity survives browser refresh and intentional discard clears it', () => {
  const storage = memoryStorage();
  const first = createOperationCommands(['owner.operation'], generator(), storage, 'owner:one');
  const command = first.input('owner.operation', 'one', { text: 'Input' });
  const refreshed = createOperationCommands(['owner.operation'], () => '00000000-0000-4000-8000-000000000002', storage, 'owner:one');
  assert.equal(refreshed.input('owner.operation', 'one', { text: 'Input' }).idempotency_key, command.idempotency_key);
  assert.throws(() => refreshed.input('owner.operation', 'one', { text: 'Changed' }), /unresolved recovery/u);
  refreshed.discard('owner.operation');
  assert.notEqual(refreshed.input('owner.operation', 'one', { text: 'Changed' }).idempotency_key, command.idempotency_key);
});

test('corrupt or oversized recovery state fails closed before dispatch', () => {
  const storage = memoryStorage();
  storage.setItem('platform.pluginOperation.owner:one.owner.operation', JSON.stringify({ key: 'invalid', signature: 'one' }));
  const commands = createOperationCommands(['owner.operation'], generator(), storage, 'owner:one');
  assert.throws(() => commands.input('owner.operation', 'one', { text: 'Input' }), /recovery state is unavailable/u);
  storage.setItem('platform.pluginOperation.owner:one.owner.operation', 'x'.repeat(8193));
  assert.throws(() => commands.input('owner.operation', 'one', { text: 'Input' }), /recovery state is unavailable/u);
});

test('operations stay bounded by the signed descriptor and there is no identity fallback', () => {
  const commands = createOperationCommands(['owner.operation'], () => 'unavailable');
  assert.throws(() => commands.input('owner.other', 'one', {}), /unavailable/u);
  assert.throws(() => commands.input('owner.operation', 'one', {}), /identity is unavailable/u);
});
