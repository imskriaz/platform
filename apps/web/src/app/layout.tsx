import type { Metadata } from 'next';
import { DM_Sans, DM_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`h-full bg-[var(--background)] antialiased ${dmSans.variable} ${dmMono.variable}`}
    >
      <body className="flex min-h-screen flex-col overflow-x-hidden">
        <Providers>
          <div className="flex-1 w-full flex flex-col">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  );
}
