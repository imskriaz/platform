'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSiteHref } from '@/components/SitePathProvider';

export function LoginRedirect({ next }: { next: string }) {
  const router = useRouter();
  const siteHref = useSiteHref();

  useEffect(() => {
    const destination = `/login?next=${encodeURIComponent(next)}`;
    router.replace(siteHref(destination));
  }, [next, router, siteHref]);

  return null;
}
