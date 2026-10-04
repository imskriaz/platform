'use client';

import { usePlatformDashboard } from '@platform/api-client';
import { ErrorState } from '@platform/ui';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useAdminTranslations } from './adminLocalization';

type DashboardValue = {
  label: string;
  value: number;
};

export function AdminDashboard() {
  const __ = useAdminTranslations();
  const dashboard = usePlatformDashboard();

  if (dashboard.error) {
    return (
      <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
        <ErrorState title={__('Dashboard unavailable')} onRetry={() => dashboard.refetch()} />
      </main>
    );
  }

  const values: DashboardValue[] = dashboard.data
    ? [
        { label: 'Networks', value: dashboard.data.network_count },
        { label: 'Sites', value: dashboard.data.site_count },
        { label: 'Active users', value: dashboard.data.active_user_count },
        { label: 'Published posts', value: dashboard.data.published_post_count },
      ]
    : [];

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="The dashboard summarizes Platform records. Use the navigation to manage Networks, Sites, Plugins, Themes, Languages, people, and operations." />
      <AdminPageHeader
        title="Dashboard"
      />
      {dashboard.isLoading ? (
        <p className="border-l-4 border-[var(--teal-600)] bg-[var(--surface)] p-3 text-sm text-[var(--text-secondary)]" aria-live="polite">
          {__('Loading dashboard…')}
        </p>
      ) : (
        <section className="min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] shadow-sm" aria-labelledby="at-a-glance-title">
          <h2 id="at-a-glance-title" className="border-b border-[var(--border)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)]">
            {__('At a glance')}
          </h2>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3">
            {values.map(({ label, value }) => (
              <div key={label} className="border-b border-[var(--border)] px-4 py-4 sm:border-r">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">{value}</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{__(label)}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
