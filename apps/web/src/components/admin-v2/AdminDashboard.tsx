'use client';

import { useAdminEnvironment, usePlatformDashboard } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

type DashboardValue = {
  label: string;
  value: number;
};

export function AdminDashboard() {
  const dashboard = usePlatformDashboard();
	const environment = useAdminEnvironment();

  if (dashboard.error) {
    return (
      <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
        <ErrorState title="Dashboard unavailable" onRetry={() => dashboard.refetch()} />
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
      <AdminScreenMeta help="The dashboard summarizes durable records in the compact core. Use the left menu to manage Networks, Sites, modules, or the database." />
      <AdminPageHeader
        title="Dashboard"
        description={`A concise view of ${environment.data?.site_name || 'this Platform'}.`}
      />
      {dashboard.isLoading ? (
        <p className="border-l-4 border-[var(--teal-600)] bg-white p-3 text-sm text-[var(--text-secondary)]" aria-live="polite">
          Loading dashboard…
        </p>
      ) : (
        <section className="max-w-4xl border border-[var(--border-strong)] bg-white shadow-sm" aria-labelledby="at-a-glance-title">
          <h2 id="at-a-glance-title" className="border-b border-[var(--border)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)]">
            At a glance
          </h2>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3">
            {values.map(({ label, value }) => (
              <div key={label} className="border-b border-[var(--border)] px-4 py-4 sm:border-r">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">{value}</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{label}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
