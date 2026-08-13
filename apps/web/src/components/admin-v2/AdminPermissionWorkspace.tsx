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
