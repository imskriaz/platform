'use client';

import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from 'react';
import { Button, Input, cn } from '@platform/ui';
import { ArrowDown, ArrowUp, ArrowUpDown, ImageIcon } from 'lucide-react';
import { useAdminTranslations } from './adminLocalization';

export type AdminListView = 'compact' | 'extended';

export type AdminListSort = {
  key: string;
  direction: 'asc' | 'desc';
};

export type AdminListSelection<Item> = {
  selectedKeys: readonly React.Key[];
  onSelectionChange: (selectedKeys: React.Key[]) => void;
  getLabel: (item: Item) => string;
  isDisabled?: (item: Item) => boolean;
};

export type AdminListColumn<Item> = {
  key: string;
  header: React.ReactNode;
  headerAddon?: React.ReactNode;
  render: (item: Item) => React.ReactNode;
  className?: string | ((item: Item) => string | undefined);
  headerClassName?: string;
  mobileLabel?: string;
  primary?: boolean;
  selection?: boolean;
  sortable?: boolean;
  sortLabel?: string;
  align?: 'start' | 'center' | 'end';
  kind?: 'text' | 'image' | 'number' | 'status' | 'actions';
  renderList?: (item: Item) => React.ReactNode;
};

export type AdminListTableProps<Item, Context = undefined> = {
  listId: string;
  context?: Context;
  variant?: 'collection' | 'grid';
  caption: React.ReactNode;
  items: readonly Item[];
  getRowKey: (item: Item) => React.Key;
  columns: readonly AdminListColumn<Item>[];
  sort?: AdminListSort;
  onSortChange?: (sort: AdminListSort) => void;
  selection?: AdminListSelection<Item>;
  filterColumns?: (
    columns: readonly AdminListColumn<Item>[],
    context: Context | undefined,
  ) => readonly AdminListColumn<Item>[];
  empty?: React.ReactNode;
  loading?: boolean;
  loadingRowCount?: number;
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
  view: 'compact',
  setView: () => undefined,
});

const listViewPreferenceKey = 'platform.admin.list-view-mode';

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
  const [view, setViewState] = useState<AdminListView>('compact');

  useEffect(() => {
    if (!enabled) return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(listViewPreferenceKey);
    } catch {
      // Storage may be unavailable in privacy-restricted browser contexts.
    }
    if (stored === 'compact' || stored === 'extended') {
      setViewState(stored);
    }
  }, [enabled]);

  const value = useMemo<AdminListViewContextValue>(() => ({
    enabled,
    view: enabled ? view : 'compact',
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
  sort,
  onSortChange,
  selection,
  filterColumns,
  empty,
  loading = false,
  loadingRowCount = 5,
  className,
  rowClassName,
}: AdminListTableProps<Item, Context>) {
  const __ = useAdminTranslations();
  const { enabled, view } = useAdminListView();
  const resolvedColumns = useMemo(
    () => {
      const featureColumns = filterColumns ? filterColumns(columns, context) : columns;
      return selection
        ? [createSelectionColumn(items, getRowKey, selection, __), ...featureColumns]
        : featureColumns;
    },
    [columns, context, filterColumns, getRowKey, items, selection, __],
  );
  const activeView = variant === 'grid' ? 'grid' : enabled ? view : 'compact';
  const skeletonRowCount = resolveLoadingRowCount(loadingRowCount);
  const resolvedSort = sort && resolvedColumns.some(
    (column) => column.key === sort.key && column.sortable,
  ) ? sort : undefined;

  validateColumns(listId, resolvedColumns);

  const renderHeader = (includeAddons: boolean) => (
    <tr>
      {resolvedColumns.map((column) => (
        <th
          key={column.key}
          aria-sort={resolvedSort?.key === column.key ? (resolvedSort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
          className={cn(column.headerClassName, alignmentClassName(column.align))}
          data-column-kind={column.kind}
          data-selection={column.selection ? '' : undefined}
          scope="col"
        >
          <AdminListColumnHeader
            column={column}
            sort={resolvedSort}
            onSortChange={onSortChange}
            translate={__}
          />
          {includeAddons && column.headerAddon}
        </th>
      ))}
    </tr>
  );

  return (
    <div
      data-list-id={listId}
      data-view={activeView}
      data-variant={variant}
      aria-busy={loading || undefined}
      className="admin-list-table min-w-0 max-w-full overflow-x-auto border border-[var(--border-strong)] bg-[var(--surface)]"
    >
      <table
        className={cn(
          'w-full border-collapse text-left text-sm sm:text-[13px]',
          'table-auto',
          className,
        )}
      >
        <caption className="sr-only">{typeof caption === 'string' ? __(caption) : caption}</caption>
        <thead className="border-b border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold text-[var(--text-secondary)]">
          {renderHeader(true)}
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: skeletonRowCount }, (_, index) => (
              <tr key={`loading-${index}`} aria-hidden="true">
                {resolvedColumns.map((column) => (
                  <td key={column.key} data-column-kind={column.kind}>
                    <span className="admin-list-skeleton" />
                  </td>
                ))}
              </tr>
            ))
          ) : items.length === 0 && empty ? (
            <tr>
              <td colSpan={resolvedColumns.length}>{typeof empty === 'string' ? __(empty) : empty}</td>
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
                    className={cn(
                      resolveItemClassName(column.className, item),
                      alignmentClassName(column.align),
                    )}
                    data-column-kind={column.kind}
                    data-label={column.primary || column.selection ? undefined : __(column.mobileLabel ?? textHeader(column.header) ?? '')}
                    data-primary={column.primary ? '' : undefined}
                    data-selection={column.selection ? '' : undefined}
                  >
                    {column.primary ? (
                      <div className="admin-list-primary-content">
                        {activeView === 'extended' && column.renderList
                          ? column.renderList(item)
                          : column.render(item)}
                      </div>
                    ) : activeView === 'extended' && column.renderList
                      ? column.renderList(item)
                      : column.render(item)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {variant === 'collection' && (
          <tfoot className="border-t border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold text-[var(--text-secondary)]">
            {renderHeader(false)}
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

function alignmentClassName(align: AdminListColumn<unknown>['align']) {
  if (align === 'center') return 'text-center';
  if (align === 'end') return 'text-right';
  return undefined;
}

function resolveLoadingRowCount(value: number) {
  if (!Number.isFinite(value)) return 5;
  return Math.min(20, Math.max(1, Math.trunc(value)));
}

function AdminListColumnHeader<Item>({
  column,
  sort,
  onSortChange,
  translate,
}: {
  column: AdminListColumn<Item>;
  sort?: AdminListSort;
  onSortChange?: (sort: AdminListSort) => void;
  translate: (message: string) => string;
}) {
  const header = typeof column.header === 'string' ? translate(column.header) : column.header;
  if (!column.sortable || !onSortChange) return header;

  const active = sort?.key === column.key;
  const direction = active ? sort.direction : undefined;
  const label = column.sortLabel ?? textHeader(column.header) ?? column.key;
  const nextDirection = direction === 'asc' ? 'desc' : 'asc';
  const SortIcon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown;

  return (
    <button
      type="button"
      className={cn(
        'admin-list-sort-button',
        column.align === 'center' && 'justify-center',
        column.align === 'end' && 'justify-end',
      )}
      aria-label={`${translate('Sort by')} ${translate(label)}, ${translate(nextDirection === 'asc' ? 'ascending' : 'descending')}`}
      onClick={() => onSortChange({ key: column.key, direction: nextDirection })}
    >
      <span>{header}</span>
      <SortIcon aria-hidden="true" className={cn('size-3.5 shrink-0', !active && 'opacity-55')} />
    </button>
  );
}

function createSelectionColumn<Item>(
  items: readonly Item[],
  getRowKey: (item: Item) => React.Key,
  selection: AdminListSelection<Item>,
  translate: (message: string) => string,
): AdminListColumn<Item> {
  const selectableItems = items.filter((item) => !selection.isDisabled?.(item));
  const pageKeys = selectableItems.map(getRowKey);
  const selectedKeys = new Set(selection.selectedKeys);
  const selectedOnPage = pageKeys.filter((key) => selectedKeys.has(key));
  const allSelected = pageKeys.length > 0 && selectedOnPage.length === pageKeys.length;
  const someSelected = selectedOnPage.length > 0 && !allSelected;

  return {
    key: '__selection',
    header: (
      <AdminListSelectionCheckbox
        checked={allSelected}
        disabled={pageKeys.length === 0}
        indeterminate={someSelected}
        label={translate('Select all items on this page')}
        onChange={(checked) => {
          const nextKeys = new Set(selection.selectedKeys);
          for (const key of pageKeys) {
            if (checked) nextKeys.add(key);
            else nextKeys.delete(key);
          }
          selection.onSelectionChange([...nextKeys]);
        }}
      />
    ),
    selection: true,
    headerClassName: 'w-10 px-1',
    className: 'w-10 px-1 align-middle',
    render: (item) => {
      const key = getRowKey(item);
      return (
        <AdminListSelectionCheckbox
          checked={selectedKeys.has(key)}
          disabled={selection.isDisabled?.(item) ?? false}
          label={`${translate('Select')} ${selection.getLabel(item)}`}
          onChange={(checked) => {
            const nextKeys = new Set(selection.selectedKeys);
            if (checked) nextKeys.add(key);
            else nextKeys.delete(key);
            selection.onSelectionChange([...nextKeys]);
          }}
        />
      );
    },
  };
}

function AdminListSelectionCheckbox({
  checked,
  disabled = false,
  indeterminate = false,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  indeterminate?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label className="admin-list-selection-control">
      <input
        ref={inputRef}
        aria-label={label}
        checked={checked}
        className="size-4 accent-[var(--teal-600)]"
        disabled={disabled}
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function validateColumns<Item>(
  listId: string,
  columns: readonly AdminListColumn<Item>[],
) {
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

export function AdminListPrimaryLine({
  className,
  ...properties
}: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cn('admin-list-primary-line', className)}
      {...properties}
    />
  );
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

export function AdminListImage({
  src,
  alt,
  fallback,
  shape = 'square',
  size = 'md',
}: {
  src?: string | null;
  alt: string;
  fallback?: React.ReactNode;
  shape?: 'square' | 'rounded' | 'circle';
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const pixels = size === 'sm' ? 32 : size === 'lg' ? 48 : 40;
  const imageSource = validImageSource(src);
  const failed = Boolean(imageSource && failedSource === imageSource);
  const showsFallback = !imageSource || failed;

  return (
    <span
      aria-label={showsFallback && alt ? alt : undefined}
      className={cn(
        'admin-list-image',
        size === 'sm' && 'size-8',
        size === 'md' && 'size-10',
        size === 'lg' && 'size-12',
        shape === 'rounded' && 'rounded-md',
        shape === 'circle' && 'rounded-full',
      )}
      role={showsFallback && alt ? 'img' : undefined}
    >
      {imageSource && !failed ? (
        <img
          loading="lazy" decoding="async"
          src={imageSource}
          alt={alt}
          width={pixels}
          height={pixels}
          className="size-full object-cover"
          onError={() => setFailedSource(imageSource)}
        />
      ) : (
        fallback ?? <ImageIcon aria-hidden="true" className="size-1/2 text-[var(--text-secondary)]" />
      )}
    </span>
  );
}

function validImageSource(src?: string | null): string | null {
  if (!src) return null;
  if ((src.startsWith('/') && !src.startsWith('//')) || src.startsWith('blob:') || src.startsWith('data:image/')) return src;
  try {
    const url = new URL(src);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function AdminListStatus({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}) {
  return (
    <span className="admin-list-status" data-tone={tone}>
      {children}
    </span>
  );
}

export function AdminListMeta({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <span className={cn('admin-list-meta', className)}>{children}</span>;
}

export function AdminListSearch({
  id,
  label,
  value,
  onChange,
  onSearch,
  maxLength = 100,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  maxLength?: number;
}) {
  const __ = useAdminTranslations();
  const inputId = id ?? searchInputId(label);
  const translatedLabel = __(label);
  return (
    <form
      className="admin-list-search flex flex-wrap items-center gap-2 lg:justify-end"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <label className="w-full text-[13px] text-[var(--text-secondary)] sm:sr-only" htmlFor={inputId}>
        {__('Search')} {translatedLabel}
      </label>
      <Input
        id={inputId}
        className="h-11 min-w-0 flex-1 rounded-none sm:h-8 sm:w-44 sm:flex-none"
        maxLength={maxLength}
        placeholder={`${__('Search')} ${translatedLabel}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <Button className="h-11 rounded-none px-3 sm:h-8" type="submit" variant="outline">
        {__('Search')} {translatedLabel}
      </Button>
    </form>
  );
}

function searchInputId(label: string) {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `admin-list-search-${slug || 'items'}`;
}

export function AdminListFilters({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  const __ = useAdminTranslations();
  return (
    <nav
      className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-[13px] [&>button]:min-h-11 [&>button]:min-w-11"
      aria-label={__(label)}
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
  const __ = useAdminTranslations();
  return (
    <div className="admin-list-toolbar mb-1.5 flex min-h-11 flex-wrap items-start justify-between gap-2 sm:min-h-8 sm:items-center">
      <div className="min-w-0 max-w-full flex-1 [&>div]:min-w-0 [&>div]:max-w-full [&>div]:flex-wrap">
        {actions ?? <span />}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <p
          className="text-right text-xs text-[var(--text-secondary)]"
          aria-live="polite"
        >
          {total === undefined
            ? `${__('Loading')} ${__(label).toLowerCase()}…`
            : `${total} ${__(total === 1 ? 'item' : 'items')}`}
        </p>
        {extensions}
      </div>
    </div>
  );
}

export function AdminListViewOptions() {
  const __ = useAdminTranslations();
  const { enabled, setView, view } = useAdminListView();
  if (!enabled) return null;

  return (
    <fieldset className="admin-screen-options-group">
      <legend>{__('View mode')}</legend>
      <label>
        <input
          type="radio"
          name="admin-list-view-mode"
          value="compact"
          checked={view === 'compact'}
          onChange={() => setView('compact')}
        />
        {__('Compact view')}
      </label>
      <label>
        <input
          type="radio"
          name="admin-list-view-mode"
          value="extended"
          checked={view === 'extended'}
          onChange={() => setView('extended')}
        />
        {__('Extended view')}
      </label>
    </fieldset>
  );
}

export function AdminListPagination({
  label,
  limit,
  offset,
  total,
  onOffsetChange,
  embedded = false,
  maximumOffset = Number.MAX_SAFE_INTEGER,
  disabled = false,
}: {
  label: string;
  limit: number;
  offset: number;
  total: number;
  onOffsetChange: (offset: number) => void;
  embedded?: boolean;
  maximumOffset?: number;
  disabled?: boolean;
}) {
  const __ = useAdminTranslations();
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.max(1, Math.trunc(limit)) : 1;
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0;
  const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.trunc(offset)) : 0;
  const first = safeTotal === 0 ? 0 : Math.min(safeOffset + 1, safeTotal);
  const last = Math.min(safeOffset + safeLimit, safeTotal);
  return (
    <nav
      className={cn(
        'admin-list-pagination flex items-center justify-end gap-2 text-xs text-[var(--text-secondary)]',
        !embedded && 'mt-1.5',
      )}
      aria-label={`${__(label)} ${__('pagination')}`}
    >
      <span>
        {first}–{last} {__('of')} {safeTotal}
      </span>
      <button
        type="button"
        className="min-h-11 border border-[var(--border-strong)] bg-[var(--surface)] px-3 hover:border-[var(--accent)] hover:text-[var(--link)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8"
        disabled={disabled || safeOffset === 0}
        onClick={() => onOffsetChange(Math.max(0, safeOffset - safeLimit))}
      >
        {__('Previous')}
      </button>
      <button
        type="button"
        className="min-h-11 border border-[var(--border-strong)] bg-[var(--surface)] px-3 hover:border-[var(--accent)] hover:text-[var(--link)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8"
        disabled={disabled || safeOffset + safeLimit >= safeTotal || safeOffset + safeLimit > maximumOffset}
        onClick={() => onOffsetChange(safeOffset + safeLimit)}
      >
        {__('Next')}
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
    <div className="admin-list-bottom-controls mt-1.5 flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 max-w-full [&>div]:min-w-0 [&>div]:max-w-full [&>div]:flex-wrap">{actions}</div>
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
  const __ = useAdminTranslations();
  return (
    <div className="border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-4 py-5 text-center">
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">{__(title)}</h2>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">{__(description)}</p>
      {action && (
        <Button
          className="mt-3 h-11 rounded-none sm:h-9"
          type="button"
          variant="outline"
          onClick={action.onClick}
        >
          {__(action.label)}
        </Button>
      )}
    </div>
  );
}
