'use client';

import { useAdminTranslations } from './adminLocalization';

export function AdminPageHeader({
  title,
  action,
}: {
  title: string;
  action?: React.ReactNode;
}) {
  const __ = useAdminTranslations();
  return (
    <header className="mb-2">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="min-w-0 break-words text-[23px] font-normal leading-8 text-[var(--text-primary)]">
            {__(title)}
          </h1>
          {action && (
            <div className="admin-page-header-action">
              {action}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
