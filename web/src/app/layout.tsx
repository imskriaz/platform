import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { DM_Sans, DM_Mono } from 'next/font/google';
import './globals.css';
import './appearance.css';
import { Providers } from './providers';
import type { ApiInfo } from '@platform/api-client';
import { parseAdminEnvironment } from '@/lib/adminAccess';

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

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const site = parseSiteContext(requestHeaders.get('x-platform-site-context'));
  return {
    title: site?.site_name ?? 'Website',
    description: site
      ? `${site.site_name}, part of ${site.network_name}.`
      : 'Website temporarily unavailable.',
    icons: site?.site_icon_url
      ? { icon: site.site_icon_url, shortcut: site.site_icon_url }
      : undefined,
    robots: site?.search_engine_visibility === false ? { index: false, follow: false } : undefined,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const siteBasePath = requestHeaders.get('x-platform-site-base-path') || '/';
  const initialSite = parseSiteContext(requestHeaders.get('x-platform-site-context'));
  const initialAdminEnvironment = parseAdminEnvironment(
	requestHeaders.get('x-platform-admin-environment'),
  );
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`h-full bg-[var(--background)] antialiased ${dmSans.variable} ${dmMono.variable}`}
    >
      <body className="flex min-h-screen flex-col overflow-x-hidden">
        <Providers
          siteBasePath={siteBasePath}
          initialSite={initialSite}
          initialAdminEnvironment={initialAdminEnvironment}
        >
          <div className="flex-1 w-full flex flex-col">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  );
}

function parseSiteContext(value: string | null): ApiInfo | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(decodeURIComponent(value)) as ApiInfo;
  } catch {
    return undefined;
  }
}
