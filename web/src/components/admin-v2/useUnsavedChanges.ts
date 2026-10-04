'use client';

import { useEffect, useCallback } from 'react';
import { useBlocker } from 'react-router';

const DEFAULT_MESSAGE = 'Discard your unsaved changes?';

export function useUnsavedChanges(enabled: boolean | (() => boolean), message = DEFAULT_MESSAGE, includeSearchChanges = true): void {
  const active = useCallback(() => typeof enabled === 'function' ? enabled() : enabled, [enabled]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => active() && (
    currentLocation.pathname !== nextLocation.pathname || (includeSearchChanges && currentLocation.search !== nextLocation.search)
  ));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(message)) blocker.proceed();
    else blocker.reset();
  }, [blocker, message]);

  useEffect(() => {
    if (!enabled) return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!active()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmLinkNavigation = (event: MouseEvent) => {
      if (!active()) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!target || target.target === '_blank' || target.hasAttribute('download')) return;

      const destination = new URL(target.href, window.location.href);
      const current = new URL(window.location.href);
      // Router blocks same-origin clicks, programmatic navigation and history.
      if (destination.origin === current.origin) return;
      const leavesCurrentPage = destination.origin !== current.origin
        || destination.pathname !== current.pathname
        || destination.search !== current.search;
      if (!leavesCurrentPage || window.confirm(message)) return;

      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', confirmLinkNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', confirmLinkNavigation, true);
    };
  }, [enabled, message, active]);
}
