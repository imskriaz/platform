import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AlumniCommons Admin Console - Tenant Governance & Identity Control',
  description: 'Enterprise administrative management interface served under /admin route in our production modular monolith.',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen w-full overflow-hidden">
      {children}
    </div>
  );
}
