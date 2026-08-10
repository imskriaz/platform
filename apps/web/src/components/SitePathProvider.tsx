'use client';

import Link, { type LinkProps } from 'next/link';
import { createContext, useContext, type AnchorHTMLAttributes } from 'react';

const SitePathContext = createContext('/');

export function SitePathProvider({ basePath, children }: { basePath: string; children: React.ReactNode }) {
  return <SitePathContext.Provider value={basePath === '/' ? '' : basePath}>{children}</SitePathContext.Provider>;
}

export function useSiteHref() {
  const basePath = useContext(SitePathContext);
  return (path: string) => {
    if (!path.startsWith('/') || path.startsWith('//')) return path;
    return `${basePath}${path}` || '/';
  };
}

export function useSiteBasePath() {
  return useContext(SitePathContext);
}

export function SiteLink({ href, ...props }: Omit<LinkProps, 'href'> & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const siteHref = useSiteHref();
  return <Link href={siteHref(href)} {...props} />;
}
