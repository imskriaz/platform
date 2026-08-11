'use client';

import { ApiError, useAdminContext } from '@alumnicommons/api-client';
import { ErrorState } from '@alumnicommons/ui';
import { LoginRedirect } from '@/components/LoginRedirect';
import { AdminDashboard } from './AdminDashboard';
import { AdminShell, type AdminDestination } from './AdminShell';
import { DatabaseWorkspace } from './DatabaseWorkspace';
import { PlatformNetworksWorkspace, PlatformSitesWorkspace } from './PlatformWorkspaces';
import { PlatformSettingsWorkspace } from './PlatformSettingsWorkspace';

export function AdminEntry({ destination = 'dashboard' }: { destination?: AdminDestination }) {
  const context = useAdminContext();
  const next = destination === 'dashboard' ? '/admin' : `/admin/${destination}`;

  if (context.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-500">
        Loading administration…
      </div>
    );
  }

  if (context.error instanceof ApiError && context.error.status === 401) {
    return <LoginRedirect next={next} />;
  }

  if (context.error || !context.data) {
    return (
      <div className="p-8">
        <ErrorState title="Administration unavailable" error={context.error} onRetry={() => context.refetch()} />
      </div>
    );
  }

  if (!context.data.platform_admin) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-bold">Platform access required</h1>
          <p className="mt-2 text-sm text-slate-500">This user is not a platform administrator.</p>
        </div>
      </div>
    );
  }

  const content = {
    dashboard: <AdminDashboard />,
    networks: <PlatformNetworksWorkspace />,
    sites: <PlatformSitesWorkspace />,
    database: <DatabaseWorkspace />,
    settings: <PlatformSettingsWorkspace />,
  }[destination];

  return (
    <AdminShell destination={destination} user={context.data.user}>
      {content}
    </AdminShell>
  );
}
