"use client";

import React, { useEffect, useState } from "react";
import {
  BadgeCheck, Banknote, BarChart3, Bell, Boxes, Building2, Calendar, ChevronLeft, ChevronRight, ClipboardList,
  Database, Droplet, ExternalLink, FileSpreadsheet, FileText, Flag, Gauge, Gift, GraduationCap, IdCard,
  Landmark, LayoutDashboard, LifeBuoy, LayoutGrid, Menu as MenuIcon, MessageSquare, Monitor, Moon,
  MoonStar, Palette, Percent, Plus, Scale, Settings, ShieldCheck, Sun, Tag, Target, Upload, Users,
  Users2, Vote, X, Briefcase, Clock, PanelsTopLeft, Globe, Languages, BookOpen, Sparkles, ScanText, Gamepad2,
} from "lucide-react";
import { useApp, scopesFor } from "./store";
import { BadgeCount, PersonaMenu, AppearanceMenu, SiteSwitcher } from "./site-shell";
import { Avatar, Btn, Menu, MenuItem, Pill, Tooltip, cx } from "./ui";
import type { Scope } from "./types";

/* ---------------- nav model ---------------- */

export interface NavItem { key: string; label: string; to: string; icon: React.ElementType; badge?: string; exact?: boolean }
export interface NavGroup { key: string; label: string; items: NavItem[] }

export const SITE_NAV: NavGroup[] = [
  { key: "overview", label: "Overview", items: [
    { key: "dashboard", label: "Dashboard", to: "/admin", icon: LayoutDashboard, exact: true },
  ]},
  { key: "content", label: "Content", items: [
    { key: "posts", label: "Posts", to: "/admin/posts", icon: FileText },
    { key: "pages", label: "Pages", to: "/admin/pages", icon: BookOpen },
    { key: "media", label: "Media", to: "/admin/media", icon: Upload },
    { key: "comments", label: "Comments", to: "/admin/comments", icon: MessageSquare, badge: "4" },
  ]},
  { key: "people", label: "People", items: [
    { key: "members", label: "Members", to: "/admin/members", icon: Users },
    { key: "idcards", label: "ID cards", to: "/admin/id-cards", icon: IdCard },
    { key: "forms", label: "Forms", to: "/admin/forms", icon: ClipboardList },
  ]},
  { key: "modules", label: "Site modules", items: [
    { key: "events", label: "Events & tickets", to: "/admin/events", icon: Calendar },
    { key: "courses", label: "Courses", to: "/admin/courses", icon: GraduationCap },
    { key: "games", label: "Games arcade", to: "/admin/games", icon: Gamepad2 },
    { key: "ads", label: "Ads & sponsorships", to: "/admin/ads", icon: Tag },
    { key: "payments", label: "Payments", to: "/admin/payments", icon: Banknote, badge: "1" },
    { key: "butex", label: "BUTEX results sync", to: "/admin/butex-sync", icon: ScanText, badge: "2" },
    { key: "documents", label: "Documents", to: "/admin/documents", icon: FileSpreadsheet },
    { key: "points", label: "Points & levels", to: "/admin/points", icon: Sparkles },
    { key: "bloodbank", label: "Blood bank", to: "/admin/blood-bank", icon: Droplet },
    { key: "support", label: "Support desk", to: "/admin/support", icon: LifeBuoy, badge: "2" },
  ]},
  { key: "appearance", label: "Appearance", items: [
    { key: "customiser", label: "Customiser", to: "/admin/customiser", icon: Palette },
    { key: "themes", label: "Themes", to: "/admin/themes", icon: PanelsTopLeft },
  ]},
  { key: "extend", label: "Extend", items: [
    { key: "plugins", label: "Plugins", to: "/admin/plugins", icon: Boxes },
    { key: "languages", label: "Languages", to: "/admin/languages", icon: Languages },
  ]},
  { key: "settings", label: "Settings", items: [
    { key: "settings", label: "Settings", to: "/admin/settings", icon: Settings },
  ]},
];

export const NETWORK_NAV: NavGroup[] = [
  { key: "overview", label: "Overview", items: [
    { key: "n-dash", label: "Dashboard", to: "/admin/network", icon: LayoutDashboard, exact: true },
  ]},
  { key: "sites", label: "Chapters & sites", items: [
    { key: "n-sites", label: "Sites", to: "/admin/network/sites", icon: Building2 },
  ]},
  { key: "people", label: "People", items: [
    { key: "n-people", label: "People", to: "/admin/network/people", icon: Users },
    { key: "n-roles", label: "Roles", to: "/admin/network/roles", icon: ShieldCheck },
    { key: "n-mtypes", label: "Member types", to: "/admin/network/member-types", icon: Users2 },
    { key: "n-fields", label: "Profile fields", to: "/admin/network/profile-fields", icon: ClipboardList },
    { key: "n-memberships", label: "Memberships & plans", to: "/admin/network/memberships", icon: BadgeCheck },
  ]},
  { key: "governance", label: "Governance", items: [
    { key: "n-committees", label: "Committees", to: "/admin/network/committees", icon: Landmark },
    { key: "n-structure", label: "Positions & structure", to: "/admin/network/committee-structure", icon: Scale },
    { key: "n-meetings", label: "Meetings", to: "/admin/network/meetings", icon: Calendar },
    { key: "n-elections", label: "Elections & votes", to: "/admin/network/elections", icon: Vote },
  ]},
  { key: "finance", label: "Finance", items: [
    { key: "n-finance", label: "Financial tracker", to: "/admin/network/finance", icon: Gauge, exact: true },
    { key: "n-reports", label: "Reports", to: "/admin/network/finance/reports", icon: BarChart3 },
    { key: "n-proposals", label: "Proposals", to: "/admin/network/finance/proposals", icon: FileText },
    { key: "n-budgets", label: "Budgets", to: "/admin/network/finance/budgets", icon: Target },
    { key: "n-ledger", label: "Ledger", to: "/admin/network/finance/ledger", icon: Banknote },
    { key: "n-accounts", label: "Accounts", to: "/admin/network/finance/accounts", icon: Landmark },
    { key: "n-companies", label: "Companies", to: "/admin/network/finance/companies", icon: Building2 },
  ]},
  { key: "programs", label: "Programmes", items: [
    { key: "n-jobs", label: "Jobs", to: "/admin/network/jobs", icon: Briefcase },
    { key: "n-apps", label: "Applications", to: "/admin/network/applications", icon: ClipboardList },
    { key: "n-groups", label: "Groups", to: "/admin/network/groups", icon: Users },
    { key: "n-reports", label: "Report moderation", to: "/admin/network/reports", icon: Flag, badge: "2" },
    { key: "n-mentorship", label: "Mentorship", to: "/admin/network/mentorship", icon: GraduationCap },
    { key: "n-shop", label: "Shop & payments", to: "/admin/network/shop", icon: Gift },
  ]},
  { key: "extend", label: "Extend", items: [
    { key: "n-plugins", label: "Plugins", to: "/admin/network/plugins", icon: Boxes },
    { key: "n-themes", label: "Themes", to: "/admin/network/themes", icon: PanelsTopLeft },
    { key: "n-langs", label: "Languages", to: "/admin/network/languages", icon: Languages },
  ]},
  { key: "settings", label: "Settings", items: [
    { key: "n-settings", label: "Settings", to: "/admin/network/settings", icon: Settings },
  ]},
];

export const PLATFORM_NAV: NavGroup[] = [
  { key: "overview", label: "Overview", items: [
    { key: "p-dash", label: "Dashboard", to: "/admin/platform", icon: LayoutDashboard, exact: true },
  ]},
  { key: "tenants", label: "Networks", items: [
    { key: "p-networks", label: "Networks", to: "/admin/platform/networks", icon: Globe },
    { key: "p-sites", label: "Sites", to: "/admin/platform/sites", icon: Building2 },
    { key: "p-subs", label: "Network subscriptions", to: "/admin/platform/network-subscriptions", icon: FileSpreadsheet },
  ]},
  { key: "people", label: "People", items: [
    { key: "p-users", label: "Users", to: "/admin/platform/users", icon: Users },
    { key: "p-roles", label: "Roles", to: "/admin/platform/roles", icon: ShieldCheck },
    { key: "p-mtypes", label: "Member types", to: "/admin/platform/member-types", icon: Users2 },
    { key: "p-fields", label: "Profile fields", to: "/admin/platform/profile-fields", icon: ClipboardList },
  ]},
  { key: "ops", label: "Operations", items: [
    { key: "p-tasks", label: "Task queue", to: "/admin/platform/tasks", icon: Clock },
    { key: "p-db", label: "Database", to: "/admin/platform/database", icon: Database },
  ]},
  { key: "extend", label: "Extend", items: [
    { key: "p-plugins", label: "Plugins", to: "/admin/platform/plugins", icon: Boxes },
    { key: "p-themes", label: "Themes", to: "/admin/platform/themes", icon: PanelsTopLeft },
    { key: "p-langs", label: "Languages", to: "/admin/platform/languages", icon: Languages },
  ]},
  { key: "settings", label: "Settings", items: [
    { key: "p-settings", label: "Settings", to: "/admin/platform/settings", icon: Settings },
  ]},
];

function ScopeSwitcher() {
  const { navigate, persona, path, site, network } = useApp();
  const allowed = scopesFor(persona);
  const scope = path.startsWith("/admin/platform") ? "platform" : path.startsWith("/admin/network") ? "network" : "site";
  const activeScope = allowed.includes(scope as Scope) ? (scope as Scope) : allowed[0];
  const hint = scope === "platform" ? "All networks" : scope === "network" ? network.name : site.name;
  const SCOPES: { key: Scope; label: string; hint: string; dash: string }[] = [
    { key: "site", label: "Site", hint: site.name, dash: "/admin" },
    { key: "network", label: "Network", hint: network.name, dash: "/admin/network" },
    { key: "platform", label: "Platform", hint: "All networks", dash: "/admin/platform" },
  ];
  return (
    <div className="flex items-center gap-2">
      <div role="group" aria-label="Scope" className="flex items-center rounded-lg border p-0.5" style={{ borderColor: "var(--adm-bar-border)", background: "var(--adm-bar-2)" }}>
        {SCOPES.filter((s) => allowed.includes(s.key)).map((s) => (
          <button key={s.key} type="button" onClick={() => navigate(s.dash)} aria-pressed={activeScope === s.key}
            className="t-anim rounded-md px-2.5 py-1 text-[12px] font-bold"
            style={{ color: activeScope === s.key ? "var(--st-accent)" : "var(--adm-bar-text-2)", background: activeScope === s.key ? "var(--adm-nav-active)" : "transparent" }}>
            {s.label}
          </button>
        ))}
      </div>
      <span className="hidden min-w-0 truncate text-[12px] font-medium xl:block" style={{ color: "var(--adm-bar-text-2)" }}>{hint}</span>
    </div>
  );
}

function useScopeFromPath(): Scope {
  const { path } = useApp();
  if (path.startsWith("/admin/platform")) return "platform";
  if (path.startsWith("/admin/network")) return "network";
  return "site";
}
void useScopeFromPath;

export function AdminToolbar({ scope, onOpenNav }: { scope: Scope; onOpenNav: () => void }) {
  const { navigate, noticeList, setAnnotations, annotations } = useApp();
  const unread = noticeList.filter((n) => !n.read).length;
  return (
    <div className="sticky top-0 z-40 flex h-12 items-center gap-2 border-b px-3 lg:px-4" style={{ background: "var(--adm-bar)", borderColor: "var(--adm-bar-border)" }}>
      <button type="button" aria-label="Open navigation" onClick={onOpenNav} className="t-anim grid h-9 w-9 place-items-center rounded-md text-[var(--adm-bar-text)] hover:bg-white/10 lg:hidden">
        <MenuIcon size={18} aria-hidden />
      </button>
      <button type="button" onClick={() => navigate("/admin")} className="flex shrink-0 items-center gap-2" aria-label="Platform admin home">
        <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
          <GraduationCap size={15} />
        </span>
        <span className="hidden text-[13.5px] font-bold text-white sm:block">Alumni Platform</span>
      </button>

      {/* site switcher after the logo — admin can manage another chapter without leaving the console */}
      <span aria-hidden className="hidden h-5 w-px lg:block" style={{ background: "var(--adm-bar-border)" }} />
      <div className="hidden items-center lg:flex">
        <SiteSwitcher dark />
      </div>

      <div className="mx-1 hidden h-5 w-px sm:block" style={{ background: "var(--adm-bar-border)" }} />

      <ScopeSwitcher />

      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        <Btn variant="quiet" size="sm" className="hidden text-[var(--adm-bar-text-2)] hover:bg-white/10 hover:text-white lg:inline-flex" icon={<ExternalLink size={13} aria-hidden />} onClick={() => navigate("/")}>View site</Btn>

        <Menu width={330} trigger={
          <button type="button" aria-label={`Notifications, ${unread} unread`} className="t-anim relative grid h-9 w-9 place-items-center rounded-md text-[var(--adm-bar-text)] hover:bg-white/10">
            <Bell size={16} aria-hidden />
            {unread > 0 && <BadgeCount>{unread}</BadgeCount>}
          </button>
        }>
          {() => (
            <div className="max-h-80 overflow-y-auto">
              {noticeList.slice(0, 5).map((n) => (
                <div key={n.id} className="flex items-start gap-2.5 border-b px-3.5 py-2.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <Avatar name={n.title} hue={n.hue} size={28} />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{n.title}</p>
                    <p className="text-[11.5px] text-[var(--st-text-2)]">{n.date}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Menu>

        <Menu width={230} trigger={
          <button type="button" aria-label="Help" className="t-anim grid h-9 w-9 place-items-center rounded-md text-[var(--adm-bar-text)] hover:bg-white/10">
            <LifeBuoy size={16} aria-hidden />
          </button>
        }>
          {(close) => (
            <div className="flex flex-col">
              <MenuItem onClick={() => { navigate("/design-system"); close(); }} icon={<Palette size={14} />}>Design system</MenuItem>
              <MenuItem onClick={() => { setAnnotations(!annotations); close(); }} icon={<Tag size={14} />}>{annotations ? "Hide annotations" : "Show annotations"}</MenuItem>
              <MenuItem onClick={() => { navigate("/admin/platform/tasks"); close(); }} icon={<Clock size={14} />}>Task queue</MenuItem>
              <MenuItem onClick={() => { navigate("/admin/platform/database"); close(); }} icon={<Database size={14} />}>Database</MenuItem>
            </div>
          )}
        </Menu>

        <div className="hidden items-center gap-1.5 sm:flex">
          <AppearanceMenu />
        </div>
        <PersonaMenu dark />
      </div>
    </div>
  );
}

/* ---------------- left nav ---------------- */

function isActiveItem(path: string, item: NavItem): boolean {
  if (item.exact) return path === item.to;
  return path === item.to || path.startsWith(item.to + "/") || path.startsWith(item.to + "-");
}

function NavTree({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const { path, navigate } = useApp();
  return (
    <nav aria-label="Administration" className="flex flex-col gap-4 py-3">
      {groups.map((g) => (
        <div key={g.key}>
          <p className="px-4 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: "var(--adm-nav-text-2)" }}>{g.label}</p>
          <ul className="mx-2 flex flex-col gap-0.5">
            {g.items.map((item) => {
              const active = isActiveItem(path, item);
              const Icon = item.icon;
              return (
                <li key={item.key}>
                  <button type="button" onClick={() => { navigate(item.to); onNavigate?.(); }} aria-current={active ? "page" : undefined}
                    className="t-anim flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-left text-[13px] font-semibold"
                    style={{ color: active ? "var(--st-accent)" : "var(--adm-nav-text)", background: active ? "var(--adm-nav-active)" : "transparent" }}
                    onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = "var(--adm-nav-hover)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = active ? "var(--adm-nav-active)" : "transparent"; }}>
                    <Icon size={15} aria-hidden className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.badge && <span className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold" style={{ background: "var(--st-danger)", color: "white" }}>{item.badge}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/* ---------------- admin shell ---------------- */

export function AdminShell({ children, scope }: { children: React.ReactNode; scope: Scope }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { path, designIsDirty, navigate } = useApp();
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setMobileOpen(false);
  }

  const groups = scope === "platform" ? PLATFORM_NAV : scope === "network" ? NETWORK_NAV : SITE_NAV;

  return (
    <div className="adm-surface min-h-screen" style={{ background: "var(--st-page)" }}>
      <a href="#main" className="skip-link">Skip to content</a>
      <AdminToolbar scope={scope} onOpenNav={() => setMobileOpen(true)} />

      <div className="flex min-h-[calc(100vh-48px)]">
        {/* desktop nav */}
        <aside className="sticky top-12 hidden h-[calc(100vh-48px)] shrink-0 overflow-y-auto border-r lg:block" style={{ width: collapsed ? 56 : 220, borderColor: "var(--adm-nav-border)", background: "var(--adm-nav)", transition: "width var(--st-duration) ease" }}>
          <div className="flex items-center justify-between px-2 py-2">
            {!collapsed && <span className="sr-only">Administration navigation</span>}
            <button type="button" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} onClick={() => setCollapsed((c) => !c)}
              className="t-anim ml-auto grid h-7 w-7 place-items-center rounded-md text-[var(--adm-nav-text-2)] hover:bg-white/10">
              {collapsed ? <ChevronRight size={14} aria-hidden /> : <ChevronLeft size={14} aria-hidden />}
            </button>
          </div>
          {collapsed ? (
            <nav aria-label="Administration" className="flex flex-col gap-1 px-2 pb-4">
              {groups.flatMap((g) => g.items).map((item) => {
                const active = isActiveItem(path, item);
                const Icon = item.icon;
                return (
                  <Tooltip key={item.key} label={item.label} side="bottom">
                    <button type="button" onClick={() => navigate(item.to)} aria-label={item.label} aria-current={active ? "page" : undefined}
                      className="t-anim grid h-9 w-9 place-items-center rounded-md"
                      style={{ color: active ? "var(--st-accent)" : "var(--adm-nav-text)", background: active ? "var(--adm-nav-active)" : "transparent" }}>
                      <Icon size={16} aria-hidden />
                    </button>
                  </Tooltip>
                );
              })}
            </nav>
          ) : (
            <NavTree groups={groups} />
          )}
          {!collapsed && (
            <div className="mx-3 mb-4 rounded-lg border p-3" style={{ borderColor: "var(--adm-nav-border)", background: "var(--adm-nav-hover)" }}>
              <p className="text-[11px] font-semibold" style={{ color: "var(--adm-nav-text)" }}>Quick access</p>
              <p className="mt-1 text-[11px] leading-relaxed" style={{ color: "var(--adm-nav-text-2)" }}>Switch personas from the avatar menu to preview every role.</p>
            </div>
          )}
        </aside>

        {/* mobile drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <button type="button" aria-label="Close navigation" className="fade-in absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
            <div className="anim-pop absolute inset-y-0 left-0 flex w-[264px] flex-col overflow-y-auto shadow-xl" style={{ background: "var(--adm-nav)" }}>
              <div className="flex h-12 items-center justify-between border-b px-3" style={{ borderColor: "var(--adm-nav-border)" }}>
                <span className="text-[13px] font-bold text-white">Menu</span>
                <button type="button" aria-label="Close" onClick={() => setMobileOpen(false)} className="grid h-8 w-8 place-items-center rounded-md text-[var(--adm-bar-text-2)] hover:bg-white/10">
                  <X size={16} aria-hidden />
                </button>
              </div>
              <NavTree groups={groups} onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        )}

        {/* main */}
        <main id="main" className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-[1200px] p-4 lg:p-6">
            {children}
          </div>
          <div className="px-4 pb-6 lg:px-6">
            <p className="text-[11.5px]" style={{ color: "var(--st-muted)" }}>Alumni Platform admin · every screen shares one design system {designIsDirty ? "· unsaved customiser draft" : ""}</p>
          </div>
        </main>
      </div>
    </div>
  );
}

/* ---------------- admin page header ---------------- */

/** Compact single-line admin header: title + inline description + actions on one row — no separate title/description rows. */
export function AdminPage({ title, description, breadcrumb, actions, children, tabs }: {
  title: string; description?: string; breadcrumb?: { label: string; to?: string }[];
  actions?: React.ReactNode; children: React.ReactNode; tabs?: React.ReactNode;
}) {
  const { navigate } = useApp();
  return (
    <div className="flex flex-col gap-3.5">
      {breadcrumb && breadcrumb.length > 0 && (
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          {breadcrumb.map((b, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span aria-hidden style={{ color: "var(--st-muted)" }}>/</span>}
              {b.to ? (
                <button type="button" onClick={() => navigate(b.to!)} className="font-medium text-[var(--st-text-2)] hover:text-[var(--st-accent)] hover:underline">{b.label}</button>
              ) : (
                <span className="font-semibold" style={{ color: "var(--st-text)" }} aria-current="page">{b.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b pb-3" style={{ borderColor: "var(--st-border)" }}>
        <h1 className="text-[16.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{title}</h1>
        {description && <p className="min-w-0 flex-1 basis-[200px] truncate text-[12.5px]" style={{ color: "var(--st-muted)" }}>{description}</p>}
        {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs}
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}
