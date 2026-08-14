'use client';

import { AdminListViewProvider } from './AdminList';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

export function AdminWorkspace({
  title,
  description,
  help,
  screenOptions,
  searchControls,
  filterControls,
  listControls,
  action,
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
  children: React.ReactNode;
}) {
  return (
    <AdminListViewProvider enabled={Boolean(listControls)}>
      <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
        <AdminScreenMeta help={help ?? description} options={screenOptions} />
        <AdminPageHeader
          title={title}
          action={action}
        />
        {(filterControls || searchControls) && (
          <div className="mb-1.5 flex flex-col gap-2 lg:min-h-8 lg:flex-row lg:items-center lg:justify-between">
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
