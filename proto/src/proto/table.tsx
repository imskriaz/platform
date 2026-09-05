"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, Rows3, SlidersHorizontal } from "lucide-react";
import { Btn, Checkbox, EmptyState, ErrorView, LoadingView, Menu, MenuItem, Pill, SearchInput, Select, StatusPill, cx } from "./ui";
import { useApp } from "./store";
import { exportCsv } from "./visuals";

export interface Column<T> {
  key: string;
  label: string;
  sortable?: boolean;
  mono?: boolean;
  width?: string;
  align?: "left" | "right" | "center";
  hideOn?: "sm" | "md" | "lg";
  render: (row: T) => React.ReactNode;
  mobile?: (row: T) => React.ReactNode; // merged into mobile card if provided; otherwise render() used
  sortValue?: (row: T) => string | number;
  /** value used for CSV export; falls back to sortValue */
  csv?: (row: T) => string | number;
  /** column cannot be hidden via the column picker */
  keep?: boolean;
}

export interface FilterDef<T> {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  predicate: (row: T, value: string) => boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  getRowId: (row: T) => string;
  search?: (row: T, q: string) => boolean;
  filters?: FilterDef<T>[];
  rowActions?: (row: T) => React.ReactNode;
  bulkActions?: (selected: string[], clear: () => void) => React.ReactNode;
  emptyTitle?: string;
  emptyBody?: string;
  emptyAction?: React.ReactNode;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  pageSize?: number;
  toolbarExtra?: React.ReactNode;
  mobileCard?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  ariaLabel: string;
  /** enable density toggle (compact/normal) */
  density?: boolean;
  /** enable column visibility picker (columns with keep:true always shown) */
  columnPicker?: boolean;
  /** enable CSV export of the filtered set; value = file name */
  csvName?: string;
  /** page-size selector options; defaults to [8,16,32] */
  pageSizes?: number[];
  /** sticky table header inside a bounded scroll area */
  stickyHead?: boolean;
  /** compact label row shown under the toolbar */
  caption?: string;
}

export function DataTable<T>({
  rows, columns, getRowId, search, filters = [], rowActions, bulkActions,
  emptyTitle = "Nothing here yet", emptyBody = "When records exist they'll appear here.", emptyAction,
  loading, error, onRetry, pageSize = 8, toolbarExtra, mobileCard, onRowClick, ariaLabel,
  density, columnPicker, csvName, pageSizes, stickyHead, caption,
}: DataTableProps<T>) {
  const { dataStates } = useApp();
  const [q, setQ] = useState("");
  const [filterVals, setFilterVals] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [dense, setDense] = useState(false);
  const [size, setSize] = useState(pageSize);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  useEffect(() => { setSize(pageSize); }, [pageSize]);

  const visibleColumns = useMemo(() => columns.filter((c) => !hidden.has(c.key)), [columns, hidden]);
  const rowPad = dense ? "py-1.5" : "py-2.5";
  const cellText = dense ? "text-[12.5px]" : "text-[13px]";

  const filtered = useMemo(() => {
    let out = rows;
    if (q && search) out = out.filter((r) => search(r, q.toLowerCase()));
    Object.entries(filterVals).forEach(([k, v]) => {
      if (!v) return;
      const f = filters.find((fd) => fd.key === k);
      if (f) out = out.filter((r) => f.predicate(r, v));
    });
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sortValue) {
        out = [...out].sort((a, b) => {
          const av = col.sortValue!(a);
          const bv = col.sortValue!(b);
          const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
          return sort.dir === "asc" ? cmp : -cmp;
        });
      }
    }
    return out;
  }, [rows, q, filterVals, sort, filters, search, columns]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * size, safePage * size);
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => selected.has(getRowId(r)));

  const toggleCol = (key: string) => setHidden((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const doExport = () => {
    exportCsv(csvName ?? ariaLabel, filtered.map((row) => {
      const o: Record<string, string | number> = {};
      visibleColumns.forEach((c) => { o[c.label] = c.csv ? c.csv(row) : c.sortValue ? c.sortValue(row) : ""; });
      return o;
    }));
  };

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPage) pageRows.forEach((r) => next.delete(getRowId(r)));
      else pageRows.forEach((r) => next.add(getRowId(r)));
      return next;
    });
  };

  const toggleRow = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeFilterCount = Object.values(filterVals).filter(Boolean).length;

  if (loading) return <LoadingView rows={5} />;
  if (error) return <ErrorView onRetry={onRetry} body="The request failed. Your data was not changed." />;

  return (
    <div className="flex flex-col gap-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {search && <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search" className="w-full sm:w-64" label={`Search ${ariaLabel}`} />}
        {filters.length > 0 && (
          <div className="flex items-center gap-2">
            <Menu align="start" width={230} trigger={
              <Btn variant="secondary" size="sm" icon={<SlidersHorizontal size={14} aria-hidden />}>
                Filters{activeFilterCount > 0 && <Pill tone="accent" className="ml-1">{activeFilterCount}</Pill>}
              </Btn>
            }>
              {(close) => (
                <div className="flex flex-col gap-3 p-3">
                  {filters.map((f) => (
                    <div key={f.key}>
                      <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{f.label}</p>
                      <Select value={filterVals[f.key] ?? ""} onChange={(e) => { setFilterVals((prev) => ({ ...prev, [f.key]: e.target.value })); setPage(1); }} className="h-8 text-[13px]">
                        <option value="">All</option>
                        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </Select>
                    </div>
                  ))}
                  <Btn size="sm" block onClick={() => { setFilterVals({}); setPage(1); close(); }}>Clear filters</Btn>
                </div>
              )}
            </Menu>
          </div>
        )}
        {(density || columnPicker || csvName || pageSizes) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {density && (
              <Btn variant={dense ? "primary" : "secondary"} size="sm" icon={<Rows3 size={14} aria-hidden />} aria-pressed={dense}
                onClick={() => setDense((d) => !d)}>{dense ? "Compact" : "Normal"}</Btn>
            )}
            {columnPicker && columns.length > 2 && (
              <Menu align="start" width={220} trigger={
                <Btn variant="secondary" size="sm" icon={<Columns3 size={14} aria-hidden />} aria-label="Choose columns">
                  {hidden.size > 0 ? `${visibleColumns.length}/${columns.length}` : "Columns"}
                </Btn>
              }>
                {() => (
                  <div className="flex flex-col gap-1 p-2">
                    <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Visible columns</p>
                    {columns.map((c) => (
                      <Checkbox key={c.key} label={c.label} checked={!hidden.has(c.key)} disabled={c.keep}
                        onChange={() => toggleCol(c.key)} className="pl-1" />
                    ))}
                    {hidden.size > 0 && (
                      <Btn size="sm" variant="quiet" className="mt-1" onClick={() => setHidden(new Set())}>Show all</Btn>
                    )}
                  </div>
                )}
              </Menu>
            )}
            {csvName && (
              <Btn variant="secondary" size="sm" icon={<Download size={14} aria-hidden />} onClick={doExport} aria-label={`Export ${ariaLabel} as CSV`}>CSV</Btn>
            )}
            {pageSizes && (
              <Select value={String(size)} onChange={(e) => { setSize(parseInt(e.target.value, 10) || 8); setPage(1); }} aria-label="Rows per page" className="h-8 w-[74px] text-[12.5px]">
                {pageSizes.map((s) => <option key={s} value={String(s)}>{s === 9999 ? "All" : `${s}/page`}</option>)}
              </Select>
            )}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">{toolbarExtra}</div>
      </div>

      {caption && <p className="text-[11.5px] text-[var(--st-muted)]">{caption}</p>}

      {bulkActions && selected.size > 0 && (
        <div className="anim-pop sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-[var(--st-radius-ctl)] border p-2.5 shadow-[var(--st-shadow)]" style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }}>
          <Pill tone="accent">{selected.size} selected</Pill>
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions([...selected], () => setSelected(new Set()))}
          </div>
          <Btn variant="quiet" size="sm" className="ml-auto" onClick={() => setSelected(new Set())}>Clear</Btn>
        </div>
      )}

      {/* table (md+) */}
      <div className="hidden overflow-hidden rounded-[var(--st-radius-card)] border md:block" style={{ borderColor: "var(--st-border)" }}>
        <div className={cx("max-w-full overflow-x-auto", stickyHead && "max-h-[460px] overflow-y-auto")}>
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead className={stickyHead ? "sticky top-0 z-[2]" : undefined}>
              <tr className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                {bulkActions && (
                  <th scope="col" className="w-10 px-3 py-2.5">
                    <Checkbox label="" checked={allOnPage} aria-label="Select all rows" onChange={toggleAll} className="pl-0" />
                  </th>
                )}
                {visibleColumns.map((c) => {
                  const sorted = sort?.key === c.key;
                  return (
                    <th key={c.key} scope="col"
                      className={cx("whitespace-nowrap px-3 py-2.5 text-[11.5px] font-bold uppercase tracking-wide", c.align === "right" && "text-right", c.align === "center" && "text-center")}
                      style={{ color: "var(--st-muted)", width: c.width }}>
                      {c.sortable ? (
                        <button type="button" onClick={() => setSort((s) => s?.key === c.key ? (s.dir === "asc" ? { key: c.key, dir: "desc" } : null) : { key: c.key, dir: "asc" })}
                          className={cx("inline-flex items-center gap-1 hover:text-[var(--st-text)]", sorted && "text-[var(--st-accent-strong)]")}>
                          {c.label}
                          {sorted && (sort!.dir === "asc" ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />)}
                        </button>
                      ) : c.label}
                    </th>
                  );
                })}
                {rowActions && <th scope="col" className="w-12 px-3 py-2.5"><span className="sr-only">Row actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => {
                const id = getRowId(row);
                const isSel = selected.has(id);
                return (
                  <tr key={id}
                    className={cx("t-anim border-b last:border-0", onRowClick && "cursor-pointer")}
                    style={{ borderColor: "var(--st-border)", background: isSel ? "var(--st-accent-subtle)" : "var(--st-surface)" }}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}>
                    {bulkActions && (
                      <td className={"px-3 " + rowPad} onClick={(e) => e.stopPropagation()}>
                        <Checkbox label="" checked={isSel} aria-label={`Select row ${id}`} onChange={() => toggleRow(id)} className="pl-0" />
                      </td>
                    )}
                    {visibleColumns.map((c) => (
                      <td key={c.key} className={cx("px-3 align-middle", rowPad, cellText, c.mono && "font-mono-technical", c.align === "right" && "text-right", c.align === "center" && "text-center")}
                        style={{ color: "var(--st-text)" }}>
                        {c.render(row)}
                      </td>
                    ))}
                    {rowActions && (
                      <td className={"px-3 " + rowPad} onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">{rowActions(row)}</div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {pageRows.length === 0 && <div className="p-6"><EmptyState title={q || activeFilterCount ? "No results match" : emptyTitle} body={q || activeFilterCount ? "Try clearing the search or filters." : emptyBody} action={emptyAction} /></div>}
      </div>

      {/* mobile cards */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {pageRows.length === 0 && <EmptyState title={q || activeFilterCount ? "No results match" : emptyTitle} body={q || activeFilterCount ? "Try clearing the search or filters." : emptyBody} action={emptyAction} />}
        {pageRows.map((row) => (
          <div key={getRowId(row)} className="t-anim rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] p-3.5 shadow-[var(--st-shadow)]" style={{ borderColor: "var(--st-border)" }}
            onClick={onRowClick ? () => onRowClick(row) : undefined}>
            {bulkActions && (
              <Checkbox label="" checked={selected.has(getRowId(row))} aria-label={`Select ${getRowId(row)}`} onChange={() => toggleRow(getRowId(row))} className="mb-2 pl-0" onClick={(e) => e.stopPropagation()} />
            )}
            {mobileCard ? mobileCard(row) : (
              <div className="flex flex-col gap-1.5">
                {visibleColumns.filter((c) => c.key !== "status").slice(0, 3).map((c) => (
                  <div key={c.key} className="flex items-baseline justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{c.label}</span>
                    <span className="min-w-0 text-right text-[13px] font-medium" style={{ color: "var(--st-text)" }}>{c.render(row)}</span>
                  </div>
                ))}
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  {rowActions && <div className="flex items-center gap-1">{rowActions(row)}</div>}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* pagination */}
      {filtered.length > size && (
        <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[12.5px] text-[var(--st-text-2)]">
            <span className="font-mono-technical">{(safePage - 1) * size + 1}–{Math.min(safePage * size, filtered.length)}</span> of <span className="font-mono-technical">{filtered.length}</span>
          </p>
          <div className="flex items-center gap-1">
            <Btn variant="secondary" size="sm" icon={<ChevronLeft size={14} aria-hidden />} disabled={safePage === 1} onClick={() => setPage(safePage - 1)} aria-label="Previous page" />
            <span className="px-2 font-mono-technical text-[12.5px] font-semibold text-[var(--st-text-2)]">{safePage} / {totalPages}</span>
            <Btn variant="secondary" size="sm" icon={<ChevronRight size={14} aria-hidden />} disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)} aria-label="Next page" />
          </div>
        </nav>
      )}
      {filtered.length > 0 && filtered.length <= size && (
        <p className="text-[12.5px] text-[var(--st-muted)]">{filtered.length} record{filtered.length > 1 ? "s" : ""}</p>
      )}
      {void dataStates}
    </div>
  );
}

/* Simple list-row for compact admin lists */
export function ListRow({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx("t-anim flex flex-wrap items-center gap-3 border-b px-3 py-2.5 last:border-0 hover:bg-[var(--st-surface-2)]", onClick && "cursor-pointer", className)} style={{ borderColor: "var(--st-border)" }}>
      {children}
    </div>
  );
}

export function statusFilterOptions(options: string[]): { value: string; label: string }[] {
  return options.map((o) => ({ value: o, label: o.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) }));
}

export { StatusPill };
