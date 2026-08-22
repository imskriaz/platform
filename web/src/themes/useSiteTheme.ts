'use client';

import { useApiInfo } from '@alumnicommons/api-client';
import { resolveSiteTheme } from './registry';

export function useSiteTheme() {
  const info = useApiInfo();
  return resolveSiteTheme(info.data?.theme_key);
}
