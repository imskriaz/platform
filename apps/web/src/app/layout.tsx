import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Nexus Platform - Multi-Tenant Enterprise Modular Monolith',
  description: 'Production web application built on Next.js App Router, Shadcn UI, Radix primitives, and TanStack Query connected to Go Fiber API.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full bg-[#f8fafc] antialiased">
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
