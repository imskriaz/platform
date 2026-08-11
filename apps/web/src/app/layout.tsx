import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { DM_Sans, DM_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';
import type { ApiInfo } from '@alumnicommons/api-client';
import { parseAdminContext } from '@/lib/adminAccess';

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
  title: 'AlumniCommons',
  description: 'Multi-network publishing and administration platform.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const siteBasePath = requestHeaders.get('x-alumnicommons-site-base-path') || '/';
  const initialSite = parseSiteContext(requestHeaders.get('x-alumnicommons-site-context'));
  const initialAdminContext = parseAdminContext(
    requestHeaders.get('x-alumnicommons-admin-context'),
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
          initialAdminContext={initialAdminContext}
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
