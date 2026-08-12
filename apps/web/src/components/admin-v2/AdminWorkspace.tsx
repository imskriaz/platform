import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

export function AdminWorkspace({
  title,
  description,
  help,
  screenOptions,
  searchControls,
  listControls,
  action,
  children,
}: {
  title: string;
  description: string;
  help?: React.ReactNode;
  screenOptions?: React.ReactNode;
  searchControls?: React.ReactNode;
  listControls?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={help ?? description} options={screenOptions} />
      <AdminPageHeader
        title={title}
        description={description}
        action={action}
        controls={searchControls}
      />
      {listControls}
      {children}
    </main>
  );
}
