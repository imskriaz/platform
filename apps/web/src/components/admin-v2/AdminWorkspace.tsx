'use client';

import { SiteLink as Link } from '@/components/SitePathProvider';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  Layers,
  Plug,
  Search,
  Users,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { cn, LoadingState, ErrorState } from '@alumnicommons/ui';
import {
  useAdminContext,
  useAdminAudit,
  useAdminDashboard,
  useApiInfo,
  usePlatformDatabaseReport,
  usePlatformDashboard,
  usePosts,
} from '@alumnicommons/api-client';
import { ProfileBuilder } from './ProfileBuilder';
import type { AdminScope } from './types';

const copy = {
  platform: {
    eyebrow: 'AlumniCommons control center',
    title: 'Platform administration',
    description: 'Govern identity, Networks, approved modules, and platform operations from one trusted workspace.',
  },
  network: {
    eyebrow: 'Network administration',
    title: 'Network administration',
    description: 'Manage Sites, members, profile policy, roles, content models, and delegated modules.',
  },
  site: {
    eyebrow: 'Site administration',
    title: 'Site administration',
    description: 'Publish content, moderate participation, and shape the public experience for this Site.',
  },
} as const;

export function AdminWorkspace({ scope, scopeId }: { scope: AdminScope; scopeId: string }) {
  const info = useApiInfo();
  const tenantName = scope === 'platform' ? 'AlumniCommons' : (info.data?.tenant_name ?? '');
  const infoCopy = copy[scope];

  return (
    <div className="mx-auto w-full max-w-[1540px] p-4 sm:p-6 xl:p-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">{tenantName || infoCopy.eyebrow}</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{infoCopy.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{infoCopy.description}</p>
        </div>
      </div>

      {scope === 'platform' ? <PlatformOverview /> : <ScopeOverview scope={scope} scopeId={scopeId} />}

      {scope !== 'platform' && <><div className="my-8 border-t border-slate-200" /><ProfileBuilder mode={scope} networkId={scope === 'network' ? scopeId : ''} /></>}
    </div>
  );
}

function PlatformOverview() {
  const dashboard = usePlatformDashboard();
  const report = usePlatformDatabaseReport();
  if (dashboard.isLoading) return <LoadingState message="Collecting Platform activity…" />;
  if (dashboard.error || !dashboard.data) {
    return <ErrorState title="Platform status unavailable" error={dashboard.error?.message ?? 'The Platform summary could not be loaded.'} onRetry={() => dashboard.refetch()} />;
  }
  const data = dashboard.data;
  return (
    <div className="mt-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={Users} label="Networks" value={String(data.network_count)} detail={`${data.member_network_count} with a member Site`} />
        <Metric icon={Globe} label="Sites" value={String(data.site_count)} detail={`${data.active_domain_count} active domains`} />
        <Metric icon={Users} label="Active members" value={String(data.active_member_count)} detail="Across all Networks" />
        <Metric icon={FileText} label="Published content" value={String(data.published_content_count)} detail="Across public and member Sites" />
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5">
            <h2 className="text-sm font-bold text-slate-900">Site role management</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Choose one primary Site per Network for the member product. Every other Site stays a public website; domain names never decide the role.</p>
          </div>
          <div className="flex gap-2 p-5">
            <Link href="/admin/networks" className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800">Manage Networks</Link>
            <Link href="/admin/sites" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">View Sites</Link>
          </div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 p-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Database operations</h2>
            <p className="mt-1 text-xs text-slate-400">Capacity, migrations, objects, and row-level security evidence.</p>
          </div>
          {report.data && <span className={cn('rounded-full px-2 py-1 text-[10px] font-semibold', report.data.rls.complete ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800')}>{report.data.rls.complete ? 'RLS verified' : 'Review required'}</span>}
          </div>
          <div className="p-5"><Link href="/admin/database" className="flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900">Open database workspace <ArrowRight size={12} /></Link></div>
        </section>
      </div>
    </div>
  );
}

function ScopeOverview({ scope, scopeId }: { scope: 'network' | 'site'; scopeId: string }) {
  const [activityQuery, setActivityQuery] = useState('');
  const dashboard = useAdminDashboard(scope, scopeId);
  const audit = useAdminAudit(scope, scopeId, 10);
  const access = useAdminContext();

  if (dashboard.isLoading) return <LoadingState message="Reading scope-safe summaries…" />;
  if (dashboard.error || !dashboard.data) {
    return <ErrorState title="Dashboard unavailable" error={dashboard.error?.message ?? 'The scope summary could not be loaded.'} onRetry={() => dashboard.refetch()} />;
  }
  const summary = dashboard.data;
  const metrics = scope === 'network'
    ? [
        { icon: Users, label: 'Active members', value: String(summary.active_member_count), detail: 'Root memberships' },
        { icon: Globe, label: 'Sites', value: String(summary.site_count), detail: 'In this Network' },
        { icon: FileText, label: 'Content items', value: String(summary.content_count), detail: `${summary.published_count} published` },
        { icon: Plug, label: 'Enabled modules', value: String(summary.enabled_module_count), detail: 'Approved installations' },
      ]
    : [
        { icon: FileText, label: 'Content items', value: String(summary.content_count), detail: `${summary.published_count} published` },
        { icon: CheckCircle2, label: 'Published', value: String(summary.published_count), detail: 'Live on this Site' },
        { icon: Clock, label: 'Pending comments', value: String(summary.pending_comment_count), detail: 'Awaiting moderation' },
        { icon: Plug, label: 'Enabled modules', value: String(summary.enabled_module_count), detail: 'Approved installations' },
      ];

  const entries = (audit.data?.items ?? []).filter((item) =>
    `${item.action_key} ${item.subject_type} ${item.subject_id ?? ''}`.toLowerCase().includes(activityQuery.toLowerCase()));

  return (
    <div className="mt-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => <Metric key={metric.label} {...metric} />)}
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.5fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent activity</h2>
              <p className="mt-1 text-xs text-slate-400">Security-relevant actions from the append-only audit log.</p>
            </div>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input value={activityQuery} onChange={(event) => setActivityQuery(event.target.value)} className="h-8 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-teal-500" placeholder="Filter activity" aria-label="Filter recent activity" />
            </div>
          </div>
          {audit.isLoading ? (
            <div className="p-5"><LoadingState message="Loading activity…" /></div>
          ) : entries.length ? (
            <div className="divide-y divide-slate-100">
              {entries.map((item) => (
                <div key={item.id} className="flex items-start gap-3 p-4 transition-colors hover:bg-slate-50/70">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-100 text-[10px] font-bold text-teal-700">
                    {(item.action_key.split('.')[0] ?? 'A').slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-700"><strong className="font-mono">{item.action_key}</strong>{item.subject_id ? ` on ${item.subject_type} ${item.subject_id}` : ` on ${item.subject_type}`}</p>
                    <p className="mt-1 truncate text-[11px] text-slate-400">Actor account {item.actor_account_id ?? 'system'}</p>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">{formatDateTime(item.created_at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid min-h-52 place-items-center p-8 text-center">
              <div>
                <Search size={24} className="mx-auto text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-700">No activity recorded yet</p>
                <p className="mt-1 text-xs text-slate-400">Administrative actions will appear here as they happen.</p>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-slate-950 p-5 text-white shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-300">Scope status</p>
              <h2 className="mt-2 text-lg font-bold capitalize">{scope} · {scopeId}</h2>
            </div>
            <span className={cn('relative flex h-3 w-3', summary ? '' : 'opacity-30')}>
              <span className={cn('relative h-3 w-3 rounded-full', summary ? 'bg-emerald-400' : 'bg-slate-500')} />
            </span>
          </div>
          <div className="mt-5 space-y-3">
            <StatusRow label="Granted capabilities" value={String(access.data?.capabilities.length ?? 0)} ok />
            <StatusRow label="Last audited action" value={summary.last_audit_at ? formatDateTime(summary.last_audit_at) : 'None yet'} ok={Boolean(summary.last_audit_at)} />
            <StatusRow label="Pending comments" value={String(summary.pending_comment_count)} ok={summary.pending_comment_count === 0} />
          </div>
        </section>
      </div>

      {scope === 'site' && <ContentSnapshot />}
    </div>
  );
}

function ContentSnapshot() {
  const posts = usePosts();
  const items = (posts.data ?? []).slice(0, 5);
  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 p-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Content workspace</h2>
          <p className="mt-1 text-xs text-slate-400">Recent posts on this Site.</p>
        </div>
        <Link href="/content" className="flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900">
          Manage all content <ArrowRight size={12} />
        </Link>
      </div>
      {posts.isLoading ? (
        <div className="p-5"><LoadingState message="Loading content…" /></div>
      ) : items.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Title</th>
                <th className="px-5 py-3 font-semibold">Type</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Author</th>
                <th className="px-5 py-3 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-5 py-4 font-semibold text-slate-800">{item.title}</td>
                  <td className="px-5 py-4 capitalize text-slate-500">{item.type_key}</td>
                  <td className="px-5 py-4">
                    <span className={cn('rounded-full px-2 py-1 text-[10px] font-semibold capitalize', item.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>{item.status}</span>
                  </td>
                  <td className="px-5 py-4 text-slate-500">{item.author || '—'}</td>
                  <td className="px-5 py-4 text-slate-400">{item.updated_at ? formatDateTime(item.updated_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid min-h-32 place-items-center p-8 text-center">
          <div>
            <Layers size={22} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">No content yet</p>
            <p className="mt-1 text-xs text-slate-400">Create the first post from the content workspace.</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Metric({ icon: Icon, label, value, detail }: { icon: typeof Users; label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-700"><Icon size={18} /></span>
      <p className="mt-5 text-2xl font-bold tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 text-xs font-semibold text-slate-600">{label}</p>
      <p className="mt-2 text-[10px] text-slate-400">{detail}</p>
    </div>
  );
}

function StatusRow({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-800 pb-3 text-xs">
      <span className="text-slate-400">{label}</span>
      <span className="flex items-center gap-1.5 font-semibold text-slate-200">
        {ok ? <CheckCircle2 size={12} className="text-emerald-400" /> : <XCircle size={12} className="text-amber-400" />}
        {value}
      </span>
    </div>
  );
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
