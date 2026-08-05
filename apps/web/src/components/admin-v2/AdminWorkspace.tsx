'use client';

import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  MoreHorizontal,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, cn } from '@alumnicommons/ui';
import { ProfileBuilder } from './ProfileBuilder';
import type { AdminScope } from './types';

const copy = {
  platform: {
    eyebrow: 'AlumniCommons control center',
    title: 'Good evening, Riaz.',
    description: 'Govern identity, Networks, approved modules, and platform health from one trusted workspace.',
  },
  network: {
    eyebrow: 'Global Alumni Network',
    title: 'Network administration',
    description: 'Manage Sites, members, profile policy, roles, content models, and delegated modules.',
  },
  site: {
    eyebrow: 'Alumni Hub · Production',
    title: 'Site administration',
    description: 'Publish content, moderate participation, and shape the public experience for this Site.',
  },
};

const metrics = {
  platform: [
    { label: 'Active Networks', value: '24', delta: '+3 this quarter', icon: Network, tone: 'teal' },
    { label: 'Global accounts', value: '48,291', delta: '+8.4% growth', icon: Users, tone: 'blue' },
    { label: 'Verified Sites', value: '71', delta: '68 healthy', icon: Globe, tone: 'violet' },
    { label: 'Platform health', value: '99.98%', delta: 'All systems normal', icon: Activity, tone: 'green' },
  ],
  network: [
    { label: 'Network members', value: '12,482', delta: '+238 this month', icon: Users, tone: 'teal' },
    { label: 'Active Sites', value: '3', delta: 'All domains verified', icon: Globe, tone: 'blue' },
    { label: 'Profile completion', value: '84%', delta: '+5.2% this quarter', icon: TrendingUp, tone: 'violet' },
    { label: 'Pending reviews', value: '18', delta: '7 due today', icon: Clock, tone: 'green' },
  ],
  site: [
    { label: 'Published content', value: '328', delta: '12 this month', icon: FileText, tone: 'teal' },
    { label: 'Monthly visitors', value: '42.8k', delta: '+13.2% growth', icon: TrendingUp, tone: 'blue' },
    { label: 'Member activity', value: '8,241', delta: 'Last 30 days', icon: Users, tone: 'violet' },
    { label: 'Moderation queue', value: '8', delta: '3 need attention', icon: ShieldCheck, tone: 'green' },
  ],
} as const;

const activity = [
  { actor: 'Samira Khan', action: 'published profile schema v3.2', context: 'Global Alumni Network', time: '7 minutes ago', initials: 'SK', color: 'bg-violet-100 text-violet-700' },
  { actor: 'David Chen', action: 'scheduled “Founders Week 2026”', context: 'Alumni Hub', time: '28 minutes ago', initials: 'DC', color: 'bg-cyan-100 text-cyan-700' },
  { actor: 'System', action: 'verified custom domain', context: 'connect.alumni.org', time: '1 hour ago', initials: 'AC', color: 'bg-teal-100 text-teal-700' },
  { actor: 'Nadia Rahman', action: 'approved 14 member records', context: 'Membership workflow', time: '2 hours ago', initials: 'NR', color: 'bg-amber-100 text-amber-700' },
];

export function AdminWorkspace({ scope }: { scope: AdminScope }) {
  const [activityQuery, setActivityQuery] = useState('');
  const [noticeVisible, setNoticeVisible] = useState(true);
  const filteredActivity = activity.filter((item) => `${item.actor} ${item.action} ${item.context}`.toLowerCase().includes(activityQuery.toLowerCase()));
  const info = copy[scope];

  return (
    <div className="mx-auto w-full max-w-[1540px] p-4 sm:p-6 xl:p-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">{info.eyebrow}</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{info.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{info.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm"><Search size={14} className="mr-1.5" />View reports</Button>
          <Button size="sm"><Plus size={14} className="mr-1.5" />{scope === 'platform' ? 'Create Network' : scope === 'network' ? 'Invite members' : 'Create content'}</Button>
        </div>
      </div>

      {noticeVisible && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-teal-200 bg-gradient-to-r from-teal-50 to-cyan-50 p-4 sm:flex-row sm:items-center">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-600 text-white"><Sparkles size={17} /></span>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-teal-950">Phase 1 workspace is ready for review</p><p className="mt-0.5 text-xs text-teal-800/75">Profile inheritance now follows protected Platform base → Network policy → read-only Site rendering.</p></div>
          <button type="button" onClick={() => setNoticeVisible(false)} className="self-start text-xs font-semibold text-teal-800 hover:text-teal-950 sm:self-center">Dismiss</button>
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics[scope].map((metric) => <Metric key={metric.label} {...metric} />)}
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.5fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-sm font-bold text-slate-900">Recent activity</h2><p className="mt-1 text-xs text-slate-400">Security-relevant actions across your authorized scope.</p></div>
            <div className="relative"><Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" /><input value={activityQuery} onChange={(event) => setActivityQuery(event.target.value)} className="h-8 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-teal-500" placeholder="Filter activity" aria-label="Filter recent activity" /></div>
          </div>
          {filteredActivity.length ? (
            <div className="divide-y divide-slate-100">
              {filteredActivity.map((item) => (
                <div key={`${item.actor}-${item.time}`} className="flex items-start gap-3 p-4 transition-colors hover:bg-slate-50/70">
                  <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[10px] font-bold', item.color)}>{item.initials}</span>
                  <div className="min-w-0 flex-1"><p className="text-xs text-slate-700"><strong>{item.actor}</strong> {item.action}</p><p className="mt-1 truncate text-[11px] text-slate-400">{item.context}</p></div>
                  <span className="shrink-0 text-[10px] text-slate-400">{item.time}</span>
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label={`Actions for ${item.actor}`}><MoreHorizontal size={14} /></button>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid min-h-52 place-items-center p-8 text-center"><div><Search size={24} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-semibold text-slate-700">No activity found</p><p className="mt-1 text-xs text-slate-400">Try a different search phrase.</p></div></div>
          )}
          <div className="border-t border-slate-100 bg-slate-50 px-5 py-3"><button type="button" className="flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900">Open immutable audit log <ArrowRight size={12} /></button></div>
        </section>

        <section className="rounded-2xl bg-slate-950 p-5 text-white shadow-sm">
          <div className="flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-300">Environment health</p><h2 className="mt-2 text-lg font-bold">Production is healthy</h2></div><span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative h-3 w-3 rounded-full bg-emerald-400" /></span></div>
          <p className="mt-2 text-xs leading-5 text-slate-400">Tenant enforcement, content rendering, and background workers are operating within SLO.</p>
          <div className="mt-5 space-y-3">
            <HealthRow label="API availability" value="99.99%" />
            <HealthRow label="Database / RLS" value="Enforced" />
            <HealthRow label="Background jobs" value="42 ms" />
            <HealthRow label="Public renderer" value="118 ms" />
          </div>
          <button type="button" className="mt-5 flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"><span className="flex items-center gap-2"><Activity size={14} className="text-teal-400" />Open system health</span><ArrowRight size={13} /></button>
        </section>
      </div>

      {scope === 'site' && <ContentSnapshot />}

      <div className="my-8 border-t border-slate-200" />
      <ProfileBuilder mode={scope} />
    </div>
  );
}

function Metric({ label, value, delta, icon: Icon, tone }: { label: string; value: string; delta: string; icon: typeof Network; tone: 'teal' | 'blue' | 'violet' | 'green' }) {
  const toneClass = tone === 'teal' ? 'bg-teal-50 text-teal-700' : tone === 'blue' ? 'bg-sky-50 text-sky-700' : tone === 'violet' ? 'bg-violet-50 text-violet-700' : 'bg-emerald-50 text-emerald-700';
  return <div className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-start justify-between"><span className={cn('grid h-10 w-10 place-items-center rounded-xl', toneClass)}><Icon size={18} /></span><Badge variant="outline" className="border-slate-200 text-[9px] text-slate-500">LIVE</Badge></div><p className="mt-5 text-2xl font-bold tracking-tight text-slate-950">{value}</p><p className="mt-1 text-xs font-semibold text-slate-600">{label}</p><p className="mt-2 flex items-center gap-1 text-[10px] text-slate-400"><TrendingUp size={11} className="text-emerald-500" />{delta}</p></div>;
}

function HealthRow({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between border-b border-slate-800 pb-3 text-xs"><span className="text-slate-400">{label}</span><span className="flex items-center gap-1.5 font-semibold text-slate-200"><CheckCircle2 size={12} className="text-emerald-400" />{value}</span></div>;
}

function ContentSnapshot() {
  const items = [
    { title: 'Welcome to Alumni Hub', type: 'Page', status: 'Published', author: 'Nadia Rahman', updated: '12 min ago' },
    { title: 'Founders Week 2026', type: 'Event', status: 'Scheduled', author: 'David Chen', updated: '28 min ago' },
    { title: 'Mentorship applications', type: 'Form', status: 'Draft', author: 'Samira Khan', updated: '1 hr ago' },
  ];
  return <section id="posts" className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-slate-200 p-5"><div><h2 className="text-sm font-bold text-slate-900">Content workspace</h2><p className="mt-1 text-xs text-slate-400">Recent pages, posts, events, and forms.</p></div><Button size="sm"><Plus size={13} className="mr-1" />New</Button></div><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400"><tr><th className="px-5 py-3 font-semibold">Title</th><th className="px-5 py-3 font-semibold">Type</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Author</th><th className="px-5 py-3 font-semibold">Updated</th></tr></thead><tbody className="divide-y divide-slate-100">{items.map((item) => <tr key={item.title} className="hover:bg-slate-50"><td className="px-5 py-4 font-semibold text-slate-800">{item.title}</td><td className="px-5 py-4 text-slate-500">{item.type}</td><td className="px-5 py-4"><span className={cn('rounded-full px-2 py-1 text-[10px] font-semibold', item.status === 'Published' ? 'bg-emerald-50 text-emerald-700' : item.status === 'Scheduled' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700')}>{item.status}</span></td><td className="px-5 py-4 text-slate-500">{item.author}</td><td className="px-5 py-4 text-slate-400">{item.updated}</td></tr>)}</tbody></table></div><div className="border-t border-slate-100 bg-slate-50 px-5 py-3"><Link href="#content" className="flex items-center gap-1 text-xs font-semibold text-teal-700">Manage all content <ArrowRight size={12} /></Link></div></section>;
}

