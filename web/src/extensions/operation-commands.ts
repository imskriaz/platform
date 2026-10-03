import type { InvokePluginApplicationInput } from '@platform/api-client';
import { createPluginOperationCommandKey, isPluginOperationCommandKey, pluginOperationCommandExpiry, pluginOperationCommandPolicy as policy } from '@platform/api-client/plugin-operation-command';
import type { PluginScalar } from '@platform/extensions';
import { validExtensionKey, validExtensionVersion, validPluginActivationGeneration, validPluginText } from '@platform/extensions';
type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type OperationRecovery = Readonly<{ operation: string; command: InvokePluginApplicationInput }>;
export type OperationCommandOptions = Readonly<{ operations: readonly string[]; version: string; generation: string;
 scope: Readonly<{ requester: string; network: string; site: string; plugin: string }>; storage: StoragePort; identity?: () => string; now?: () => number }>;
const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
const signature = (command: InvokePluginApplicationInput) => JSON.stringify([command.version, command.activation_generation, command.revision, Object.entries(command.input).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)]);
const copy = (command: InvokePluginApplicationInput): InvokePluginApplicationInput => ({ ...command, input: { ...command.input } });
// sessionStorage has no same-window storage event. Mounted owners share this notice.
const storageListeners = new Map<string, Set<() => void>>();
/** Persist exact intent before admission. Storage uncertainty seals this manager. */
export function createOperationCommands(options: OperationCommandOptions) {
 const { scope, storage } = options;
 if (!storage || ![scope.requester, scope.network, scope.site].every(validPluginActivationGeneration) || !validExtensionKey(scope.plugin) || scope.plugin.trim() !== scope.plugin
   || !validExtensionVersion(options.version) || !validPluginActivationGeneration(options.generation)) throw new Error('The operation recovery state is unavailable.');
 const storageKey = `platform.pluginOperations.${JSON.stringify([scope.network, scope.site, scope.requester, scope.plugin])}`;
 const allowed = new Set(options.operations); const now = options.now ?? Date.now;
 const listeners = new Set<() => void>(); let entries: OperationRecovery[] = []; let failure: Error | undefined;
 const notify = () => listeners.forEach((listener) => listener());
 const fail = (cause: unknown): never => { failure = new Error('The operation recovery state is unavailable.', { cause }); notify(); throw failure; };
 const validate = (value: unknown): OperationRecovery[] => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 || (value as { format?: unknown }).format !== 1 || !Array.isArray((value as { entries?: unknown }).entries)) throw new Error();
  const restored = (value as { entries: OperationRecovery[] }).entries;
  if (restored.length > policy.maximumPendingPerUserSite) throw new Error(); const operations = new Set<string>();
  for (const entry of restored) {
   const command = entry?.command;
   // Application ownedKey/field bounds are narrower than runtime Task names.
   if (!entry || Object.keys(entry).length !== 2 || typeof entry.operation !== 'string' || !entry.operation.startsWith(`${scope.plugin}.`)
    || /^[a-z][a-z0-9_]{0,47}$/u.exec(entry.operation.slice(scope.plugin.length + 1))?.[0] !== entry.operation.slice(scope.plugin.length + 1) || operations.has(entry.operation)
    || !command || Object.keys(command).length !== 5 || !validExtensionVersion(command.version)
    || !validPluginActivationGeneration(command.activation_generation) || typeof command.revision !== 'string' || /^[a-f0-9]{64}$/u.exec(command.revision)?.[0] !== command.revision || !isPluginOperationCommandKey(command.idempotency_key)
    || !command.input || typeof command.input !== 'object' || Array.isArray(command.input) || Object.keys(command.input).length > 16
    || Object.keys(command.input).some((key) => /^[a-z][a-z0-9_]{0,47}$/u.exec(key)?.[0] !== key)
    || Object.values(command.input).some((item) => !validPluginText(item, 32768) && typeof item !== 'boolean' && !(typeof item === 'number' && Number.isSafeInteger(item) && Math.abs(item) <= 1_000_000_000))
    || bytes(JSON.stringify(command)) > policy.maximumRequestBodyBytes) throw new Error();
   operations.add(entry.operation);
  }
  return restored.map((entry) => ({ operation: entry.operation, command: copy(entry.command) }));
 };
 const read = () => { const raw = storage.getItem(storageKey); if (raw === null) return []; if (bytes(raw) > policy.maximumBrowserCommandBytes) throw new Error(); return validate(JSON.parse(raw)); };
 const persist = (next: OperationRecovery[]) => {
  const raw = JSON.stringify({ format: 1, entries: next }); if (next.length > policy.maximumPendingPerUserSite || bytes(raw) > policy.maximumBrowserCommandBytes) throw new Error();
  if (!next.length) { storage.removeItem(storageKey); if (storage.getItem(storageKey) !== null) throw new Error(); }
  else { storage.setItem(storageKey, raw); if (storage.getItem(storageKey) !== raw) throw new Error(); }
  entries = next; notify(); storageListeners.get(storageKey)?.forEach((listener) => listener());
 };
 try { entries = read(); } catch (error) { failure = new Error('The operation recovery state is unavailable.', { cause: error }); }
 const refresh = () => { if (failure) throw failure; try { entries = read(); } catch (error) { fail(error); } };
 return Object.freeze({
  subscribe(listener: () => void) {
   listeners.add(listener);
   const update = () => { if (!failure) { try { entries = read(); } catch (cause) { failure = new Error('The operation recovery state is unavailable.', { cause }); } } listener(); };
   const shared = storageListeners.get(storageKey) ?? new Set<() => void>(); shared.add(update); storageListeners.set(storageKey, shared);
   return () => { listeners.delete(listener); shared.delete(update); if (!shared.size) storageListeners.delete(storageKey); };
  }, snapshot: () => entries.map((entry) => ({ ...entry, command: copy(entry.command) })), error: () => failure,
  input(operation: string, revision: string, input: Readonly<Record<string, PluginScalar>>): InvokePluginApplicationInput {
   refresh(); if (!allowed.has(operation)) throw new Error('The operation is unavailable.'); const previous = entries.find((entry) => entry.operation === operation);
   const candidate: InvokePluginApplicationInput = { version: options.version, activation_generation: options.generation, revision, input: { ...input }, idempotency_key: previous?.command.idempotency_key ?? (options.identity ? options.identity() : createPluginOperationCommandKey(now())) };
   validate({ format: 1, entries: [{ operation, command: candidate }] });
   if (previous && signature(previous.command) !== signature(candidate)) throw new Error('Review the unfinished operation before starting another.');
   if (pluginOperationCommandExpiry(candidate.idempotency_key, now()) === null) throw new Error('The unfinished operation has expired. Review its result before starting another.');
   if (!previous) { try { persist([...entries, { operation, command: candidate }]); } catch (error) { fail(error); } } return copy(candidate);
  },
  recover(operation: string): InvokePluginApplicationInput {
   refresh(); const entry = entries.find((item) => item.operation === operation);
   if (!entry || !allowed.has(operation) || entry.command.version !== options.version || entry.command.activation_generation !== options.generation) throw new Error('The extension changed. Review the unfinished operation.');
   if (pluginOperationCommandExpiry(entry.command.idempotency_key, now()) === null) throw new Error('The unfinished operation has expired. Review its result before starting another.'); return copy(entry.command);
  },
  complete(operation: string, command: InvokePluginApplicationInput, result: { version: string; activation_generation: string }) {
   refresh(); if (result.version !== command.version || result.activation_generation !== command.activation_generation) throw new Error('The extension changed. Review the unfinished operation.');
   const entry = entries.find((item) => item.operation === operation); if (!entry || entry.command.idempotency_key !== command.idempotency_key) return;
   if (signature(entry.command) !== signature(command)) throw new Error('Review the unfinished operation before starting another.');
   try { persist(entries.filter((item) => item !== entry)); } catch (error) { fail(error); }
  },
  discard(operation: string) { refresh(); try { persist(entries.filter((entry) => entry.operation !== operation)); } catch (error) { fail(error); } },
  clearUnavailable() { try { storage.removeItem(storageKey); if (storage.getItem(storageKey) !== null) throw new Error(); entries = []; failure = undefined; notify(); storageListeners.get(storageKey)?.forEach((listener) => listener()); } catch (error) { fail(error); } },
 });
}
export type OperationCommands = ReturnType<typeof createOperationCommands>;
