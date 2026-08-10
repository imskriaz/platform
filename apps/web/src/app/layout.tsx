import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { DM_Sans, DM_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';
import type { ApiInfo } from '@alumnicommons/api-client';

// Design system fonts (audit gap F35). The DM Sans / DM Mono families are
// declared in @alumnicommons/design-tokens but were never loaded, so every screen
// silently fell back to system-ui. next/font serves them (self-hosted, no CLS),
// exposes the CSS variables below, and `display: 'swap'` avoids FOIT. The
// variables are consumed by `--font-sans` / `--font-mono` in tokens.css; if
// next/font is ever unavailable the var() fallback chain keeps system-ui.
const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const dmMono = DM_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-dm-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AlumniCommons Platform - Multi-Tenant Enterprise Modular Monolith',
  description: 'Production web application built on Next.js App Router, Shadcn UI, Radix primitives, and TanStack Query connected to Go Fiber API.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const siteBasePath = requestHeaders.get('x-alumnicommons-site-base-path') || '/';
  const initialTenant = parseTenantContext(requestHeaders.get('x-alumnicommons-tenant-context'));
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`h-full bg-[var(--background)] antialiased ${dmSans.variable} ${dmMono.variable}`}
    >
      <body className="flex min-h-screen flex-col overflow-x-hidden">
        <Providers siteBasePath={siteBasePath} initialTenant={initialTenant}>
          <div className="flex-1 w-full flex flex-col">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  );
}

function parseTenantContext(value: string | null): ApiInfo | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(decodeURIComponent(value)) as ApiInfo;
  } catch {
    return undefined;
  }
}
