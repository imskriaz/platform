"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Code2,
  Database,
  FileUp,
  Gauge,
  KeyRound,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Wrench,
  X,
} from "lucide-react";
import {
  type DatabaseQueryResult,
  type DatabaseTableData,
  type PlatformDatabaseReport,
  useAdminEnvironment,
  useExecutePlatformDatabaseQuery,
  usePlatformDatabaseReport,
  usePlatformDatabaseTable,
} from "@alumnicommons/api-client";
import { Button, ErrorState, LoadingState, cn } from "@alumnicommons/ui";
import { DatabaseDataGrid } from "./DatabaseDataGrid";
import {
  BulkUpdateDialog,
  DatabaseRowEditor,
  DeleteRowsDialog,
  ImportCSVDialog,
} from "./DatabaseDialogs";

type WorkspaceTab = "database" | "table" | "sql";
type TableTab = "rows" | "columns" | "indexes" | "constraints" | "policies";
type TableDialog =
  | { type: "create" }
  | { type: "update"; row: Record<string, unknown> }
  | { type: "duplicate"; row: Record<string, unknown> }
  | { type: "bulk-update"; rows: Record<string, unknown>[] }
  | { type: "delete"; rows: Record<string, unknown>[] }
  | { type: "import" };

const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZES = [25, 50, 100, 250, 500];

export function DatabaseWorkspace() {
  const report = usePlatformDatabaseReport();
  const access = useAdminEnvironment();
  const canManage = access.data?.platform_admin ?? false;
  const [tableSearch, setTableSearch] = useState("");
  const [selectedTable, setSelectedTable] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("table");
  const [tableTab, setTableTab] = useState<TableTab>("rows");
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sql, setSQL] = useState(
    "SELECT *\nFROM networks\nORDER BY id\nLIMIT 100;",
  );
  const table = usePlatformDatabaseTable(
    selectedTable,
    { limit: pageSize, offset },
    { enabled: canManage && selectedTable !== "" },
  );
  const execute = useExecutePlatformDatabaseQuery();

  useEffect(() => {
    if (!selectedTable && report.data?.rls.items[0]?.table_name)
      setSelectedTable(report.data.rls.items[0].table_name);
  }, [report.data, selectedTable]);

  const tables = useMemo(() => {
    const items = report.data?.rls.items ?? [];
    const normalized = tableSearch.trim().toLowerCase();
    return normalized
      ? items.filter((item) =>
          item.table_name.toLowerCase().includes(normalized),
        )
      : items;
  }, [report.data, tableSearch]);

  if (report.isLoading || access.isLoading)
    return (
      <main id="admin-main" tabIndex={-1} className="grid h-full place-items-center p-6">
        <LoadingState message="Loading database…" />
      </main>
    );
  if (report.error || access.error || !report.data)
    return (
      <main id="admin-main" tabIndex={-1} className="grid h-full place-items-center p-6">
        <ErrorState
          title="Database unavailable"
          onRetry={() => {
            report.refetch();
            access.refetch();
          }}
        />
      </main>
    );

  const data = report.data;
  const selectTable = (name: string) => {
    setSelectedTable(name);
    setOffset(0);
    setTableTab("rows");
    setWorkspaceTab("table");
    execute.reset();
  };
  const openTableInSQL = () => {
    setSQL(`SELECT *\nFROM ${selectedTable}\nORDER BY 1\nLIMIT 100;`);
    setWorkspaceTab("sql");
    execute.reset();
  };

  return (
    <main id="admin-main" tabIndex={-1} className="flex min-h-full flex-col bg-white lg:h-full lg:min-h-0">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Database size={17} className="shrink-0 text-teal-700" />
          <h1 className="text-sm font-bold text-slate-950">Database</h1>
          <span className="hidden text-xs text-slate-400 sm:inline">
            {data.database_name}
          </span>
        </div>
        <nav
          className="order-3 flex w-full items-center gap-1 sm:order-none sm:w-auto"
          aria-label="Database workspace"
        >
          <WorkspaceTabButton
            active={workspaceTab === "database"}
            onClick={() => setWorkspaceTab("database")}
            icon={Gauge}
          >
            Manage
          </WorkspaceTabButton>
          <WorkspaceTabButton
            active={workspaceTab === "table"}
            onClick={() => setWorkspaceTab("table")}
            icon={Table2}
          >
            Table editor
          </WorkspaceTabButton>
          <WorkspaceTabButton
            active={workspaceTab === "sql"}
            onClick={() => setWorkspaceTab("sql")}
            icon={Code2}
          >
            SQL editor
          </WorkspaceTabButton>
        </nav>
        <div className="ml-auto flex items-center gap-3 text-[11px] text-slate-500">
          <span className="hidden items-center gap-1.5 md:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            PostgreSQL {data.postgres_version}
          </span>
          <span className="hidden xl:inline">
            {data.connections.used}/{data.connections.max} connections
          </span>
          <button
            type="button"
            onClick={() => report.refetch()}
            disabled={report.isFetching}
            className="grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 sm:h-9 sm:w-9"
            aria-label="Refresh database status"
          >
            <RefreshCw
              size={14}
              className={cn(report.isFetching && "animate-spin")}
            />
          </button>
        </div>
      </header>

      {!canManage ? (
        <div
          className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          role="status"
        >
          <strong>Database management access is required.</strong> You can view
          status, but table contents and SQL execution are permission bounded.
        </div>
      ) : workspaceTab === "database" ? (
        <DatabaseManagement
          report={data}
          onRefresh={() => report.refetch()}
          onOpenSQL={() => setWorkspaceTab("sql")}
        />
      ) : (
        <div className="grid min-h-0 flex-1 md:grid-cols-[244px_minmax(0,1fr)]">
          <aside className="flex max-h-56 min-h-0 flex-col border-b border-slate-200 bg-slate-950 text-slate-100 md:max-h-none md:border-b-0 md:border-r md:border-slate-800">
            <div className="shrink-0 border-b border-slate-800 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Tables
                </p>
                <span className="text-[10px] tabular-nums text-slate-500">
                  {tables.length}/{data.objects.table_count}
                </span>
              </div>
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <input
                  value={tableSearch}
                  onChange={(event) => setTableSearch(event.target.value)}
                  placeholder="Find a table…"
                  aria-label="Find a table"
                  className="h-11 w-full rounded-md border border-slate-700 bg-slate-900 pl-8 pr-11 text-xs text-white outline-none placeholder:text-slate-500 focus:border-teal-500 sm:h-9"
                />
                {tableSearch && (
                  <button
                    type="button"
                    onClick={() => setTableSearch("")}
                    className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-slate-500 hover:text-white sm:h-9 sm:w-9"
                    aria-label="Clear table search"
                  >
                    <X size={12} />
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
                    "flex h-11 w-full items-center justify-between rounded-md px-2.5 text-left font-mono text-[11px] md:h-8",
                    selectedTable === item.table_name &&
                      workspaceTab === "table"
                      ? "bg-teal-700 text-white"
                      : "text-slate-300 hover:bg-slate-900",
                  )}
                >
                  <span className="truncate">{item.table_name}</span>
                  <span className="ml-2 tabular-nums opacity-55">
                    {formatRowCount(item.row_count)}
                  </span>
                </button>
              ))}
              {tables.length === 0 && (
                <p className="px-3 py-8 text-center text-xs text-slate-500">
                  No matching tables.
                </p>
              )}
            </div>
          </aside>

          <main className="min-h-0 min-w-0 bg-white">
            {workspaceTab === "table" ? (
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
                onOpenSQL={openTableInSQL}
              />
            ) : (
              <SQLWorkspace
                sql={sql}
                setSQL={setSQL}
                pending={execute.isPending}
                error={execute.error ? 'The query could not be completed. Check the statement and try again.' : undefined}
                onRun={(statement) => execute.mutate({ sql: statement })}
                result={execute.data}
              />
            )}
          </main>
        </div>
      )}
    </main>
  );
}

function TableWorkspace({
  selectedTable,
  tableTab,
  setTableTab,
  table,
  offset,
  setOffset,
  pageSize,
  setPageSize,
  onOpenSQL,
}: {
  selectedTable: string;
  tableTab: TableTab;
  setTableTab: (tab: TableTab) => void;
  table: ReturnType<typeof usePlatformDatabaseTable>;
  offset: number;
  setOffset: (offset: number) => void;
  pageSize: number;
  setPageSize: (pageSize: number) => void;
  onOpenSQL: () => void;
}) {
  const mutateRow = useExecutePlatformDatabaseQuery();
  const [dialog, setDialog] = useState<TableDialog>();
  const total = table.data?.page.total ?? 0;
  const lastRow = table.data ? offset + table.data.rows.length : offset;
  const firstRow = table.data && table.data.rows.length > 0 ? offset + 1 : 0;
  const hasNextPage = table.data?.page.has_more ?? false;
  const primaryKeys =
    table.data?.columns
      .filter((column) => column.primary_key)
      .map((column) => column.name) ?? [];
  const canMutateRows = primaryKeys.length > 0;
  const runMutation = (statement: string) =>
    mutateRow.mutate(
      { sql: statement },
      {
        onSuccess: () => {
          setDialog(undefined);
          table.refetch();
        },
      },
    );

  return (
    <div className="flex h-full min-h-[560px] min-w-0 flex-col lg:min-h-0">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 size={15} className="shrink-0 text-teal-700" />
          <h2 className="truncate font-mono text-sm font-semibold text-slate-900">
            {selectedTable}
          </h2>
          {table.data && (
            <span className="hidden text-[11px] text-slate-400 lg:inline">
              {formatRowCount(total)} rows
            </span>
          )}
        </div>
        <div className="flex self-stretch overflow-x-auto">
          <InlineTab
            active={tableTab === "rows"}
            onClick={() => setTableTab("rows")}
          >
            Rows
          </InlineTab>
          <InlineTab
            active={tableTab === "columns"}
            onClick={() => setTableTab("columns")}
          >
            Columns
          </InlineTab>
          <InlineTab
            active={tableTab === "indexes"}
            onClick={() => setTableTab("indexes")}
          >
            Indexes
          </InlineTab>
          <InlineTab
            active={tableTab === "constraints"}
            onClick={() => setTableTab("constraints")}
          >
            Constraints
          </InlineTab>
          <InlineTab
            active={tableTab === "policies"}
            onClick={() => setTableTab("policies")}
          >
            Policies
          </InlineTab>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {tableTab === "rows" && (
            <>
              <button
                type="button"
                onClick={() => {
                  mutateRow.reset();
                  setDialog({ type: "create" });
                }}
                className="flex h-11 items-center gap-1.5 rounded-md bg-teal-600 px-2.5 text-[11px] font-semibold text-white hover:bg-teal-700 sm:h-9"
              >
                <Plus size={13} />
                Add row
              </button>
              <button
                type="button"
                onClick={() => {
                  mutateRow.reset();
                  setDialog({ type: "import" });
                }}
                className="hidden h-9 items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 sm:flex"
              >
                <FileUp size={13} />
                Import
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onOpenSQL}
            className="hidden h-9 items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 lg:flex"
          >
            <Code2 size={13} />
            Query
          </button>
          <button
            type="button"
            onClick={() => table.refetch()}
            disabled={table.isFetching}
            className="grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-50 sm:h-9 sm:w-9"
            aria-label={`Refresh ${selectedTable}`}
          >
            <RefreshCw
              size={13}
              className={cn(table.isFetching && "animate-spin")}
            />
          </button>
          {tableTab === "rows" && (
            <div className="ml-1 flex items-center gap-1 border-l border-slate-200 pl-2 text-[10px] text-slate-500">
              <select
                value={pageSize}
                onChange={(event) => setPageSize(Number(event.target.value))}
                aria-label="Rows per page"
                className="h-11 rounded border border-slate-200 bg-white px-1 text-[10px] sm:h-9"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}/page
                  </option>
                ))}
              </select>
              <span className="hidden tabular-nums xl:inline">
                {firstRow}–{lastRow}
                {` of ${formatRowCount(total)}`}
              </span>
              <button
                type="button"
                onClick={() => setOffset(Math.max(0, offset - pageSize))}
                disabled={offset === 0 || table.isFetching}
                className="grid h-11 w-11 place-items-center rounded hover:bg-slate-100 disabled:opacity-30 sm:h-9 sm:w-9"
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => setOffset(offset + pageSize)}
                disabled={!hasNextPage || table.isFetching}
                className="grid h-11 w-11 place-items-center rounded hover:bg-slate-100 disabled:opacity-30 sm:h-9 sm:w-9"
                aria-label="Next page"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 p-2 sm:p-3">
        {table.isLoading && (
          <LoadingState message={`Loading ${selectedTable}…`} />
        )}
        {table.error && (
          <ErrorState
            title="Table unavailable"
            onRetry={() => table.refetch()}
          />
        )}
        {tableTab === "rows" && table.data && (
          <DatabaseDataGrid
            key={`${selectedTable}:${offset}:${pageSize}:${mutateRow.data?.execution_id ?? "initial"}`}
            columns={table.data.columns.map((column) => column.name)}
            rows={table.data.rows}
            empty="This table has no rows in the active Platform context."
            fileName={selectedTable}
            primaryKeys={primaryKeys}
            onEditRow={
              canMutateRows
                ? (row) => {
                    mutateRow.reset();
                    setDialog({ type: "update", row });
                  }
                : undefined
            }
            onDuplicateRow={(row) => {
              mutateRow.reset();
              setDialog({ type: "duplicate", row });
            }}
            onDeleteRows={
              canMutateRows
                ? (rows) => {
                    mutateRow.reset();
                    setDialog({ type: "delete", rows });
                  }
                : undefined
            }
            onBulkUpdate={
              canMutateRows
                ? (rows) => {
                    mutateRow.reset();
                    setDialog({ type: "bulk-update", rows });
                  }
                : undefined
            }
          />
        )}
        {tableTab === "columns" && table.data && (
          <ColumnsGrid columns={table.data.columns} />
        )}
        {tableTab === "indexes" && table.data && (
          <IndexesGrid indexes={table.data.indexes} />
        )}
        {tableTab === "constraints" && table.data && (
          <ConstraintsGrid constraints={table.data.constraints} />
        )}
        {tableTab === "policies" && table.data && (
          <PoliciesGrid policies={table.data.policies} />
        )}
      </div>

      {dialog && table.data && (
        <>
          {(dialog.type === "create" ||
            dialog.type === "update" ||
            dialog.type === "duplicate") && (
            <DatabaseRowEditor
              mode={dialog.type}
              tableName={selectedTable}
              columns={table.data.columns}
              row={"row" in dialog ? dialog.row : undefined}
              pending={mutateRow.isPending}
              error={mutateRow.error ? 'The change could not be saved. Check the values and try again.' : undefined}
              onClose={() => {
                if (!mutateRow.isPending) setDialog(undefined);
              }}
              onSave={runMutation}
            />
          )}
          {dialog.type === "bulk-update" && (
            <BulkUpdateDialog
              tableName={selectedTable}
              columns={table.data.columns}
              rows={dialog.rows}
              pending={mutateRow.isPending}
              error={mutateRow.error ? 'The change could not be saved. Check the values and try again.' : undefined}
              onClose={() => {
                if (!mutateRow.isPending) setDialog(undefined);
              }}
              onSave={runMutation}
            />
          )}
          {dialog.type === "delete" && (
            <DeleteRowsDialog
              tableName={selectedTable}
              columns={table.data.columns}
              rows={dialog.rows}
              pending={mutateRow.isPending}
              error={mutateRow.error ? 'The change could not be saved. Check the values and try again.' : undefined}
              onClose={() => {
                if (!mutateRow.isPending) setDialog(undefined);
              }}
              onConfirm={runMutation}
            />
          )}
          {dialog.type === "import" && (
            <ImportCSVDialog
              tableName={selectedTable}
              columns={table.data.columns}
              pending={mutateRow.isPending}
              error={mutateRow.error ? 'The change could not be saved. Check the values and try again.' : undefined}
              onClose={() => {
                if (!mutateRow.isPending) setDialog(undefined);
              }}
              onImport={runMutation}
            />
          )}
        </>
      )}
    </div>
  );
}

function DatabaseManagement({
  report,
  onRefresh,
  onOpenSQL,
}: {
  report: PlatformDatabaseReport;
  onRefresh: () => void;
  onOpenSQL: () => void;
}) {
  const maintenance = useExecutePlatformDatabaseQuery();
  const [tableSearch, setTableSearch] = useState("");
  const objects = report.rls.items.filter((item) =>
    item.table_name.includes(tableSearch.trim().toLowerCase()),
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50">
      <div className="mx-auto max-w-[1500px] p-3 sm:p-5">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-950">
              Database management
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Operational status, migrations, security coverage, and safe
              maintenance.
            </p>
          </div>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={onOpenSQL}>
              <Code2 size={13} className="mr-1.5" />
              Open SQL
            </Button>
            <Button variant="outline" size="sm" onClick={onRefresh}>
              <RefreshCw size={13} className="mr-1.5" />
              Refresh
            </Button>
          </div>
        </div>

        <div className="mt-4 grid overflow-hidden rounded-lg border border-slate-200 bg-white sm:grid-cols-2 lg:grid-cols-6">
          <StatusCell
            label="Database"
            value={report.database_name}
            detail={`PostgreSQL ${report.postgres_version}`}
          />
          <StatusCell
            label="Connections"
            value={`${report.connections.used} / ${report.connections.max}`}
            detail="Used / configured"
          />
          <StatusCell
            label="Tables"
            value={String(report.objects.table_count)}
            detail={`${report.rls.forced_table_count} forced RLS`}
          />
          <StatusCell
            label="Indexes"
            value={String(report.objects.index_count)}
            detail="Public schema"
          />
          <StatusCell
            label="Migration"
            value={`v${report.migrations.current_version}`}
            detail={`${report.migrations.applied_count} applied`}
          />
          <StatusCell
            label="Network isolation"
            value={report.rls.complete ? "Complete" : "Action needed"}
            detail={`${report.rls.forced_table_count}/${report.rls.tenant_table_count} scoped tables protected`}
            tone={report.rls.complete ? "good" : "warning"}
          />
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.6fr)]">
          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex h-11 items-center border-b border-slate-200 px-3">
              <ListChecks size={14} className="mr-2 text-teal-700" />
              <h3 className="text-xs font-bold text-slate-800">
                Object inventory
              </h3>
              <div className="relative ml-auto w-52">
                <Search
                  size={12}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={tableSearch}
                  onChange={(event) => setTableSearch(event.target.value)}
                  placeholder="Find table…"
                  className="h-11 w-full rounded border border-slate-200 pl-7 pr-2 text-[10px] outline-none focus:border-teal-500 sm:h-9"
                  aria-label="Find database object"
                />
              </div>
            </div>
            <div className="max-h-[430px] overflow-auto">
              <table className="w-full min-w-[680px] text-left text-[10px]">
                <thead className="sticky top-0 bg-slate-50 text-[9px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Table</th>
                    <th className="px-3 py-2">Rows</th>
                    <th className="px-3 py-2">Size</th>
                    <th className="px-3 py-2">RLS</th>
                    <th className="px-3 py-2">Policies</th>
                  </tr>
                </thead>
                <tbody>
                  {objects.map((item) => (
                    <tr
                      key={item.table_name}
                      className="border-t border-slate-100"
                    >
                      <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                        {item.table_name}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-500">
                        {formatRowCount(item.row_count)}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-500">
                        {formatBytes(item.estimated_bytes)}
                      </td>
                      <td className="px-3 py-2">
                        {item.rls_forced ? (
                          <span className="font-semibold text-emerald-700">
                            Forced
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-700">
                            Review
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-500">
                        {item.policy_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="space-y-4">
            <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="flex h-11 items-center border-b border-slate-200 px-3">
                <Activity size={14} className="mr-2 text-teal-700" />
                <h3 className="text-xs font-bold text-slate-800">
                  Migration history
                </h3>
              </div>
              <div className="max-h-52 overflow-auto">
                {report.migrations.items.map((item) => (
                  <div
                    key={item.version}
                    className="flex items-center border-b border-slate-100 px-3 py-2 text-[10px]"
                  >
                    <span className="font-mono font-semibold text-slate-700">
                      v{item.version}
                    </span>
                    <span className="ml-auto text-slate-400">
                      {new Date(item.applied_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </section>
            <section className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-start gap-3">
                <Wrench size={16} className="mt-0.5 text-teal-700" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-bold text-slate-800">
                    Refresh query planner statistics
                  </h3>
                  <p className="mt-1 text-[10px] leading-5 text-slate-500">
                    Runs PostgreSQL ANALYZE inside the audited Platform
                    transaction. This may add temporary database load.
                  </p>
                  <Button
                    size="sm"
                    className="mt-3"
                    onClick={() => maintenance.mutate({ sql: "ANALYZE;" })}
                    disabled={maintenance.isPending}
                  >
                    {maintenance.isPending ? "Analyzing…" : "Run ANALYZE"}
                  </Button>
                  {maintenance.data && (
                    <p className="mt-2 text-[10px] font-semibold text-emerald-700">
                      Completed in {maintenance.data.duration_ms} ms.
                    </p>
                  )}
                  {maintenance.error && (
                    <p className="mt-2 text-[10px] text-red-700">
                      We could not complete maintenance. Please try again.
                    </p>
                  )}
                </div>
              </div>
            </section>
            <section className="rounded-lg border border-blue-200 bg-blue-50 p-4">
              <div className="flex gap-3">
                <ShieldCheck size={16} className="mt-0.5 text-blue-700" />
                <div>
                  <h3 className="text-xs font-bold text-blue-950">
                    Schema is migration managed
                  </h3>
                  <p className="mt-1 text-[10px] leading-5 text-blue-800">
                    Create, alter, rename, and drop table operations remain in
                    executable migrations so production schema and generated
                    contracts cannot drift.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function SQLWorkspace({
  sql,
  setSQL,
  pending,
  error,
  onRun,
  result,
}: {
  sql: string;
  setSQL: (value: string) => void;
  pending: boolean;
  error?: string;
  onRun: (statement: string) => void;
  result?: DatabaseQueryResult;
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const lines = sql.split("\n");
  const run = () => {
    const element = editor.current;
    const selection =
      element && element.selectionStart !== element.selectionEnd
        ? sql.slice(element.selectionStart, element.selectionEnd)
        : sql;
    const statement = selection.trim();
    if (statement && !pending) onRun(statement);
  };
  const onEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      run();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const element = event.currentTarget;
      const start = element.selectionStart;
      const end = element.selectionEnd;
      setSQL(`${sql.slice(0, start)}  ${sql.slice(end)}`);
      requestAnimationFrame(() => {
        element.selectionStart = element.selectionEnd = start + 2;
      });
    }
  };
  return (
    <div className="grid h-full min-h-[680px] grid-rows-[minmax(280px,0.9fr)_minmax(300px,1.1fr)] lg:min-h-0">
      <section className="flex min-h-0 flex-col border-b border-slate-200 bg-slate-950">
        <div className="flex h-11 shrink-0 items-center border-b border-slate-800 px-3">
          <Code2 size={14} className="mr-2 text-teal-400" />
          <span className="text-xs font-semibold text-slate-200">Query</span>
          <span className="ml-3 hidden text-[10px] text-slate-500 sm:inline">
            Select SQL to run only the selection
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSQL("")}
              disabled={!sql || pending}
              className="h-11 rounded-md px-2.5 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40 sm:h-9"
            >
              Clear
            </button>
            <Button
              size="sm"
              aria-label="Run SQL statement"
              onClick={run}
              disabled={pending || !sql.trim()}
            >
              <Play size={13} className="mr-1.5" />
              {pending ? "Running…" : "Run"}
              <span className="ml-2 hidden border-l border-teal-500/50 pl-2 text-[9px] opacity-75 sm:inline">
                Ctrl ↵
              </span>
            </Button>
          </div>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[42px_minmax(0,1fr)] overflow-hidden">
          <div
            aria-hidden="true"
            className="overflow-hidden border-r border-slate-800 bg-slate-900/70 py-3 text-right font-mono text-xs leading-6 text-slate-600"
          >
            {lines.map((_, index) => (
              <div key={index} className="pr-3 tabular-nums">
                {index + 1}
              </div>
            ))}
          </div>
          <textarea
            ref={editor}
            aria-label="SQL query editor"
            value={sql}
            onChange={(event) => setSQL(event.target.value)}
            onKeyDown={onEditorKeyDown}
            spellCheck={false}
            wrap="off"
            className="h-full min-h-0 w-full resize-none overflow-auto border-0 bg-slate-950 p-3 font-mono text-[13px] leading-6 text-slate-100 caret-teal-400 outline-none selection:bg-teal-500/30"
          />
        </div>
        <div className="flex h-7 shrink-0 items-center gap-2 border-t border-slate-800 px-3 text-[10px] text-slate-500">
          <span>Platform scope</span>
          <span>•</span>
          <span>10s timeout</span>
          <span>•</span>
          <span>500 row limit</span>
          <span>•</span>
          <span>Audited</span>
          <span className="ml-auto hidden text-amber-300/80 sm:inline">
            Statements execute immediately
          </span>
        </div>
      </section>
      <section className="flex min-h-0 flex-col bg-white">
        <div className="flex h-10 shrink-0 items-center gap-3 border-b border-slate-200 px-3">
          <span className="text-xs font-semibold text-slate-700">Results</span>
          {result && (
            <>
              <span className="text-[10px] font-semibold text-emerald-700">
                {result.command || "Completed"}
              </span>
              <span className="text-[10px] tabular-nums text-slate-400">
                {result.row_count} rows · {result.duration_ms} ms
              </span>
              {result.truncated && (
                <span className="text-[10px] font-semibold text-amber-700">
                  Truncated
                </span>
              )}
              <span className="ml-auto hidden font-mono text-[9px] text-slate-400 sm:inline">
                ID {result.execution_id}
              </span>
            </>
          )}
        </div>
        <div className="min-h-0 flex-1 p-2">
          {pending && <LoadingState message="Running query…" />}
          {error && !pending && (
            <div
              className="rounded-md border border-red-200 bg-red-50 p-3 font-mono text-xs leading-5 text-red-700"
              role="alert"
            >
              <strong className="font-sans">Query failed.</strong>
              <br />
              {error}
            </div>
          )}
          {!pending && !error && result && (
            <DatabaseDataGrid
              key={result.execution_id}
              columns={result.columns}
              rows={result.rows}
              empty="The statement completed without returning rows."
              fileName={`query-${result.execution_id}`}
            />
          )}
          {!pending && !error && !result && (
            <div className="grid h-full min-h-40 place-items-center text-center">
              <div>
                <Code2 size={22} className="mx-auto text-slate-300" />
                <p className="mt-2 text-xs text-slate-500">
                  Run a query to see results.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ColumnsGrid({ columns }: { columns: DatabaseTableData["columns"] }) {
  return (
    <MetadataTable
      headers={["Column", "Type", "Nullable", "Default"]}
      rows={columns.map((column) => [
        <span key="name" className="font-mono font-semibold text-slate-800">
          {column.primary_key && (
            <KeyRound size={11} className="mr-1.5 inline text-amber-600" />
          )}
          {column.name}
        </span>,
        <span key="type" className="font-mono text-teal-700">
          {column.data_type}
        </span>,
        column.nullable ? "Yes" : "No",
        <span key="default" className="font-mono text-slate-500">
          {column.default ?? "—"}
        </span>,
      ])}
      empty="No columns were returned."
    />
  );
}
function IndexesGrid({ indexes }: { indexes: DatabaseTableData["indexes"] }) {
  return (
    <MetadataTable
      headers={["Index", "Type", "Status", "Size", "Definition"]}
      rows={indexes.map((index) => [
        <span key="name" className="font-mono font-semibold text-slate-800">
          {index.name}
        </span>,
        index.primary ? "Primary" : index.unique ? "Unique" : "Index",
        index.valid ? (
          <span key="status" className="font-semibold text-emerald-700">
            Valid
          </span>
        ) : (
          <span key="status" className="font-semibold text-red-700">
            Invalid
          </span>
        ),
        formatBytes(index.size_bytes),
        <span key="definition" className="font-mono text-slate-500">
          {index.definition}
        </span>,
      ])}
      empty="This table has no indexes."
    />
  );
}
function ConstraintsGrid({
  constraints,
}: {
  constraints: DatabaseTableData["constraints"];
}) {
  return (
    <MetadataTable
      headers={["Constraint", "Type", "Definition"]}
      rows={constraints.map((constraint) => [
        <span key="name" className="font-mono font-semibold text-slate-800">
          {constraint.name}
        </span>,
        constraint.type,
        <span key="definition" className="font-mono text-slate-500">
          {constraint.definition}
        </span>,
      ])}
      empty="This table has no constraints."
    />
  );
}
function PoliciesGrid({
  policies,
}: {
  policies: DatabaseTableData["policies"];
}) {
  return (
    <MetadataTable
      headers={["Policy", "Command", "Roles", "Using", "With check"]}
      rows={policies.map((policy) => [
        <span key="name" className="font-mono font-semibold text-slate-800">
          {policy.name}
        </span>,
        policy.command,
        policy.roles.join(", "),
        <span key="using" className="font-mono text-slate-500">
          {policy.using ?? "—"}
        </span>,
        <span key="check" className="font-mono text-slate-500">
          {policy.with_check ?? "—"}
        </span>,
      ])}
      empty="This table has no row-level security policies."
    />
  );
}

function MetadataTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  empty: string;
}) {
  if (rows.length === 0)
    return (
      <div className="grid h-full min-h-48 place-items-center rounded-md border border-dashed border-slate-300 text-xs text-slate-500">
        {empty}
      </div>
    );
  return (
    <div className="h-full overflow-auto rounded-md border border-slate-200">
      <table className="w-full min-w-[720px] text-left text-[11px]">
        <thead className="sticky top-0 bg-slate-50 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                className="border-b border-slate-200 px-3 py-2.5"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="hover:bg-slate-50">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="max-w-xl border-b border-slate-100 px-3 py-2.5 text-slate-600"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function StatusCell({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "good" | "warning";
}) {
  return (
    <div className="border-b border-r border-slate-200 p-3 last:border-r-0 lg:border-b-0">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 truncate text-sm font-bold text-slate-900",
          tone === "good" && "text-emerald-700",
          tone === "warning" && "text-amber-700",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-[9px] text-slate-400">{detail}</p>
    </div>
  );
}
function WorkspaceTabButton({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Table2;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-11 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold sm:h-9",
        active
          ? "bg-slate-900 text-white"
          : "text-slate-500 hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      <Icon size={13} />
      {children}
    </button>
  );
}
function InlineTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-full shrink-0 border-b-2 px-2.5 text-[10px] font-semibold",
        active
          ? "border-teal-600 text-teal-800"
          : "border-transparent text-slate-500 hover:text-slate-800",
      )}
    >
      {children}
    </button>
  );
}
function formatRowCount(value: number) {
  return new Intl.NumberFormat("en").format(value);
}
function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`;
}
