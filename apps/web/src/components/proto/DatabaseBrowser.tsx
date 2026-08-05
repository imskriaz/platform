'use client';

import React, { useState, useMemo } from 'react';
import {
  Database, Search, Play, Plus, Edit3, Trash2, Copy, RefreshCw, Check,
  Table, Layers, Code, ShieldCheck, AlertCircle, Clock, ExternalLink, X,
  Key, FileText, ChevronRight, ChevronDown, Sparkles, Server, Terminal, Lock
} from 'lucide-react';
import {
  useDatabaseTables,
  useDatabaseTableRecords,
  useCreateDatabaseRecord,
  useUpdateDatabaseRecord,
  useDeleteDatabaseRecord,
  useExecuteSqlQuery,
  TableMetadata,
  TableColumn,
  TableRecord
} from '@alumnicommons/api-client';

type TabType = 'rows' | 'structure' | 'sql' | 'audit';

export function DatabaseBrowser({ initialTab = 'rows' }: { initialTab?: TabType }) {
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);
  const [selectedTableName, setSelectedTableName] = useState<string>('app_user');
  const [tableSearch, setTableSearch] = useState<string>('');
  const [rowSearch, setRowSearch] = useState<string>('');
  const [sqlQuery, setSqlQuery] = useState<string>(
    "SELECT id, network_id, email, display_name, status FROM app_user WHERE network_id = current_setting('app.current_network_id');"
  );
  const [editingRecord, setEditingRecord] = useState<{ isNew: boolean; record: TableRecord } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  // TanStack Query hooks
  const { data: tables = [], isLoading: tablesLoading, error: tablesError, refetch: refetchTables } = useDatabaseTables();
  const { data: records = [], isLoading: recordsLoading, error: recordsError, refetch: refetchRecords } = useDatabaseTableRecords(selectedTableName);

  const createMutation = useCreateDatabaseRecord(selectedTableName, {
    onSuccess: () => showNotice("Record created successfully under active tenant RLS scope."),
  });
  const updateMutation = useUpdateDatabaseRecord(selectedTableName, {
    onSuccess: () => showNotice("Record updated successfully."),
  });
  const deleteMutation = useDeleteDatabaseRecord(selectedTableName, {
    onSuccess: () => showNotice("Record deleted from active RLS scope."),
  });
  const sqlMutation = useExecuteSqlQuery();

  const selectedTable = useMemo(() => {
    return tables.find((t: TableMetadata) => t.table_name === selectedTableName) || tables[0];
  }, [tables, selectedTableName]);

  // Group tables by domain for sidebar (pgweb / Supabase Studio design)
  const groupedTables = useMemo(() => {
    const map: Record<string, TableMetadata[]> = {};
    const filter = tableSearch.toLowerCase();
    tables.forEach((t: TableMetadata) => {
      if (filter && !t.table_name.toLowerCase().includes(filter) && !t.domain.toLowerCase().includes(filter)) {
        return;
      }
      if (!map[t.domain]) map[t.domain] = [];
      map[t.domain].push(t);
    });
    return map;
  }, [tables, tableSearch]);

  // Filtered rows for Rows grid
  const filteredRecords = useMemo(() => {
    if (!rowSearch.trim()) return records;
    const searchLower = rowSearch.toLowerCase();
    return records.filter((r: TableRecord) =>
      Object.values(r).some((val) => String(val ?? '').toLowerCase().includes(searchLower))
    );
  }, [records, rowSearch]);

  function showNotice(msg: string) {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4000);
  }

  function handleCopyJson(r: TableRecord) {
    navigator.clipboard.writeText(JSON.stringify(r, null, 2));
    setCopiedId(String(r.id));
    setTimeout(() => setCopiedId(null), 2000);
  }

  function handleSaveRecord(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingRecord || !selectedTable) return;
    const form = new FormData(e.currentTarget);
    const updated: TableRecord = {};
    selectedTable.columns.forEach((col: TableColumn) => {
      const val = form.get(col.name);
      if (val !== null && val !== '') {
        updated[col.name] = val;
      }
    });

    if (editingRecord.isNew) {
      createMutation.mutate(updated);
    } else {
      updateMutation.mutate({ id: String(editingRecord.record.id), updates: updated });
    }
    setEditingRecord(null);
  }

  function handlePresetQuery(preset: string) {
    let q = "";
    if (preset === "select") {
      q = `SELECT * FROM ${selectedTableName} WHERE network_id = current_setting('app.current_network_id') LIMIT 50;`;
    } else if (preset === "explain") {
      q = `EXPLAIN ANALYZE SELECT * FROM ${selectedTableName} WHERE network_id = '1111-2222-3333-4444' AND status = 'active';`;
    } else if (preset === "count") {
      q = `SELECT count(*) as total_rows, network_id FROM ${selectedTableName} GROUP BY network_id;`;
    } else if (preset === "rls") {
      q = `SELECT * FROM role_permission WHERE effect = 'GRANT' LIMIT 20;`;
    }
    setSqlQuery(q);
    sqlMutation.mutate(q);
  }

  return (
    <div className="flex h-full bg-slate-950 text-slate-100 font-sans overflow-hidden">
      {/* ─── Left Sidebar: pgweb Table Explorer ─── */}
      <aside className="w-72 border-r border-slate-800 bg-slate-900 flex flex-col shrink-0 select-none">
        <div className="p-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 rounded-lg bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-md">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-400">pgweb Studio</h2>
              <p className="text-[10px] text-slate-400 font-mono">55 Tables • RLS Enforced</p>
            </div>
          </div>
          <button
            onClick={() => refetchTables()}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-teal-400 transition-colors"
            title="Refresh Schema"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${tablesLoading ? 'animate-spin text-teal-400' : ''}`} />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-3 py-2 border-b border-slate-800/80">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-500" />
            <input
              type="text"
              placeholder="Filter tables by domain or name..."
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              className="w-full h-8 pl-8 pr-3 bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500/40 transition-all"
            />
            {tableSearch && (
              <button onClick={() => setTableSearch('')} className="absolute right-2 top-2 text-slate-500 hover:text-slate-300">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Table List by Domain */}
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-4 text-xs">
          {tablesLoading && (
            <div className="p-4 text-center space-y-2 animate-pulse">
              <div className="h-6 bg-slate-800 rounded w-3/4 mx-auto" />
              <div className="h-4 bg-slate-800/60 rounded w-1/2 mx-auto" />
            </div>
          )}

          {Object.entries(groupedTables).map(([domain, tableList]) => (
            <div key={domain} className="space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>{domain}</span>
                <span className="text-[10px] bg-slate-800 px-1.5 py-0.5 rounded text-slate-400">{tableList.length}</span>
              </div>
              {tableList.map((t: TableMetadata) => {
                const isSelected = selectedTableName === t.table_name;
                return (
                  <button
                    key={t.table_name}
                    onClick={() => setSelectedTableName(t.table_name)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md flex items-center justify-between transition-all group ${
                      isSelected
                        ? 'bg-teal-950/80 text-teal-300 border border-teal-800/80 shadow-xs font-medium'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center space-x-2 truncate">
                      <Table className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-teal-400' : 'text-slate-500 group-hover:text-slate-400'}`} />
                      <span className="truncate font-mono">{t.table_name}</span>
                    </div>
                    <div className="flex items-center space-x-1 shrink-0">
                      {t.rls_enabled && (
                        <span title="RLS Protected" className="text-teal-500">
                          <Lock className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <span className="text-[10px] font-mono text-slate-500 group-hover:text-slate-400">~{t.estimated_rows}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ))}

          {!tablesLoading && Object.keys(groupedTables).length === 0 && (
            <div className="py-8 text-center text-slate-500">
              <AlertCircle className="w-6 h-6 mx-auto mb-2 text-slate-600" />
              <p>No tables found matching filter.</p>
            </div>
          )}
        </div>
      </aside>

      {/* ─── Main Content Canvas ─── */}
      <main className="flex-1 flex flex-col min-w-0 bg-slate-950">
        {/* Top Header info */}
        {selectedTable && (
          <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/50 flex flex-wrap items-center justify-between gap-4 shrink-0">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <h1 className="text-lg font-bold text-white font-mono flex items-center gap-2">
                  <Table className="w-5 h-5 text-teal-400" />
                  {selectedTable.table_name}
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                  {selectedTable.domain}
                </span>
                {selectedTable.rls_enabled && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-950 text-teal-300 border border-teal-800 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400" /> RLS ISOLATED
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 max-w-3xl">{selectedTable.description}</p>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setEditingRecord({ isNew: true, record: {} })}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs transition-all shadow-md hover:shadow-teal-600/20"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Insert Record</span>
              </button>
              <button
                onClick={() => handlePresetQuery('select')}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs transition-colors font-medium"
              >
                <Code className="w-3.5 h-3.5 text-teal-400" />
                <span>SQL Query</span>
              </button>
            </div>
          </div>
        )}

        {/* pgweb Tabs Header */}
        <div className="px-6 border-b border-slate-800 bg-slate-900 flex items-center space-x-6 text-sm shrink-0">
          {[
            { id: 'rows', label: 'Rows', icon: Table, count: records.length },
            { id: 'structure', label: 'Structure', icon: Layers, count: selectedTable?.columns?.length || 0 },
            { id: 'sql', label: 'SQL Scratchpad', icon: Code },
            { id: 'audit', label: 'RLS & Audit Plan', icon: ShieldCheck },
          ].map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setActiveTab(t.id as TabType);
                  if (t.id === 'sql' && !sqlQuery) handlePresetQuery('select');
                }}
                className={`py-3 px-1 border-b-2 flex items-center space-x-2 font-medium transition-colors ${
                  isActive
                    ? 'border-teal-500 text-teal-400 font-bold'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-teal-400' : 'text-slate-500'}`} />
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className="text-xs font-mono bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded-full">{t.count}</span>
                )}
              </button>
            );
          })}

          {/* Notification Banner */}
          {notification && (
            <div className="ml-auto text-xs px-3 py-1 bg-teal-900/80 text-teal-200 rounded-md border border-teal-700/80 flex items-center space-x-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
              <Check className="w-3.5 h-3.5 text-teal-400" />
              <span>{notification}</span>
            </div>
          )}
        </div>

        {/* ─── Tab Content Canvas ─── */}
        <div className="flex-1 overflow-y-auto p-6 relative">
          {/* TAB 1: ROWS GRID */}
          {activeTab === 'rows' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="relative w-72">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search records across all columns..."
                    value={rowSearch}
                    onChange={(e) => setRowSearch(e.target.value)}
                    className="w-full h-9 pl-9 pr-3 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500/30 transition-all"
                  />
                  {rowSearch && (
                    <button onClick={() => setRowSearch('')} className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-400 font-mono">
                  Showing <span className="text-teal-400 font-bold">{filteredRecords.length}</span> rows localized to active tenant boundary
                </div>
              </div>

              {recordsLoading ? (
                <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/30 p-8 text-center space-y-4">
                  <RefreshCw className="w-6 h-6 mx-auto text-teal-400 animate-spin" />
                  <p className="text-xs text-slate-400">Fetching RLS isolated rows from Go + Fiber backend...</p>
                </div>
              ) : filteredRecords.length === 0 ? (
                <div className="border border-dashed border-slate-800 rounded-xl p-12 text-center bg-slate-900/20 space-y-3">
                  <ShieldCheck className="w-10 h-10 mx-auto text-teal-500/50" />
                  <h3 className="text-sm font-bold text-white">Zero rows available in current RLS scope</h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    No records matched in table <span className="font-mono text-teal-300">{selectedTableName}</span> for the currently selected tenant network. Try switching tenants via the top Admin Header or insert a new row below.
                  </p>
                  <button
                    onClick={() => setEditingRecord({ isNew: true, record: {} })}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold shadow-md transition-colors inline-flex items-center space-x-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Insert New Record</span>
                  </button>
                </div>
              ) : (
                <div className="border border-slate-800 rounded-xl overflow-hidden shadow-lg bg-slate-900/80 max-w-full overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-900 text-slate-400 font-semibold uppercase tracking-wider">
                        <th className="px-4 py-3 w-12 text-center">#</th>
                        {selectedTable?.columns?.map((col: TableColumn) => (
                          <th key={col.name} className="px-4 py-3 whitespace-nowrap font-mono">
                            <div className="flex items-center space-x-1.5">
                              {col.primary_key && <span title="Primary Key"><Key className="w-3 h-3 text-amber-400 inline" /></span>}
                              <span>{col.name}</span>
                              <span className="text-[10px] font-mono font-normal text-slate-500 bg-slate-800/80 px-1.5 py-0.5 rounded">{col.data_type}</span>
                            </div>
                          </th>
                        ))}
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono">
                      {filteredRecords.map((row: TableRecord, idx: number) => (
                        <tr key={String(row.id || idx)} className="hover:bg-slate-800/40 transition-colors group">
                          <td className="px-4 py-3 text-center text-slate-500 text-[11px] font-sans">{idx + 1}</td>
                          {selectedTable?.columns?.map((col: TableColumn) => {
                            const val = row[col.name];
                            const isNull = val === undefined || val === null || val === '';
                            return (
                              <td key={col.name} className="px-4 py-2.5 max-w-xs truncate text-slate-300">
                                {isNull ? (
                                  <span className="text-[10px] italic text-slate-600">NULL</span>
                                ) : typeof val === 'object' ? (
                                  <span className="text-amber-300 font-mono text-[11px] truncate block">{JSON.stringify(val)}</span>
                                ) : col.name === 'status' ? (
                                  <span className={`px-2 py-0.5 rounded-full font-sans font-semibold text-[10px] ${
                                    val === 'active' || val === 'published' ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-slate-800 text-slate-300'
                                  }`}>
                                    {String(val)}
                                  </span>
                                ) : col.name === 'network_id' ? (
                                  <span className="text-teal-300 font-bold bg-teal-950/60 px-1.5 py-0.5 rounded border border-teal-800/50">{String(val)}</span>
                                ) : (
                                  String(val)
                                )}
                              </td>
                            );
                          })}
                          <td className="px-4 py-2.5 text-right whitespace-nowrap font-sans">
                            <div className="inline-flex items-center space-x-1">
                              <button
                                onClick={() => setEditingRecord({ isNew: false, record: row })}
                                title="Edit Record"
                                className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-teal-400 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleCopyJson(row)}
                                title="Copy JSON"
                                className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-400 transition-colors"
                              >
                                {copiedId === String(row.id) ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                onClick={() => {
                                  if (confirm(`Delete record ${row.id} from table ${selectedTableName}?`)) {
                                    deleteMutation.mutate(String(row.id));
                                  }
                                }}
                                title="Delete Record"
                                className="p-1.5 rounded hover:bg-red-950/80 text-slate-500 hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SCHEMA STRUCTURE */}
          {activeTab === 'structure' && selectedTable && (
            <div className="space-y-6 max-w-5xl">
              <div className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">Table Schema Architecture</h3>
                  <span className="text-xs text-teal-400 font-mono font-semibold">PostgreSQL Engine Verified</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{selectedTable.description}</p>
                <div className="flex items-center space-x-4 pt-2 text-xs text-slate-400">
                  <span>Columns: <strong className="text-white font-mono">{selectedTable.columns.length}</strong></span>
                  <span>Row Level Security: <strong className="text-teal-400 font-mono">SET LOCAL rls_enabled = ON</strong></span>
                </div>
              </div>

              <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/80 shadow-lg">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900 text-slate-400 font-semibold uppercase tracking-wider font-mono">
                      <th className="px-4 py-3">Column Name</th>
                      <th className="px-4 py-3">Data Type</th>
                      <th className="px-4 py-3 text-center">Primary Key</th>
                      <th className="px-4 py-3 text-center">Not Null</th>
                      <th className="px-4 py-3">Description / Usage Rule</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {selectedTable.columns.map((col: TableColumn) => (
                      <tr key={col.name} className="hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3 font-bold text-teal-300 flex items-center space-x-2">
                          <span>{col.name}</span>
                        </td>
                        <td className="px-4 py-3 text-cyan-300">{col.data_type}</td>
                        <td className="px-4 py-3 text-center font-sans">
                          {col.primary_key ? <span className="bg-amber-950 text-amber-300 px-2 py-0.5 rounded text-[10px] font-bold border border-amber-800">PK</span> : <span className="text-slate-600">—</span>}
                        </td>
                        <td className="px-4 py-3 text-center font-sans">
                          {col.not_null ? <span className="text-emerald-400 font-semibold text-xs">Yes</span> : <span className="text-slate-600">No</span>}
                        </td>
                        <td className="px-4 py-3 font-sans text-slate-300">{col.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: SQL QUERY SCRATCHPAD (pgweb engine) */}
          {activeTab === 'sql' && (
            <div className="space-y-4 max-w-6xl">
              {/* Presets */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400 mr-2 uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-teal-400" /> Presets:
                </span>
                <button
                  onClick={() => handlePresetQuery('select')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-mono transition-colors"
                >
                  SELECT * FROM {selectedTableName}
                </button>
                <button
                  onClick={() => handlePresetQuery('explain')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-mono transition-colors"
                >
                  EXPLAIN ANALYZE {selectedTableName}
                </button>
                <button
                  onClick={() => handlePresetQuery('count')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-mono transition-colors"
                >
                  COUNT BY tenant_id
                </button>
                <button
                  onClick={() => handlePresetQuery('rls')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-mono transition-colors"
                >
                  CHECK role_permission GRANTS
                </button>
              </div>

              {/* Editor Canvas */}
              <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/90 shadow-2xl flex flex-col">
                <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-mono text-teal-400 flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-teal-400" />
                    Interactive SQL Query Editor (pgweb mode)
                  </span>
                  <button
                    onClick={() => sqlMutation.mutate(sqlQuery)}
                    disabled={sqlMutation.isPending || !sqlQuery.trim()}
                    className="px-4 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded-md font-semibold text-xs transition-all shadow-md flex items-center space-x-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Run Query</span>
                  </button>
                </div>
                <textarea
                  value={sqlQuery}
                  onChange={(e) => setSqlQuery(e.target.value)}
                  rows={4}
                  className="w-full p-4 bg-slate-950 font-mono text-sm text-cyan-300 focus:outline-none focus:ring-1 focus:ring-teal-500/30 border-0 resize-y"
                  placeholder="Write PostgreSQL query expressions here..."
                />
              </div>

              {/* Query Output / Results */}
              {sqlMutation.isPending && (
                <div className="p-8 text-center space-y-2 text-slate-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-teal-400 mx-auto" />
                  <p className="text-xs">Executing query against tenant virtual partition...</p>
                </div>
              )}

              {sqlMutation.isSuccess && sqlMutation.data && (
                <div className="space-y-4">
                  {/* Stats Bar */}
                  <div className="p-3.5 bg-slate-900 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between text-xs gap-3">
                    <div className="flex items-center space-x-4">
                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> QUERY SUCCESS
                      </span>
                      <span className="text-slate-400 font-mono">
                        Rows: <strong className="text-white">{sqlMutation.data.row_count}</strong>
                      </span>
                      <span className="text-slate-400 font-mono">
                        Latency: <strong className="text-cyan-400">{sqlMutation.data.execution_time_ms}</strong>
                      </span>
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-800">
                      {sqlMutation.data.rls_status}
                    </span>
                  </div>

                  {/* Explain Plan */}
                  {sqlMutation.data.explain_plan && (
                    <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 font-mono text-xs space-y-1 text-slate-300 overflow-x-auto">
                      <div className="text-[11px] text-teal-400 font-bold mb-2 uppercase">Simulated PostgreSQL Execution Plan (EXPLAIN ANALYZE)</div>
                      {sqlMutation.data.explain_plan.map((line: string, idx: number) => (
                        <div key={idx} className="whitespace-pre">{line}</div>
                      ))}
                    </div>
                  )}

                  {/* Table Output */}
                  {sqlMutation.data.rows && sqlMutation.data.rows.length > 0 && (
                    <div className="border border-slate-800 rounded-xl overflow-hidden shadow-lg bg-slate-900/80 overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs font-mono">
                        <thead>
                          <tr className="border-b border-slate-800 bg-slate-900 text-slate-400">
                            {sqlMutation.data.columns.map((col: string) => (
                              <th key={col} className="px-4 py-3 whitespace-nowrap">{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {sqlMutation.data.rows.map((row: TableRecord, idx: number) => (
                            <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                              {sqlMutation.data.columns.map((col: string) => (
                                <td key={col} className="px-4 py-2.5 max-w-xs truncate text-slate-300">
                                  {typeof row[col] === 'object' ? JSON.stringify(row[col]) : String(row[col] ?? 'NULL')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {sqlMutation.isError && (
                <div className="p-4 bg-red-950/80 border border-red-800 rounded-xl text-red-200 text-xs font-mono">
                  <strong>Query Evaluation Error:</strong> {sqlMutation.error.message}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: AUDIT & RLS INSPECTOR */}
          {activeTab === 'audit' && (
            <div className="max-w-4xl space-y-6">
              <div className="bg-gradient-to-br from-slate-900 to-slate-900/80 p-6 rounded-2xl border border-slate-800 shadow-xl space-y-4">
                <div className="flex items-center space-x-3">
                  <div className="p-2 rounded-xl bg-teal-600/20 border border-teal-500/40 text-teal-400">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white font-sans">Multi-Tenant Row-Level Security (RLS) Engine</h3>
                    <p className="text-xs text-slate-400 font-sans">Enforced across all 55 architectural primitive tables via SET LOCAL parameters</p>
                  </div>
                </div>

                <div className="space-y-3 text-xs text-slate-300 font-sans leading-relaxed pt-2 border-t border-slate-800/80">
                  <p>
                    Every database request executed through this studio resolves tenant context strictly from trusted hostname/auth headers rather than request bodies (Rule #12).
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 font-mono">
                    <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-teal-400 font-bold text-[11px]">Runtime Transaction Scope</div>
                      <div className="text-[11px] text-slate-400">SET LOCAL app.current_network_id = '&lt;uuid&gt;';</div>
                      <div className="text-[11px] text-slate-400">SET LOCAL app.is_superuser = 'false';</div>
                    </div>
                    <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-teal-400 font-bold text-[11px]">RLS Policy Example (table: post)</div>
                      <div className="text-[10px] text-slate-400">CREATE POLICY post_tenant_policy ON post</div>
                      <div className="text-[10px] text-slate-400">USING (network_id = current_setting('app.current_network_id')::uuid);</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ─── Row Editor Modal (Slide-over / Drawer) ─── */}
      {editingRecord && selectedTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-xl bg-slate-900 rounded-2xl border border-slate-800 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
                  {editingRecord.isNew ? `Insert Record into ${selectedTable.table_name}` : `Edit Record (${editingRecord.record.id})`}
                </h3>
                <p className="text-xs text-slate-400">RLS Network Scope automatically applied upon save.</p>
              </div>
              <button onClick={() => setEditingRecord(null)} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="flex-1 overflow-y-auto p-6 space-y-4 font-sans text-xs">
              {selectedTable.columns.map((col: TableColumn) => {
                const isAutoId = col.name === 'id' || col.name === 'created_at';
                const defaultValue = editingRecord.record[col.name] ?? '';
                return (
                  <div key={col.name} className="space-y-1.5">
                    <label className="block font-semibold text-slate-300 font-mono text-[11px] uppercase tracking-wider flex items-center justify-between">
                      <span>
                        {col.name} {col.not_null && !isAutoId && <span className="text-red-400">*</span>}
                      </span>
                      <span className="text-[10px] font-normal text-slate-500 lowercase">({col.data_type})</span>
                    </label>
                    {col.name === 'body_markdown' || col.data_type.includes('TEXT') || col.data_type.includes('JSON') ? (
                      <textarea
                        name={col.name}
                        defaultValue={String(defaultValue)}
                        disabled={isAutoId && !editingRecord.isNew}
                        placeholder={`Enter ${col.name}...`}
                        rows={3}
                        className="w-full p-3 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-600 font-mono text-xs focus:outline-none focus:border-teal-500 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                    ) : (
                      <input
                        type={col.name === 'status' ? 'text' : 'text'}
                        name={col.name}
                        defaultValue={String(defaultValue)}
                        disabled={(isAutoId || col.name === 'network_id') && !editingRecord.isNew}
                        placeholder={isAutoId && editingRecord.isNew ? 'Generated automatically upon commit...' : `Value for ${col.name}`}
                        className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-600 font-mono text-xs focus:outline-none focus:border-teal-500 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                    )}
                    <p className="text-[10px] text-slate-500 font-sans">{col.description}</p>
                  </div>
                );
              })}

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end space-x-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs transition-colors shadow-lg shadow-teal-600/20 flex items-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingRecord.isNew ? 'Commit Record' : 'Save Modifications'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
export default DatabaseBrowser;
