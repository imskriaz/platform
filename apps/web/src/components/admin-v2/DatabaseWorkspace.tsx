'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Columns3,
  Database,
  Download,
  Filter,
  KeyRound,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import {
  type DatabaseQueryResult,
  useAdminContext,
  useExecutePlatformDatabaseQuery,
  usePlatformDatabaseReport,
  usePlatformDatabaseTable,
} from '@alumnicommons/api-client';
import { Button, ErrorState, LoadingState, cn } from '@alumnicommons/ui';

type WorkspaceTab = 'table' | 'sql';
type TableTab = 'rows' | 'structure';
type SortState = { column: string; direction: 'asc' | 'desc' } | null;

const PAGE_SIZE = 100;

export function DatabaseWorkspace() {
  const report = usePlatformDatabaseReport();
  const access = useAdminContext();
  const canManage = access.data?.capabilities.includes('admin.database.manage') ?? false;
  const [tableSearch, setTableSearch] = useState('');
  const [selectedTable, setSelectedTable] = useState('');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('table');
  const [tableTab, setTableTab] = useState<TableTab>('rows');
  const [offset, setOffset] = useState(0);
  const [sql, setSQL] = useState('SELECT *\nFROM site_domain\nORDER BY id\nLIMIT 100;');
  const table = usePlatformDatabaseTable(
    selectedTable,
    { limit: PAGE_SIZE, offset },
    { enabled: canManage && selectedTable !== '' },
  );
  const execute = useExecutePlatformDatabaseQuery();

  useEffect(() => {
    if (!selectedTable && report.data?.rls.items[0]?.table_name) {
      setSelectedTable(report.data.rls.items[0].table_name);
    }
  }, [report.data, selectedTable]);

  const tables = useMemo(() => {
    const items = report.data?.rls.items ?? [];
    const normalized = tableSearch.trim().toLowerCase();
    return normalized ? items.filter((item) => item.table_name.toLowerCase().includes(normalized)) : items;
  }, [report.data, tableSearch]);

  if (report.isLoading || access.isLoading) {
    return <div className="grid h-full place-items-center p-6"><LoadingState message="Loading database…" /></div>;
  }
  if (report.error || access.error || !report.data) {
    return <div className="grid h-full place-items-center p-6"><ErrorState title="Database unavailable" error={report.error ?? access.error} onRetry={() => { report.refetch(); access.refetch(); }} /></div>;
  }

  const data = report.data;
  const selectTable = (name: string) => {
    setSelectedTable(name);
    setOffset(0);
    setWorkspaceTab('table');
    execute.reset();
  };
  const openTableInSQL = () => {
    setSQL(`SELECT *\nFROM ${selectedTable}\nORDER BY 1\nLIMIT 100;`);
    setWorkspaceTab('sql');
    execute.reset();
  };

  return (
    <div className="flex min-h-full flex-col bg-white lg:h-full lg:min-h-0">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Database size={17} className="shrink-0 text-teal-700" />
          <h1 className="text-sm font-bold text-slate-950">Database</h1>
          <span className="hidden text-xs text-slate-400 sm:inline">{data.database_name}</span>
        </div>
        <nav className="order-3 flex w-full items-center gap-1 sm:order-none sm:w-auto" aria-label="Database workspace">
          <WorkspaceTabButton active={workspaceTab === 'table'} onClick={() => setWorkspaceTab('table')} icon={Table2}>Table editor</WorkspaceTabButton>
          <WorkspaceTabButton active={workspaceTab === 'sql'} onClick={() => setWorkspaceTab('sql')} icon={Code2}>SQL editor</WorkspaceTabButton>
        </nav>
        <div className="ml-auto flex items-center gap-3 text-[11px] text-slate-500">
          <span className="hidden items-center gap-1.5 md:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />PostgreSQL {data.postgres_version}</span>
          <span className="hidden xl:inline">{data.connections.used}/{data.connections.max} connections</span>
          <button type="button" onClick={() => report.refetch()} disabled={report.isFetching} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50" aria-label="Refresh database status">
            <RefreshCw size={14} className={cn(report.isFetching && 'animate-spin')} />
          </button>
        </div>
      </header>

      {!canManage ? (
        <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
          <strong>Database management access is required.</strong> You can view status, but table contents and SQL execution are permission bounded.
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 md:grid-cols-[244px_minmax(0,1fr)]">
          <aside className="flex max-h-56 min-h-0 flex-col border-b border-slate-200 bg-slate-950 text-slate-100 md:max-h-none md:border-b-0 md:border-r md:border-slate-800">
            <div className="shrink-0 border-b border-slate-800 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Tables</p>
                <span className="text-[10px] tabular-nums text-slate-500">{tables.length}/{data.objects.table_count}</span>
              </div>
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" />
                <input value={tableSearch} onChange={(event) => setTableSearch(event.target.value)} placeholder="Find a table…" aria-label="Find a table" className="h-8 w-full rounded-md border border-slate-700 bg-slate-900 pl-8 pr-8 text-xs text-white outline-none placeholder:text-slate-500 focus:border-teal-500" />
                {tableSearch && <button type="button" onClick={() => setTableSearch('')} className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center text-slate-500 hover:text-white" aria-label="Clear table search"><X size={12} /></button>}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {tables.map((item) => (
                <button key={item.table_name} type="button" onClick={() => selectTable(item.table_name)} className={cn('flex h-8 w-full items-center justify-between rounded-md px-2.5 text-left font-mono text-[11px]', selectedTable === item.table_name && workspaceTab === 'table' ? 'bg-teal-700 text-white' : 'text-slate-300 hover:bg-slate-900')}>
                  <span className="truncate">{item.table_name}</span>
                  <span className="ml-2 tabular-nums opacity-55">{compactNumber(item.estimated_rows)}</span>
                </button>
              ))}
              {tables.length === 0 && <p className="px-3 py-8 text-center text-xs text-slate-500">No matching tables.</p>}
            </div>
          </aside>

          <main className="min-h-0 min-w-0 bg-white">
            {workspaceTab === 'table' ? (
              <TableWorkspace
                selectedTable={selectedTable}
                tableTab={tableTab}
                setTableTab={setTableTab}
                table={table}
                offset={offset}
                setOffset={setOffset}
                onOpenSQL={openTableInSQL}
              />
            ) : (
              <SQLWorkspace
                sql={sql}
                setSQL={setSQL}
                pending={execute.isPending}
                error={execute.error?.message}
                onRun={(statement) => execute.mutate({ sql: statement })}
                result={execute.data}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}

function TableWorkspace({ selectedTable, tableTab, setTableTab, table, offset, setOffset, onOpenSQL }: {
  selectedTable: string;
  tableTab: TableTab;
  setTableTab: (tab: TableTab) => void;
  table: ReturnType<typeof usePlatformDatabaseTable>;
  offset: number;
  setOffset: (offset: number) => void;
  onOpenSQL: () => void;
}) {
  const mutateRow = useExecutePlatformDatabaseQuery();
  const [rowEditor, setRowEditor] = useState<{ mode: 'create' | 'update'; row?: Record<string, unknown> } | null>(null);
  const estimatedTotal = table.data?.page.estimated_total ?? 0;
  const lastRow = table.data ? offset + table.data.rows.length : offset;
  const firstRow = table.data && table.data.rows.length > 0 ? offset + 1 : 0;
  const hasNextPage = table.data?.page.has_more ?? false;

  return (
    <div className="flex h-full min-h-[520px] min-w-0 flex-col lg:min-h-0">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 size={15} className="shrink-0 text-teal-700" />
          <h2 className="truncate font-mono text-sm font-semibold text-slate-900">{selectedTable}</h2>
          {table.data && <span className="hidden text-[11px] text-slate-400 lg:inline">{estimatedTotal >= lastRow && estimatedTotal > 0 ? `≈ ${compactNumber(estimatedTotal)} rows` : `${lastRow}${hasNextPage ? '+' : ''} loaded`}</span>}
        </div>
        <div className="flex self-stretch">
          <InlineTab active={tableTab === 'rows'} onClick={() => setTableTab('rows')}>Rows</InlineTab>
          <InlineTab active={tableTab === 'structure'} onClick={() => setTableTab('structure')}>Structure</InlineTab>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {tableTab === 'rows' && <button type="button" onClick={() => { mutateRow.reset(); setRowEditor({ mode: 'create' }); }} className="flex h-8 items-center gap-1.5 rounded-md bg-teal-600 px-2.5 text-[11px] font-semibold text-white hover:bg-teal-700"><Plus size={13} />Add row</button>}
          <button type="button" onClick={onOpenSQL} className="hidden h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 sm:flex"><Code2 size={13} />Query table</button>
          <button type="button" onClick={() => table.refetch()} disabled={table.isFetching} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-50" aria-label={`Refresh ${selectedTable}`}><RefreshCw size={13} className={cn(table.isFetching && 'animate-spin')} /></button>
          {tableTab === 'rows' && (
            <div className="ml-1 flex items-center gap-1 border-l border-slate-200 pl-2 text-[10px] text-slate-500">
              <span className="hidden tabular-nums sm:inline">{firstRow}–{lastRow}{estimatedTotal >= lastRow && estimatedTotal > 0 ? ` of ≈${compactNumber(estimatedTotal)}` : hasNextPage ? '+' : ''}</span>
              <button type="button" onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} disabled={offset === 0 || table.isFetching} className="grid h-7 w-7 place-items-center rounded hover:bg-slate-100 disabled:opacity-30" aria-label="Previous page"><ChevronLeft size={14} /></button>
              <button type="button" onClick={() => setOffset(offset + PAGE_SIZE)} disabled={!hasNextPage || table.isFetching} className="grid h-7 w-7 place-items-center rounded hover:bg-slate-100 disabled:opacity-30" aria-label="Next page"><ChevronRight size={14} /></button>
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 p-2 sm:p-3">
        {table.isLoading && <LoadingState message={`Loading ${selectedTable}…`} />}
        {table.error && <ErrorState title="Table unavailable" error={table.error} onRetry={() => table.refetch()} />}
        {tableTab === 'rows' && table.data && <DataGrid key={`${selectedTable}:${offset}`} columns={table.data.columns.map((column) => column.name)} rows={table.data.rows} empty="This table has no rows in the active Platform context." fileName={selectedTable} onEditRow={table.data.columns.some((column) => column.primary_key) ? (row) => { mutateRow.reset(); setRowEditor({ mode: 'update', row }); } : undefined} />}
        {tableTab === 'structure' && table.data && <StructureGrid columns={table.data.columns} />}
      </div>

      {rowEditor && table.data && <RowEditor
        mode={rowEditor.mode}
        tableName={selectedTable}
        columns={table.data.columns}
        row={rowEditor.row}
        pending={mutateRow.isPending}
        error={mutateRow.error?.message}
        onClose={() => { if (!mutateRow.isPending) setRowEditor(null); }}
        onSave={(statement) => mutateRow.mutate({ sql: statement }, { onSuccess: () => { setRowEditor(null); table.refetch(); } })}
      />}
    </div>
  );
}

function SQLWorkspace({ sql, setSQL, pending, error, onRun, result }: {
  sql: string;
  setSQL: (value: string) => void;
  pending: boolean;
  error?: string;
  onRun: (statement: string) => void;
  result?: DatabaseQueryResult;
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const lines = sql.split('\n');
  const run = () => {
    const element = editor.current;
    const selection = element && element.selectionStart !== element.selectionEnd
      ? sql.slice(element.selectionStart, element.selectionEnd)
      : sql;
    const statement = selection.trim();
    if (!statement || pending) return;
    onRun(statement);
  };
  const onEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      run();
      return;
    }
    if (event.key === 'Tab') {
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
          <span className="ml-3 hidden text-[10px] text-slate-500 sm:inline">Select SQL to run only the selection</span>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setSQL('')} disabled={!sql || pending} className="h-8 rounded-md px-2.5 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40">Clear</button>
            <Button size="sm" aria-label="Run SQL statement" onClick={run} disabled={pending || !sql.trim()}><Play size={13} className="mr-1.5" />{pending ? 'Running…' : 'Run'}<span className="ml-2 hidden border-l border-teal-500/50 pl-2 text-[9px] opacity-75 sm:inline">Ctrl ↵</span></Button>
          </div>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[42px_minmax(0,1fr)] overflow-hidden">
          <div aria-hidden="true" className="overflow-hidden border-r border-slate-800 bg-slate-900/70 py-3 text-right font-mono text-xs leading-6 text-slate-600">
            {lines.map((_, index) => <div key={index} className="pr-3 tabular-nums">{index + 1}</div>)}
          </div>
          <textarea ref={editor} aria-label="SQL query editor" value={sql} onChange={(event) => setSQL(event.target.value)} onKeyDown={onEditorKeyDown} spellCheck={false} wrap="off" className="h-full min-h-0 w-full resize-none overflow-auto border-0 bg-slate-950 p-3 font-mono text-[13px] leading-6 text-slate-100 caret-teal-400 outline-none selection:bg-teal-500/30" />
        </div>
        <div className="flex h-7 shrink-0 items-center gap-2 border-t border-slate-800 px-3 text-[10px] text-slate-500">
          <span>Platform scope</span><span>•</span><span>10s timeout</span><span>•</span><span>500 row limit</span><span>•</span><span>Audited</span>
          <span className="ml-auto hidden text-amber-300/80 sm:inline">Statements execute immediately</span>
        </div>
      </section>

      <section className="flex min-h-0 flex-col bg-white">
        <div className="flex h-10 shrink-0 items-center gap-3 border-b border-slate-200 px-3">
          <span className="text-xs font-semibold text-slate-700">Results</span>
          {result && <><span className="text-[10px] font-semibold text-emerald-700">{result.command || 'Completed'}</span><span className="text-[10px] tabular-nums text-slate-400">{result.row_count} rows · {result.duration_ms} ms</span>{result.truncated && <span className="text-[10px] font-semibold text-amber-700">Truncated</span>}<span className="ml-auto hidden font-mono text-[9px] text-slate-400 sm:inline">ID {result.execution_id}</span></>}
        </div>
        <div className="min-h-0 flex-1 p-2">
          {pending && <LoadingState message="Running query…" />}
          {error && !pending && <div className="rounded-md border border-red-200 bg-red-50 p-3 font-mono text-xs leading-5 text-red-700" role="alert"><strong className="font-sans">Query failed.</strong><br />{error}</div>}
          {!pending && !error && result && <DataGrid key={result.execution_id} columns={result.columns} rows={result.rows} empty="The statement completed without returning rows." fileName={`query-${result.execution_id}`} />}
          {!pending && !error && !result && <div className="grid h-full min-h-40 place-items-center text-center"><div><Code2 size={22} className="mx-auto text-slate-300" /><p className="mt-2 text-xs text-slate-500">Run a query to see results.</p></div></div>}
        </div>
      </section>
    </div>
  );
}

function DataGrid({ columns, rows, empty, fileName, onEditRow }: { columns: string[]; rows: Record<string, unknown>[]; empty: string; fileName: string; onEditRow?: (row: Record<string, unknown>) => void }) {
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<SortState>(null);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [columnsOpen, setColumnsOpen] = useState(false);

  const visibleColumns = columns.filter((column) => !hiddenColumns.includes(column));
  const processedRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (normalizedSearch && !columns.some((column) => formatValue(row[column]).toLowerCase().includes(normalizedSearch))) return false;
      return Object.entries(columnFilters).every(([column, value]) => !value.trim() || formatValue(row[column]).toLowerCase().includes(value.trim().toLowerCase()));
    });
    if (!sort) return filtered;
    return [...filtered].sort((left, right) => compareValues(left[sort.column], right[sort.column]) * (sort.direction === 'asc' ? 1 : -1));
  }, [columnFilters, columns, rows, search, sort]);

  const toggleSort = (column: string) => {
    setSort((current) => current?.column !== column ? { column, direction: 'asc' } : current.direction === 'asc' ? { column, direction: 'desc' } : null);
  };
  const clearFilters = () => {
    setSearch('');
    setColumnFilters({});
    setSort(null);
  };
  const exportRows = () => {
    const csv = [visibleColumns.map(csvValue).join(','), ...processedRows.map((row) => visibleColumns.map((column) => csvValue(formatValue(row[column]))).join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `${fileName}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const activeFilterCount = Object.values(columnFilters).filter((value) => value.trim()).length;

  return (
    <div className="flex h-full min-h-[280px] min-w-0 flex-col overflow-hidden rounded-md border border-slate-200">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1">
        <div className="relative min-w-44 flex-1 sm:max-w-72">
          <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search loaded rows…" aria-label="Search loaded rows" className="h-7 w-full rounded border border-slate-200 bg-white pl-8 pr-7 text-[11px] outline-none focus:border-teal-500" />
          {search && <button type="button" onClick={() => setSearch('')} className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center text-slate-400 hover:text-slate-700" aria-label="Clear row search"><X size={11} /></button>}
        </div>
        <button type="button" onClick={() => setFiltersOpen((open) => !open)} className={toolbarButtonClass} aria-pressed={filtersOpen}><Filter size={12} />Filters{activeFilterCount > 0 && <span className="rounded-full bg-teal-100 px-1.5 text-[9px] text-teal-800">{activeFilterCount}</span>}</button>
        <div className="relative">
          <button type="button" onClick={() => setColumnsOpen((open) => !open)} className={toolbarButtonClass} aria-expanded={columnsOpen}><Columns3 size={12} /><span className="hidden sm:inline">Columns</span><ChevronDown size={10} /></button>
          {columnsOpen && <div className="absolute right-0 top-8 z-30 max-h-72 w-52 overflow-y-auto rounded-md border border-slate-200 bg-white p-1 shadow-xl">
            {columns.map((column) => {
              const visible = !hiddenColumns.includes(column);
              return <button key={column} type="button" onClick={() => setHiddenColumns((current) => visible ? [...current, column] : current.filter((item) => item !== column))} disabled={visible && visibleColumns.length === 1} className="flex h-8 w-full items-center gap-2 rounded px-2 text-left font-mono text-[10px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"><span className="grid h-4 w-4 place-items-center rounded border border-slate-300">{visible && <Check size={10} />}</span><span className="truncate">{column}</span></button>;
            })}
          </div>}
        </div>
        <button type="button" onClick={exportRows} disabled={processedRows.length === 0} className={toolbarButtonClass} aria-label="Export visible rows as CSV"><Download size={12} /><span className="hidden sm:inline">CSV</span></button>
        {(search || activeFilterCount > 0 || sort) && <button type="button" onClick={clearFilters} className="h-7 px-2 text-[10px] font-medium text-slate-500 hover:text-slate-900">Reset</button>}
        <span className="ml-auto whitespace-nowrap text-[10px] tabular-nums text-slate-400">{processedRows.length}/{rows.length} loaded</span>
      </div>

      {columns.length === 0 || rows.length === 0 ? (
        <div className="grid min-h-48 flex-1 place-items-center p-8 text-center text-xs text-slate-500">{empty}</div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-max border-separate border-spacing-0 text-left text-[11px]">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="sticky left-0 z-20 w-10 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-right">#</th>
                {onEditRow && <th className="w-10 border-b border-r border-slate-200 bg-slate-50 px-1 py-2"><span className="sr-only">Actions</span></th>}
                {visibleColumns.map((column) => <th key={column} className="min-w-32 border-b border-r border-slate-200 bg-slate-50 px-3 py-0"><button type="button" onClick={() => toggleSort(column)} className="flex h-8 w-full items-center justify-between gap-2 font-mono hover:text-slate-900"><span>{column}</span><SortMark state={sort?.column === column ? sort.direction : undefined} /></button></th>)}
              </tr>
              {filtersOpen && <tr>
                <th className="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-50" />
                {onEditRow && <th className="border-b border-r border-slate-200 bg-slate-50" />}
                {visibleColumns.map((column) => <th key={column} className="border-b border-r border-slate-200 bg-slate-50 p-1.5"><input value={columnFilters[column] ?? ''} onChange={(event) => setColumnFilters((current) => ({ ...current, [column]: event.target.value }))} placeholder="Filter…" aria-label={`Filter ${column}`} className="h-7 w-full min-w-28 rounded border border-slate-200 bg-white px-2 font-sans text-[10px] font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-teal-500" /></th>)}
              </tr>}
            </thead>
            <tbody>
              {processedRows.map((row, index) => <tr key={index} className="group hover:bg-teal-50/40">
                <td className="sticky left-0 z-[5] border-b border-r border-slate-100 bg-slate-50 px-2 py-2 text-right font-mono text-[9px] tabular-nums text-slate-400 group-hover:bg-teal-50">{index + 1}</td>
                {onEditRow && <td className="border-b border-r border-slate-100 px-1"><button type="button" onClick={() => onEditRow(row)} className="grid h-7 w-7 place-items-center rounded text-slate-400 opacity-60 hover:bg-slate-100 hover:text-teal-700 group-hover:opacity-100" aria-label={`Edit row ${index + 1}`}><Pencil size={12} /></button></td>}
                {visibleColumns.map((column) => <td key={column} className="max-w-80 border-b border-r border-slate-100 px-3 py-2 font-mono text-slate-600" title={formatValue(row[column])}>{row[column] === null || row[column] === undefined ? <span className="italic text-slate-300">NULL</span> : <span className="block max-w-80 truncate">{formatValue(row[column])}</span>}</td>)}
              </tr>)}
              {processedRows.length === 0 && <tr><td colSpan={visibleColumns.length + (onEditRow ? 2 : 1)} className="p-10 text-center text-xs text-slate-500">No loaded rows match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RowEditor({ mode, tableName, columns, row, pending, error, onClose, onSave }: {
  mode: 'create' | 'update';
  tableName: string;
  columns: Array<{ name: string; data_type: string; nullable: boolean; primary_key: boolean; default?: string }>;
  row?: Record<string, unknown>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSave: (statement: string) => void;
}) {
  const editableColumns = mode === 'update' ? columns.filter((column) => !column.primary_key) : columns;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(editableColumns.map((column) => [column.name, row?.[column.name] == null ? '' : formatValue(row[column.name])] as const)));
  const [nullColumns, setNullColumns] = useState<string[]>(() => editableColumns.filter((column) => row?.[column.name] == null && mode === 'update').map((column) => column.name));
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pending) onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose, pending]);

  const submit = () => {
    setValidationError('');
    if (mode === 'create') {
      const included = editableColumns.filter((column) => nullColumns.includes(column.name) || values[column.name]?.trim() !== '');
      const missing = editableColumns.find((column) => !column.nullable && !column.default && !included.includes(column));
      if (missing) {
        setValidationError(`${missing.name} is required.`);
        return;
      }
      const statement = included.length === 0
        ? `INSERT INTO ${sqlIdentifier(tableName)} DEFAULT VALUES RETURNING *;`
        : `INSERT INTO ${sqlIdentifier(tableName)} (${included.map((column) => sqlIdentifier(column.name)).join(', ')}) VALUES (${included.map((column) => nullColumns.includes(column.name) ? 'NULL' : sqlLiteral(values[column.name])).join(', ')}) RETURNING *;`;
      onSave(statement);
      return;
    }

    const changed = editableColumns.filter((column) => {
      const wasNull = row?.[column.name] === null || row?.[column.name] === undefined;
      const isNull = nullColumns.includes(column.name);
      return wasNull !== isNull || (!isNull && values[column.name] !== formatValue(row?.[column.name]));
    });
    if (changed.length === 0) {
      setValidationError('Change at least one value before saving.');
      return;
    }
    const primaryKeys = columns.filter((column) => column.primary_key);
    if (primaryKeys.length === 0) {
      setValidationError('This table has no primary key, so rows cannot be updated safely.');
      return;
    }
    const setClause = changed.map((column) => `${sqlIdentifier(column.name)} = ${nullColumns.includes(column.name) ? 'NULL' : sqlLiteral(values[column.name])}`).join(', ');
    const whereClause = primaryKeys.map((column) => `${sqlIdentifier(column.name)} IS NOT DISTINCT FROM ${sqlLiteral(row?.[column.name])}`).join(' AND ');
    onSave(`UPDATE ${sqlIdentifier(tableName)} SET ${setClause} WHERE ${whereClause} RETURNING *;`);
  };

  return <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/45 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-labelledby="row-editor-title">
    <button type="button" className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Close row editor" />
    <div className="relative flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl">
      <div className="flex h-14 shrink-0 items-center border-b border-slate-200 px-4">
        <div><h2 id="row-editor-title" className="text-sm font-bold text-slate-950">{mode === 'create' ? 'Add row' : 'Update row'}</h2><p className="font-mono text-[10px] text-slate-400">{tableName}</p></div>
        <button type="button" onClick={onClose} disabled={pending} className="ml-auto grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40" aria-label="Close"><X size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {mode === 'update' && <div className="mb-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">The primary key identifies this row and cannot be changed here.</div>}
        <div className="space-y-3">
          {editableColumns.map((column, index) => {
            const isNull = nullColumns.includes(column.name);
            const canOmit = mode === 'create' && (column.nullable || Boolean(column.default));
            return <div key={column.name} className="grid gap-1.5">
              <div className="flex items-center gap-2">
                <label htmlFor={`row-${column.name}`} className="font-mono text-[11px] font-semibold text-slate-700">{column.name}</label>
                <span className="text-[9px] text-slate-400">{column.data_type}</span>
                {column.nullable && <label className="ml-auto flex items-center gap-1 text-[9px] text-slate-500"><input type="checkbox" checked={isNull} onChange={(event) => setNullColumns((current) => event.target.checked ? [...current, column.name] : current.filter((name) => name !== column.name))} />NULL</label>}
              </div>
              {isLongValue(column.data_type) ? <textarea id={`row-${column.name}`} autoFocus={index === 0} value={values[column.name] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [column.name]: event.target.value }))} disabled={isNull || pending} rows={4} spellCheck={false} placeholder={canOmit ? 'Leave empty to use the database default' : undefined} className={fieldClass} /> : <input id={`row-${column.name}`} autoFocus={index === 0} value={values[column.name] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [column.name]: event.target.value }))} disabled={isNull || pending} placeholder={canOmit ? 'Leave empty to use the database default' : undefined} className={fieldClass} />}
              {column.default && mode === 'create' && <p className="truncate font-mono text-[9px] text-slate-400">Default: {column.default}</p>}
            </div>;
          })}
        </div>
        {(validationError || error) && <p className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">{validationError || error}</p>}
      </div>
      <div className="shrink-0 border-t border-slate-200 bg-slate-50 p-4">
        <p className="mb-3 text-[10px] text-slate-500">This change executes immediately in Platform scope and is audited.</p>
        <div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={onClose} disabled={pending}>Cancel</Button><Button size="sm" onClick={submit} disabled={pending}>{pending ? 'Saving…' : mode === 'create' ? 'Add row' : 'Save changes'}</Button></div>
      </div>
    </div>
  </div>;
}

function StructureGrid({ columns }: { columns: Array<{ name: string; data_type: string; nullable: boolean; primary_key: boolean; default?: string }> }) {
  return <div className="h-full overflow-auto rounded-md border border-slate-200"><table className="w-full min-w-[680px] text-left text-[11px]"><thead className="sticky top-0 bg-slate-50 text-[9px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="border-b border-slate-200 px-3 py-2.5">Column</th><th className="border-b border-slate-200 px-3 py-2.5">Type</th><th className="border-b border-slate-200 px-3 py-2.5">Nullable</th><th className="border-b border-slate-200 px-3 py-2.5">Default</th></tr></thead><tbody>{columns.map((column) => <tr key={column.name} className="hover:bg-slate-50"><td className="border-b border-slate-100 px-3 py-2.5 font-mono font-semibold text-slate-800">{column.primary_key && <KeyRound size={11} className="mr-1.5 inline text-amber-600" />}{column.name}</td><td className="border-b border-slate-100 px-3 py-2.5 font-mono text-teal-700">{column.data_type}</td><td className="border-b border-slate-100 px-3 py-2.5 text-slate-500">{column.nullable ? 'Yes' : 'No'}</td><td className="max-w-md truncate border-b border-slate-100 px-3 py-2.5 font-mono text-slate-500">{column.default ?? '—'}</td></tr>)}</tbody></table></div>;
}

function WorkspaceTabButton({ active, onClick, icon: Icon, children }: { active: boolean; onClick: () => void; icon: typeof Table2; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn('flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold', active ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900')}><Icon size={13} />{children}</button>;
}

function InlineTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn('h-full border-b-2 px-3 text-[11px] font-semibold', active ? 'border-teal-600 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-800')}>{children}</button>;
}

function SortMark({ state }: { state?: 'asc' | 'desc' }) {
  return <span className={cn('text-[9px]', state ? 'text-teal-700' : 'text-slate-300')}>{state === 'asc' ? '▲' : state === 'desc' ? '▼' : '↕'}</span>;
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function compareValues(left: unknown, right: unknown) {
  if (left === right) return 0;
  if (left === null || left === undefined) return -1;
  if (right === null || right === undefined) return 1;
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' });
}

function csvValue(value: unknown) {
  const normalized = String(value ?? '');
  return /[",\r\n]/.test(normalized) ? `"${normalized.replaceAll('"', '""')}"` : normalized;
}

function sqlIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function sqlLiteral(value: unknown) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
}

function isLongValue(dataType: string) {
  const normalized = dataType.toLowerCase();
  return normalized.includes('json') || normalized.includes('text') || normalized.includes('xml');
}

function compactNumber(value: number) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(Math.max(0, value));
}

const toolbarButtonClass = 'flex h-7 items-center gap-1.5 rounded border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 disabled:opacity-40';
const fieldClass = 'min-h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none placeholder:font-sans placeholder:text-slate-400 focus:border-teal-500 disabled:bg-slate-100 disabled:text-slate-400';
