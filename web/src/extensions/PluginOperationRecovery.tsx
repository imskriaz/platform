import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { type AdminEnvironment, type PluginApplicationDescriptor, type PluginApplicationResult, type InvokePluginApplicationInput } from '@platform/api-client';
import { pluginOperationCommandExpiry } from '@platform/api-client/plugin-operation-command';
import { Button, ErrorState } from '@platform/ui';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { createOperationCommands, type OperationCommands } from './operation-commands';
import { invokePluginApplication } from './application-api';
import { useExtensionTranslations } from './owner-localization';
import { validatePluginValues } from '@platform/extensions';

type RecoveryContext = { commands: OperationCommands; discard(operation: string): boolean; setDirty(value: boolean): void;
  execute(operation: string, command: InvokePluginApplicationInput, signal: AbortSignal): Promise<PluginApplicationResult> };
const Context = createContext<RecoveryContext | undefined>(undefined);
export function usePluginOperationRecovery(): RecoveryContext {
  const value = useContext(Context); if (!value) throw new Error('The operation recovery state is unavailable.'); return value;
}
export function PluginOperationRecovery({ descriptor, environment, children }: {
  descriptor: PluginApplicationDescriptor; environment: AdminEnvironment; children: ReactNode;
}) {
  const __ = useAdminTranslations();
  const ownerTranslate = useExtensionTranslations();
  const dirty = useRef(false);
  const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  const lifetime = useRef(new AbortController());
  useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => controller.abort(); }, []);
  const [state] = useState(() => {
    try { return { commands: createOperationCommands({ operations: descriptor.application.operations.map((item) => item.key),
      version: descriptor.version, generation: descriptor.activation_generation,
      scope: { requester: environment.user.id, network: environment.network_id, site: environment.site_id, plugin: descriptor.plugin_key },
      storage: globalThis.sessionStorage }) }; }
    catch { return { commands: undefined }; }
  });
  const [, changed] = useState(0);
  const commands = state.commands;
  useEffect(() => commands?.subscribe(() => changed((value) => value + 1)), [commands]);
  const [pending, setPending] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ operation: string; value: PluginApplicationResult }>();
  const busy = useRef(false);
  const hasChanges = useCallback(() => dirty.current || Boolean(commands?.error() || commands?.snapshot().length), [commands]);
  useUnsavedChanges(hasChanges, __('An operation is unfinished. Leave this page and keep it for recovery?'));
  const discard = (operation: string) => {
    if (busy.current || !commands) return false;
    if (commands.snapshot().some((entry) => entry.operation === operation)
      && !window.confirm(__('The operation may have completed. Review its result before discarding this recovery command. Discard it?'))) return false;
    try { commands.discard(operation); setFailed(false); return true; } catch { setFailed(true); return false; }
  };
  const execute = async (operation: string, command: InvokePluginApplicationInput, signal: AbortSignal) => {
    if (!commands || busy.current) throw new Error('The operation is unavailable.');
    const combined = AbortSignal.any([signal, lifetime.current.signal]); combined.throwIfAborted();
    busy.current = true;
    try {
      const next = await invokePluginApplication(descriptor.plugin_key, operation, command, combined);
      combined.throwIfAborted();
      const definition = descriptor.application.operations.find((item) => item.key === operation);
      if (!definition) throw new Error('The operation is unavailable.');
      validatePluginValues(definition.output, next.output);
      commands.complete(operation, command, next);
      return next;
    } finally { busy.current = false; }
  };
  const retry = async (operation: string) => {
    if (!commands || busy.current) return;
    setPending(operation); setFailed(false); setResult(undefined);
    const signal = lifetime.current.signal;
    try { const next = await execute(operation, commands.recover(operation), signal); if (!signal.aborted) setResult({ operation, value: next }); }
    catch { if (!signal.aborted) setFailed(true); }
    finally { if (!signal.aborted) setPending(undefined); }
  };
  if (!commands) return <ErrorState title={__('Operation recovery is unavailable. Enable session storage and reload.')} />;
  return <Context.Provider value={{ commands, discard, setDirty, execute }}>
    {(commands.error() || commands.snapshot().length > 0) && <section aria-label={__('Unfinished operations')} className="mb-4 space-y-3 rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <p className="font-medium">{__('An operation is unfinished. Retry its original request or review its result before discarding it.')}</p>
      {commands.error() ? <div role="alert" className="space-y-2"><p>{__('Operation recovery is unavailable. Review existing results before clearing recovery data.')}</p><Button variant="outline" onClick={() => {
        if (!window.confirm(__('The operation may have completed. Review its result before discarding this recovery command. Discard it?'))) return;
        try { commands.clearUnavailable(); setFailed(false); } catch { setFailed(true); }
      }}>{__('Clear recovery data')}</Button></div> : commands.snapshot().map(({ operation, command }) => {
        const definition = descriptor.application.operations.find((item) => item.key === operation);
        const active = Boolean(definition) && command.version === descriptor.version && command.activation_generation === descriptor.activation_generation;
        const expired = pluginOperationCommandExpiry(command.idempotency_key) === null;
        return <div key={operation} className="flex flex-wrap items-center gap-2"><span>{definition ? ownerTranslate(definition.label) : __('Previous operation')}</span>
          {(!active || expired) && <span>{expired ? __('The recovery command has expired.') : __('The extension changed. Review the previous result.')}</span>}
          <Button variant="outline" disabled={Boolean(pending) || busy.current || !active || expired} onClick={() => { void retry(operation); }}>{__('Retry original request')}</Button>
          <Button variant="outline" disabled={Boolean(pending) || busy.current} onClick={() => discard(operation)}>{__('Discard recovery command')}</Button></div>;
      })}
    </section>}
    {failed && <p role="alert">{__('The request could not be completed. The original recovery command is retained.')}</p>}
    {result && <section className="mb-4 space-y-2" aria-live="polite"><p>{__('The original operation completed.')}</p><dl className="grid gap-2">
      {descriptor.application.operations.find((item) => item.key === result.operation)?.output.map((field) => <div key={field.key}><dt className="text-sm text-[var(--text-secondary)]">{ownerTranslate(field.label)}</dt><dd className="whitespace-pre-wrap break-words">{typeof result.value.output[field.key] === 'boolean' ? __(result.value.output[field.key] ? 'Yes' : 'No') : String(result.value.output[field.key])}</dd></div>)}
    </dl></section>}
    {!commands.error() && children}
  </Context.Provider>;
}
