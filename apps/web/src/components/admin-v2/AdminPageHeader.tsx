export function AdminPageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[23px] font-medium leading-8 text-[var(--text-primary)]">{title}</h1>
        {action}
      </div>
      {description && (
        <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">{description}</p>
      )}
    </header>
  );
}
