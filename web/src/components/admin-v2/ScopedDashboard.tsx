'use client';

import {
  useNetworkAdminUsers,
  useNetworkSites,
  usePosts,
  useMembers,
} from '@platform/api-client';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useAdminTranslations } from './adminLocalization';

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
  const members = useMembers({ limit: 1, offset: 0 });
  return <DashboardFrame area="site" metrics={[
    { label: 'Published posts and pages', value: posts.data?.page.total, error: posts.isError },
    { label: 'Network members', value: members.data?.page.total, error: members.isError },
  ]} />;
}

function DashboardFrame({ area, metrics }: {
  area: 'site' | 'network';
  metrics: Array<{ label: string; value?: number; error: boolean }>;
}) {
  const __ = useAdminTranslations();
  const links = area === 'network'
    ? [
        { href: '/admin/network/sites', label: 'Manage Sites' },
        { href: '/admin/network/users', label: 'Manage Users' },
        { href: '/admin/network/plugins', label: 'Manage Plugins' },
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
      <section className="max-w-4xl border border-[var(--border-strong)] bg-[var(--surface)]" aria-labelledby="at-a-glance-heading">
        <h2 id="at-a-glance-heading" className="border-b border-[var(--border)] px-3 py-2 text-sm font-semibold">{__('At a glance')}</h2>
        <div className="grid sm:grid-cols-2">
          {metrics.map((metric) => (
            <div key={metric.label} className="border-b border-[var(--border)] px-4 py-3 sm:border-r">
              <p className="text-xl font-semibold">{metric.error ? __('Unavailable') : metric.value ?? '…'}</p>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">{__(metric.label)}</p>
            </div>
          ))}
        </div>
        <div className="px-4 py-3">
          <h2 className="mb-2 text-sm font-semibold">{__('Quick actions')}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
            {links.map((link) => <Link key={link.href} className="min-h-9 content-center text-[var(--platform-blue)] hover:underline" href={link.href}>{__(link.label)}</Link>)}
          </div>
        </div>
      </section>
    </main>
  );
}
