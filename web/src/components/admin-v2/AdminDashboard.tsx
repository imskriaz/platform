'use client';

import { usePlatformDashboard } from '@platform/api-client';
import { ErrorState } from '@platform/ui';
import { Link2, Radio } from 'lucide-react';
import { SiteLink as Link } from '@/components/SitePathProvider';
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
        <div className="grid min-w-0 gap-4">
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

          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            <section className="grid min-w-0 gap-3 border border-[var(--border-strong)] bg-[var(--surface)] p-4 shadow-sm" aria-labelledby="workspace-enable-title">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[var(--site-control-radius)] bg-[var(--surface-2)] text-[var(--link)]"><Link2 size={17} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="workspace-enable-title" className="text-sm font-semibold text-[var(--text-primary)]">{__('Enable workspace (Experimental)')}</h2>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{__('Use the shared dashboard workspace for coordinated administration.')}</p>
                </div>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-sm">
                <span className="text-[var(--text-secondary)]">{__('Shared dashboard address')}</span>
                <Link className="flex min-h-11 min-w-0 max-w-[65%] items-center justify-end text-[var(--link)] hover:underline" href="/admin/platform" title="/admin/platform"><span className="truncate">/admin/platform</span></Link>
              </div>
            </section>

            <section className="grid min-w-0 gap-3 border border-[var(--border-strong)] bg-[var(--surface)] p-4 shadow-sm" aria-labelledby="workspace-title">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[var(--site-control-radius)] bg-[var(--surface-2)] text-[var(--link)]"><Radio size={17} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="workspace-title" className="text-sm font-semibold text-[var(--text-primary)]">{__('Workspace connection')}</h2>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{__('Live updates reconnect when you return online.')}</p>
                </div>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                <span className="min-w-0 text-sm text-[var(--text-primary)]">{__('Keep connections online')}</span>
                <span className="shrink-0 text-xs font-medium text-[var(--text-secondary)]">{__('Automatic reconnect')}</span>
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
