"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Database, RefreshCw, Search, ShieldCheck, Table2, X } from "lucide-react";
import {
  type DatabaseTableData,
  useAdminEnvironment,
  usePlatformDatabaseReport,
  usePlatformDatabaseTable,
} from "@platform/api-client";
import { ErrorState, LoadingState, Tabs, TabsContent, TabsList, TabsTrigger, cn } from "@platform/ui";
import { DatabaseDataGrid } from "./DatabaseDataGrid";
import { AdminListPagination } from "./AdminList";
import { useAdminTranslations } from "./adminLocalization";

type TableTab = "rows" | "columns" | "indexes" | "constraints" | "policies";

const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZES = [25, 50, 100, 250, 500];

export function DatabaseWorkspace() {
  const __ = useAdminTranslations();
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
    return <WorkspaceState><LoadingState message={__('Loading database diagnostics…')} /></WorkspaceState>;
  }
  if (!canInspect) {
    return (
      <WorkspaceState>
        <div className="max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="status">
          <p className="font-semibold">{__('Platform database access is required.')}</p>
          <p className="mt-1 text-amber-800">{__('Only Platform administrators can inspect operational database diagnostics.')}</p>
        </div>
      </WorkspaceState>
    );
  }
  if (report.error || !report.data) {
    return <WorkspaceState><ErrorState title={__('Database diagnostics unavailable')} onRetry={() => report.refetch()} /></WorkspaceState>;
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
            <h1 className="text-sm font-bold text-slate-950">{__('Database diagnostics')}</h1>
            <p className="truncate text-xs text-slate-500">{data.database_name} · PostgreSQL {data.postgres_version}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => report.refetch()}
          disabled={report.isFetching}
          className="ml-auto grid h-11 w-11 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 sm:h-9 sm:w-9"
          aria-label={__('Refresh database diagnostics')}
        >
          <RefreshCw size={15} className={cn(report.isFetching && "animate-spin")} aria-hidden="true" />
        </button>
      </header>

      <section className="grid shrink-0 gap-2 border-b border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 sm:p-4" aria-label={__('Database status')}>
        <StatusCard label="Connections" value={__('{used} of {maximum}', { used: data.connections.used, maximum: data.connections.max })} />
        <StatusCard label="Tables and indexes" value={__('{tables} tables · {indexes} indexes', { tables: data.objects.table_count, indexes: data.objects.index_count })} />
        <StatusCard label="Row-level security" value={__('{forced} of {total} tables forced', { forced: data.rls.forced_table_count, total: data.rls.tenant_table_count })} healthy={data.rls.complete} />
      </section>

      <div className="flex items-start gap-2 border-b border-slate-200 bg-teal-50 px-3 py-2 text-xs text-teal-950 sm:px-4" role="note">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-teal-700" aria-hidden="true" />
        <p>{__('Authentication hashes, delivery credentials, encrypted payloads, and managed provider state are protected in table results.')}</p>
      </div>

      <div className="grid shrink-0 md:min-h-0 md:flex-1 md:shrink md:grid-cols-[244px_minmax(0,1fr)]">
        <aside className="flex h-56 min-h-0 flex-col border-b border-slate-200 bg-slate-950 text-slate-100 md:h-auto md:max-h-none md:border-b-0 md:border-r md:border-slate-800">
          <div className="shrink-0 border-b border-slate-800 p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{__('Tables')}</p>
              <span className="text-[11px] tabular-nums text-slate-500">{tables.length}/{data.objects.table_count}</span>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder={__('Find a table…')}
                aria-label={__('Find a table')}
                className="h-11 w-full rounded-md border border-slate-700 bg-slate-900 pl-8 pr-11 text-sm text-white outline-none placeholder:text-slate-500 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 sm:h-9 sm:text-xs"
              />
              {tableSearch && (
                <button
                  type="button"
                  onClick={() => setTableSearch("")}
                  className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 sm:h-9 sm:w-9"
                  aria-label={__('Clear table search')}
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
            {tables.length === 0 && <p className="px-3 py-8 text-center text-xs text-slate-500">{__('No matching tables.')}</p>}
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
  const __ = useAdminTranslations();
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-xs font-medium text-slate-500">{__(label)}</p>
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
  const __ = useAdminTranslations();
  const total = table.data?.page.total ?? 0;

  return (
    <section className="flex min-h-[520px] min-w-0 flex-col bg-white lg:min-h-0" aria-label={__('Selected table diagnostics')}>
      <Tabs value={tableTab} onValueChange={(value) => setTableTab(value as TableTab)} className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 size={15} className="shrink-0 text-teal-700" aria-hidden="true" />
          <h2 className="truncate font-mono text-sm font-semibold text-slate-900">{selectedTable || __('Select a table')}</h2>
          {table.data && <span className="hidden text-xs text-slate-400 lg:inline">{__('{count} rows', { count: formatCount(total) })}</span>}
        </div>
        <TabsList aria-label={__('Table diagnostics')} className="self-stretch border-0 bg-transparent">
          {(["rows", "columns", "indexes", "constraints", "policies"] as const).map((tab) => (
            <TabsTrigger
              key={tab}
              value={tab}
              className="capitalize"
            >
              {__(tab)}
            </TabsTrigger>
          ))}
        </TabsList>
        <button
          type="button"
          onClick={() => table.refetch()}
          disabled={!selectedTable || table.isFetching}
          className="ml-auto grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-40 sm:h-9 sm:w-9"
          aria-label={selectedTable ? __('Refresh {table}', { table: selectedTable }) : __('Refresh selected table')}
        >
          <RefreshCw size={14} className={cn(table.isFetching && "animate-spin")} aria-hidden="true" />
        </button>
      </div>

      {tableTab === "rows" && table.data && (
        <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-end gap-1 border-b border-slate-200 px-3 py-1.5 text-xs text-slate-500 sm:px-4">
          <label htmlFor="database-page-size" className="sr-only">{__('Rows per page')}</label>
          <select
            id="database-page-size"
            value={pageSize}
            onChange={(event) => setPageSize(Number(event.target.value))}
            className="h-11 rounded-md border border-slate-200 bg-white px-2 text-xs focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 sm:h-9"
          >
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{__('{count} per page', { count: size })}</option>)}
          </select>
          <AdminListPagination
            embedded
            label={selectedTable ? __('{table} rows', { table: selectedTable }) : __('Rows')}
            limit={pageSize}
            offset={offset}
            total={total}
            onOffsetChange={setOffset}
          />
        </div>
      )}

      <TabsContent value={tableTab} className="min-h-0 flex-1 p-3 sm:p-4">
        {!selectedTable ? (
          <div className="grid h-full min-h-64 place-items-center text-sm text-slate-500">{__('Select a table to inspect it.')}</div>
        ) : table.isLoading ? (
          <div className="grid h-full min-h-64 place-items-center"><LoadingState message={__('Loading {table}…', { table: selectedTable })} /></div>
        ) : table.error || !table.data ? (
          <div className="grid h-full min-h-64 place-items-center"><ErrorState title={__('Table diagnostics unavailable')} onRetry={() => table.refetch()} /></div>
        ) : (
          <TableTabContent tab={tableTab} table={table.data} />
        )}
      </TabsContent>
      </Tabs>
    </section>
  );
}

function TableTabContent({ tab, table }: { tab: TableTab; table: DatabaseTableData }) {
  const __ = useAdminTranslations();
  if (tab === "rows") {
    return (
      <DatabaseDataGrid
        columns={table.columns.map((column) => column.name)}
        rows={table.rows}
        empty={__('This table has no rows.')}
        fileName={`${table.table_name}-diagnostics`}
        primaryKeys={table.columns.filter((column) => column.primary_key).map((column) => column.name)}
      />
    );
  }
  const diagnostics = tableDiagnostics(tab, table);
  return <DatabaseDataGrid columns={diagnostics.columns} rows={diagnostics.rows} empty={__('No {type} are defined for this table.', { type: __(tab) })} fileName={`${table.table_name}-${tab}`} />;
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
  return new Intl.NumberFormat('en').format(value);
}
