"use client";

import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Columns3,
  Copy,
  Download,
  Filter,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@platform/ui";
import {
  type AdminListColumn,
  type AdminListSort,
  AdminListTable,
} from "./AdminList";
import { useAdminTranslations } from "./adminLocalization";

export function DatabaseDataGrid({
  columns,
  rows,
  empty,
  fileName,
  primaryKeys = [],
  onEditRow,
  onDuplicateRow,
  onDeleteRows,
  onBulkUpdate,
}: {
  columns: string[];
  rows: Record<string, unknown>[];
  empty: string;
  fileName: string;
  primaryKeys?: string[];
  onEditRow?: (row: Record<string, unknown>) => void;
  onDuplicateRow?: (row: Record<string, unknown>) => void;
  onDeleteRows?: (rows: Record<string, unknown>[]) => void;
  onBulkUpdate?: (rows: Record<string, unknown>[]) => void;
}) {
  const __ = useAdminTranslations();
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>(
    {},
  );
  const [sort, setSort] = useState<AdminListSort>();
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const visibleColumns = columns.filter(
    (column) => !hiddenColumns.includes(column),
  );
  const identifiedRows = useMemo(
    () =>
      rows.map((row, index) => ({
        row,
        key: databaseRowKey(row, primaryKeys, index),
        index,
      })),
    [primaryKeys, rows],
  );
  const processedRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const filtered = identifiedRows.filter(({ row }) => {
      if (
        normalizedSearch &&
        !columns.some((column) =>
          formatDatabaseValue(row[column])
            .toLowerCase()
            .includes(normalizedSearch),
        )
      )
        return false;
      return Object.entries(columnFilters).every(
        ([column, value]) =>
          !value.trim() ||
          formatDatabaseValue(row[column])
            .toLowerCase()
            .includes(value.trim().toLowerCase()),
      );
    });
    if (!sort) return filtered;
    return [...filtered].sort(
      (left, right) =>
        compareValues(left.row[sort.key], right.row[sort.key]) *
        (sort.direction === "asc" ? 1 : -1),
    );
  }, [columnFilters, columns, identifiedRows, search, sort]);

  const selectedRows = processedRows
    .filter((item) => selectedKeys.includes(item.key))
    .map((item) => item.row);
  const activeFilterCount = Object.values(columnFilters).filter((value) =>
    value.trim(),
  ).length;
  const hasRowActions = Boolean(onEditRow || onDuplicateRow || onDeleteRows);

  const clearFilters = () => {
    setSearch("");
    setColumnFilters({});
    setSort(undefined);
  };
  const exportRows = (items: Record<string, unknown>[]) => {
    const csv = [
      visibleColumns.map(csvValue).join(","),
      ...items.map((row) =>
        visibleColumns
          .map((column) => csvValue(formatDatabaseValue(row[column])))
          .join(","),
      ),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = `${fileName}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  type DatabaseGridRow = (typeof identifiedRows)[number];
  const gridColumns: Array<AdminListColumn<DatabaseGridRow>> = [
    ...(hasRowActions ? [{
      key: "actions",
      kind: "actions" as const,
      header: "Actions",
      headerClassName: "border-b border-r border-[var(--border)] bg-[var(--surface-2)] px-2 py-2 text-center",
      className: "border-b border-r border-[var(--border)] px-1",
      render: (item: DatabaseGridRow) => (
        <div className="flex items-center justify-center gap-0.5">
          {onEditRow && <button type="button" onClick={() => onEditRow(item.row)} className={rowActionClass} aria-label={__('Edit row {number}', { number: item.index + 1 })}><Pencil size={12} /></button>}
          {onDuplicateRow && <button type="button" onClick={() => onDuplicateRow(item.row)} className={rowActionClass} aria-label={__('Duplicate row {number}', { number: item.index + 1 })}><Copy size={12} /></button>}
          {onDeleteRows && <button type="button" onClick={() => onDeleteRows([item.row])} className={cn(rowActionClass, "hover:text-[var(--danger)]")} aria-label={__('Delete row {number}', { number: item.index + 1 })}><Trash2 size={12} /></button>}
        </div>
      ),
    }] : []),
    ...visibleColumns.map((column, index): AdminListColumn<DatabaseGridRow> => ({
      key: column,
      primary: index === 0,
      sortable: true,
      sortLabel: column,
      headerClassName: "min-w-32 border-b border-r border-[var(--border)] bg-[var(--surface-2)] px-3 py-0",
      className: "max-w-80 border-b border-r border-[var(--border)] px-3 py-2 font-mono text-[var(--text-secondary)]",
      header: column,
      headerAddon: filtersOpen ? (
        <input
          value={columnFilters[column] ?? ""}
          onChange={(event) => setColumnFilters((current) => ({ ...current, [column]: event.target.value }))}
          placeholder={__('Filter…')}
          aria-label={__('Filter {column}', { column })}
          className="mb-1.5 h-11 w-full min-w-28 rounded-[var(--site-control-radius)] border border-[var(--border)] bg-[var(--surface)] px-2 font-sans text-[10px] font-normal normal-case tracking-normal text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:h-9"
        />
      ) : undefined,
      render: (item) => item.row[column] === null || item.row[column] === undefined
        ? <span className="italic text-[var(--text-muted)]">NULL</span>
        : <span className="block max-w-80 truncate" title={formatDatabaseValue(item.row[column])}>{formatDatabaseValue(item.row[column])}</span>,
    })),
  ];

  return (
    <div className="flex h-full min-h-[280px] min-w-0 flex-col overflow-hidden rounded-[var(--site-card-radius)] border border-[var(--border)]">
      {selectedRows.length > 0 ? (
        <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-[var(--accent)] bg-[var(--accent-subtle)] px-2 py-1">
          <span className="mr-2 text-[11px] font-semibold text-[var(--link)]">
            {__('{count} selected', { count: selectedRows.length })}
          </span>
          {onBulkUpdate && (
            <button
              type="button"
              onClick={() => onBulkUpdate(selectedRows)}
              className={selectionButtonClass}
            >
              <Pencil size={12} />
              {__('Update')}
            </button>
          )}
          <button
            type="button"
            onClick={() => exportRows(selectedRows)}
            className={selectionButtonClass}
          >
            <Download size={12} />
            {__('Export')}
          </button>
          {onDeleteRows && (
            <button
              type="button"
              onClick={() => onDeleteRows(selectedRows)}
              className={cn(
                selectionButtonClass,
                "text-[var(--danger)] hover:bg-[var(--danger-surface)]",
              )}
            >
              <Trash2 size={12} />
              {__('Delete')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedKeys([])}
            className="ml-auto grid h-11 w-11 place-items-center rounded-[var(--site-control-radius)] text-[var(--text-secondary)] hover:bg-[var(--surface)] sm:h-9 sm:w-9"
            aria-label={__('Clear row selection')}
          >
            <X size={13} />
          </button>
        </div>
      ) : (
        <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-[var(--border)] bg-[var(--surface-2)] px-2 py-1">
          <div className="relative min-w-44 flex-1 sm:max-w-72">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={__('Search loaded rows…')}
              aria-label={__('Search loaded rows')}
              className="h-11 w-full rounded-[var(--site-control-radius)] border border-[var(--border)] bg-[var(--surface)] pl-8 pr-11 text-[11px] outline-none focus:border-[var(--accent)] sm:h-9"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:h-9 sm:w-9"
                aria-label={__('Clear row search')}
              >
                <X size={11} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            className={toolbarButtonClass}
            aria-pressed={filtersOpen}
          >
            <Filter size={12} />
            {__('Filters')}
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-[var(--accent-subtle)] px-1.5 text-[9px] text-[var(--link)]">
                {activeFilterCount}
              </span>
            )}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setColumnsOpen((open) => !open)}
              className={toolbarButtonClass}
              aria-expanded={columnsOpen}
            >
              <Columns3 size={12} />
              <span className="hidden sm:inline">{__('Columns')}</span>
              <ChevronDown size={10} />
            </button>
            {columnsOpen && (
              <div className="absolute right-0 top-11 z-30 max-h-72 w-52 overflow-y-auto rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xl sm:top-9">
                {columns.map((column) => {
                  const visible = !hiddenColumns.includes(column);
                  return (
                    <button
                      key={column}
                      type="button"
                      onClick={() => {
                        if (visible && sort?.key === column) setSort(undefined);
                        setHiddenColumns((current) =>
                          visible
                            ? [...current, column]
                            : current.filter((item) => item !== column),
                        );
                      }}
                      disabled={visible && visibleColumns.length === 1}
                      className="flex h-11 w-full items-center gap-2 rounded-[var(--site-control-radius)] px-2 text-left font-mono text-[10px] text-[var(--text-primary)] hover:bg-[var(--surface-2)] disabled:opacity-40 sm:h-9"
                    >
                      <span className="grid h-4 w-4 place-items-center rounded-[var(--site-control-radius)] border border-[var(--border)]">
                        {visible && <Check size={10} />}
                      </span>
                      <span className="truncate">{column}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => exportRows(processedRows.map((item) => item.row))}
            disabled={processedRows.length === 0}
            className={toolbarButtonClass}
            aria-label={__('Export visible rows as CSV')}
          >
            <Download size={12} />
            <span className="hidden sm:inline">CSV</span>
          </button>
          {(search || activeFilterCount > 0 || sort) && (
            <button
              type="button"
              onClick={clearFilters}
              className="h-11 px-2 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:h-9"
            >
              {__('Reset')}
            </button>
          )}
          <span className="ml-auto whitespace-nowrap text-[10px] tabular-nums text-[var(--text-secondary)]">
            {__('{visible}/{total} loaded', { visible: processedRows.length, total: rows.length })}
          </span>
        </div>
      )}

      {columns.length === 0 || rows.length === 0 ? (
        <div className="grid min-h-48 flex-1 place-items-center p-8 text-center text-xs text-[var(--text-secondary)]">
          {empty}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <AdminListTable
            variant="grid"
            listId="database-rows"
            caption={__('Database rows')}
            items={processedRows}
            getRowKey={(item) => item.key}
            columns={gridColumns}
            sort={sort}
            onSortChange={setSort}
            selection={{
              selectedKeys,
              onSelectionChange: (keys) => setSelectedKeys(keys.map(String)),
              getLabel: (item) => __('row {number}', { number: item.index + 1 }),
            }}
            rowClassName={(item) => cn("group hover:bg-[color-mix(in_srgb,var(--accent-subtle)_40%,transparent)]", selectedKeys.includes(item.key) && "bg-[color-mix(in_srgb,var(--accent-subtle)_70%,transparent)]")}
            className="w-full min-w-max border-separate border-spacing-0 text-left text-[11px]"
            empty={<div className="p-10 text-center text-xs text-[var(--text-secondary)]">{__('No loaded rows match these filters.')}</div>}
          />
        </div>
      )}
    </div>
  );
}

export function formatDatabaseValue(value: unknown) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function databaseRowKey(
  row: Record<string, unknown>,
  primaryKeys: string[],
  index: number,
) {
  if (primaryKeys.length === 0) return `row:${index}`;
  return primaryKeys
    .map((column) => `${column}:${formatDatabaseValue(row[column])}`)
    .join("|");
}

function compareValues(left: unknown, right: unknown) {
  if (left === right) return 0;
  if (left === null || left === undefined) return -1;
  if (right === null || right === undefined) return 1;
  if (typeof left === "number" && typeof right === "number")
    return left - right;
  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function csvValue(value: unknown) {
  const normalized = String(value ?? "");
  return /[",\r\n]/.test(normalized)
    ? `"${normalized.replaceAll('"', '""')}"`
    : normalized;
}

const toolbarButtonClass =
  "flex h-11 items-center gap-1.5 rounded-[var(--site-control-radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[10px] font-medium text-[var(--text-secondary)] hover:border-[var(--border)] hover:text-[var(--text-primary)] disabled:opacity-40 sm:h-9";
const selectionButtonClass =
  "flex h-11 items-center gap-1.5 rounded-[var(--site-control-radius)] border border-[var(--accent)] bg-[var(--surface)] px-2 text-[10px] font-semibold text-[var(--link)] hover:bg-[var(--accent-subtle)] sm:h-9";
const rowActionClass =
  "grid h-11 w-11 place-items-center rounded-[var(--site-control-radius)] text-[var(--text-secondary)] opacity-70 hover:bg-[var(--surface-2)] hover:text-[var(--link)] group-hover:opacity-100 sm:h-9 sm:w-9";
