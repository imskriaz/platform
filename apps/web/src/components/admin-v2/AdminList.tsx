import type { ComponentPropsWithoutRef } from 'react';
import { Button, Input, cn } from '@alumnicommons/ui';

// This is the canonical WordPress-density list frame for every administration
// scope. Feature work owns its columns and actions; these primitives own table
// borders, typography, row feedback, desktop/mobile visibility, and spacing.
export function AdminListTable({
  className,
  desktopOnly = false,
  ...properties
}: ComponentPropsWithoutRef<'table'> & { desktopOnly?: boolean }) {
  return (
    <div
      className={cn(
        'overflow-x-auto border border-[var(--border-strong)] bg-white',
        desktopOnly && 'hidden md:block',
      )}
    >
      <table
        className={cn('w-full table-fixed border-collapse text-left text-sm sm:text-[13px]', className)}
        {...properties}
      />
    </div>
  );
}

export function AdminListTableHead({
  className,
  ...properties
}: ComponentPropsWithoutRef<'thead'>) {
  return (
    <thead
      className={cn(
        'border-b border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]',
        className,
      )}
      {...properties}
    />
  );
}

export function AdminListTableFoot({
  className,
  ...properties
}: ComponentPropsWithoutRef<'tfoot'>) {
  return (
    <tfoot
      className={cn(
        'border-t border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]',
        className,
      )}
      {...properties}
    />
  );
}

export function AdminListTableRow({
  className,
  ...properties
}: ComponentPropsWithoutRef<'tr'>) {
  return (
    <tr
      className={cn(
        'group border-t border-[var(--border)] even:bg-slate-50/60 hover:bg-[var(--accent-subtle)] focus-within:bg-[var(--accent-subtle)]',
        className,
      )}
      {...properties}
    />
  );
}

export function AdminListSearch({
  label,
  value,
  onChange,
  onSearch,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
}) {
  const inputId = `${label.toLowerCase()}-search`;
  return (
    <form
      className="flex items-center gap-2 lg:justify-end"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <label className="sr-only" htmlFor={inputId}>
        Search {label}
      </label>
      <Input
        id={inputId}
        className="h-11 min-w-0 flex-1 rounded-none sm:h-8 sm:w-44 sm:flex-none"
        maxLength={100}
        placeholder={`Search ${label}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <Button className="h-11 rounded-none px-3 sm:h-8" type="submit" variant="outline">
        Search {label}
      </Button>
    </form>
  );
}

export function AdminListToolbar({
  actions,
  label,
  total,
}: {
  actions?: React.ReactNode;
  label: string;
  total?: number;
}) {
  return (
    <div className="mb-1.5 flex min-h-11 items-center justify-between gap-2 sm:min-h-8">
      {actions ?? <span />}
      <p
        className="shrink-0 text-right text-xs text-[var(--text-secondary)]"
        aria-live="polite"
      >
        {total === undefined
          ? `Loading ${label.toLowerCase()}…`
          : `${total} ${total === 1 ? 'item' : 'items'}`}
      </p>
    </div>
  );
}

export function AdminListPagination({
  label,
  limit,
  offset,
  total,
  onOffsetChange,
  embedded = false,
}: {
  label: string;
  limit: number;
  offset: number;
  total: number;
  onOffsetChange: (offset: number) => void;
  embedded?: boolean;
}) {
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + limit, total);
  return (
    <nav
      className={cn(
        'flex items-center justify-end gap-2 text-xs text-[var(--text-secondary)]',
        !embedded && 'mt-1.5',
      )}
      aria-label={`${label} pagination`}
    >
      <span>
        {first}–{last} of {total}
      </span>
      <button
        type="button"
        className="min-h-11 border border-[var(--border-strong)] bg-white px-3 hover:border-[var(--teal-600)] hover:text-[var(--teal-700)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8"
        disabled={offset === 0}
        onClick={() => onOffsetChange(Math.max(0, offset - limit))}
      >
        Previous
      </button>
      <button
        type="button"
        className="min-h-11 border border-[var(--border-strong)] bg-white px-3 hover:border-[var(--teal-600)] hover:text-[var(--teal-700)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8"
        disabled={offset + limit >= total}
        onClick={() => onOffsetChange(offset + limit)}
      >
        Next
      </button>
    </nav>
  );
}

export function AdminListBottomControls({
  actions,
  children,
}: {
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap items-start justify-between gap-2">
      <div>{actions}</div>
      <div>{children}</div>
    </div>
  );
}

export function AdminListEmpty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="border border-dashed border-slate-300 bg-white px-4 py-5 text-center">
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
      {action && (
        <Button
          className="mt-3 h-11 rounded-none sm:h-9"
          type="button"
          variant="outline"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}
