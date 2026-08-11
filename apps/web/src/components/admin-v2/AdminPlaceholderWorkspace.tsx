import { SiteLink as Link } from '@/components/SitePathProvider';
import { AdminPageHeader } from './AdminPageHeader';

export function AdminPlaceholderWorkspace({
  title,
  description,
  area,
}: {
  title: string;
  description: string;
  area: 'site' | 'network';
}) {
  return (
    <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5">
      <AdminPageHeader title={title} description={description} />
      <section className="max-w-3xl border border-[var(--border-strong)] bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Foundation ready</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">
          This workspace is reserved in the {area === 'network' ? 'Network' : 'Site'} admin. Its
          management tools will be added without changing the administration hierarchy.
        </p>
        <Link
          href={area === 'network' ? '/admin/network' : '/admin'}
          className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-[var(--teal-700)] hover:underline sm:min-h-9"
        >
          Back to {area === 'network' ? 'Network' : 'Site'} Dashboard
        </Link>
      </section>
    </main>
  );
}

export function AdminPermissionWorkspace({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <main id="admin-main" tabIndex={-1} className="grid min-h-[24rem] place-items-center p-6 text-center">
      <div className="max-w-xl">
        <h1 className="text-xl font-bold text-[var(--text-primary)]">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">{description}</p>
      </div>
    </main>
  );
}
