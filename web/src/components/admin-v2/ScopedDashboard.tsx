'use client';

import {
  useNetworkAdminUsers,
  useNetworkSites,
  usePosts,
  useUsers,
} from '@alumnicommons/api-client';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

export function ScopedDashboard({ area }: { area: 'site' | 'network' }) {
  return area === 'network'
    ? <NetworkDashboard />
    : <SiteDashboard />;
}

function NetworkDashboard() {
  const networkSites = useNetworkSites({ limit: 1, offset: 0 });
  const networkUsers = useNetworkAdminUsers({ limit: 1, offset: 0, scope_type: 'network' });
  return <DashboardFrame area="network" metrics={[
    { label: 'Sites', value: networkSites.data?.page.total, error: networkSites.isError },
    { label: 'Users', value: networkUsers.data?.page.total, error: networkUsers.isError },
  ]} />;
}

function SiteDashboard() {
  const posts = usePosts({ limit: 1, offset: 0 });
  const users = useUsers({ limit: 1, offset: 0 });
  return <DashboardFrame area="site" metrics={[
    { label: 'Published posts and pages', value: posts.data?.page.total, error: posts.isError },
    { label: 'Network users', value: users.data?.page.total, error: users.isError },
  ]} />;
}

function DashboardFrame({ area, metrics }: {
  area: 'site' | 'network';
  metrics: Array<{ label: string; value?: number; error: boolean }>;
}) {
  const links = area === 'network'
    ? [
        { href: '/admin/network/sites', label: 'Manage Sites' },
        { href: '/admin/network/users', label: 'Manage Users' },
        { href: '/admin/network/packages', label: 'Manage Packages' },
        { href: '/admin/network/settings', label: 'Network Settings' },
      ]
    : [
        { href: '/admin/posts', label: 'Manage Posts' },
        { href: '/admin/pages', label: 'Manage Pages' },
        { href: '/admin/media', label: 'Media and Files' },
        { href: '/admin/settings', label: 'General Settings' },
      ];

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={`Use this dashboard to enter the most common ${area === 'network' ? 'Network' : 'Site'} administration tasks.`} />
      <AdminPageHeader title="Dashboard" />
      <section className="max-w-4xl border border-[var(--border-strong)] bg-white" aria-labelledby="at-a-glance-heading">
        <h2 id="at-a-glance-heading" className="border-b border-[var(--border)] px-3 py-2 text-sm font-semibold">At a glance</h2>
        <div className="grid sm:grid-cols-2">
          {metrics.map((metric) => (
            <div key={metric.label} className="border-b border-[var(--border)] px-4 py-3 sm:border-r">
              <p className="text-xl font-semibold">{metric.error ? 'Unavailable' : metric.value ?? '…'}</p>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">{metric.label}</p>
            </div>
          ))}
        </div>
        <div className="px-4 py-3">
          <h2 className="mb-2 text-sm font-semibold">Quick actions</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
            {links.map((link) => <Link key={link.href} className="min-h-9 content-center text-[var(--wp-blue)] hover:underline" href={link.href}>{link.label}</Link>)}
          </div>
        </div>
      </section>
    </main>
  );
}
