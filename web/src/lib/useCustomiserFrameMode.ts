import { useSyncExternalStore } from 'react';
import { isCustomiserPreviewFrame } from './customiserPreview';

const subscribe = () => () => {};
const browserSnapshot = () => isCustomiserPreviewFrame() ? 'preview' as const : 'public' as const;
const serverSnapshot = () => 'pending' as const;

/** Hydration shares the neutral SSR state; respondent effects wait for frame ownership. */
export function useCustomiserFrameMode(): 'pending' | 'preview' | 'public' {
  return useSyncExternalStore(subscribe, browserSnapshot, serverSnapshot);
}
