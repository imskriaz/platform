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
import { cn } from "@alumnicommons/ui";

type SortState = { column: string; direction: "asc" | "desc" } | null;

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
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>(
    {},
  );
  const [sort, setSort] = useState<SortState>(null);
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
        compareValues(left.row[sort.column], right.row[sort.column]) *
        (sort.direction === "asc" ? 1 : -1),
    );
  }, [columnFilters, columns, identifiedRows, search, sort]);

  const selectedRows = identifiedRows
    .filter((item) => selectedKeys.includes(item.key))
    .map((item) => item.row);
  const visibleKeys = processedRows.map((item) => item.key);
  const allVisibleSelected =
    visibleKeys.length > 0 &&
    visibleKeys.every((key) => selectedKeys.includes(key));
  const activeFilterCount = Object.values(columnFilters).filter((value) =>
    value.trim(),
  ).length;
  const hasRowActions = Boolean(onEditRow || onDuplicateRow || onDeleteRows);

  const toggleSort = (column: string) => {
    setSort((current) =>
      current?.column !== column
        ? { column, direction: "asc" }
        : current.direction === "asc"
          ? { column, direction: "desc" }
          : null,
    );
  };
  const clearFilters = () => {
    setSearch("");
    setColumnFilters({});
    setSort(null);
  };
  const toggleVisibleSelection = () => {
    setSelectedKeys((current) =>
      allVisibleSelected
        ? current.filter((key) => !visibleKeys.includes(key))
        : Array.from(new Set([...current, ...visibleKeys])),
    );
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

  return (
    <div className="flex h-full min-h-[280px] min-w-0 flex-col overflow-hidden rounded-md border border-slate-200">
      {selectedRows.length > 0 ? (
        <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-teal-200 bg-teal-50 px-2 py-1">
          <span className="mr-2 text-[11px] font-semibold text-teal-900">
            {selectedRows.length} selected
          </span>
          {onBulkUpdate && (
            <button
              type="button"
              onClick={() => onBulkUpdate(selectedRows)}
              className={selectionButtonClass}
            >
              <Pencil size={12} />
              Update
            </button>
          )}
          <button
            type="button"
            onClick={() => exportRows(selectedRows)}
            className={selectionButtonClass}
          >
            <Download size={12} />
            Export
          </button>
          {onDeleteRows && (
            <button
              type="button"
              onClick={() => onDeleteRows(selectedRows)}
              className={cn(
                selectionButtonClass,
                "text-red-700 hover:bg-red-50",
              )}
            >
              <Trash2 size={12} />
              Delete
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedKeys([])}
            className="ml-auto grid h-11 w-11 place-items-center rounded text-slate-500 hover:bg-white sm:h-9 sm:w-9"
            aria-label="Clear row selection"
          >
            <X size={13} />
          </button>
        </div>
      ) : (
        <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1">
          <div className="relative min-w-44 flex-1 sm:max-w-72">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search loaded rows…"
              aria-label="Search loaded rows"
              className="h-11 w-full rounded border border-slate-200 bg-white pl-8 pr-11 text-[11px] outline-none focus:border-teal-500 sm:h-9"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-slate-400 hover:text-slate-700 sm:h-9 sm:w-9"
                aria-label="Clear row search"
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
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-teal-100 px-1.5 text-[9px] text-teal-800">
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
              <span className="hidden sm:inline">Columns</span>
              <ChevronDown size={10} />
            </button>
            {columnsOpen && (
              <div className="absolute right-0 top-11 z-30 max-h-72 w-52 overflow-y-auto rounded-md border border-slate-200 bg-white p-1 shadow-xl sm:top-9">
                {columns.map((column) => {
                  const visible = !hiddenColumns.includes(column);
                  return (
                    <button
                      key={column}
                      type="button"
                      onClick={() =>
                        setHiddenColumns((current) =>
                          visible
                            ? [...current, column]
                            : current.filter((item) => item !== column),
                        )
                      }
                      disabled={visible && visibleColumns.length === 1}
                      className="flex h-11 w-full items-center gap-2 rounded px-2 text-left font-mono text-[10px] text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-9"
                    >
                      <span className="grid h-4 w-4 place-items-center rounded border border-slate-300">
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
            aria-label="Export visible rows as CSV"
          >
            <Download size={12} />
            <span className="hidden sm:inline">CSV</span>
          </button>
          {(search || activeFilterCount > 0 || sort) && (
            <button
              type="button"
              onClick={clearFilters}
              className="h-11 px-2 text-[10px] font-medium text-slate-500 hover:text-slate-900 sm:h-9"
            >
              Reset
            </button>
          )}
          <span className="ml-auto whitespace-nowrap text-[10px] tabular-nums text-slate-400">
            {processedRows.length}/{rows.length} loaded
          </span>
        </div>
      )}

      {columns.length === 0 || rows.length === 0 ? (
        <div className="grid min-h-48 flex-1 place-items-center p-8 text-center text-xs text-slate-500">
          {empty}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-max border-separate border-spacing-0 text-left text-[11px]">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="sticky left-0 z-20 w-9 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleVisibleSelection}
                    aria-label="Select all visible rows"
                    className="h-3.5 w-3.5 accent-teal-600"
                  />
                </th>
                {hasRowActions && (
                  <th className="border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-center">
                    Actions
                  </th>
                )}
                {visibleColumns.map((column) => (
                  <th
                    key={column}
                    className="min-w-32 border-b border-r border-slate-200 bg-slate-50 px-3 py-0"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(column)}
                      className="flex h-11 w-full items-center justify-between gap-2 font-mono hover:text-slate-900 sm:h-9"
                    >
                      <span>{column}</span>
                      <SortMark
                        state={
                          sort?.column === column ? sort.direction : undefined
                        }
                      />
                    </button>
                  </th>
                ))}
              </tr>
              {filtersOpen && (
                <tr>
                  <th className="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-50" />
                  {hasRowActions && (
                    <th className="border-b border-r border-slate-200 bg-slate-50" />
                  )}
                  {visibleColumns.map((column) => (
                    <th
                      key={column}
                      className="border-b border-r border-slate-200 bg-slate-50 p-1.5"
                    >
                      <input
                        value={columnFilters[column] ?? ""}
                        onChange={(event) =>
                          setColumnFilters((current) => ({
                            ...current,
                            [column]: event.target.value,
                          }))
                        }
                        placeholder="Filter…"
                        aria-label={`Filter ${column}`}
                        className="h-11 w-full min-w-28 rounded border border-slate-200 bg-white px-2 font-sans text-[10px] font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-teal-500 sm:h-9"
                      />
                    </th>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {processedRows.map(({ row, key }, index) => {
                const selected = selectedKeys.includes(key);
                return (
                  <tr
                    key={key}
                    className={cn(
                      "group hover:bg-teal-50/40",
                      selected && "bg-teal-50/70",
                    )}
                  >
                    <td
                      className={cn(
                        "sticky left-0 z-[5] border-b border-r border-slate-100 bg-white px-2 py-2 text-center group-hover:bg-teal-50",
                        selected && "bg-teal-50",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          setSelectedKeys((current) =>
                            selected
                              ? current.filter((item) => item !== key)
                              : [...current, key],
                          )
                        }
                        aria-label={`Select row ${index + 1}`}
                        className="h-3.5 w-3.5 accent-teal-600"
                      />
                    </td>
                    {hasRowActions && (
                      <td className="border-b border-r border-slate-100 px-1">
                        <div className="flex items-center justify-center gap-0.5">
                          {onEditRow && (
                            <button
                              type="button"
                              onClick={() => onEditRow(row)}
                              className={rowActionClass}
                              aria-label={`Edit row ${index + 1}`}
                            >
                              <Pencil size={12} />
                            </button>
                          )}
                          {onDuplicateRow && (
                            <button
                              type="button"
                              onClick={() => onDuplicateRow(row)}
                              className={rowActionClass}
                              aria-label={`Duplicate row ${index + 1}`}
                            >
                              <Copy size={12} />
                            </button>
                          )}
                          {onDeleteRows && (
                            <button
                              type="button"
                              onClick={() => onDeleteRows([row])}
                              className={cn(
                                rowActionClass,
                                "hover:text-red-700",
                              )}
                              aria-label={`Delete row ${index + 1}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                    {visibleColumns.map((column) => (
                      <td
                        key={column}
                        className="max-w-80 border-b border-r border-slate-100 px-3 py-2 font-mono text-slate-600"
                        title={formatDatabaseValue(row[column])}
                      >
                        {row[column] === null || row[column] === undefined ? (
                          <span className="italic text-slate-300">NULL</span>
                        ) : (
                          <span className="block max-w-80 truncate">
                            {formatDatabaseValue(row[column])}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {processedRows.length === 0 && (
                <tr>
                  <td
                    colSpan={visibleColumns.length + (hasRowActions ? 2 : 1)}
                    className="p-10 text-center text-xs text-slate-500"
                  >
                    No loaded rows match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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

function SortMark({ state }: { state?: "asc" | "desc" }) {
  return (
    <span
      className={cn("text-[9px]", state ? "text-teal-700" : "text-slate-300")}
    >
      {state === "asc" ? "▲" : state === "desc" ? "▼" : "↕"}
    </span>
  );
}

const toolbarButtonClass =
  "flex h-11 items-center gap-1.5 rounded border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 disabled:opacity-40 sm:h-9";
const selectionButtonClass =
  "flex h-11 items-center gap-1.5 rounded border border-teal-200 bg-white px-2 text-[10px] font-semibold text-teal-800 hover:bg-teal-100 sm:h-9";
const rowActionClass =
  "grid h-11 w-11 place-items-center rounded text-slate-400 opacity-70 hover:bg-slate-100 hover:text-teal-700 group-hover:opacity-100 sm:h-9 sm:w-9";
