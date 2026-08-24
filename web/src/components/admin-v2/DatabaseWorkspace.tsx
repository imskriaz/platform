"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Database, RefreshCw, Search, ShieldCheck, Table2, X } from "lucide-react";
import {
  type DatabaseTableData,
  useAdminEnvironment,
  usePlatformDatabaseReport,
  usePlatformDatabaseTable,
} from "@alumnicommons/api-client";
import { ErrorState, LoadingState, cn } from "@alumnicommons/ui";
import { DatabaseDataGrid } from "./DatabaseDataGrid";

type TableTab = "rows" | "columns" | "indexes" | "constraints" | "policies";

const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZES = [25, 50, 100, 250, 500];

export function DatabaseWorkspace() {
  const access = useAdminEnvironment();
  const report = usePlatformDatabaseReport();
  const [tableSearch, setTableSearch] = useState("");
  const [selectedTable, setSelectedTable] = useState("");
  const [tableTab, setTableTab] = useState<TableTab>("rows");
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const canInspect = access.data?.platform_admin ?? false;
  const table = usePlatformDatabaseTable(
    selectedTable,
    { limit: pageSize, offset },
    { enabled: canInspect && selectedTable !== "" },
  );

  useEffect(() => {
    if (!selectedTable && report.data?.rls.items[0]?.table_name) {
      setSelectedTable(report.data.rls.items[0].table_name);
    }
  }, [report.data, selectedTable]);

  const tables = useMemo(() => {
    const items = report.data?.rls.items ?? [];
    const normalized = tableSearch.trim().toLowerCase();
    return normalized
      ? items.filter((item) => item.table_name.toLowerCase().includes(normalized))
      : items;
  }, [report.data, tableSearch]);

  if (access.isLoading || (canInspect && report.isLoading)) {
    return <WorkspaceState><LoadingState message="Loading database diagnostics…" /></WorkspaceState>;
  }
  if (!canInspect) {
    return (
      <WorkspaceState>
        <div className="max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="status">
          <p className="font-semibold">Platform database access is required.</p>
          <p className="mt-1 text-amber-800">Only Platform administrators can inspect operational database diagnostics.</p>
        </div>
      </WorkspaceState>
    );
  }
  if (report.error || !report.data) {
    return <WorkspaceState><ErrorState title="Database diagnostics unavailable" onRetry={() => report.refetch()} /></WorkspaceState>;
  }

  const data = report.data;
  const selectTable = (tableName: string) => {
    setSelectedTable(tableName);
    setOffset(0);
    setTableTab("rows");
  };

  return (
    <main id="admin-main" tabIndex={-1} className="flex min-h-full flex-col bg-white lg:h-full lg:min-h-0">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Database size={18} className="shrink-0 text-teal-700" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-950">Database diagnostics</h1>
            <p className="truncate text-xs text-slate-500">{data.database_name} · PostgreSQL {data.postgres_version}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => report.refetch()}
          disabled={report.isFetching}
          className="ml-auto grid h-11 w-11 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 sm:h-9 sm:w-9"
          aria-label="Refresh database diagnostics"
        >
          <RefreshCw size={15} className={cn(report.isFetching && "animate-spin")} aria-hidden="true" />
        </button>
      </header>

      <section className="grid shrink-0 gap-2 border-b border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 sm:p-4" aria-label="Database status">
        <StatusCard label="Connections" value={`${data.connections.used} of ${data.connections.max}`} />
        <StatusCard label="Tables and indexes" value={`${data.objects.table_count} tables · ${data.objects.index_count} indexes`} />
        <StatusCard label="Row-level security" value={`${data.rls.forced_table_count} of ${data.rls.tenant_table_count} tables forced`} healthy={data.rls.complete} />
      </section>

      <div className="flex items-start gap-2 border-b border-slate-200 bg-teal-50 px-3 py-2 text-xs text-teal-950 sm:px-4" role="note">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-teal-700" aria-hidden="true" />
        <p>Authentication hashes, delivery credentials, encrypted payloads, and managed provider state are protected in table results.</p>
      </div>

      <div className="grid min-h-0 flex-1 md:grid-cols-[244px_minmax(0,1fr)]">
        <aside className="flex h-56 min-h-0 flex-col border-b border-slate-200 bg-slate-950 text-slate-100 md:h-auto md:max-h-none md:border-b-0 md:border-r md:border-slate-800">
          <div className="shrink-0 border-b border-slate-800 p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Tables</p>
              <span className="text-[11px] tabular-nums text-slate-500">{tables.length}/{data.objects.table_count}</span>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder="Find a table…"
                aria-label="Find a table"
                className="h-11 w-full rounded-md border border-slate-700 bg-slate-900 pl-8 pr-11 text-sm text-white outline-none placeholder:text-slate-500 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 sm:h-9 sm:text-xs"
              />
              {tableSearch && (
                <button
                  type="button"
                  onClick={() => setTableSearch("")}
                  className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 sm:h-9 sm:w-9"
                  aria-label="Clear table search"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {tables.map((item) => (
              <button
                key={item.table_name}
                type="button"
                onClick={() => selectTable(item.table_name)}
                className={cn(
                  "flex h-11 w-full items-center justify-between rounded-md px-2.5 text-left font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-400 md:h-9",
                  selectedTable === item.table_name ? "bg-teal-700 text-white" : "text-slate-300 hover:bg-slate-900",
                )}
                aria-current={selectedTable === item.table_name ? "true" : undefined}
              >
                <span className="truncate">{item.table_name}</span>
                <span className="ml-2 tabular-nums opacity-60">{formatCount(item.row_count)}</span>
              </button>
            ))}
            {tables.length === 0 && <p className="px-3 py-8 text-center text-xs text-slate-500">No matching tables.</p>}
          </div>
        </aside>

        <TableWorkspace
          selectedTable={selectedTable}
          tableTab={tableTab}
          setTableTab={setTableTab}
          table={table}
          offset={offset}
          setOffset={setOffset}
          pageSize={pageSize}
          setPageSize={(value) => {
            setOffset(0);
            setPageSize(value);
          }}
        />
      </div>
    </main>
  );
}

function WorkspaceState({ children }: { children: ReactNode }) {
  return <main id="admin-main" tabIndex={-1} className="grid h-full min-h-80 place-items-center p-6">{children}</main>;
}

function StatusCard({ label, value, healthy }: { label: string; value: string; healthy?: boolean }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={cn("mt-0.5 text-sm font-semibold text-slate-900", healthy === false && "text-amber-700")}>{value}</p>
    </div>
  );
}

function TableWorkspace({ selectedTable, tableTab, setTableTab, table, offset, setOffset, pageSize, setPageSize }: {
  selectedTable: string;
  tableTab: TableTab;
  setTableTab: (tab: TableTab) => void;
  table: ReturnType<typeof usePlatformDatabaseTable>;
  offset: number;
  setOffset: (offset: number) => void;
  pageSize: number;
  setPageSize: (pageSize: number) => void;
}) {
  const total = table.data?.page.total ?? 0;
  const lastRow = table.data ? offset + table.data.rows.length : offset;
  const firstRow = table.data && table.data.rows.length > 0 ? offset + 1 : 0;

  return (
    <section className="flex min-h-[520px] min-w-0 flex-col bg-white lg:min-h-0" aria-label="Selected table diagnostics">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 size={15} className="shrink-0 text-teal-700" aria-hidden="true" />
          <h2 className="truncate font-mono text-sm font-semibold text-slate-900">{selectedTable || "Select a table"}</h2>
          {table.data && <span className="hidden text-xs text-slate-400 lg:inline">{formatCount(total)} rows</span>}
        </div>
        <div className="flex self-stretch overflow-x-auto" role="tablist" aria-label="Table diagnostics">
          {(["rows", "columns", "indexes", "constraints", "policies"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={tableTab === tab}
              onClick={() => setTableTab(tab)}
              className={cn(
                "min-h-11 border-b-2 px-3 text-xs font-semibold capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600",
                tableTab === tab ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-900",
              )}
            >
              {tab}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => table.refetch()}
          disabled={!selectedTable || table.isFetching}
          className="ml-auto grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-40 sm:h-9 sm:w-9"
          aria-label={selectedTable ? `Refresh ${selectedTable}` : "Refresh selected table"}
        >
          <RefreshCw size={14} className={cn(table.isFetching && "animate-spin")} aria-hidden="true" />
        </button>
      </div>

      {tableTab === "rows" && table.data && (
        <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-end gap-1 border-b border-slate-200 px-3 py-1.5 text-xs text-slate-500 sm:px-4">
          <label htmlFor="database-page-size" className="sr-only">Rows per page</label>
          <select
            id="database-page-size"
            value={pageSize}
            onChange={(event) => setPageSize(Number(event.target.value))}
            className="h-11 rounded-md border border-slate-200 bg-white px-2 text-xs focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 sm:h-9"
          >
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
          <span className="min-w-24 text-center tabular-nums">{firstRow}–{lastRow} of {formatCount(total)}</span>
          <PageButton label="Previous page" disabled={offset === 0 || table.isFetching} onClick={() => setOffset(Math.max(0, offset - pageSize))}>
            <ChevronLeft size={15} aria-hidden="true" />
          </PageButton>
          <PageButton label="Next page" disabled={!table.data.page.has_more || table.isFetching} onClick={() => setOffset(offset + pageSize)}>
            <ChevronRight size={15} aria-hidden="true" />
          </PageButton>
        </div>
      )}

      <div className="min-h-0 flex-1 p-3 sm:p-4" role="tabpanel">
        {!selectedTable ? (
          <div className="grid h-full min-h-64 place-items-center text-sm text-slate-500">Select a table to inspect it.</div>
        ) : table.isLoading ? (
          <div className="grid h-full min-h-64 place-items-center"><LoadingState message={`Loading ${selectedTable}…`} /></div>
        ) : table.error || !table.data ? (
          <div className="grid h-full min-h-64 place-items-center"><ErrorState title="Table diagnostics unavailable" onRetry={() => table.refetch()} /></div>
        ) : (
          <TableTabContent tab={tableTab} table={table.data} />
        )}
      </div>
    </section>
  );
}

function PageButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="grid h-11 w-11 place-items-center rounded-md hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-30 sm:h-9 sm:w-9"
      aria-label={label}
    >
      {children}
    </button>
  );
}

function TableTabContent({ tab, table }: { tab: TableTab; table: DatabaseTableData }) {
  if (tab === "rows") {
    return (
      <DatabaseDataGrid
        columns={table.columns.map((column) => column.name)}
        rows={table.rows}
        empty="This table has no rows."
        fileName={`${table.table_name}-diagnostics`}
        primaryKeys={table.columns.filter((column) => column.primary_key).map((column) => column.name)}
      />
    );
  }
  const diagnostics = tableDiagnostics(tab, table);
  return <DatabaseDataGrid columns={diagnostics.columns} rows={diagnostics.rows} empty={`No ${tab} are defined for this table.`} fileName={`${table.table_name}-${tab}`} />;
}

function tableDiagnostics(tab: Exclude<TableTab, "rows">, table: DatabaseTableData) {
  switch (tab) {
    case "columns":
      return { columns: ["name", "data_type", "nullable", "primary_key", "default"], rows: table.columns as Record<string, unknown>[] };
    case "indexes":
      return { columns: ["name", "unique", "primary", "valid", "size_bytes", "definition"], rows: table.indexes as Record<string, unknown>[] };
    case "constraints":
      return { columns: ["name", "type", "definition"], rows: table.constraints as Record<string, unknown>[] };
    case "policies":
      return { columns: ["name", "command", "roles", "using", "with_check"], rows: table.policies as Record<string, unknown>[] };
  }
}

function formatCount(value: number) {
  return new Intl.NumberFormat().format(value);
}
