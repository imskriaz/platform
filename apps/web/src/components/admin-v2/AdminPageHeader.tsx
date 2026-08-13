export function AdminPageHeader({
  title,
  description,
  action,
  controls,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  controls?: React.ReactNode;
}) {
  return (
    <header
      className={
        controls
          ? 'mb-1.5 grid gap-2 lg:grid-cols-[minmax(18rem,1fr)_auto] lg:items-start lg:gap-4'
          : 'mb-2'
      }
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[23px] font-medium leading-8 text-[var(--text-primary)]">
            {title}
          </h1>
          {action}
        </div>
        {description && (
          <p className="mt-0.5 max-w-3xl text-sm leading-5 text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {controls && <div className="min-w-0">{controls}</div>}
    </header>
  );
}
