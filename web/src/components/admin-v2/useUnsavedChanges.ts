'use client';

import { createContext, createElement, useCallback, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';

const DEFAULT_MESSAGE = 'Discard your unsaved changes?';
type Guard = { enabled: boolean | (() => boolean); message: string; includeSearchChanges: boolean };
type Location = { pathname: string; search: string };
type Registry = Set<RefObject<Guard>>;
const GuardsContext = createContext<Registry | null>(null);
const active = (guard: Guard) => typeof guard.enabled === 'function' ? guard.enabled() : guard.enabled;

/** One Router blocker owns every mounted editor, including nested draft editors. */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const parent = useContext(GuardsContext);
  return parent ? children : createElement(UnsavedChangesHost, { children });
}

function UnsavedChangesHost({ children }: { children: ReactNode }) {
  const guards = useRef<Registry>(new Set());
  const approvedLinkNavigation = useRef<URL | null>(null);
  const approvalTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<{ currentLocation: Location; nextLocation: Location } | undefined>(undefined);
  const messages = useCallback((current: Location, next: Location, external = false) => [...new Set(
    [...guards.current].map(({ current: guard }) => guard).filter((guard) => active(guard) && (external
      || current.pathname !== next.pathname || (guard.includeSearchChanges && current.search !== next.search)))
      .map((guard) => guard.message),
  )], []);
  const clearApproval = useCallback(() => {
    approvedLinkNavigation.current = null;
    if (approvalTimer.current !== undefined) clearTimeout(approvalTimer.current);
    approvalTimer.current = undefined;
  }, []);
  const blocker = useBlocker(useCallback<BlockerFunction>(({ currentLocation, nextLocation }) => {
    const approved = approvedLinkNavigation.current;
    clearApproval();
    if (approved?.origin === new URL(window.location.href).origin
      && approved.pathname === nextLocation.pathname && approved.search === nextLocation.search) return false;
    pending.current = { currentLocation, nextLocation };
    return messages(currentLocation, nextLocation).length > 0;
  }, [clearApproval, messages]));
  const handledBlocker = useRef<typeof blocker | undefined>(undefined);
  useEffect(() => {
    if (blocker.state !== 'blocked') { handledBlocker.current = undefined; return; }
    if (handledBlocker.current === blocker) return;
    handledBlocker.current = blocker;
    const transition = pending.current;
    // A save or child unmount may have cleared its draft since navigation began.
    const prompts = transition ? messages(transition.currentLocation, transition.nextLocation) : [];
    if (!prompts.length || window.confirm(prompts.join('\n\n'))) blocker.proceed();
    else blocker.reset();
  }, [blocker, messages]);

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (![...guards.current].some(({ current: guard }) => active(guard))) return;
      if (approvedLinkNavigation.current) { clearApproval(); return; }
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmLinkNavigation = (event: MouseEvent) => {
      clearApproval();
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!target || target.target === '_blank' || (target.target && !['_self', '_parent', '_top'].includes(target.target)) || target.hasAttribute('download')) return;

      const destination = new URL(target.href, window.location.href);
      if (destination.protocol !== 'http:' && destination.protocol !== 'https:') return;
      const current = new URL(window.location.href);
      const prompts = messages(current, destination, destination.origin !== current.origin);
      if (!prompts.length) return;
      if (window.confirm(prompts.join('\n\n'))) {
        approvedLinkNavigation.current = destination;
        // A cancelled click must not approve a later, unrelated navigation.
        approvalTimer.current = setTimeout(clearApproval, 0);
        return;
      }

      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', confirmLinkNavigation, true);
    return () => {
      clearApproval();
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', confirmLinkNavigation, true);
    };
  }, [clearApproval, messages]);
  return createElement(GuardsContext.Provider, { value: guards.current }, children);
}

export function useUnsavedChanges(enabled: boolean | (() => boolean), message = DEFAULT_MESSAGE, includeSearchChanges = true): void {
  const guards = useContext(GuardsContext);
  if (!guards) throw new Error('Unsaved changes guards require UnsavedChangesProvider.');
  const guard = useRef<Guard>({ enabled, message, includeSearchChanges });
  guard.current = { enabled, message, includeSearchChanges };
  useEffect(() => {
    guards.add(guard);
    return () => { guards.delete(guard); };
  }, [guards]);
}
