'use client';

import { useEffect } from 'react';
import { useSiteHref } from '@/components/SitePathProvider';

export function LoginRedirect({ next }: { next: string }) {
  const siteHref = useSiteHref();

  useEffect(() => {
    const destination = `/login?next=${encodeURIComponent(next)}`;
    window.location.replace(siteHref(destination));
  }, [next, siteHref]);

  return null;
}
