'use client';

import {
  Activity,
  CheckCircle2,
  Database,
  HardDrive,
  LockKeyhole,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, cn } from '@alumnicommons/ui';
import { usePlatformDatabaseReport } from '@alumnicommons/api-client';

export function DatabaseWorkspace() {
  const [query, setQuery] = useState('');
  const report = usePlatformDatabaseReport();
  const tables = useMemo(() => {
    const items = report.data?.rls.items ?? [];
    const normalized = query.trim().toLowerCase();
    return normalized ? items.filter((item) => item.table_name.toLowerCase().includes(normalized)) : items;
  }, [query, report.data?.rls.items]);

  if (report.isLoading) return <DatabaseLoading />;
  if (report.error || !report.data) {
    return <DatabaseError message={report.error?.message} onRetry={() => report.refetch()} />;
  }

  const data = report.data;
  const connectionPercent = data.connections.max > 0
    ? Math.round((data.connections.used / data.connections.max) * 100)
    : 0;

  return (
    <div className="mx-auto w-full max-w-[1540px] p-4 sm:p-6 xl:p-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">Platform operations</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Database</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            PostgreSQL capacity, migration state, and tenant protection in one read-only operational view.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-right text-[10px] leading-4 text-slate-400 sm:block">
            Collected<br />{formatDate(data.collected_at)}
          </span>
          <Button variant="outline" size="sm" onClick={() => report.refetch()} disabled={report.isFetching}>
            <RefreshCw size={14} className={cn('mr-1.5', report.isFetching && 'animate-spin')} />Refresh
          </Button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard icon={Server} label="PostgreSQL" value={data.postgres_version} detail={data.database_name} tone="teal" />
        <SummaryCard icon={HardDrive} label="Database size" value={formatBytes(data.database_size_bytes)} detail="Exact size · cached" tone="blue" />
        <SummaryCard icon={Activity} label="Connections" value={`${data.connections.used} / ${data.connections.max}`} detail={`${connectionPercent}% of configured capacity`} tone="violet" />
        <SummaryCard icon={Database} label="Migration" value={`v${data.migrations.current_version}`} detail={`${data.migrations.applied_count} applied versions`} tone="amber" />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Tenant table protection</h2>
              <p className="mt-1 text-xs text-slate-400">Fast catalog estimates; rows and sizes refresh after PostgreSQL analysis.</p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15" placeholder="Find a table" aria-label="Find a database table" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
                <tr><th className="px-5 py-3 font-semibold">Table</th><th className="px-5 py-3 font-semibold">Estimated rows</th><th className="px-5 py-3 font-semibold">Estimated size</th><th className="px-5 py-3 font-semibold">Policies</th><th className="px-5 py-3 font-semibold">Protection</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tables.map((item) => (
                  <tr key={item.table_name} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-800">{item.table_name}</td>
                    <td className="px-5 py-3.5 tabular-nums text-slate-500">{formatCount(item.estimated_rows)}</td>
                    <td className="px-5 py-3.5 tabular-nums text-slate-500">{formatBytes(item.estimated_bytes)}</td>
                    <td className="px-5 py-3.5 tabular-nums text-slate-500">{item.policy_count}</td>
                    <td className="px-5 py-3.5"><ProtectionBadge enabled={item.rls_enabled} forced={item.rls_forced} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {tables.length === 0 && <div className="px-5 py-10 text-center text-xs text-slate-400">No tables match this search.</div>}
          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-5 py-3 text-[10px] text-slate-400">
            <span>{data.rls.page.total} application tables</span>
            <span>{data.objects.index_count} indexes</span>
          </div>
        </section>

        <div className="space-y-5">
          <section className={cn('rounded-2xl p-5 text-white shadow-sm', data.rls.complete ? 'bg-slate-950' : 'bg-rose-950')}>
            <div className="flex items-start justify-between">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-300">Release gate</p><h2 className="mt-2 text-lg font-bold">{data.rls.complete ? 'Tenant isolation enforced' : 'Protection needs attention'}</h2></div>
              {data.rls.complete ? <CheckCircle2 size={20} className="text-emerald-400" /> : <ShieldCheck size={20} className="text-rose-300" />}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">{data.rls.forced_table_count} of {data.rls.tenant_table_count} application tables have forced row-level security.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <CompactMetric label="Tables" value={String(data.objects.table_count)} />
              <CompactMetric label="Forced RLS" value={`${data.rls.forced_table_count}/${data.rls.tenant_table_count}`} />
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2"><LockKeyhole size={16} className="text-teal-700" /><h2 className="text-sm font-bold text-slate-900">Safe management boundary</h2></div>
            <ul className="mt-4 space-y-3 text-xs leading-5 text-slate-500">
              <BoundaryItem>Platform permission is required for every request.</BoundaryItem>
              <BoundaryItem>Catalog access is fixed, bounded, and read-only.</BoundaryItem>
              <BoundaryItem>Raw SQL, credentials, client addresses, and server paths are never exposed.</BoundaryItem>
            </ul>
          </section>

          <details className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <summary className="cursor-pointer list-none p-5 text-sm font-bold text-slate-900">Migration evidence <span className="float-right text-xs font-medium text-slate-400 group-open:hidden">Show</span></summary>
            <div className="border-t border-slate-100">
              {data.migrations.items.map((item) => (
                <div key={`${item.version}-${item.applied_at}`} className="flex items-center justify-between border-b border-slate-100 px-5 py-3 text-xs last:border-0">
                  <span className="font-mono font-semibold text-slate-700">Version {item.version}</span>
                  <span className="text-slate-400">{formatDate(item.applied_at)}</span>
                </div>
              ))}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, detail, tone }: { icon: typeof Database; label: string; value: string; detail: string; tone: 'teal' | 'blue' | 'violet' | 'amber' }) {
  const toneClass = tone === 'teal' ? 'bg-teal-50 text-teal-700' : tone === 'blue' ? 'bg-sky-50 text-sky-700' : tone === 'violet' ? 'bg-violet-50 text-violet-700' : 'bg-amber-50 text-amber-700';
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><span className={cn('grid h-10 w-10 place-items-center rounded-xl', toneClass)}><Icon size={18} /></span><p className="mt-5 truncate text-2xl font-bold tracking-tight text-slate-950">{value}</p><p className="mt-1 text-xs font-semibold text-slate-600">{label}</p><p className="mt-2 truncate text-[10px] text-slate-400">{detail}</p></div>;
}

function CompactMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-800 bg-slate-900 p-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p><p className="mt-1 text-lg font-bold text-white">{value}</p></div>;
}

function ProtectionBadge({ enabled, forced }: { enabled: boolean; forced: boolean }) {
  const safe = enabled && forced;
  return <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold', safe ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}><span className={cn('h-1.5 w-1.5 rounded-full', safe ? 'bg-emerald-500' : 'bg-rose-500')} />{safe ? 'Forced RLS' : enabled ? 'RLS not forced' : 'Unprotected'}</span>;
}

function BoundaryItem({ children }: { children: React.ReactNode }) {
  return <li className="flex gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" /><span>{children}</span></li>;
}

function DatabaseLoading() {
  return <div className="mx-auto w-full max-w-[1540px] animate-pulse p-4 sm:p-6 xl:p-8"><div className="h-4 w-36 rounded bg-slate-200" /><div className="mt-3 h-10 w-64 rounded bg-slate-200" /><div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-40 rounded-2xl border border-slate-200 bg-white" />)}</div><div className="mt-6 h-96 rounded-2xl border border-slate-200 bg-white" /></div>;
}

function DatabaseError({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return <div className="grid min-h-[70vh] place-items-center p-6"><div className="max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-700"><LockKeyhole size={22} /></span><h1 className="mt-4 text-lg font-bold text-slate-950">Database access is unavailable</h1><p className="mt-2 text-sm leading-6 text-slate-500">{message ?? 'A Platform administrator with database-read permission is required.'}</p><Button className="mt-5" size="sm" onClick={onRetry}><RefreshCw size={14} className="mr-1.5" />Try again</Button></div></div>;
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let amount = value;
  let unit = -1;
  do { amount /= 1024; unit += 1; } while (amount >= 1024 && unit < units.length - 1);
  return `${amount >= 10 ? amount.toFixed(0) : amount.toFixed(1)} ${units[unit]}`;
}

function formatCount(value: number) {
  return new Intl.NumberFormat('en-US', { notation: value >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
