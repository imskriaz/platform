import { useSyncExternalStore } from 'react';
import type { BlockViewport } from '@platform/ui';

const subscribers = new Set<() => void>();
let mobile: MediaQueryList | undefined;
let tablet: MediaQueryList | undefined;
let viewport: BlockViewport = 'desktop';
function update() {
  const next = mobile?.matches ? 'mobile' : tablet?.matches ? 'tablet' : 'desktop';
  if (next === viewport) return;
  viewport = next;
  for (const notify of subscribers) notify();
}
function subscribe(notify: () => void) {
  subscribers.add(notify);
  if (subscribers.size === 1) {
    mobile = window.matchMedia('(max-width: 639px)');
    tablet = window.matchMedia('(max-width: 1023px)');
    mobile.addEventListener('change', update);
    tablet.addEventListener('change', update);
    update();
  }
  return () => {
    subscribers.delete(notify);
    if (subscribers.size) return;
    mobile?.removeEventListener('change', update);
    tablet?.removeEventListener('change', update);
    mobile = tablet = undefined;
    viewport = 'desktop';
  };
}
/** All rendered blocks share one viewport observation, released on the last unmount. */
export function useBlockViewport(): BlockViewport {
  return useSyncExternalStore(subscribe, () => viewport, () => 'desktop');
}
