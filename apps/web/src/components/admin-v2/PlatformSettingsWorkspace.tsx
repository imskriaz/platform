'use client';

import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

export function PlatformSettingsWorkspace() {
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="Platform-wide deployment settings are managed by the service operator. The Platform address shown in administration navigation comes from the PLATFORM_URL environment variable." />
      <AdminPageHeader
        title="Settings"
        description="Review how Platform-wide configuration is managed."
      />
      <section className="max-w-2xl border border-[var(--border-strong)] bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Deployment-managed settings
        </h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
          The Platform address is configured with the <code>PLATFORM_URL</code> environment
          variable and cannot be changed here. Contact the service operator when the Platform
          domain needs to move.
        </p>
      </section>
    </main>
  );
}
