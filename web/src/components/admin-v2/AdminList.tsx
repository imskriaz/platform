'use client';

import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from 'react';
import { Button, Input, cn } from '@alumnicommons/ui';
import { List, Table2 } from 'lucide-react';

type AdminListView = 'table' | 'list';

type AdminListViewContextValue = {
  enabled: boolean;
  view: AdminListView;
  setView: (view: AdminListView) => void;
};

const AdminListViewContext = createContext<AdminListViewContextValue>({
  enabled: false,
  view: 'table',
  setView: () => undefined,
});

const listViewPreferenceKey = 'alumnicommons.admin.list-view';

export function useAdminListView() {
  return useContext(AdminListViewContext);
}

export function AdminListViewProvider({
  children,
  enabled = true,
}: {
  children: React.ReactNode;
  enabled?: boolean;
}) {
  const [view, setViewState] = useState<AdminListView>('table');

  useEffect(() => {
    if (!enabled) return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(listViewPreferenceKey);
    } catch {
      // Storage may be unavailable in privacy-restricted browser contexts.
    }
    if (stored === 'table' || stored === 'list') {
      setViewState(stored);
      return;
    }
    setViewState(window.matchMedia('(max-width: 767px)').matches ? 'list' : 'table');
  }, [enabled]);

  const value = useMemo<AdminListViewContextValue>(() => ({
    enabled,
    view: enabled ? view : 'table',
    setView: (nextView) => {
      setViewState(nextView);
      try {
        window.localStorage.setItem(listViewPreferenceKey, nextView);
      } catch {
        // The in-memory preference remains usable when persistence is unavailable.
      }
    },
  }), [enabled, view]);

  return <AdminListViewContext.Provider value={value}>{children}</AdminListViewContext.Provider>;
}

// This is the canonical WordPress-density list frame for every administration
// scope. Feature work owns its columns and actions; these primitives own table
// borders, typography, row feedback, desktop/mobile visibility, and spacing.
export function AdminListTable({
  className,
  children,
  ...properties
}: ComponentPropsWithoutRef<'table'>) {
  const { enabled, view } = useAdminListView();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const activeView = enabled ? view : 'table';

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || activeView !== 'list') return;

    const headings = Array.from(wrapper.querySelectorAll('thead th')).map((heading) =>
      heading.textContent?.trim() ?? '',
    );
    for (const row of wrapper.querySelectorAll('tbody tr')) {
      const cells = Array.from(row.children).filter(
        (cell): cell is HTMLElement => cell instanceof HTMLElement,
      );
      const selectionCell = cells.find((cell) => cell.querySelector('input[type="checkbox"]'));
      const primaryCell = cells.find((cell) => cell !== selectionCell);

      for (const [index, cell] of cells.entries()) {
        cell.removeAttribute('data-label');
        cell.removeAttribute('data-primary');
        cell.removeAttribute('data-selection');
        if (cell === selectionCell) {
          cell.setAttribute('data-selection', '');
        } else if (cell === primaryCell) {
          cell.setAttribute('data-primary', '');
        } else if (headings[index]) {
          cell.setAttribute('data-label', headings[index]);
        }
      }
    }
  }, [activeView, children]);

  const tableChildren = Children.toArray(children);
  const header = tableChildren.find(
    (child) => isValidElement(child) && child.type === AdminListTableHead,
  );
  const hasFooter = tableChildren.some(
    (child) => isValidElement(child) && child.type === AdminListTableFoot,
  );

  return (
    <div
      ref={wrapperRef}
      data-view={activeView}
      className={cn(
        'admin-list-table overflow-x-auto border border-[var(--border-strong)] bg-white',
      )}
    >
      <table
        className={cn('w-full table-fixed border-collapse text-left text-sm sm:text-[13px]', className)}
        {...properties}
      >
        {tableChildren}
        {isValidElement<{ children?: React.ReactNode }>(header) && !hasFooter && (
          <AdminListTableFoot>{header.props.children}</AdminListTableFoot>
        )}
      </table>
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
      className="flex flex-wrap items-center gap-2 lg:justify-end"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <label className="w-full text-[13px] text-[var(--text-secondary)] sm:sr-only" htmlFor={inputId}>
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

export function AdminListFilters({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <nav
      className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]"
      aria-label={label}
    >
      {children}
    </nav>
  );
}

export function AdminListToolbar({
  actions,
  extensions,
  label,
  total,
}: {
  actions?: React.ReactNode;
  extensions?: React.ReactNode;
  label: string;
  total?: number;
}) {
  const { enabled } = useAdminListView();
  return (
    <div className="mb-1.5 flex min-h-11 flex-wrap items-start justify-between gap-2 sm:min-h-8 sm:items-center">
      {actions ?? <span />}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {extensions}
        <p
          className="text-right text-xs text-[var(--text-secondary)]"
          aria-live="polite"
        >
          {total === undefined
            ? `Loading ${label.toLowerCase()}…`
            : `${total} ${total === 1 ? 'item' : 'items'}`}
        </p>
        {enabled && <AdminListViewSwitcher />}
      </div>
    </div>
  );
}

export function AdminListViewSwitcher() {
  const { enabled, setView, view } = useAdminListView();
  if (!enabled) return null;

  return (
    <div
      className="inline-flex overflow-hidden border border-[var(--border-strong)] bg-white"
      aria-label="View"
      role="group"
    >
      <ViewButton active={view === 'table'} label="Table" onClick={() => setView('table')}>
        <Table2 aria-hidden="true" size={14} strokeWidth={1.8} />
      </ViewButton>
      <ViewButton active={view === 'list'} label="List" onClick={() => setView('list')}>
        <List aria-hidden="true" size={14} strokeWidth={1.8} />
      </ViewButton>
    </div>
  );
}

function ViewButton({
  active,
  children,
  label,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${label} view`}
      aria-pressed={active}
      title={`${label} view`}
      className={cn(
        '-ml-px inline-flex min-h-11 min-w-11 items-center justify-center border-l border-[var(--border-strong)] first:ml-0 first:border-l-0 sm:min-h-8 sm:min-w-8',
        active
          ? 'bg-[var(--accent-subtle)] font-semibold text-[var(--teal-700)]'
          : 'text-[var(--text-secondary)] hover:bg-slate-50 hover:text-[var(--teal-700)]',
      )}
      onClick={onClick}
    >
      {children}
    </button>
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
