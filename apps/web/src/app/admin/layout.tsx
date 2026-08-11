import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AlumniCommons Admin',
  description: 'Network, Site, module, content, and database administration.',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen w-full overflow-hidden">
      {children}
    </div>
  );
}
