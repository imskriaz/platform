'use client';

import { useEffect } from 'react';

const DEFAULT_MESSAGE = 'Discard your unsaved changes?';

export function useUnsavedChanges(enabled: boolean, message = DEFAULT_MESSAGE): void {
  useEffect(() => {
    if (!enabled) return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmLinkNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!target || target.target === '_blank' || target.hasAttribute('download')) return;

      const destination = new URL(target.href, window.location.href);
      const current = new URL(window.location.href);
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
  }, [enabled, message]);
}
