"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award, Bell, BookOpen, BookUser, Bookmark, Briefcase, Calendar, ChevronDown, Download, Droplet, FileCheck2, FileText, FolderOpen, Gamepad2, Gift, GraduationCap,
  HandCoins, Handshake, Hash, Home, Landmark, LayoutGrid, LifeBuoy, Lightbulb, Mail, MapPin, MessageSquare, Monitor, Moon, MoreHorizontal, Newspaper, PenSquare, Plus, Search, Settings, SlidersHorizontal, Sparkles,
  Sun, Users, UserRound, Wallet, Building2, IdCard, Newspaper as NewsIcon,
} from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, Menu, MenuItem, Pill, Rating, Tooltip, cx, inputBase, useClickAway } from "./ui";
import { groupByKind, searchAll, suggestedHits, type HitKind } from "./search";
import { CallOverlay, FloatingChat } from "./chat";
import { CreateFlows, openCreate } from "./create-flows";
import type { HighlightKind } from "./types";

/* ---------------- LinkedIn-style profile frames ---------------- */

export const HIGHLIGHT_OPTIONS: { key: HighlightKind; label: string; hint: string; color: string }[] = [
  { key: "open-to-work", label: "Open to work", hint: "Green frame — recruiters and members see you're looking", color: "#2e7d32" },
  { key: "hiring", label: "Hiring", hint: "Blue frame — you're recruiting for your team", color: "#1d6fd2" },
  { key: "new-position", label: "New position", hint: "Violet frame — celebrate a new role", color: "#7c5cd6" },
  { key: "celebration", label: "Celebrating", hint: "Gold frame — anniversary or milestone", color: "#c99414" },
];

export function highlightColor(kind?: HighlightKind): string | null {
  if (!kind || kind === "none") return null;
  return HIGHLIGHT_OPTIONS.find((h) => h.key === kind)?.color ?? null;
}

export function frameShadow(kind?: HighlightKind): React.CSSProperties {
  const color = highlightColor(kind);
  if (!color) return {};
  return { boxShadow: `0 0 0 2.5px var(--st-surface), 0 0 0 5px ${color}` };
}

function HighlightMenu() {
  const { currentMember, setHighlight, toast, signedIn, navigate } = useApp();
  const active = currentMember?.highlight ?? "none";
  const color = highlightColor(active);
  if (!signedIn) return null;
  return (
    <Menu width={272} trigger={
      <button type="button" aria-label="Profile frame — highlight your profile" title="Profile frame"
        className="t-anim grid h-10 w-10 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]"
        style={color ? frameShadow(active) : undefined}>
        <Sparkles size={18} aria-hidden style={color ? { color } : undefined} />
      </button>
    }>
      {() => (
        <div className="flex flex-col">
          <p className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Profile frame</p>
          {HIGHLIGHT_OPTIONS.map((h) => (
            <MenuItem key={h.key} onClick={() => { setHighlight(h.key); toast("success", `${h.label} frame applied to your profile`); }}>
              <span className="flex min-w-0 items-start gap-2.5">
                <span aria-hidden className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ boxShadow: `0 0 0 2px ${h.color}`, border: `1.5px solid ${h.color}` }} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold" style={{ color: active === h.key ? "var(--st-accent-strong)" : "var(--st-text)" }}>{h.label}</span>
                  <span className="block text-[11.5px] leading-snug text-[var(--st-text-2)]">{h.hint}</span>
                </span>
                {active === h.key && <span aria-hidden className="ml-auto self-center" style={{ color: "var(--st-accent)" }}>●</span>}
              </span>
            </MenuItem>
          ))}
          <div className="my-1.5 border-t" style={{ borderColor: "var(--st-border)" }} />
          <MenuItem icon={<span aria-hidden>∅</span>} onClick={() => { setHighlight("none"); toast("info", "Profile frame removed"); }}>
            No frame
          </MenuItem>
          <MenuItem icon={<Settings size={14} />} onClick={() => navigate("/me?tab=profile")}>Edit public profile</MenuItem>
        </div>
      )}
    </Menu>
  );
}

/* ---------------- site switcher (after logo) ---------------- */

/** Shared site-picker menu body — used by the member header switcher and the public brand picker. */
export function SitePickerBody({ close }: { close: () => void }) {
  const { site, network, siteList, networkList, setActiveSite, navigate } = useApp();
  const byNetwork = networkList.map((n) => ({ network: n, sites: siteList.filter((s) => s.networkId === n.id && s.status !== "archived") }));
  return (
    <div className="flex flex-col">
      <p className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Switch site</p>
      {byNetwork.map(({ network: n, sites }) => (
        sites.length > 0 && (
          <div key={n.id}>
            <p className="flex items-center gap-2 px-3.5 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
              {n.id === network.id && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--st-accent)" }} />}
              {n.short} · {n.sitesCount} sites
            </p>
            {sites.map((s) => {
              const active = s.id === site.id;
              return (
                <MenuItem key={s.id} onClick={() => { setActiveSite(s.id); close(); }}
                  icon={<span aria-hidden className="grid h-7 w-7 place-items-center rounded-[7px] text-[11px] font-bold" style={{ background: active ? "var(--st-accent)" : "var(--st-surface-2)", color: active ? "#fff" : "var(--st-text-2)" }}>{s.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>}>
                  <span className="block min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold" style={{ color: active ? "var(--st-accent-strong)" : "var(--st-text)" }}>{s.name}</span>
                      {s.status === "draft" && <Pill tone="muted">draft</Pill>}
                      {active && <span aria-hidden className="ml-auto shrink-0 text-[var(--st-accent)]">●</span>}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--st-text-2)]">{s.chapter} · {s.region}</span>
                  </span>
                </MenuItem>
              );
            })}
          </div>
        )
      ))}
      <div className="my-1.5 border-t" style={{ borderColor: "var(--st-border)" }} />
      <MenuItem icon={<Landmark size={14} />} onClick={() => { navigate("/governance"); close(); }}>Governance & association</MenuItem>
    </div>
  );
}

export function SiteSwitcher({ compact, dark }: { compact?: boolean; dark?: boolean }) {
  const { site } = useApp();
  return (
    <Menu width={318} align="start" trigger={
      <button type="button" aria-label={`Switch site — current: ${site.name}`} aria-haspopup="true" title="Switch site"
        className={cx("t-anim flex h-9 max-w-[38vw] items-center gap-1.5 rounded-[var(--st-radius-ctl)] px-2 text-left font-semibold",
          dark ? "max-w-[220px] text-[var(--adm-bar-text-2)] hover:bg-white/10 hover:text-white" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]")}>
        <Building2 size={dark ? 13 : 14} aria-hidden className="shrink-0" style={{ color: "var(--st-accent)" }} />
        {!compact && <span className="truncate text-[12.5px]">{site.name}</span>}
        <ChevronDown size={12} aria-hidden className="shrink-0" />
      </button>
    }>
      {(close) => <SitePickerBody close={close} />}
    </Menu>
  );
}

/* ---------------- notifications popover ---------------- */

export function BadgeCount({ children, tone = "danger" }: { children: React.ReactNode; tone?: "danger" | "accent" }) {
  const raw = typeof children === "number" ? children : Number(children) || 0;
  const label = raw > 99 ? "99+" : String(children);
  return (
    <span aria-hidden className="st-badge-count pointer-events-none absolute -right-1.5 -top-1.5 grid min-w-[17px] place-items-center rounded-full px-1 text-[9.5px] font-bold leading-[15px] text-white"
      style={{ background: tone === "danger" ? "var(--st-danger)" : "var(--st-accent-strong)", boxShadow: "0 0 0 2px var(--st-surface)", fontVariantNumeric: "tabular-nums" }}>
      {label}
    </span>
  );
}

/* segmented control used in the avatar menu */
function Segmented<T extends string>({ value, options, onChange, ariaLabel }: {
  value: T; options: { key: T; label: string; icon?: React.ElementType }[]; onChange: (v: T) => void; ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex w-full gap-0.5 rounded-[var(--st-radius-ctl)] border p-0.5" style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)" }}>
      {options.map((o) => {
        const on = value === o.key;
        const Icon = o.icon;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.key)}
            className={cx("t-anim flex flex-1 items-center justify-center gap-1 rounded-[calc(var(--st-radius-ctl)-2px)] px-1 py-1.5 text-[11.5px] font-semibold")}
            style={{ background: on ? "var(--st-surface)" : "transparent", color: on ? "var(--st-accent-strong)" : "var(--st-text-2)", boxShadow: on ? "var(--st-shadow-sm)" : undefined }}>
            {Icon && <Icon size={13} aria-hidden />}<span className="truncate">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- persona menu ---------------- */

const PERSONAS: [string, string][] = [
  ["visitor", "Public visitor"],
  ["member", "Member — Sofia Jensen"],
  ["hr", "HR rep — Bilal Haque"],
  ["site-admin", "Site admin — Marcus Webb"],
  ["network-admin", "Network admin — Priya Rahman"],
  ["platform-admin", "Platform admin — Amara Osei"],
];

export function PersonaMenu({ dark }: { dark?: boolean }) {
  const { currentMember, setPersona, persona, navigate, signOut, noticeList, appearance, setAppearance, locale, setLocale, signedIn, setHighlight, toast, setChatOpen, unreadMessages, companyList, actingPageId, setActingPage } = useApp();
  const unread = noticeList.filter((n) => !n.read).length;
  const [showFrames, setShowFrames] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [showPages, setShowPages] = useState(false);
  const activeFrame = currentMember?.highlight ?? "none";
  /* pages I run — LinkedIn-style identity switch (profile ↔ page) */
  const myPages = currentMember ? companyList.filter((c) => c.founderId === currentMember.id) : [];
  return (
    <Menu width={286} trigger={
      <button type="button" aria-label="Account menu — profile, notifications, appearance" className="t-anim relative flex items-center gap-2 rounded-full p-1 hover:bg-[var(--st-surface-2)]">
        <span className="relative rounded-full" style={frameShadow(currentMember?.highlight)}>
          <Avatar name={currentMember?.name ?? "Visitor"} hue={currentMember?.hue ?? 140} size={32} src={currentMember?.avatarUrl} />
          {unread > 0 && <BadgeCount>{unread}</BadgeCount>}
        </span>
        <ChevronDown size={14} aria-hidden className={cx("hidden sm:block", dark ? "text-[var(--adm-bar-text-2)]" : "text-[var(--st-text-2)]")} />
      </button>
    }>
      {(close) => (
        <div className="flex flex-col">
          {/* account header */}
          <div className="flex items-center gap-3 border-b px-3.5 py-3" style={{ borderColor: "var(--st-border)" }}>
            <span className="rounded-full" style={frameShadow(currentMember?.highlight)}>
              <Avatar name={currentMember?.name ?? "Visitor"} hue={currentMember?.hue ?? 140} size={44} src={currentMember?.avatarUrl} />
            </span>
            <span className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{currentMember?.name ?? "Public visitor"}</p>
              <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{currentMember?.headline ?? "Browsing without signing in"}</p>
              {signedIn && (
                <button type="button" onClick={() => { navigate("/rewards"); close(); }}
                  className="t-anim mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                  style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Sparkles size={10} aria-hidden /> {currentMember?.points ?? 0} points
                </button>
              )}
            </span>
          </div>

          {signedIn && (
            <>
              {/* quick links — inboxes first (with live counts) */}
              <MenuItem icon={<Bell size={14} />} onClick={() => { navigate("/notifications"); close(); }}
                badge={unread ? String(unread) : undefined}>
                Notifications
              </MenuItem>
              <MenuItem icon={<MessageSquare size={14} />} onClick={() => { setChatOpen(true, null); close(); }}
                badge={unreadMessages ? String(unreadMessages) : undefined}>
                Open chat rail
              </MenuItem>
              <MenuItem icon={<Hash size={14} />} onClick={() => { navigate("/topics"); close(); }}>Topics directory</MenuItem>
              <MenuItem icon={<Sparkles size={14} />} onClick={() => { navigate("/assistant"); close(); }}>RUAA AI assistant</MenuItem>

              {/* pages I run — profile ↔ page identity switch (Facebook/LinkedIn-style) */}
              {myPages.length > 0 && (
                <div className="border-t" style={{ borderColor: "var(--st-border)" }}>
                  <MenuItem icon={<Building2 size={14} />} onClick={() => { setShowPages((v) => !v); setShowPrefs(false); }} chevron={showPages ? "up" : "down"}>
                    My pages ({myPages.length})
                  </MenuItem>
                  {showPages && (
                    <div className="pb-1.5">
                      {myPages.map((c) => (
                        <MenuItem key={c.id} icon={<span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-[7px] text-[10px] font-bold text-white" style={{ background: `hsl(${c.hue} 42% 44%)` }}>{c.logo}</span>}
                          onClick={() => {
                            if (actingPageId === c.id) { setActingPage(null); navigate(`/companies/${c.id}`); }
                            else { setActingPage(c.id); navigate(`/companies/${c.id}?tab=activity`); toast("success", `Acting as ${c.name} — posts publish as the page`); }
                            close();
                          }}
                          badge={(c.pagePosts?.length ?? 0) > 0 ? String(c.pagePosts!.length) : undefined}>
                          {actingPageId === c.id ? `Back to profile · ${c.name}` : `Use as page · ${c.name}`}
                        </MenuItem>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* my workspace — nested group (account-scoped destinations) */}
              <p className="border-t px-3.5 pb-1 pt-2.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>My workspace</p>
              <MenuItem icon={<UserRound size={14} />} onClick={() => { navigate("/me"); close(); }}>My account</MenuItem>
              <MenuItem icon={<Bookmark size={14} />} onClick={() => { navigate("/me?tab=saved"); close(); }}>My items (saved)</MenuItem>
              <MenuItem icon={<IdCard size={14} />} onClick={() => { navigate("/me?tab=id"); close(); }}>Membership card & QR</MenuItem>
              <MenuItem icon={<Wallet size={14} />} onClick={() => { navigate("/me?tab=payments"); close(); }}>Payments & receipts</MenuItem>
              <MenuItem icon={<Settings size={14} />} onClick={() => { navigate("/settings"); close(); }}>Settings</MenuItem>
              <MenuItem icon={<Award size={14} />} onClick={() => { navigate("/rewards"); close(); }}>Points & awards</MenuItem>
              <MenuItem icon={<Gamepad2 size={14} />} onClick={() => { navigate("/games"); close(); }}>Games & Quizzes</MenuItem>
              <MenuItem icon={<LifeBuoy size={14} />} onClick={() => { navigate("/support"); close(); }}>Help & support</MenuItem>
            </>
          )}

          {/* preferences — nested disclosure (appearance, language, profile frame) */}
          <div className="border-t" style={{ borderColor: "var(--st-border)" }}>
            <MenuItem icon={<Monitor size={14} />} onClick={() => { setShowPrefs((v) => !v); setShowDemo(false); }} chevron={showPrefs ? "up" : "down"}>
              Preferences
            </MenuItem>
            {showPrefs && (
              <div className="flex flex-col gap-2.5 px-3.5 pb-3 pt-1">
                <div>
                  <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Appearance</p>
                  <Segmented value={appearance} onChange={setAppearance} ariaLabel="Appearance"
                    options={[{ key: "light" as const, label: "Light", icon: Sun }, { key: "dark" as const, label: "Dark", icon: Moon }, { key: "system" as const, label: "Auto", icon: Monitor }]} />
                </div>
                <div>
                  <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Language</p>
                  <Segmented value={locale} onChange={setLocale} ariaLabel="Language"
                    options={[{ key: "en" as const, label: "English" }, { key: "bn" as const, label: "বাংলা" }]} />
                </div>
                {signedIn && (
                  <div>
                    <MenuItem icon={<Award size={14} />} onClick={() => setShowFrames((v) => !v)} chevron={showFrames ? "up" : "down"}>
                      Profile frame
                    </MenuItem>
                    {showFrames && (
                      <div className="flex flex-col gap-1 pb-1 pt-1">
                        {HIGHLIGHT_OPTIONS.map((h) => (
                          <button key={h.key} type="button" onClick={() => { setHighlight(h.key); toast("success", `${h.label} frame applied`); }}
                            className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] px-2 py-1.5 text-left hover:bg-[var(--st-surface-2)]">
                            <span aria-hidden className="h-4 w-4 shrink-0 rounded-full" style={{ boxShadow: `0 0 0 2px ${h.color}`, border: `1.5px solid ${h.color}` }} />
                            <span className="text-[12.5px] font-semibold" style={{ color: activeFrame === h.key ? "var(--st-accent-strong)" : "var(--st-text)" }}>{h.label}</span>
                            {activeFrame === h.key && <span aria-hidden className="ml-auto text-[var(--st-accent)]">●</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* demo personas — nested disclosure (prototype tooling, tucked away) */}
          <div className="border-t" style={{ borderColor: "var(--st-border)" }}>
            <MenuItem icon={<LayoutGrid size={14} />} onClick={() => { setShowDemo((v) => !v); setShowPrefs(false); }} chevron={showDemo ? "up" : "down"}>
              Demo personas
            </MenuItem>
            {showDemo && (
              <div className="pb-1.5">
                {PERSONAS.map(([p, label]) => (
                  <MenuItem key={p} onClick={() => { setPersona(p as never); close(); }} icon={<span aria-hidden style={{ color: persona === p ? "var(--st-accent)" : "transparent" }}>●</span>}>
                    {label}
                  </MenuItem>
                ))}
              </div>
            )}
          </div>

          {persona !== "visitor" && (
            <>
              <div className="my-1.5 border-t" style={{ borderColor: "var(--st-border)" }} />
              <MenuItem danger icon={<span aria-hidden>⏻</span>} onClick={() => { signOut(); close(); }}>Sign out</MenuItem>
            </>
          )}
        </div>
      )}
    </Menu>
  );
}

/* ---------------- appearance & language menu ---------------- */

export function AppearanceMenu() {
  const { appearance, setAppearance, locale, setLocale, t } = useApp();
  const isBn = locale === "bn";
  return (
    <Menu width={210} trigger={
      <button type="button" aria-label="Appearance and language" className="t-anim grid h-10 w-10 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
        {appearance === "dark" ? <Moon size={18} aria-hidden /> : appearance === "light" ? <Sun size={18} aria-hidden /> : <Monitor size={18} aria-hidden />}
      </button>
    }>
      {() => (
        <div className="flex flex-col">
          <p className="px-3.5 pb-1 pt-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Appearance</p>
          <MenuItem onClick={() => setAppearance("light")} icon={<Sun size={14} />}>Light {appearance === "light" && <span aria-hidden className="ml-auto" style={{ color: "var(--st-accent)" }}>●</span>}</MenuItem>
          <MenuItem onClick={() => setAppearance("dark")} icon={<Moon size={14} />}>Dark {appearance === "dark" && <span aria-hidden className="ml-auto" style={{ color: "var(--st-accent)" }}>●</span>}</MenuItem>
          <MenuItem onClick={() => setAppearance("system")} icon={<Monitor size={14} />}>System {appearance === "system" && <span aria-hidden className="ml-auto" style={{ color: "var(--st-accent)" }}>●</span>}</MenuItem>
          <div className="my-1.5 border-t" style={{ borderColor: "var(--st-border)" }} />
          <p className="px-3.5 pb-1 pt-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Language</p>
          <MenuItem onClick={() => setLocale("en")}>English {locale === "en" && <span aria-hidden className="ml-auto" style={{ color: "var(--st-accent)" }}>●</span>}</MenuItem>
          <MenuItem onClick={() => setLocale("bn")}>বাংলা {isBn && <span aria-hidden className="ml-auto" style={{ color: "var(--st-accent)" }}>●</span>}</MenuItem>
          {isBn && <p className="px-3.5 pt-1.5 text-[11px] text-[var(--st-muted)]">{t("common.save").isFallback ? "Untranslated strings show English fallback." : ""}</p>}
        </div>
      )}
    </Menu>
  );
}

/* ---------------- live ranked search ---------------- */

const KIND_ICON: Record<HitKind, React.ComponentType<{ size?: number; className?: string }>> = {
  member: Users, company: Building2, job: Briefcase, group: FolderOpen,
  event: Calendar, document: FileText, post: Newspaper, course: BookOpen, game: Gamepad2,
};

function HitRow({ hit, onGo }: { hit: ReturnType<typeof searchAll>[number]; onGo: () => void }) {
  const Icon = KIND_ICON[hit.kind];
  return (
    <button type="button" onClick={onGo} role="option" aria-selected={false}
      title={`Match ${hit.match} + standing ${hit.standing}${hit.penalty ? ` − reports ${hit.penalty}` : ""} = ${hit.score}`}
      className="t-anim flex w-full items-center gap-3 border-b px-3.5 py-2.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
      {hit.kind === "member" ? (
        <Avatar name={hit.title} hue={hit.hue} size={38} />
      ) : hit.kind === "company" ? (
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[12px] font-bold text-white" style={{ background: `hsl(${hit.hue} 42% 44%)` }}>{hit.title.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
      ) : (
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: `hsl(${hit.hue} 30% 90%)`, color: `hsl(${hit.hue} 45% 38%)` }}>
          <Icon size={15} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{hit.title}</span>
          {hit.kind === "member" && hit.reports ? <Pill tone="danger">{hit.reports} active reports</Pill> : null}
          {hit.kind === "member" && <span className="font-mono-technical text-[11px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{hit.standing}</span>}
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="truncate text-[12px] text-[var(--st-text-2)]">{hit.sub}</span>
        </span>
        {hit.kind === "member" && hit.rating ? <span className="mt-0.5 block"><Rating value={hit.rating} size={11} /></span> : null}
      </span>
      <span aria-hidden className="font-mono-technical shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold" style={{ background: hit.penalty ? "var(--st-danger-subtle, rgba(190,18,60,0.1))" : "var(--st-accent-subtle)", color: hit.penalty ? "var(--st-danger)" : "var(--st-accent-strong)" }}>
        {hit.score}
      </span>
    </button>
  );
}

function GlobalSearch() {
  const { navigate, path, reportList } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  const trimmed = q.trim();
  const hits = useMemo(() => (trimmed ? searchAll(trimmed, reportList).slice(0, 22) : suggestedHits(reportList).slice(0, 9)), [trimmed, reportList]);
  const total = useMemo(() => (trimmed ? searchAll(trimmed, reportList).length : 0), [trimmed, reportList]);

  /* THE one search is contextual: it inherits the current section (placeholder,
   *  result order, scope chip) instead of every subheader carrying its own box. */
  const section = sectionFor(path);
  const sectionLabel = section === "network" ? "Network" : section === "association" ? "Association" : "Everywhere";
  const placeholder = section === "network" ? "Search people, jobs, groups, events…"
    : section === "association" ? "Search documents, shop, rewards…"
      : "Search people, companies, jobs, groups…";
  const SECTION_KINDS: Record<"network" | "association", HitKind[]> = {
    network: ["member", "group", "job", "event", "course", "company", "post"],
    association: ["document", "game", "course", "post", "company"],
  };
  const grouped = useMemo(() => {
    const g = groupByKind(hits);
    if (!section) return g;
    const preferred = SECTION_KINDS[section];
    return [...g].sort((a, b) => {
      const ai = preferred.indexOf(a.kind);
      const bi = preferred.indexOf(b.kind);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
  }, [hits, section]);

  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setOpen(false);
    setQ("");
  }

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const submit = () => {
    if (!trimmed) return;
    setOpen(false);
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
    setQ("");
  };

  return (
    <div ref={boxRef} role="search" className="relative hidden max-w-md flex-1 md:block">
      <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2" style={{ color: "var(--st-muted)" }} />
      <input
        type="search" value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } if (e.key === "Escape") { setOpen(false); (e.target as HTMLInputElement).blur(); } }}
        placeholder={placeholder}
        aria-label={section ? `Search — context: ${sectionLabel}` : "Search everything"}
        role="combobox" aria-expanded={open} aria-controls="global-search-panel"
        className={cx(inputBase, "relative z-10 h-10 rounded-full border-transparent pl-10 font-medium")}
        style={{ background: "var(--st-surface-2)", color: "var(--st-text)" }}
      />
      {open && (
        <div id="global-search-panel" role="listbox" aria-label="Search results"
          className="anim-pop absolute left-0 top-12 z-50 w-full min-w-[420px] max-w-[min(560px,calc(100vw-3rem))] overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          {!trimmed ? (
            <div className="p-3">
              <p className="px-1 pb-2 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Browse {section ? sectionLabel.toLowerCase() : "everything"}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  ["People", Users, "/directory"], ["Jobs", Briefcase, "/jobs"],
                  ["Groups", FolderOpen, "/network/groups"], ["Events", Calendar, "/events"],
                  ["Companies", Building2, "/companies"], ["Documents", FileText, "/documents"],
                  ["Governance", Landmark, "/governance"], ["Shop", Gift, "/shop"],
                ] as const).map(([label, Icon, to]) => (
                  <button key={label} type="button" onClick={() => { setOpen(false); navigate(to); }}
                    className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border px-3 py-2.5 text-left text-[13px] font-semibold text-[var(--st-text-2)] hover:border-[var(--st-border-strong)] hover:text-[var(--st-text)]"
                    style={{ borderColor: "var(--st-border)" }}>
                    <Icon size={15} aria-hidden style={{ color: "var(--st-accent)" }} /> {label}
                  </button>
                ))}
              </div>
              <p className="px-1 pb-1.5 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Top in the community</p>
              {grouped.flatMap((g) => g.hits.slice(0, 2)).slice(0, 5).map((h) => (
                <HitRow key={`${h.kind}-${h.id}`} hit={h} onGo={() => { setOpen(false); navigate(h.to); }} />
              ))}
            </div>
          ) : (
            <div className="max-h-[440px] overflow-y-auto" role="listbox">
              <div className="flex items-center justify-between gap-2 border-b px-3.5 py-2" style={{ borderColor: "var(--st-border)" }}>
                <p className="min-w-0 text-[11.5px] text-[var(--st-muted)]">
                  Ranked by <b>match + community points − active reports</b> · {total} results
                </p>
                {section && <span className="shrink-0"><Pill tone="accent">In: {sectionLabel}</Pill></span>}
              </div>
              {grouped.map((g) => (
                <div key={g.kind}>
                  <p className="bg-[var(--st-surface-2)] px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{g.label} ({g.hits.length})</p>
                  {g.hits.map((h) => <HitRow key={`${h.kind}-${h.id}`} hit={h} onGo={() => { setOpen(false); navigate(h.to); }} />)}
                </div>
              ))}
              {grouped.length === 0 && <p className="px-3.5 py-6 text-center text-[13px] text-[var(--st-text-2)]">No matches for “{trimmed}”.</p>}
              <div className="border-t p-2" style={{ borderColor: "var(--st-border)" }}>
                <Btn variant="ghost-accent" size="sm" block onClick={submit}>See all results for “{trimmed}”</Btn>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- section subheaders: dropdown pickers (LinkedIn grid style) ---------------- */

interface PickerTab {
  key: string;
  label: string;
  to: string;
  match: string[];
  icon: React.ElementType;
  hint: string;
  count?: string;
  /** category label — tabs render grouped; overflow folds into the "More" picker */
  group?: string;
}

const NETWORK_TABS: PickerTab[] = [
  { key: "peoples", label: "People", to: "/directory", match: ["/network", "/directory"], icon: Users, hint: "Find classmates and batchmates", count: "12.8k", group: "Connect" },
  { key: "contacts", label: "Contacts", to: "/network/contacts", match: ["/network/contacts"], icon: BookUser, hint: "Your contact book & connections", count: "6", group: "Connect" },
  { key: "groups", label: "Groups", to: "/network/groups", match: ["/network/groups"], icon: FolderOpen, hint: "Departments, circles, squads", count: "7", group: "Connect" },
  { key: "jobs", label: "Jobs", to: "/jobs", match: ["/jobs"], icon: Briefcase, hint: "Roles from member companies", count: "6", group: "Grow" },
  { key: "courses", label: "Courses", to: "/courses", match: ["/courses"], icon: BookOpen, hint: "Alumni-taught short courses", count: "6", group: "Grow" },
  { key: "games", label: "Games & Quizzes", to: "/games", match: ["/games"], icon: Gamepad2, hint: "Skill play — solo or duels", count: "10", group: "Grow" },
  { key: "events", label: "Events", to: "/events", match: ["/events"], icon: Calendar, hint: "Reunions, mixers, webinars", count: "5", group: "Meet & give" },
  { key: "fundraising", label: "Fundraising", to: "/fundraising", match: ["/fundraising"], icon: HandCoins, hint: "Campaigns, targets & donor walls", count: "2", group: "Meet & give" },
  { key: "blood-bank", label: "Blood bank", to: "/network/blood-bank", match: ["/network/blood-bank"], icon: Droplet, hint: "Donor circle & requests", count: "8", group: "Meet & give" },
  { key: "companies", label: "Companies", to: "/companies", match: ["/companies"], icon: Building2, hint: "Employers, institutes, vendors", count: "10", group: "Showcase" },
  { key: "articles", label: "Articles", to: "/articles", match: ["/articles"], icon: Newspaper, hint: "Long reads by members", count: "5", group: "Showcase" },
  { key: "cv-bank", label: "CV bank", to: "/network/cv-bank", match: ["/network/cv-bank"], icon: FileText, hint: "Members open to work", group: "Showcase" },
];

const ASSOCIATION_TABS: PickerTab[] = [
  { key: "governance", label: "Governance", to: "/governance", match: ["/governance", "/association"], icon: Landmark, hint: "Committees, elections, meetings", group: "Run the association" },
  { key: "documents", label: "Documents", to: "/documents", match: ["/documents"], icon: FileText, hint: "Minutes, accounts, guides", count: "9", group: "Run the association" },
  { key: "rewards", label: "Points & awards", to: "/rewards", match: ["/rewards"], icon: Award, hint: "The central points economy", count: "720", group: "Your standing" },
  { key: "assistant", label: "AI Assistant", to: "/assistant", match: ["/assistant"], icon: Sparkles, hint: "Draft, find, plan — uses points", group: "Your standing" },
  { key: "webmail", label: "Webmail", to: "/webmail", match: ["/webmail"], icon: Mail, hint: "Your @ruaa inbox", count: "3", group: "Member services" },
  { key: "shop", label: "Shop", to: "/shop", match: ["/shop", "/cart"], icon: Gift, hint: "Merch, tickets, donations", group: "Member services" },
  { key: "mentorship", label: "Mentorship", to: "/mentorship", match: ["/mentorship"], icon: Handshake, hint: "Give and get guidance", group: "Member services" },
  { key: "support", label: "Support", to: "/support", match: ["/support"], icon: LifeBuoy, hint: "Help centre, tickets, feedback", group: "Member services" },
];

export function sectionFor(path: string): "network" | "association" | null {
  const base = path.split("?")[0];
  if (base.startsWith("/www") || base.startsWith("/settings") || base.startsWith("/onboarding") || base.startsWith("/card")) return null;
  /* personal surfaces are section-free — /me is the single account workspace (its tabs live in-page),
     and "/messaging" / "/member/…" never fall into a section bucket (exact-prefix matching) */
  if (base === "/me" || base.startsWith("/me/") || base === "/messaging" || base.startsWith("/member") || base.startsWith("/topics") || base.startsWith("/notifications") || base.startsWith("/saved") || base.startsWith("/search")) return null;
  /* blood-bank & cv-bank live under /network/* — Network section, matching their paths; fundraising is its own concern under Network */
  if (base.startsWith("/network") || base.startsWith("/directory") || base.startsWith("/jobs") || base.startsWith("/courses") || base.startsWith("/events") || base.startsWith("/fundraising") || base.startsWith("/articles") || base.startsWith("/companies") || base.startsWith("/games")) return "network";
  if (base.startsWith("/association") || base.startsWith("/governance") || base.startsWith("/documents") ||
    base.startsWith("/shop") || base.startsWith("/cart") || base.startsWith("/mentorship") ||
    base.startsWith("/rewards") || base.startsWith("/assistant") || base.startsWith("/webmail") || base.startsWith("/support")) return "association";
  return null;
}

function useQueryNav() {
  const { path, navigate, query } = useApp();
  const base = path.split("?")[0];
  return {
    base,
    get: (k: string) => query[k] ?? "",
    set: (k: string, v: string) => {
      const params = new URLSearchParams(path.split("?")[1] ?? "");
      if (v) params.set(k, v); else params.delete(k);
      const qs = params.toString();
      navigate(qs ? `${base}?${qs}` : base);
    },
    /* multi-key clear in one navigation — sequential set() would read a stale query */
    clear: (keys: string[]) => {
      const params = new URLSearchParams(path.split("?")[1] ?? "");
      keys.forEach((k) => params.delete(k));
      const qs = params.toString();
      navigate(qs ? `${base}?${qs}` : base);
    },
  };
}

function SubFilterSelect({ label, value, onChange, options, allLabel }: {
  label: string; value: string; onChange: (v: string) => void; options: string[]; allLabel: string;
}) {
  return (
    <label className="relative flex items-center">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="t-anim h-9 max-w-[150px] cursor-pointer truncate rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] pl-2.5 pr-7 text-[12.5px] font-semibold text-[var(--st-text-2)] hover:text-[var(--st-text)] focus:border-[var(--st-accent)]"
        style={{ borderColor: "var(--st-border-strong)" }}>
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown size={12} aria-hidden className="pointer-events-none absolute right-2 text-[var(--st-muted)]" />
    </label>
  );
}

/* No subheader search: the MAIN header search is the one search — it adapts to the
 *  current section (contextual placeholder + section-first results). One search, one place. */

/* The dropdown picker: trigger shows the current section, menu opens a LinkedIn-style grid */

/** longest-prefix tab match — /network/groups must claim the Groups tab, not People
 *  (a naive startsWith("/network") makes every network child page look like People) */
function pickNetworkKey(base: string): string {
  let best: string | null = null;
  let bestLen = -1;
  for (const t of NETWORK_TABS) {
    for (const m of t.match) {
      if (base === m || base.startsWith(`${m}/`)) {
        if (m.length > bestLen) { bestLen = m.length; best = t.key; }
      }
    }
  }
  return best ?? "peoples";
}

/** tabs before this count render as groups; the tail folds into the "More" disclosure */
const PICKER_PRIMARY_LIMIT = 8;

/** Grouped tab grid with a "More" overflow disclosure — one renderer for the subheader
 *  picker and the nav mega menu (categories nested; overflow never overflows the menu). */
function PickerGrid({ tabs, activeKey, onPick }: { tabs: PickerTab[]; activeKey: string; onPick: (to: string) => void }) {
  const inOverflow = tabs.slice(PICKER_PRIMARY_LIMIT).some((t) => t.key === activeKey);
  const [moreOpen, setMoreOpen] = useState(inOverflow);
  const shown = tabs.slice(0, PICKER_PRIMARY_LIMIT);
  const hidden = tabs.slice(PICKER_PRIMARY_LIMIT);

  const groups = useMemo(() => {
    const map = new Map<string, PickerTab[]>();
    shown.forEach((t) => map.set(t.group ?? "More", [...(map.get(t.group ?? "More") ?? []), t]));
    return [...map.entries()];
  }, [shown]);
  const hiddenGroups = useMemo(() => {
    const map = new Map<string, PickerTab[]>();
    hidden.forEach((t) => map.set(t.group ?? "More", [...(map.get(t.group ?? "More") ?? []), t]));
    return [...map.entries()];
  }, [hidden]);

  const renderTab = (t: PickerTab, isActive: boolean) => (
    <button key={t.key} type="button" role="menuitem" onClick={() => onPick(t.to)}
      className="t-anim flex items-start gap-2.5 rounded-[var(--st-radius-ctl)] p-2.5 text-left hover:bg-[var(--st-surface-2)]"
      style={isActive ? { background: "var(--st-accent-subtle)" } : undefined}>
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]"
        style={{ background: isActive ? "var(--st-accent)" : "var(--st-surface-2)", color: isActive ? "#fff" : "var(--st-accent-strong)" }}>
        <t.icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{t.label}</span>
          {t.count && <span className="font-mono-technical text-[10.5px] font-bold text-[var(--st-muted)]">{t.count}</span>}
        </span>
        <span className="mt-0.5 block text-[11px] leading-snug text-[var(--st-text-2)]">{t.hint}</span>
      </span>
      {isActive && <span aria-hidden className="mt-1.5 text-[var(--st-accent)]">●</span>}
    </button>
  );

  return (
    <div className="flex flex-col">
      {groups.map(([group, gtabs], gi) => (
        <div key={group}>
          <p className="px-2 pt-2 pb-1 text-[10.5px] font-bold uppercase tracking-wider" style={{ color: "var(--st-muted)", borderTop: gi ? "1px solid var(--st-border)" : undefined, marginTop: gi ? 4 : 0, paddingLeft: 8, paddingTop: gi ? 10 : 2 }}>{group}</p>
          <div className="grid grid-cols-2 gap-1">{gtabs.map((t) => renderTab(t, t.key === activeKey))}</div>
        </div>
      ))}
      {hidden.length > 0 && (
        <div style={{ borderTop: "1px solid var(--st-border)", marginTop: 4, paddingTop: 4 }}>
          <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}
            className="t-anim flex w-full items-center gap-2 rounded-[var(--st-radius-ctl)] px-2.5 py-2 text-left hover:bg-[var(--st-surface-2)]">
            <span aria-hidden className="grid h-7 w-7 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
              <MoreHorizontal size={14} />
            </span>
            <span className="flex-1 text-[12.5px] font-bold" style={{ color: "var(--st-text-2)" }}>More in this section</span>
            <ChevronDown size={13} aria-hidden className={cx("t-anim shrink-0", moreOpen && "rotate-180")} style={{ color: "var(--st-muted)" }} />
          </button>
          {moreOpen && hiddenGroups.map(([group, gtabs]) => (
            <div key={group} className="mt-1">
              <p className="px-2 pb-1 text-[10.5px] font-bold uppercase tracking-wider" style={{ color: "var(--st-muted)" }}>{group}</p>
              <div className="grid grid-cols-2 gap-1">{gtabs.map((t) => renderTab(t, t.key === activeKey))}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SectionPicker({ tabs, activeKey, onPick, label }: {
  tabs: PickerTab[]; activeKey: string; onPick: (to: string) => void; label: string;
}) {
  const active = tabs.find((t) => t.key === activeKey) ?? tabs[0];
  return (
    <Menu width={340} align="start" trigger={
      <button type="button" aria-label={`${label} section picker — current: ${active.label}`} aria-haspopup="true"
        className="t-anim flex h-9 shrink-0 items-center gap-2 rounded-[var(--st-radius-ctl)] px-2.5 text-[13px] font-bold"
        style={{ color: "var(--st-accent-strong)", background: "var(--st-accent-subtle)" }}>
        <active.icon size={15} aria-hidden />
        {active.label}
        <ChevronDown size={13} aria-hidden className="ml-0.5" />
      </button>
    }>
      {(close) => (
        <div className="p-2">
          <p className="px-2 pb-2 pt-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{label}</p>
          <PickerGrid tabs={tabs} activeKey={activeKey} onPick={(to) => { onPick(to); close(); }} />
        </div>
      )}
    </Menu>
  );
}

function SubheaderRow({ picker, filters, iconActions, action }: { picker: React.ReactNode; filters?: React.ReactNode; iconActions?: React.ReactNode; action?: React.ReactNode }) {
  return (
    /* no overflow-hidden: portal popovers/tooltips must be free to overlay the page (stack fix) */
    <div className="flex min-h-11 items-center gap-2 border-t py-1" style={{ borderColor: "var(--st-border)" }}>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
        {picker}
        <span aria-hidden className="h-5 w-px shrink-0" style={{ background: "var(--st-border)" }} />
        {filters}
      </div>
      {/* icon actions + primary action always on the right — outside the scroll area */}
      <div className="flex shrink-0 items-center gap-1 pl-1">
        {iconActions}
        {action}
      </div>
    </div>
  );
}

/** Compact "Filters" toggler — secondary filters collapse into this portal popover instead of eating subheader row width. */
function SubFilterMore({ groups, qn }: {
  groups: { label: string; key: string; allLabel: string; options: string[] }[];
  qn: ReturnType<typeof useQueryNav>;
}) {
  const count = groups.filter((g) => qn.get(g.key)).length;
  return (
    <Menu align="start" width={224} trigger={
      <button type="button" aria-label={`Filters — ${count} active`}
        className="t-anim flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5 text-[12.5px] font-semibold"
        style={{ borderColor: count ? "var(--st-accent)" : "var(--st-border-strong)", color: count ? "var(--st-accent-strong)" : "var(--st-text-2)", background: count ? "var(--st-accent-subtle)" : "var(--st-surface)" }}>
        <SlidersHorizontal size={13} aria-hidden />
        Filters
        {count > 0 && <span aria-hidden className="ml-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>{count}</span>}
      </button>
    }>
      {() => (
        <div className="flex flex-col gap-2.5 p-3">
          {groups.map((g) => (
            <label key={g.key} className="block">
              <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{g.label}</span>
              <select aria-label={g.label} value={qn.get(g.key)} onChange={(e) => qn.set(g.key, e.target.value)}
                className="t-anim h-8 w-full cursor-pointer rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] px-2 pr-7 text-[12.5px] font-semibold text-[var(--st-text)] focus:border-[var(--st-accent)]"
                style={{ borderColor: "var(--st-border-strong)" }}>
                <option value="">{g.allLabel}</option>
                {g.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          ))}
          {count > 0 && (
            <Btn variant="quiet" size="sm" onClick={() => qn.clear(groups.map((g) => g.key))} icon={<SlidersHorizontal size={12} aria-hidden />}>
              Clear {count} filter{count > 1 ? "s" : ""}
            </Btn>
          )}
        </div>
      )}
    </Menu>
  );
}

/** Icon-only subheader action (tooltip + optional active state + badge) — replaces secondary button rows. */
function SubIconAction({ label, icon, onClick, active, badge }: { label: string; icon: React.ReactNode; onClick: () => void; active?: boolean; badge?: number }) {
  return (
    <Tooltip label={label} side="bottom">
      <button type="button" aria-label={label} aria-pressed={active} onClick={onClick}
        className={cx("t-anim relative grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]",
          active ? "text-[var(--st-accent-strong)]" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]")}
        style={active ? { background: "var(--st-accent-subtle)" } : undefined}>
        {icon}
        {badge !== undefined && badge > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>{badge}</span>
        )}
      </button>
    </Tooltip>
  );
}

function NetworkSubheader() {
  const { path, navigate, signedIn, toast } = useApp();
  const qn = useQueryNav();
  const base = path.split("?")[0];
  const active = pickNetworkKey(base);

  const memberAction = (label: string, run: () => void) => (
    signedIn ? <Btn variant="primary" size="sm" className="shrink-0" onClick={run}>{label}</Btn>
      : <Btn variant="primary" size="sm" className="shrink-0" onClick={() => navigate("/login")}>{label}</Btn>
  );

  const filters = (
    <>
      {active === "peoples" && (
        <>
          <SubFilterSelect label="Batch" value={qn.get("batch")} onChange={(v) => qn.set("batch", v)} allLabel="Any batch" options={["1998", "1999", "2003", "2005", "2008", "2009", "2011", "2012", "2013", "2014", "2015", "2016"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Department", key: "dept", allLabel: "Any dept", options: ["CSE", "EEE", "CE", "ME", "BBA", "English", "Sociology"] },
            { label: "Chapter", key: "chapter", allLabel: "Any chapter", options: ["Dhaka", "North America", "Europe"] },
          ]} />
        </>
      )}
      {active === "contacts" && (
        <>
          <SubFilterSelect label="View" value={qn.get("view")} onChange={(v) => qn.set("view", v)} allLabel="All contacts" options={["Favorites", "Members", "From connections", "From QR", "Manual"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Source", key: "source", allLabel: "Any source", options: ["connection", "card-qr", "manual", "webmail"] },
          ]} />
        </>
      )}
      {active === "jobs" && (
        <>
          <SubFilterSelect label="Type" value={qn.get("type")} onChange={(v) => qn.set("type", v)} allLabel="Any type" options={["Full-time", "Part-time", "Contract", "Internship"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Level", key: "level", allLabel: "Any level", options: ["Entry", "Mid", "Senior", "Lead", "Executive"] },
            { label: "Work mode", key: "mode", allLabel: "Any mode", options: ["On-site", "Hybrid", "Remote"] },
          ]} />
        </>
      )}
      {active === "groups" && (
        <>
          <SubFilterSelect label="Privacy" value={qn.get("privacy")} onChange={(v) => qn.set("privacy", v)} allLabel="All groups" options={["Public", "Members only"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Category", key: "category", allLabel: "Any category", options: ["Department", "Affinity", "Career", "Social", "Service"] },
          ]} />
        </>
      )}
      {active === "events" && (
        <>
          <SubFilterSelect label="When" value={qn.get("when")} onChange={(v) => qn.set("when", v)} allLabel="All events" options={["Upcoming", "Past"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Type", key: "category", allLabel: "Any type", options: ["Mixer", "Webinar", "Town hall"] },
          ]} />
        </>
      )}
      {active === "fundraising" && (
        <>
          <SubFilterSelect label="Status" value={qn.get("status")} onChange={(v) => qn.set("status", v)} allLabel="All campaigns" options={["Active", "Ended"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Sort", key: "sort", allLabel: "Closest to target", options: ["Most raised", "Most donors", "Ending soon"] },
          ]} />
        </>
      )}
      {active === "companies" && (
        <>
          <SubFilterSelect label="Category" value={qn.get("category")} onChange={(v) => qn.set("category", v)} allLabel="All categories" options={["Software", "Energy", "Marine", "Logistics", "Construction", "Electronics", "Academic", "Printing", "Catering"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Kind", key: "kind", allLabel: "All kinds", options: ["Companies", "Institutes", "Vendors"] },
          ]} />
        </>
      )}
      {active === "cv-bank" && (
        <SubFilterSelect label="Department" value={qn.get("dept")} onChange={(v) => qn.set("dept", v)} allLabel="Any dept" options={["CSE", "EEE", "CE", "ME", "BBA", "English", "Sociology"]} />
      )}
      {active === "games" && (
        <>
          <SubFilterSelect label="Type" value={qn.get("kind")} onChange={(v) => qn.set("kind", v)} allLabel="All types" options={["Quiz", "Trivia", "Memory", "Word", "Reaction", "Typing", "Chess"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Difficulty", key: "diff", allLabel: "Any level", options: ["Easy", "Medium", "Hard"] },
          ]} />
        </>
      )}
      {active === "blood-bank" && (
        <SubFilterSelect label="Blood group" value={qn.get("group")} onChange={(v) => qn.set("group", v)} allLabel="All groups" options={["O+", "O−", "A+", "A−", "B+", "B−", "AB+", "AB−"]} />
      )}
      {active === "articles" && (
        <>
          <SubFilterSelect label="Topic" value={qn.get("topic")} onChange={(v) => qn.set("topic", v)} allLabel="All topics" options={["Career mentorship", "Association governance", "Community service", "Event craft", "Talent & hiring", "Design systems"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Sort", key: "sort", allLabel: "Newest", options: ["Most liked", "Most discussed"] },
          ]} />
        </>
      )}
    </>
  );

  const actions: Record<string, React.ReactNode> = {
    peoples: memberAction("Invite alumni", () => toast("success", "Invite link copied — share it with classmates")),
    contacts: memberAction("Add contact", () => navigate("/network/contacts?add=1")),
    jobs: memberAction("Post a job", () => openCreate("job")),
    groups: memberAction("Create group", () => openCreate("group")),
    events: memberAction("Host event", () => openCreate("event")),
    fundraising: memberAction("Start a fundraiser", () => openCreate("event")),
    companies: memberAction("Add company", () => openCreate("company")),
    articles: memberAction("Write article", () => navigate("/articles/new")),
    games: memberAction("Suggest a game", () => navigate("/games?idea=1")),
    "cv-bank": memberAction("Build my resume", () => navigate("/me?tab=resume")),
    "blood-bank": memberAction("Become a donor", () => navigate("/network/blood-bank")),
  };

  /* secondary actions collapse to icons so they never need their own row */
  const iconActions: Record<string, React.ReactNode> = {
    jobs: signedIn ? (
      <>
        <SubIconAction label="Show job map" icon={<MapPin size={15} aria-hidden />} active={qn.get("map") === "1"}
          onClick={() => qn.set("map", qn.get("map") === "1" ? "" : "1")} />
        <SubIconAction label="My applications" icon={<FileCheck2 size={15} aria-hidden />} onClick={() => navigate("/me?tab=jobs")} />
        <SubIconAction label="HR desk — your posts & applicants" icon={<Briefcase size={15} aria-hidden />} onClick={() => navigate("/jobs?tab=hr")} />
      </>
    ) : null,
    contacts: signedIn ? <SubIconAction label="Export contacts (vCard)" icon={<Download size={15} aria-hidden />} onClick={() => toast("success", "Contacts exported — vCard file downloads")} /> : null,
    games: <SubIconAction label="Your points & ledger" icon={<Award size={15} aria-hidden />} onClick={() => navigate("/rewards?tab=ledger")} />,
  };

  return <SubheaderRow picker={<SectionPicker tabs={NETWORK_TABS} activeKey={active} onPick={navigate} label="Network" />} filters={filters} iconActions={iconActions[active]} action={actions[active]} />;
}

function AssociationSubheader() {
  const { path, navigate, signedIn, toast, cart } = useApp();
  const qn = useQueryNav();
  const base = path.split("?")[0];
  const active = ASSOCIATION_TABS.find((t) => t.match.some((m) => base.startsWith(m)))?.key ?? "governance";

  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const memberAction = (label: string, run: () => void) => (
    signedIn ? <Btn variant="primary" size="sm" className="shrink-0" onClick={run}>{label}</Btn>
      : <Btn variant="primary" size="sm" className="shrink-0" onClick={() => navigate("/login")}>{label}</Btn>
  );

  const filters = (
    <>
      {active === "governance" && (
        <>
          <SubFilterSelect label="Body" value={qn.get("type")} onChange={(v) => qn.set("type", v)} allLabel="All bodies" options={["Executive", "Standing", "Ad-hoc"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Status", key: "status", allLabel: "Any status", options: ["active", "concluded"] },
          ]} />
        </>
      )}
      {active === "mentorship" && (
        <>
          <SubFilterSelect label="Area" value={qn.get("area")} onChange={(v) => qn.set("area", v)} allLabel="All areas" options={["Cloud", "Career", "Governance", "Entrepreneurship"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Status", key: "status", allLabel: "Any status", options: ["open", "full"] },
          ]} />
        </>
      )}
      {active === "rewards" && (
        <>
          <SubFilterSelect label="Category" value={qn.get("cat")} onChange={(v) => qn.set("cat", v)} allLabel="All badges" options={["Profile", "Community", "Network", "Contribution", "Career"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Ledger", key: "ledger", allLabel: "Everything", options: ["Earned", "Redeemed"] },
          ]} />
        </>
      )}
      {active === "webmail" && (
        <SubFilterSelect label="Folder" value={qn.get("folder")} onChange={(v) => qn.set("folder", v)} allLabel="Inbox" options={["Inbox", "Sent", "Archive", "Trash", "Starred"]} />
      )}
      {active === "documents" && (
        <>
          <SubFilterSelect label="Category" value={qn.get("category")} onChange={(v) => qn.set("category", v)} allLabel="All files" options={["Governance", "Finance", "Events", "Member guides"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Access", key: "access", allLabel: "Any access", options: ["Public", "Members only", "Admins only"] },
          ]} />
        </>
      )}
      {active === "support" && (
        <>
          <SubFilterSelect label="Area" value={qn.get("area")} onChange={(v) => qn.set("area", v)} allLabel="Everything" options={["Help centre", "My tickets", "Feedback board"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Ticket status", key: "status", allLabel: "Any status", options: ["open", "pending", "resolved", "closed"] },
          ]} />
        </>
      )}
      {active === "shop" && (
        <>
          <SubFilterSelect label="Category" value={qn.get("kind")} onChange={(v) => qn.set("kind", v)} allLabel="All items" options={["merch", "ticket", "digital", "donation"]} />
          <SubFilterMore qn={qn} groups={[
            { label: "Price", key: "price", allLabel: "Any price", options: ["Under ৳500", "৳500–1500", "Above ৳1500"] },
          ]} />
        </>
      )}
    </>
  );

  const actions: Record<string, React.ReactNode> = {
    governance: memberAction("Propose a motion", () => navigate("/governance")),
    shop: (
      <Btn variant="primary" size="sm" className="shrink-0" icon={<Gift size={13} aria-hidden />} onClick={() => navigate("/shop?cart=1")}>
        Cart{cartCount > 0 ? ` (${cartCount})` : ""}
      </Btn>
    ),
    mentorship: memberAction("Offer mentorship", () => openCreate("mentorship")),
    documents: memberAction("Upload", () => openCreate("document")),
    rewards: memberAction("Redeem points", () => navigate("/rewards")),
    webmail: memberAction("Compose", () => navigate("/webmail")),
    support: memberAction("Open a ticket", () => navigate("/support?new=ticket")),
  };

  const iconActions: Record<string, React.ReactNode> = {
    shop: <SubIconAction label="Cart" icon={<Gift size={15} aria-hidden />} badge={cartCount} onClick={() => navigate("/shop?cart=1")} />,
    governance: <SubIconAction label="Gazette archive" icon={<FileText size={15} aria-hidden />} onClick={() => navigate("/archive/Gazette")} />,
    support: <SubIconAction label="Share feedback" icon={<Lightbulb size={15} aria-hidden />} onClick={() => navigate("/support?new=feedback")} />,
  };

  return <SubheaderRow picker={<SectionPicker tabs={ASSOCIATION_TABS} activeKey={active} onPick={navigate} label="Association" />} filters={filters} iconActions={iconActions[active]} action={actions[active]} />;
}

/* ---------------- site header ---------------- */

/* LinkedIn-style vertical nav item: icon above label */
interface NavEntry {
  key: string;
  to: string;
  label: string;
  icon: React.ElementType;
  mega?: PickerTab[];
  megaLabel?: string;
  badge?: number;
}

function MegaMenu({ tabs, activeKey, label, onPick, trigger }: {
  tabs: PickerTab[]; activeKey: string; label: string; onPick: (to: string) => void;
  trigger: (open: boolean) => React.ReactNode;
}) {
  const { path } = useApp();
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  const openNow = () => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    const el = wrapRef.current?.querySelector<HTMLElement>("[data-nav-trigger]");
    if (el) {
      const r = el.getBoundingClientRect();
      const w = Math.min(392, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
      setPanelStyle({ position: "fixed", top: r.bottom + 4, left, width: w });
    }
    setOpen(true);
  };
  const closeSoon = (delay = 180) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), delay);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onScroll = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll); };
  }, []);

  /* click-away: clicking anywhere outside closes the mega panel */
  const awayRef = useClickAway<HTMLDivElement>(() => setOpen(false), open);

  /* close on route change */
  const [routeTick, setRouteTick] = useState(path);
  if (routeTick !== path) { setRouteTick(path); setOpen(false); }

  return (
    <div ref={awayRef} className="flex" onMouseEnter={openNow} onMouseLeave={() => closeSoon()}>
      <div ref={wrapRef} className="relative flex" data-nav-trigger-wrap>
        {trigger(open)}
      </div>
      {open && (
        <div role="menu" aria-label={`${label} sections`} className="anim-pop z-[60] overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]"
          style={{ ...panelStyle, borderColor: "var(--st-border)", background: "var(--st-surface)" }}
          onMouseEnter={openNow} onMouseLeave={() => closeSoon()}>
          <div className="flex items-center justify-between border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{label}</p>
            <span className="text-[11px] font-semibold text-[var(--st-muted)]">Fast pick</span>
          </div>
          <div className="grid items-start gap-1 p-2">
            <PickerGrid tabs={tabs} activeKey={activeKey} onPick={(to) => { onPick(to); setOpen(false); }} />
          </div>
        </div>
      )}
    </div>
  );
}

function NavItem({ icon: Icon, label, active, badge, onClick }: {
  icon: React.ElementType; label: string; active?: boolean; badge?: number; onClick?: () => void;
}) {
  return (
    <button type="button" data-nav-trigger onClick={onClick} aria-current={active ? "page" : undefined}
      aria-label={badge ? `${label}, ${badge} unread` : label}
      className="t-anim relative flex h-[calc(var(--st-header-h)-1px)] w-[62px] shrink-0 flex-col items-center justify-center gap-[3px] lg:w-[74px]"
      style={{ color: active ? "var(--st-text)" : "var(--st-text-2)" }}
      title={label}>
      <span className="relative">
        <Icon size={19} aria-hidden style={active ? { color: "var(--st-accent)" } : undefined} />
        {badge != null && badge > 0 && <BadgeCount>{badge}</BadgeCount>}
      </span>
      <span className="hidden text-[11px] font-semibold leading-none lg:block">{label}</span>
      {active && <span aria-hidden className="absolute inset-x-2.5 bottom-0 h-[2.5px] rounded-full lg:inset-x-3.5" style={{ background: "var(--st-accent)" }} />}
    </button>
  );
}

/* LinkedIn-style Create button — the primary logged-in action */
function CreateMenu() {
  const { navigate } = useApp();
  const items: { label: string; icon: React.ElementType; run: () => void; hint: string }[] = [
    { label: "Post", icon: PenSquare, hint: "Share an update with the feed", run: () => navigate("/?compose=1") },
    { label: "Article", icon: NewsIcon, hint: "Write a long-form story", run: () => navigate("/articles/new") },
    { label: "Event", icon: Calendar, hint: "Propose a gathering", run: () => openCreate("event") },
    { label: "Job", icon: Briefcase, hint: "Hire from the network", run: () => openCreate("job") },
    { label: "Group", icon: FolderOpen, hint: "Start a circle or squad", run: () => openCreate("group") },
    { label: "Document", icon: FileText, hint: "Share minutes or a guide", run: () => openCreate("document") },
  ];
  return (
    <Menu width={300} align="end" trigger={
      <button type="button" aria-label="Create — post, article, event…" title="Create"
        className="t-anim ml-1 hidden h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-bold sm:flex"
        style={{ borderColor: "var(--st-accent)", color: "var(--st-accent-strong)", background: "var(--st-accent-subtle)" }}>
        <Plus size={15} aria-hidden /> <span className="hidden xl:inline">Create</span>
      </button>
    }>
      {(close) => (
        <div className="p-1.5">
          <p className="px-2.5 pb-1.5 pt-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Create</p>
          {items.map((it) => (
            <button key={it.label} type="button" onClick={() => { it.run(); close(); }}
              className="t-anim flex w-full items-center gap-2.5 rounded-[var(--st-radius-ctl)] px-2.5 py-2 text-left hover:bg-[var(--st-surface-2)]">
              <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                <it.icon size={15} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{it.label}</span>
                <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{it.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Menu>
  );
}

function NotificationNavItem() {
  const { noticeList, navigate, markNoticeRead } = useApp();
  const unread = noticeList.filter((n) => !n.read).length;
  return (
    <Menu width={340} align="end" trigger={
      <span className="flex">
        <NavItem icon={Bell} label="Notifications" badge={unread} />
      </span>
    }>
      {(close) => (
        <div className="max-h-[380px] overflow-y-auto">
          <div className="flex items-center justify-between border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Notifications</p>
            <Btn variant="quiet" size="sm" onClick={() => { navigate("/notifications"); close(); }}>See all</Btn>
          </div>
          {noticeList.slice(0, 6).map((n) => (
            <button key={n.id} type="button" onClick={() => { markNoticeRead(n.id); close(); }}
              className="t-anim flex w-full gap-3 border-b px-3.5 py-3 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={n.title.split(" ")[0]} hue={n.hue} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold" style={{ color: n.read ? "var(--st-text-2)" : "var(--st-text)" }}>{n.title}</span>
                <span className="mt-0.5 line-clamp-2 block text-[12px] text-[var(--st-text-2)]">{n.body}</span>
                <span className="mt-1 block text-[11px] text-[var(--st-muted)]">{n.date}</span>
              </span>
              {!n.read && <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />}
            </button>
          ))}
        </div>
      )}
    </Menu>
  );
}

/* slim context bar when the founder switched to page mode — Facebook-style identity switch */
function PageModeBar() {
  const { companyList, actingPageId, setActingPage, navigate } = useApp();
  const company = companyList.find((c) => c.id === actingPageId);
  if (!company) return null;
  return (
    <div className="w-full border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-accent-subtle)" }}>
      <div className="mx-auto flex min-h-10 flex-wrap items-center gap-2 px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}>
        <Building2 size={14} aria-hidden className="shrink-0" style={{ color: "var(--st-accent-strong)" }} />
        <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>
          You're acting as {company.name} — posts and replies publish as the page
        </p>
        <Btn variant="quiet" size="sm" onClick={() => setActingPage(null)}>Back to my profile</Btn>
        <Btn variant="secondary" size="sm" onClick={() => navigate(`/companies/${company.id}?tab=activity`)}>Open page activity</Btn>
      </div>
    </div>
  );
}

export function SiteHeader() {
  const { path, navigate, signedIn, t, noticeList, currentMember, locale, unreadMessages, setChatOpen, site, invitationList, webmailList, actingPageId } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  /* section groups expand inline on mobile — the active section starts expanded */
  const [openGroup, setOpenGroup] = useState<"network" | "association" | null>(
    () => (sectionFor(path) === "network" ? "network" : sectionFor(path) === "association" ? "association" : null),
  );

  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setMobileOpen(false);
    setSearchOpen(false);
  }

  const unread = noticeList.filter((n) => !n.read).length;
  const t9 = (k: string) => t(k).text;
  /* section badges — each nav item surfaces its OWN unseen activity, live from the store:
     Home = every unseen activity (notices + messages), Association = association-child news
     (governance/payments/rewards/membership notices + webmail), Network = network-child news
     (job/publish/reply/mention notices + pending invitations for me). */
  const meId = currentMember?.id;
  const homeUnseen = signedIn ? unread + unreadMessages : 0;
  const associationUnseen = signedIn
    ? noticeList.filter((n) => !n.read && ["governance", "payment", "rewards", "membership"].includes(n.kind)).length
      + webmailList.filter((m) => m.folder === "inbox" && !m.read).length
    : 0;
  const networkUnseen = signedIn
    ? noticeList.filter((n) => !n.read && ["job", "publish", "reply", "mention"].includes(n.kind)).length
      + invitationList.filter((i) => i.toId === meId && i.status === "pending").length
    : 0;
  const isActive = (to: string) => {
    if (to === "/") return path === "/" || path.startsWith("/post") || path.startsWith("/page") || path.startsWith("/archive");
    if (to === "/network") return sectionFor(path) === "network";
    if (to === "/governance") return sectionFor(path) === "association";
    return path.split("?")[0].startsWith(to);
  };
  const section = sectionFor(path);
  const networkActiveKey = pickNetworkKey(path.split("?")[0]);
  const associationActiveKey = ASSOCIATION_TABS.find((tb) => tb.match.some((m) => path.split("?")[0].startsWith(m)))?.key ?? "governance";

  const navEntries: NavEntry[] = [
    { key: "home", to: "/", label: "Home", icon: Home, badge: homeUnseen },
    { key: "network", to: "/directory", label: "Network", icon: Users, mega: NETWORK_TABS, megaLabel: "Network", badge: networkUnseen },
    { key: "association", to: "/governance", label: "Association", icon: Landmark, mega: ASSOCIATION_TABS, megaLabel: "Association", badge: associationUnseen },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 90%, transparent)" }}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="mx-auto flex h-[var(--st-header-h)] items-center gap-2 px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}>
        {/* brand block IS the site picker — same pattern as the public header */}
        <Menu width={318} align="start" trigger={
          <button type="button" aria-label={`Switch site — current: ${site.name}`} aria-haspopup="true" title="Switch site"
            className="t-anim flex min-w-0 shrink-0 items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-1.5 pr-2.5 text-left hover:bg-[var(--st-surface-2)]">
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
              <GraduationCap size={19} />
            </span>
            <span className="hidden min-w-0 leading-tight sm:block">
              <span className="flex items-center gap-1">
                <span className="block max-w-[160px] truncate text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{site.name}</span>
                <ChevronDown size={12} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
              </span>
              <span className="block truncate text-[10.5px] font-medium text-[var(--st-muted)]">{site.chapter} · {site.region}</span>
            </span>
          </button>
        }>
          {(close) => <SitePickerBody close={close} />}
        </Menu>

        <GlobalSearch />

        {/* primary nav — icon above label, mega menus on hover */}
        <nav aria-label="Primary" className="ml-auto hidden items-center gap-0.5 md:flex">
          {navEntries.map((n) => n.mega ? (
            <MegaMenu key={n.key} tabs={n.mega} label={n.megaLabel ?? n.label} activeKey={n.key === "network" ? networkActiveKey : associationActiveKey} onPick={navigate}
              trigger={(open) => (
                <NavItem icon={n.icon} label={n.label} active={isActive(n.to) || open} badge={n.badge} onClick={() => navigate(n.to)} />
              )} />
          ) : (
            <NavItem key={n.key} icon={n.icon} label={n.label} active={isActive(n.to)} badge={n.badge} onClick={() => navigate(n.to)} />
          ))}

          {signedIn && (
            <NavItem icon={MessageSquare} label="Messaging" badge={unreadMessages} active={path.split("?")[0] === "/messaging"}
              onClick={() => setChatOpen(true, null)} />
          )}
          {/* notifications live IN the header, right after messaging — popover, not a page detour */}
          {signedIn && <NotificationNavItem />}
        </nav>

        <div className="ml-auto flex items-center gap-1 md:ml-1">
          {signedIn && <CreateMenu />}
          {signedIn && (
            <button type="button" aria-label="RUAA AI assistant" title="RUAA AI assistant (uses points)"
              className="t-anim hidden h-10 w-10 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] lg:grid"
              onClick={() => navigate("/assistant")}>
              <Sparkles size={18} aria-hidden style={{ color: "var(--st-accent)" }} />
            </button>
          )}
          <button type="button" aria-label="Open the public website" title="Public website"
            className="t-anim hidden h-10 w-10 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] lg:grid"
            onClick={() => navigate("/www")}>
            <Monitor size={18} aria-hidden />
          </button>
          <button type="button" aria-label="Search" className="t-anim grid h-10 w-10 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] md:hidden" onClick={() => setSearchOpen((o) => !o)}>
            <Search size={19} aria-hidden />
          </button>
          {!signedIn && <Btn variant="primary" size="sm" className="ml-1 hidden sm:inline-flex" onClick={() => navigate("/login")}>{t9("nav.signin")}</Btn>}
          <PersonaMenu />
          <button type="button" aria-label="Menu" aria-expanded={mobileOpen} className="t-anim grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] md:hidden" onClick={() => setMobileOpen((o) => !o)}>
            <LayoutGrid size={19} aria-hidden />
          </button>
        </div>
      </div>

      {/* page-mode context bar (founder acting as their company page) */}
      {actingPageId && <PageModeBar />}

      {section === "network" && <div className="mx-auto px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}><NetworkSubheader /></div>}
      {section === "association" && <div className="mx-auto px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}><AssociationSubheader /></div>}

      {searchOpen && (
        <div className="border-t px-[var(--st-gutter)] py-2.5 md:hidden" style={{ borderColor: "var(--st-border)" }}>
          <form role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { navigate(`/search?q=${encodeURIComponent(q)}`); setQ(""); setSearchOpen(false); } }}>
            <SearchInputInline value={q} onChange={setQ} placeholder={
              section === "network" ? "Search people, jobs, groups, events…"
                : section === "association" ? "Search documents, shop, rewards…"
                  : "Search people, companies, jobs, groups…"} />
          </form>
        </div>
      )}

      {mobileOpen && (
        <nav aria-label="Mobile" className="anim-pop border-t md:hidden" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          <div className="flex max-h-[70dvh] flex-col overflow-y-auto px-2 py-2">
            {/* Home + the two section groups (layered disclosures, not 18 flat rows) —
                each row carries its own unseen count, same rule as the desktop nav */}
            <button type="button" onClick={() => { navigate("/"); setMobileOpen(false); }}
              className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold"
              style={{ color: isActive("/") ? "var(--st-accent-strong)" : "var(--st-text-2)", background: isActive("/") ? "var(--st-accent-subtle)" : undefined }}>
              <span className="relative"><Home size={18} aria-hidden />{homeUnseen > 0 && <BadgeCount>{homeUnseen}</BadgeCount>}</span> Home
            </button>
            <MobileGroupRow label="Network" icon={Users} open={openGroup === "network"} active={sectionFor(path) === "network"} badge={networkUnseen}
              onToggle={() => setOpenGroup((g) => (g === "network" ? null : "network"))} />
            {openGroup === "network" && <MobileTabList tabs={NETWORK_TABS} onPick={(to) => { navigate(to); setMobileOpen(false); }} />}
            <MobileGroupRow label="Association" icon={Landmark} open={openGroup === "association"} active={sectionFor(path) === "association"} badge={associationUnseen}
              onToggle={() => setOpenGroup((g) => (g === "association" ? null : "association"))} />
            {openGroup === "association" && <MobileTabList tabs={ASSOCIATION_TABS} onPick={(to) => { navigate(to); setMobileOpen(false); }} />}
            {signedIn ? (
              <>
                <div className="my-2 border-t" style={{ borderColor: "var(--st-border)" }} />
                <button type="button" onClick={() => { navigate("/messaging"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <MessageSquare size={18} aria-hidden /> Messaging {unreadMessages > 0 && <Pill tone="danger">{unreadMessages}</Pill>}
                </button>
                <button type="button" onClick={() => { navigate("/notifications"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <Bell size={18} aria-hidden /> Notifications {unread > 0 && <Pill tone="danger">{unread}</Pill>}
                </button>
                <button type="button" onClick={() => { navigate("/me"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <UserRound size={18} aria-hidden /> {locale === "bn" ? "আমার অ্যাকাউন্ট" : "My account"}
                </button>
                <button type="button" onClick={() => { navigate("/settings"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <Settings size={18} aria-hidden /> Settings
                </button>
                <button type="button" onClick={() => { navigate("/me?tab=saved"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <Bookmark size={18} aria-hidden /> My items (saved)
                </button>
                <button type="button" onClick={() => { navigate("/support"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <LifeBuoy size={18} aria-hidden /> Help & support
                </button>
                <button type="button" onClick={() => { navigate("/www"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <Monitor size={18} aria-hidden /> Public website
                </button>
              </>
            ) : (
              <div className="p-3">
                <Btn variant="primary" block onClick={() => { navigate("/login"); setMobileOpen(false); }}>{t9("nav.signin")}</Btn>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

/* Mobile disclosure group: a section row that expands its picker tabs inline (layered, not flat) */
function MobileGroupRow({ label, icon: Icon, open, onToggle, active, badge }: { label: string; icon: React.ElementType; open: boolean; onToggle: () => void; active?: boolean; badge?: number }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${label} section${open ? " — expanded" : ""}${badge ? ` — ${badge} new` : ""}`}
      className="t-anim flex min-h-11 w-full items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold"
      style={{ color: active ? "var(--st-accent-strong)" : "var(--st-text-2)", background: active && !open ? "var(--st-accent-subtle)" : undefined }}>
      <span className="relative"><Icon size={18} aria-hidden />{(badge ?? 0) > 0 && <BadgeCount>{badge}</BadgeCount>}</span> {label}
      <ChevronDown size={14} aria-hidden className={cx("ml-auto t-anim shrink-0", open && "rotate-180")} />
    </button>
  );
}

/** Mobile tab list inside a group: first rows visible, the tail folds behind a
 *  nested "More" disclosure — same nested-overflow rule as the desktop picker. */
const MOBILE_ROW_LIMIT = 6;
function MobileTabList({ tabs, onPick }: { tabs: PickerTab[]; onPick: (to: string) => void }) {
  const [more, setMore] = useState(false);
  const shown = tabs.slice(0, MOBILE_ROW_LIMIT);
  const hidden = tabs.slice(MOBILE_ROW_LIMIT);
  const row = (t: PickerTab) => (
    <button key={t.key} type="button" onClick={() => onPick(t.to)}
      className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 pl-6 text-[13.5px] font-semibold text-[var(--st-text-2)]">
      <t.icon size={15} aria-hidden /> {t.label}
      {t.group && <span className="ml-auto shrink-0 text-[10px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{t.group}</span>}
    </button>
  );
  return (
    <div className="flex flex-col gap-0.5">
      {shown.map(row)}
      {hidden.length > 0 && (
        <>
          <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)}
            className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 pl-6 text-[13px] font-bold text-[var(--st-muted)]">
            <MoreHorizontal size={15} aria-hidden /> {more ? "Less" : `More (${hidden.length})`}
            <ChevronDown size={12} aria-hidden className={cx("t-anim", more && "rotate-180")} />
          </button>
          {more && hidden.map(row)}
        </>
      )}
    </div>
  );
}

function SearchInputInline({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className={cx(inputBase, "h-11 pl-9")} style={{ paddingTop: "var(--st-input-pad)", paddingBottom: "var(--st-input-pad)" }} />
    </div>
  );
}

/* ---------------- footer ---------------- */

/* Member-area footer: compact — a single row. The public website keeps its rich footer. */
export function SiteFooter() {
  const { navigate, site, network } = useApp();
  const links: [string, string][] = [
    ["/directory", "People"], ["/jobs", "Jobs"], ["/events", "Events"], ["/articles", "Articles"],
    ["/governance", "Governance"], ["/rewards", "Rewards"], ["/support", "Support"],
    ["/www", "Public website"], ["/www/privacy", "Privacy"], ["/www/terms", "Terms"],
  ];
  return (
    <footer className="mt-[var(--st-section-gap)] border-t" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <div className="mx-auto flex max-w-[var(--st-wide-w)] flex-wrap items-center gap-x-1 gap-y-2 px-[var(--st-gutter)] py-3.5 lg:px-6">
        <button type="button" onClick={() => navigate("/")} className="t-anim flex shrink-0 items-center gap-2 pr-2" aria-label={`${site.name} home`}>
          <span aria-hidden className="grid h-6 w-6 place-items-center rounded-[7px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <GraduationCap size={12} />
          </span>
          <span className="hidden text-[12.5px] font-bold sm:inline" style={{ color: "var(--st-text)" }}>{site.name}</span>
        </button>
        <span aria-hidden className="hidden h-4 w-px sm:block" style={{ background: "var(--st-border)" }} />
        <nav aria-label="Footer" className="flex min-w-0 flex-wrap items-center gap-x-1">
          {links.map(([to, label]) => (
            <button key={to} type="button" onClick={() => navigate(to)}
              className="t-anim rounded-full px-2.5 py-1 text-[12px] font-medium text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-accent)]">
              {label}
            </button>
          ))}
        </nav>
        <p className="ml-auto hidden shrink-0 text-[11.5px] text-[var(--st-muted)] lg:block">© 2026 {network.name}</p>
      </div>
    </footer>
  );
}

/* ---------------- mobile bottom nav ---------------- */

function MobileBottomNav() {
  const { path, navigate, signedIn, unreadMessages, currentMember, noticeList, invitationList, webmailList } = useApp();
  /* same live counts as the header nav — Home & Association carry their unseen totals */
  const unread = noticeList.filter((n) => !n.read).length;
  const meId = currentMember?.id;
  const homeUnseen = signedIn ? unread + unreadMessages : 0;
  const associationUnseen = signedIn
    ? noticeList.filter((n) => !n.read && ["governance", "payment", "rewards", "membership"].includes(n.kind)).length
      + webmailList.filter((m) => m.folder === "inbox" && !m.read).length
    : 0;
  const networkUnseen = signedIn
    ? noticeList.filter((n) => !n.read && ["job", "publish", "reply", "mention"].includes(n.kind)).length
      + invitationList.filter((i) => i.toId === meId && i.status === "pending").length
    : 0;
  const isActive = (to: string) => {
    if (to === "/") return path === "/" || path.startsWith("/post") || path.startsWith("/page") || path.startsWith("/archive");
    if (to === "/directory") return sectionFor(path) === "network";
    if (to === "/governance") return sectionFor(path) === "association";
    if (to === "/me") return path.split("?")[0] === "/me";
    return path.split("?")[0].startsWith(to);
  };
  const items = [
    { to: "/", label: "Home", icon: Home, active: isActive("/"), badge: homeUnseen },
    { to: "/directory", label: "Network", icon: Users, active: isActive("/directory"), badge: networkUnseen },
    { to: "/governance", label: "Assoc.", icon: Landmark, active: isActive("/governance"), badge: associationUnseen },
    { to: "/messaging", label: "Chat", icon: MessageSquare, active: path.split("?")[0] === "/messaging", badge: unreadMessages, onClick: () => navigate("/messaging") },
  ];
  return (
    <nav aria-label="Mobile bottom navigation" className="fixed inset-x-0 bottom-0 z-[80] border-t backdrop-blur-md md:hidden"
      style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 92%, transparent)" }}>
      <div className="grid grid-cols-5">
        {items.map((it) => (
          <button key={it.to} type="button" onClick={() => (it.onClick ? it.onClick() : navigate(it.to))}
            aria-current={it.active ? "page" : undefined}
            className="t-anim relative flex min-h-[56px] flex-col items-center justify-center gap-1"
            style={{ color: it.active ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
            <span className="relative">
              <it.icon size={19} aria-hidden />
              {it.badge > 0 && <BadgeCount>{it.badge}</BadgeCount>}
            </span>
            <span className="text-[10px] font-semibold leading-none">{it.label}</span>
          </button>
        ))}
        {signedIn ? (
          <button type="button" onClick={() => navigate("/me")} aria-current={isActive("/me") ? "page" : undefined}
            className="t-anim relative flex min-h-[56px] flex-col items-center justify-center gap-1"
            style={{ color: isActive("/me") ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
            <span className="rounded-full" style={frameShadow(currentMember?.highlight)}>
              <Avatar name={currentMember?.name ?? "Me"} hue={currentMember?.hue ?? 140} size={20} src={currentMember?.avatarUrl} />
            </span>
            <span className="text-[10px] font-semibold leading-none">Me</span>
          </button>
        ) : (
          <button type="button" onClick={() => navigate("/login")} className="t-anim flex min-h-[56px] flex-col items-center justify-center gap-1" style={{ color: "var(--st-text-2)" }}>
            <span className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>→</span>
            <span className="text-[10px] font-semibold leading-none">Sign in</span>
          </button>
        )}
      </div>
    </nav>
  );
}

/* ---------------- site layout ---------------- */

export function SiteShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const { chatOpen } = useApp();
  return (
    /* the chat rail takes LAYOUT space on desktop (padding shifts content, nothing floats over it) */
    <div className={cx("st-surface flex min-h-screen flex-col transition-[padding-right] duration-200", chatOpen && "md:pr-[400px]")}>
      <SiteHeader />
      <main id="main" className="flex-1">
        <div className="mx-auto w-full px-[var(--st-gutter)] py-[var(--st-section-gap)] pb-24 lg:px-6" style={{ maxWidth: wide ? "var(--st-wide-w)" : "var(--st-content-w)" }}>
          {children}
        </div>
      </main>
      <SiteFooter />
      {/* spacer so the fixed bottom nav never covers footer content on mobile */}
      <div aria-hidden className="h-[56px] md:hidden" />
      <MobileBottomNav />
      <FloatingChat />
      <CallOverlay />
      <CreateFlows />
    </div>
  );
}
