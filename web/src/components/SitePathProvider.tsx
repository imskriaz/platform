'use client';

import Link, { type LinkProps } from 'next/link';
import { createContext, useCallback, useContext, type AnchorHTMLAttributes } from 'react';
import { normalizeSiteBasePath, sitePathHref } from '@/lib/sitePath';

const SitePathContext = createContext('/');

export function SitePathProvider({ basePath, children }: { basePath: string; children: React.ReactNode }) {
  return <SitePathContext.Provider value={normalizeSiteBasePath(basePath)}>{children}</SitePathContext.Provider>;
}

export function useSiteHref() {
  const basePath = useContext(SitePathContext);
  return useCallback((path: string) => sitePathHref(basePath, path), [basePath]);
}

export function useSiteBasePath() {
  return useContext(SitePathContext);
}

export function SiteLink({ href, ...props }: Omit<LinkProps, 'href'> & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const siteHref = useSiteHref();
  return <Link href={siteHref(href)} {...props} />;
}
