import { useSyncExternalStore } from 'react';
import { isCustomiserPreviewFrame, parseCustomiserPreview, type CustomiserPreview } from './customiserPreview';

let draft: CustomiserPreview | null = null;
const listeners = new Set<() => void>();
let cleanup: (() => void) | null = null;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!cleanup) {
    let channel: string | null = null;
    try { channel = window.frameElement?.getAttribute('data-customiser-channel') ?? null; } catch { /* Foreign frames cannot receive drafts. */ }
    if (channel && isCustomiserPreviewFrame()) {
      const receive = (event: MessageEvent) => {
        if (event.origin !== window.location.origin || event.source !== window.parent) return;
        const parsed = parseCustomiserPreview(event.data, channel!);
        if (!parsed) return;
        draft = parsed;
        for (const notify of listeners) notify();
      };
      window.addEventListener('message', receive);
      window.parent.postMessage({ kind: 'platform.customiser.ready', version: 2, channel }, window.location.origin);
      // Preview may inspect content, but never execute a respondent mutation.
      const block = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
      const click = (event: MouseEvent) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest('button,input[type="submit"],input[type="file"],a[download]')) block(event);
      };
      document.addEventListener('submit', block, true);
      document.addEventListener('click', click, true);
      cleanup = () => { window.removeEventListener('message', receive); document.removeEventListener('submit', block, true); document.removeEventListener('click', click, true); };
    }
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { cleanup?.(); cleanup = null; draft = null; }
  };
}
export function getCustomiserPreview(siteID?: string) {
  return draft && siteID && draft.site_id === siteID && isCustomiserPreviewFrame() ? draft : null;
}
export function useCustomiserPreview(siteID?: string) {
  const snapshot = useSyncExternalStore(subscribe, () => draft, () => null);
  return snapshot && siteID && snapshot.site_id === siteID ? snapshot : null;
}
