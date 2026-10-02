import type { InvokePluginApplicationInput } from '@platform/api-client';
import type { PluginScalar } from '@platform/extensions';
import { validPluginCommandIdentity } from '@platform/extensions';

/** One current logical command per signed operation; unknown outcomes remain retryable. */
export function createOperationCommands(
  operations: readonly string[],
  identity: () => string = () => crypto.randomUUID(),
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  storagePrefix = 'default',
) {
  const allowed = new Set(operations);
  const commands = new Map<string, { signature: string; key: string }>();
  const storageKey = (operation: string) => `platform.pluginOperation.${storagePrefix}.${operation}`;
  const readStored = (operation: string) => {
    if (!storage) return undefined;
    const raw = storage.getItem(storageKey(operation));
    if (raw === null) return undefined;
    if (raw.length > 8192) throw new Error('The Plugin operation recovery state is unavailable.');
    try {
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== 'object' || Array.isArray(value)
        || typeof (value as { signature?: unknown }).signature !== 'string'
        || (value as { signature: string }).signature.length > 4096
        || !validPluginCommandIdentity((value as { key?: unknown }).key)) {
        throw new Error();
      }
      return value as { signature: string; key: string };
    } catch {
      throw new Error('The Plugin operation recovery state is unavailable.');
    }
  };
  const persist = (operation: string, command: { signature: string; key: string }) => {
    if (!storage) return;
    const raw = JSON.stringify(command);
    if (raw.length > 8192) throw new Error('The Plugin operation recovery state is too large.');
    try { storage.setItem(storageKey(operation), raw); } catch (error) { throw new Error('The Plugin operation recovery state is unavailable.', { cause: error }); }
    if (storage.getItem(storageKey(operation)) !== raw) throw new Error('The Plugin operation recovery state is unavailable.');
  };
  return Object.freeze({
    input(operation: string, revision: string, input: Readonly<Record<string, PluginScalar>>): InvokePluginApplicationInput {
      if (!allowed.has(operation)) throw new Error('The Plugin operation is unavailable.');
      const signature = JSON.stringify([revision, Object.keys(input).sort().map((key) => [key, input[key]])]);
      let command = commands.get(operation);
      if (!command) command = readStored(operation);
      if (command && command.signature !== signature) throw new Error('The Plugin operation has an unresolved recovery command.');
      if (!command || command.signature !== signature) {
        const key = identity();
        if (!validPluginCommandIdentity(key)) throw new Error('The Plugin command identity is unavailable.');
        command = { signature, key }; commands.set(operation, command);
        persist(operation, command);
      } else commands.set(operation, command);
      if (!command) throw new Error('The Plugin command identity is unavailable.');
      return { idempotency_key: command.key, revision, input: { ...input } };
    },
    complete(operation: string, key: string) {
      if (commands.get(operation)?.key !== key) return;
      commands.delete(operation);
      if (storage) {
        try { storage.removeItem(storageKey(operation)); } catch (error) { throw new Error('The Plugin operation recovery state is unavailable.', { cause: error }); }
        if (storage.getItem(storageKey(operation)) !== null) throw new Error('The Plugin operation recovery state is unavailable.');
      }
    },
    discard(operation: string) {
      if (!allowed.has(operation)) throw new Error('The Plugin operation is unavailable.');
      commands.delete(operation);
      if (storage) {
        try { storage.removeItem(storageKey(operation)); } catch (error) { throw new Error('The Plugin operation recovery state is unavailable.', { cause: error }); }
        if (storage.getItem(storageKey(operation)) !== null) throw new Error('The Plugin operation recovery state is unavailable.');
      }
    },
  });
}
