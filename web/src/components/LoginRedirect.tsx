'use client';

import { useEffect } from 'react';
import { useSiteHref } from '@/components/SitePathProvider';
import { safeLocalPath } from '@/lib/safeLocalPath';

export function LoginRedirect({ next }: { next: string }) {
  const siteHref = useSiteHref();
  const returnPath = safeLocalPath(next);

  useEffect(() => {
    window.location.replace(
      siteHref(`/login?next=${encodeURIComponent(returnPath)}`),
    );
  }, [returnPath, siteHref]);

  return (
    <div className="grid min-h-screen place-items-center text-sm text-slate-500" role="status">
      Opening sign-in…
    </div>
  );
}
