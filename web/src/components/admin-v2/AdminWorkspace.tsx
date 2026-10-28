'use client';

import { AdminListViewOptions, AdminListViewProvider } from './AdminList';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useAdminTranslations } from './adminLocalization';

export function AdminWorkspace({
  title,
  description,
  help,
  screenOptions,
  searchControls,
  filterControls,
  listControls,
  action,
  header,
  hidePageHeader = false,
  children,
}: {
  title: string;
  description: string;
  help?: React.ReactNode;
  screenOptions?: React.ReactNode;
  searchControls?: React.ReactNode;
  filterControls?: React.ReactNode;
  listControls?: React.ReactNode;
  action?: React.ReactNode;
  header?: React.ReactNode;
  hidePageHeader?: boolean;
  children: React.ReactNode;
}) {
  const __ = useAdminTranslations();
  const helpContent = help ?? description;
  return (
    <AdminListViewProvider enabled={Boolean(listControls || screenOptions)}>
      <main id="admin-main" tabIndex={-1} className="admin-workspace relative min-w-0 max-w-full p-3 sm:p-4">
        <AdminScreenMeta
          help={typeof helpContent === 'string' ? __(helpContent) : helpContent}
          options={listControls || screenOptions ? (
            <div className="admin-screen-options-content">
              {screenOptions}
              <AdminListViewOptions />
            </div>
          ) : undefined}
        />
        {header}
        {!hidePageHeader && <AdminPageHeader title={title} action={action} />}
        {(filterControls || searchControls) && (
          <div className="admin-workspace-controls mb-1 flex flex-col gap-1.5 lg:min-h-8 lg:flex-row lg:items-center lg:justify-between">
            {filterControls && <div className="min-w-0">{filterControls}</div>}
            {searchControls && <div className="min-w-0 lg:ml-auto">{searchControls}</div>}
          </div>
        )}
        {listControls}
        {children}
      </main>
    </AdminListViewProvider>
  );
}
