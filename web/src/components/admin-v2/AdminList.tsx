'use client';

import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
} from 'react';
import { Button, Input, cn } from '@alumnicommons/ui';
import { List, Table2 } from 'lucide-react';

type AdminListView = 'table' | 'list';

export type AdminListColumn<Item> = {
  key: string;
  header: React.ReactNode;
  render: (item: Item) => React.ReactNode;
  className?: string | ((item: Item) => string | undefined);
  headerClassName?: string;
  mobileLabel?: string;
  primary?: boolean;
  selection?: boolean;
};

export type AdminListTableProps<Item, Context = undefined> = {
  listId: string;
  context?: Context;
  variant?: 'collection' | 'grid';
  caption: React.ReactNode;
  items: readonly Item[];
  getRowKey: (item: Item) => React.Key;
  columns: readonly AdminListColumn<Item>[];
  filterColumns?: (
    columns: readonly AdminListColumn<Item>[],
    context: Context | undefined,
  ) => readonly AdminListColumn<Item>[];
  empty?: React.ReactNode;
  className?: string;
  rowClassName?: string | ((item: Item) => string | undefined);
};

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
  const [view, setViewState] = useState<AdminListView>('list');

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
    }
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

// This is the sole administration table renderer. Features provide typed data
// and column definitions; this component owns structure, views, density,
// responsive semantics, and the extension-filter boundary.
export function AdminListTable<Item, Context = undefined>({
  listId,
  context,
  variant = 'collection',
  caption,
  items,
  getRowKey,
  columns,
  filterColumns,
  empty,
  className,
  rowClassName,
}: AdminListTableProps<Item, Context>) {
  const { enabled, view } = useAdminListView();
  const resolvedColumns = useMemo(
    () => filterColumns ? filterColumns(columns, context) : columns,
    [columns, context, filterColumns],
  );
  const activeView = variant === 'grid' ? 'table' : enabled ? view : 'table';

  validateColumns(listId, resolvedColumns);

  const header = (
    <tr>
      {resolvedColumns.map((column) => (
        <th key={column.key} className={column.headerClassName} scope="col">
          {column.header}
        </th>
      ))}
    </tr>
  );

  return (
    <div
      data-list-id={listId}
      data-view={activeView}
      data-variant={variant}
      className="admin-list-table overflow-x-auto border border-[var(--border-strong)] bg-white"
    >
      <table
        className={cn(
          'w-full border-collapse text-left text-sm sm:text-[13px]',
          variant === 'grid' ? 'table-auto' : 'table-fixed',
          className,
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]">
          {header}
        </thead>
        <tbody>
          {items.length === 0 && empty ? (
            <tr>
              <td colSpan={resolvedColumns.length}>{empty}</td>
            </tr>
          ) : (
            items.map((item) => (
              <tr
                key={getRowKey(item)}
                className={cn('group', resolveItemClassName(rowClassName, item))}
              >
                {resolvedColumns.map((column) => (
                  <td
                    key={column.key}
                    className={resolveItemClassName(column.className, item)}
                    data-label={column.primary || column.selection ? undefined : column.mobileLabel ?? textHeader(column.header)}
                    data-primary={column.primary ? '' : undefined}
                    data-selection={column.selection ? '' : undefined}
                  >
                    {column.render(item)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {variant === 'collection' && (
          <tfoot className="border-t border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]">
            {header}
          </tfoot>
        )}
      </table>
    </div>
  );
}

function resolveItemClassName<Item>(
  value: string | ((item: Item) => string | undefined) | undefined,
  item: Item,
) {
  return typeof value === 'function' ? value(item) : value;
}

function textHeader(header: React.ReactNode) {
  return typeof header === 'string' || typeof header === 'number' ? String(header) : undefined;
}

function validateColumns<Item>(listId: string, columns: readonly AdminListColumn<Item>[]) {
  const keys = new Set(columns.map((column) => column.key));
  if (keys.size !== columns.length) {
    throw new Error(`Admin list “${listId}” has duplicate column keys.`);
  }

  if (columns.filter((column) => column.primary).length !== 1) {
    throw new Error(`Admin list “${listId}” must declare exactly one primary column.`);
  }

  if (columns.filter((column) => column.selection).length > 1) {
    throw new Error(`Admin list “${listId}” may declare at most one selection column.`);
  }
}

export function AdminListPrimaryAction({
  children,
  className,
}: {
  children: React.ReactElement<{ className?: string }>;
  className?: string;
}) {
  return cloneElement(children, {
    className: cn('admin-list-primary-action', children.props.className, className),
  });
}

export function AdminListPrimaryButton({
  className,
  type = 'button',
  ...properties
}: ComponentPropsWithoutRef<'button'>) {
  return (
    <button
      className={cn('admin-list-primary-action', className)}
      type={type}
      {...properties}
    />
  );
}

export function AdminListRowActions({
  className,
  ...properties
}: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cn('admin-list-row-actions', className)}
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
      <ViewButton active={view === 'list'} label="List" onClick={() => setView('list')}>
        <List aria-hidden="true" size={14} strokeWidth={1.8} />
      </ViewButton>
      <ViewButton active={view === 'table'} label="Table" onClick={() => setView('table')}>
        <Table2 aria-hidden="true" size={14} strokeWidth={1.8} />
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
