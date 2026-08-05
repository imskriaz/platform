'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Network,
  Paintbrush,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { cn } from '@alumnicommons/ui';
import type { AdminNavItem, AdminScope } from './types';

const scopeMeta: Record<AdminScope, { eyebrow: string; name: string; initials: string }> = {
  platform: { eyebrow: 'Platform administration', name: 'AlumniCommons', initials: 'AC' },
  network: { eyebrow: 'Network administration', name: 'Global Alumni Network', initials: 'GN' },
  site: { eyebrow: 'Site administration', name: 'Alumni Hub', initials: 'AH' },
};

function navFor(scope: AdminScope, scopeId?: string): AdminNavItem[] {
  const base = scope === 'platform'
    ? '/admin/platform'
    : scope === 'network'
      ? `/admin/network/${scopeId ?? 'global-alumni'}`
      : `/admin/site/${scopeId ?? 'alumni-hub'}`;

  if (scope === 'platform') {
    return [
      { label: 'Overview', href: base, icon: LayoutDashboard },
      { label: 'Networks', href: `${base}#networks`, icon: Network, badge: '24' },
      { label: 'Global users', href: `${base}#users`, icon: Users },
      { label: 'Profile base', href: `${base}#profile-schema`, icon: BookOpen },
      { label: 'Approved modules', href: `${base}#modules`, icon: Plug },
      { label: 'Audit & health', href: `${base}#health`, icon: Activity },
      { label: 'Platform settings', href: `${base}#settings`, icon: Settings },
    ];
  }

  if (scope === 'network') {
    return [
      { label: 'Overview', href: base, icon: LayoutDashboard },
      { label: 'Sites', href: `${base}#sites`, icon: Globe, badge: '3' },
      { label: 'Members', href: `${base}#members`, icon: Users },
      { label: 'Profile builder', href: `${base}#profile-builder`, icon: BookOpen },
      { label: 'Content types', href: `${base}#content`, icon: FileText },
      { label: 'Roles & access', href: `${base}#roles`, icon: ShieldCheck },
      { label: 'Modules', href: `${base}#modules`, icon: Plug },
      { label: 'Network settings', href: `${base}#settings`, icon: Settings },
    ];
  }

  return [
    { label: 'Overview', href: base, icon: LayoutDashboard },
    { label: 'Posts', href: `${base}#posts`, icon: FileText },
    { label: 'Pages', href: `${base}#pages`, icon: BookOpen },
    { label: 'Media', href: `${base}#media`, icon: Globe },
    { label: 'Comments', href: `${base}#comments`, icon: MessageSquare, badge: '8' },
    { label: 'Members', href: `${base}#members`, icon: Users },
    { label: 'Appearance', href: `${base}#appearance`, icon: Paintbrush },
    { label: 'Profile policy', href: `${base}#profile-policy`, icon: ShieldCheck },
    { label: 'Site settings', href: `${base}#settings`, icon: Settings },
  ];
}

export function AdminShell({
  scope,
  scopeId,
  children,
}: {
  scope: AdminScope;
  scopeId?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const nav = navFor(scope, scopeId);
  const meta = scopeMeta[scope];

  function changeScope(value: string) {
    if (value === 'platform') router.push('/admin/platform');
    if (value === 'network') router.push('/admin/network/global-alumni');
    if (value === 'site') router.push('/admin/site/alumni-hub');
  }

  const sidebar = (
    <>
      <div className="flex h-16 items-center border-b border-slate-800 px-4">
        <Link href="/admin/platform" className="flex min-w-0 items-center gap-3 text-white">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-500 text-xs font-bold shadow-lg shadow-teal-950/30">AC</span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">AlumniCommons</span>
              <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">Control center</span>
            </span>
          )}
        </Link>
        <button
          type="button"
          className="ml-auto hidden h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white lg:grid"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        <button type="button" onClick={() => setMobileOpen(false)} className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-slate-300 lg:hidden" aria-label="Close menu">
          <X size={18} />
        </button>
      </div>

      {!collapsed && (
        <div className="mx-3 mt-4 rounded-xl border border-slate-700 bg-slate-800/80 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">{meta.eyebrow}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-700 text-[10px] font-bold text-teal-300">{meta.initials}</span>
            <span className="truncate text-xs font-semibold text-white">{meta.name}</span>
          </div>
        </div>
      )}

      <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3" aria-label={`${scope} administration`}>
        {nav.map((item) => {
          const active = item.href === pathname;
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              title={collapsed ? item.label : undefined}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'group flex h-10 items-center rounded-lg px-3 text-sm font-medium transition-colors',
                active ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-800 hover:text-white',
                collapsed && 'justify-center px-0',
              )}
            >
              <Icon size={17} className="shrink-0" />
              {!collapsed && <span className="ml-3 truncate">{item.label}</span>}
              {!collapsed && item.badge && <span className="ml-auto rounded-full bg-slate-700 px-2 py-0.5 text-[10px] text-slate-200 group-hover:bg-slate-600">{item.badge}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-3">
        <div className={cn('flex items-center gap-3 rounded-xl p-2 text-white', collapsed && 'justify-center')}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-xs font-bold text-slate-950">RM</span>
          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold">Riaz Mahmud</span>
              <span className="block truncate text-[11px] text-slate-400">Platform owner</span>
            </span>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-full min-h-0 bg-slate-100 text-slate-950">
      <aside className={cn('hidden h-full shrink-0 flex-col bg-slate-950 transition-[width] duration-200 lg:flex', collapsed ? 'w-[72px]' : 'w-64')}>
        {sidebar}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />
          <aside className="relative z-10 flex h-full w-[286px] flex-col bg-slate-950 shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-16 shrink-0 items-center border-b border-slate-200 bg-white px-4 shadow-sm shadow-slate-200/30 sm:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="mr-3 grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 lg:hidden" aria-label="Open navigation">
            <Menu size={18} />
          </button>
          <div className="relative hidden sm:block">
            <select
              aria-label="Change administration scope"
              value={scope}
              onChange={(event) => changeScope(event.target.value)}
              className="h-9 appearance-none rounded-lg border border-slate-200 bg-slate-50 py-0 pl-3 pr-9 text-xs font-semibold text-slate-700 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            >
              <option value="platform">Platform · AlumniCommons</option>
              <option value="network">Network · Global Alumni</option>
              <option value="site">Site · Alumni Hub</option>
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-3 top-3 text-slate-400" />
          </div>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="ml-0 flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-left text-sm text-slate-400 hover:border-slate-300 sm:ml-4 sm:max-w-md"
          >
            <Search size={15} />
            <span className="truncate">Search settings, members, content…</span>
            <kbd className="ml-auto hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 md:block">⌘ K</kbd>
          </button>
          <button type="button" className="relative ml-3 grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Notifications">
            <Bell size={17} />
            <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full border-2 border-white bg-rose-500" />
          </button>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>

      {commandOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-950/45 px-4 pt-[12vh] backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Command search">
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center border-b border-slate-200 px-4">
              <Search size={18} className="text-slate-400" />
              <input autoFocus className="h-14 flex-1 border-0 px-3 text-sm outline-none" placeholder="Search AlumniCommons administration…" />
              <button type="button" onClick={() => setCommandOpen(false)} className="rounded-md border border-slate-200 px-2 py-1 text-[10px] text-slate-500">ESC</button>
            </div>
            <div className="p-3">
              <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Quick destinations</p>
              {nav.slice(0, 4).map((item) => (
                <Link key={item.label} href={item.href} onClick={() => setCommandOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100">
                  <item.icon size={16} className="text-teal-600" /> {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
