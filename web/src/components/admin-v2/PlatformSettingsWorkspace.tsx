'use client';

import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useAdminTranslations } from './adminLocalization';
import { SiteLink } from '../SitePathProvider';

export function PlatformSettingsWorkspace() {
  const __ = useAdminTranslations();
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="Platform identity is managed from the primary Site in Platform → Sites. The saved address is shared by routing and administration navigation." />
      <AdminPageHeader
        title="Settings"
      />
      <section className="min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {__('Platform identity')}
        </h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
          {__('Edit the primary Platform Site to change its name or domain. The change is validated, saved with the Site, and used by routing and administration.')}
          {' '}
          <SiteLink className="font-semibold text-[var(--link)] underline underline-offset-2" href="/admin/platform/sites">
            {__('Open Platform Sites')}
          </SiteLink>
        </p>
      </section>
    </main>
  );
}
