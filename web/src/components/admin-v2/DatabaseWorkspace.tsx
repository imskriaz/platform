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

const TABLE_TABS = ["rows", "columns", "indexes", "constraints", "policies"] as const;
type TableTab = typeof TABLE_TABS[number];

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
        <div className="max-w-lg rounded-[var(--site-card-radius)] border border-[var(--warning-border)] bg-[var(--warning-surface)] p-5 text-sm text-[var(--warning)]" role="status">
          <p className="font-semibold">{__('Platform database access is required.')}</p>
          <p className="mt-1 text-[var(--warning)]">{__('Only Platform administrators can inspect operational database diagnostics.')}</p>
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
    <main id="admin-main" tabIndex={-1} className="admin-database-screen flex min-h-full flex-col bg-[var(--surface)] lg:h-full lg:min-h-0">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-[var(--border)] px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Database size={18} className="shrink-0 text-[var(--link)]" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-[var(--text-primary)]">{__('Database diagnostics')}</h1>
            <p className="truncate text-xs text-[var(--text-secondary)]">{data.database_name} · PostgreSQL {data.postgres_version}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => report.refetch()}
          disabled={report.isFetching}
          className="ml-auto grid h-11 w-11 place-items-center rounded-[var(--site-control-radius)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:opacity-50 sm:h-9 sm:w-9"
          aria-label={__('Refresh database diagnostics')}
        >
          <RefreshCw size={15} className={cn(report.isFetching && "animate-spin")} aria-hidden="true" />
        </button>
      </header>

      <section className="grid shrink-0 gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] p-3 sm:grid-cols-3 sm:p-4" aria-label={__('Database status')}>
        <StatusCard label="Connections" value={__('{used} of {maximum}', { used: data.connections.used, maximum: data.connections.max })} />
        <StatusCard label="Tables and indexes" value={__('{tables} tables · {indexes} indexes', { tables: data.objects.table_count, indexes: data.objects.index_count })} />
        <StatusCard label="Row-level security" value={__('{forced} of {total} tables forced', { forced: data.rls.forced_table_count, total: data.rls.tenant_table_count })} healthy={data.rls.complete} />
      </section>

      <div className="flex items-start gap-2 border-b border-[var(--border)] bg-[var(--accent-subtle)] px-3 py-2 text-xs text-[var(--link)] sm:px-4" role="note">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[var(--link)]" aria-hidden="true" />
        <p>{__('Counts and row-level security cover tables readable by the runtime role. Protected values are redacted from table results.')}</p>
      </div>

      <div className="grid shrink-0 md:min-h-0 md:flex-1 md:shrink md:grid-cols-[244px_minmax(0,1fr)]">
        <aside className="flex h-56 min-h-0 flex-col border-b border-[var(--border)] bg-[var(--admin-theme-surface-navigation)] text-[var(--admin-theme-text-inverse)] md:h-auto md:max-h-none md:border-b-0 md:border-r md:border-[var(--border)]">
          <div className="shrink-0 border-b border-[var(--border)] p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">{__('Tables')}</p>
              <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">{tables.length}/{data.objects.table_count}</span>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
              <input
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder={__('Find a table…')}
                aria-label={__('Find a table')}
                className="h-11 w-full rounded-[var(--site-control-radius)] border border-[var(--border)] bg-[var(--admin-theme-surface-topbar)] pl-8 pr-11 text-sm text-[var(--admin-theme-text-inverse)] outline-none placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--focus)] sm:h-9 sm:text-xs"
              />
              {tableSearch && (
                <button
                  type="button"
                  onClick={() => setTableSearch("")}
                  className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-[var(--text-secondary)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] sm:h-9 sm:w-9"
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
                  "flex h-11 w-full items-center justify-between rounded-[var(--site-control-radius)] px-2.5 text-left font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] md:h-9",
                  selectedTable === item.table_name ? "bg-[var(--accent-strong)] text-[var(--admin-theme-text-inverse)]" : "text-[var(--text-muted)] hover:bg-[var(--admin-theme-surface-topbar)]",
                )}
                aria-current={selectedTable === item.table_name ? "true" : undefined}
              >
                <span className="truncate">{item.table_name}</span>
                <span className="ml-2 tabular-nums opacity-60">{formatCount(item.row_count)}</span>
              </button>
            ))}
            {tables.length === 0 && <p className="px-3 py-8 text-center text-xs text-[var(--text-secondary)]">{__('No matching tables.')}</p>}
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
    <div className="rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
      <p className="text-xs font-medium text-[var(--text-secondary)]">{__(label)}</p>
      <p className={cn("mt-0.5 text-sm font-semibold text-[var(--text-primary)]", healthy === false && "text-[var(--warning)]")}>{value}</p>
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
    <section className="flex min-h-[520px] min-w-0 flex-col bg-[var(--surface)] lg:min-h-0" aria-label={__('Selected table diagnostics')}>
      <Tabs value={tableTab} onValueChange={(value) => setTableTab(value as TableTab)} className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-3 border-b border-[var(--border)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 size={15} className="shrink-0 text-[var(--link)]" aria-hidden="true" />
          <h2 className="truncate font-mono text-sm font-semibold text-[var(--text-primary)]">{selectedTable || __('Select a table')}</h2>
          {table.data && <span className="hidden text-xs text-[var(--text-secondary)] lg:inline">{__('{count} rows', { count: formatCount(total) })}</span>}
        </div>
        <TabsList aria-label={__('Table diagnostics')} className="self-stretch border-0 bg-transparent">
          {TABLE_TABS.map((tab) => (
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
          className="ml-auto grid h-11 w-11 place-items-center rounded-[var(--site-control-radius)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:opacity-40 sm:h-9 sm:w-9"
          aria-label={selectedTable ? __('Refresh {table}', { table: selectedTable }) : __('Refresh selected table')}
        >
          <RefreshCw size={14} className={cn(table.isFetching && "animate-spin")} aria-hidden="true" />
        </button>
      </div>

      {tableTab === "rows" && table.data && (
        <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-end gap-1 border-b border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] sm:px-4">
          <label htmlFor="database-page-size" className="sr-only">{__('Rows per page')}</label>
          <select
            id="database-page-size"
            value={pageSize}
            onChange={(event) => setPageSize(Number(event.target.value))}
            className="h-11 rounded-[var(--site-control-radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--focus)] sm:h-9"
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

      {TABLE_TABS.map((tab) => <TabsContent key={tab} value={tab} className="min-h-0 flex-1 p-3 sm:p-4">
        {tableTab === tab && <>
        {!selectedTable ? (
          <div className="grid h-full min-h-64 place-items-center text-sm text-[var(--text-secondary)]">{__('Select a table to inspect it.')}</div>
        ) : table.isLoading ? (
          <div className="grid h-full min-h-64 place-items-center"><LoadingState message={__('Loading {table}…', { table: selectedTable })} /></div>
        ) : table.error || !table.data ? (
          <div className="grid h-full min-h-64 place-items-center"><ErrorState title={__('Table diagnostics unavailable')} onRetry={() => table.refetch()} /></div>
        ) : (
          <TableTabContent tab={tableTab} table={table.data} />
        )}
        </>}
      </TabsContent>)}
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
