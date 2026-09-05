"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight, Award, BadgeCheck, BookOpen, Briefcase, Building2, Calendar, CheckCircle2, ChevronDown, ChevronRight, Database, Download, Droplet, Flag,
  ExternalLink, Facebook, FileUp, Gamepad2, Globe, GraduationCap, HandCoins, Handshake, Landmark, LifeBuoy, Linkedin, Lock, Mail, MapPin, Menu as MenuIcon,
  Move3d, Newspaper, Phone, ScanText, Search, Send, Sparkles, Table2, ThumbsUp, Twitter, Users, Vote, X, Youtube, FileText, TrendingUp,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApp } from "./store";
import {
  Avatar, Btn, Card, Field, Menu, PageHead, Pill, Progress, SectionHead, SegTabs, StatTile, TextInput, Textarea, cx, money, useClickAway,
} from "./ui";
import { SchematicMap, LeafletMap, type MapPinItem } from "./map";
import { AdSlot } from "./ads";
import { SitePickerBody } from "./site-shell";
import { GlobeOrMap, GlobeMapToggle, Sparkline, ChartBars, ChartDonut, ChartFrame, ChartRadial, HeroConstellation3D, type GlobeArc, type GlobePin } from "./visuals";
import {
  awardShowcases, batchResults, campuses, committees, causes, DEPT_FULL, geoCities, memberGrowth, partners, publicStats, toppers,
  causeFundingSeries, engagementWeekly,
} from "./data";
import { DataTable, type Column } from "./table";
import { RecordSheet } from "./screens-campus";
import type { ResultRecord } from "./types";
import { DirectoryBody } from "./screens-hub";

/* =================== public site chrome =================== */

interface MenuLink { label: string; to: string; hint?: string; icon: LucideIcon }
interface MenuGroup {
  label: string;
  desc: string;
  icon: LucideIcon;
  cta: { label: string; to: string };
  align?: "start" | "end";
  items: MenuLink[];
}

const MENU: MenuGroup[] = [
  {
    label: "Association",
    desc: "About RUAA",
    icon: Landmark,
    cta: { label: "Read the constitution & byelaws", to: "/www/about" },
    items: [
      { label: "About RUAA", to: "/www/about", hint: "The story & constitution", icon: BookOpen },
      { label: "Governing bodies", to: "/www/governing", hint: "Executive & action committees", icon: Landmark },
    ],
  },
  {
    label: "Engage",
    desc: "Be part of RUAA",
    icon: Handshake,
    cta: { label: "See open volunteer roles", to: "/www/engage" },
    items: [
      { label: "Volunteer", to: "/www/engage", hint: "Merge your efforts together", icon: Handshake },
      { label: "Leaderboard & awards", to: "/www/leaderboard", hint: "Contribution & recognition", icon: Award },
      { label: "Member directory", to: "/www/directory", hint: "Find classmates", icon: Users },
    ],
  },
  {
    label: "Media",
    desc: "News & updates",
    icon: Newspaper,
    cta: { label: "Read this month's alumni letter", to: "/www/news" },
    align: "end",
    items: [
      { label: "News & updates", to: "/www/news", hint: "Stories from the community", icon: Newspaper },
      { label: "Notices & circulars", to: "/www/news?tab=notices", hint: "Association updates", icon: FileText },
    ],
  },
  {
    label: "Resources",
    desc: "Benefits of RUAA",
    icon: BadgeCheck,
    cta: { label: "Compare membership plans", to: "/www/join" },
    align: "end",
    items: [
      { label: "Membership & benefits", to: "/www/join", hint: "Plans and what you get", icon: BadgeCheck },
      { label: "Results & toppers", to: "/www/results", hint: "Batch results, roll search", icon: GraduationCap },
      { label: "Data & insights", to: "/www/insights", hint: "Growth, maps, live charts", icon: TrendingUp },
      { label: "Contact us", to: "/www/contact", hint: "Reach the secretariat", icon: Mail },
    ],
  },
];

const RELATED_SITES = [
  { label: "Riverside University", url: "https://riverside.example", desc: "Official university website" },
  { label: "Ex-Students Forum", url: "https://esf.example", desc: "The campus ESF chapter" },
  { label: "Alumni Commons", url: "https://alumnicommons.example", desc: "The network we run on" },
];

function publicSectionFor(path: string): string {
  const base = path.split("?")[0];
  if (base === "/www" || base === "/www/") return "Home";
  if (base.startsWith("/www/about") || base.startsWith("/www/governing")) return "Association";
  if (base.startsWith("/www/engage") || base.startsWith("/www/leaderboard") || base.startsWith("/www/directory")) return "Engage";
  if (base.startsWith("/www/news")) return "Media";
  if (base.startsWith("/www/join") || base.startsWith("/www/results") || base.startsWith("/www/insights") || base.startsWith("/www/contact")) return "Resources";
  return "";
}

function PublicTopbar() {
  const { locale, setLocale, toast } = useApp();
  return (
    <div className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
      <div className="mx-auto flex h-8 max-w-6xl items-center gap-4 px-4 text-[11px] lg:px-6">
        <span className="hidden items-center gap-1.5 font-semibold text-[var(--st-muted)] sm:flex"><Globe size={11} aria-hidden /> RUAA network</span>
        <div className="hidden items-center gap-3 md:flex">
          {RELATED_SITES.map((l) => (
            <button key={l.label} type="button" title={l.desc} onClick={() => toast("info", `Opens ${l.url} in a new tab`)}
              className="t-anim font-medium text-[var(--st-text-2)] hover:text-[var(--st-accent)]">{l.label}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => setLocale(locale === "en" ? "bn" : "en")}
            className="t-anim rounded-full border px-2 py-0.5 text-[10.5px] font-bold" style={{ borderColor: "var(--st-border)" }}>
            {locale === "en" ? "বাংলা" : "English"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PublicMegaMenu({ group, active }: { group: MenuGroup; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const { navigate, path } = useApp();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  /* click-away + Escape: the panel closes wherever the user clicks next */
  const awayRef = useClickAway<HTMLDivElement>(() => setOpen(false), open);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  /* close on route change */
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) { setSeenPath(path); setOpen(false); }
  const GroupIcon = group.icon;
  const lit = open || active;
  return (
    <div ref={awayRef} className="relative flex" onMouseEnter={() => { if (timer.current) clearTimeout(timer.current); setOpen(true); }}
      onMouseLeave={() => { timer.current = setTimeout(() => setOpen(false), 160); }}>
      <button type="button" aria-expanded={open} aria-haspopup="menu" aria-current={active ? "page" : undefined} onClick={() => setOpen((o) => !o)}
        className="t-anim group relative flex h-14 flex-col items-start justify-center gap-1 px-3 text-left">
        <span className="flex items-center gap-1 text-[13px] font-bold leading-none" style={{ color: lit ? "var(--st-accent-strong)" : "var(--st-text)" }}>
          {group.label}
          <ChevronDown size={12} aria-hidden className={cx("t-anim", open && "rotate-180")} />
        </span>
        <span className="hidden text-[10px] font-medium leading-none lg:block" style={{ color: lit ? "var(--st-accent)" : "var(--st-text-2)" }}>{group.desc}</span>
        <span aria-hidden className={cx("t-anim absolute inset-x-3 bottom-0 h-[2.5px] origin-left rounded-t-[3px]", lit ? "scale-x-100" : "scale-x-0")} style={{ background: "var(--st-accent)" }} />
      </button>
      {open && (
        <div role="menu" aria-label={group.label} className={cx("anim-pop absolute top-[56px] z-50 w-[350px] overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]", group.align === "end" ? "right-0" : "left-0")}
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          <div className="flex items-center gap-2.5 border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}><GroupIcon size={13} /></span>
            <span><span className="block text-[12.5px] font-bold leading-none">{group.label}</span><span className="mt-1 block text-[10.5px] leading-none text-[var(--st-text-2)]">{group.desc}</span></span>
          </div>
          <div className="p-1.5">
          {group.items.map((it) => { const ItemIcon = it.icon; return (
            <button key={it.label} type="button" role="menuitem" onClick={() => { navigate(it.to); setOpen(false); }}
              className="group/item t-anim flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left hover:bg-[var(--st-surface-2)]">
              <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] border" style={{ borderColor: "var(--st-border)", color: "var(--st-accent)" }}><ItemIcon size={15} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{it.label}</span>
                {it.hint && <span className="block text-[11px] text-[var(--st-text-2)]">{it.hint}</span>}
              </span>
              <ChevronRight size={13} aria-hidden className="t-anim opacity-30 group-hover/item:translate-x-0.5 group-hover/item:opacity-70" />
            </button>
          ); })}
          </div>
          <button type="button" role="menuitem" onClick={() => { navigate(group.cta.to); setOpen(false); }} className="t-anim flex w-full items-center justify-between gap-2 border-t px-3.5 py-2.5 text-left" style={{ borderColor: "var(--st-border)", background: "var(--st-accent-subtle)" }}>
            <span className="text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{group.cta.label}</span><ArrowRight size={13} aria-hidden style={{ color: "var(--st-accent)" }} />
          </button>
        </div>
      )}
    </div>
  );
}

function PublicNavLink({ active, onClick }: { active: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className="t-anim relative flex h-14 flex-col items-start justify-center gap-1 px-3 text-left"><span className="text-[13px] font-bold leading-none" style={{ color: active ? "var(--st-accent-strong)" : "var(--st-text)" }}>Home</span><span className="hidden text-[10px] font-medium leading-none text-[var(--st-text-2)] lg:block">The public site</span><span aria-hidden className={cx("t-anim absolute inset-x-3 bottom-0 h-[2.5px] rounded-t-[3px]", active ? "scale-x-100" : "scale-x-0")} style={{ background: "var(--st-accent)" }} /></button>;
}

function MobilePublicMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate, path, signedIn, site, currentMember, toast } = useApp();
  if (!open || typeof document === "undefined") return null;
  const section = publicSectionFor(path);
  const short = site.name.split(" ")[0];
  const go = (to: string) => { navigate(to); onClose(); };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Public navigation" className="fixed inset-0 z-[100] flex flex-col lg:hidden" style={{ background: "var(--st-bg)" }}>
      <div className="flex h-16 shrink-0 items-center gap-3 border-b px-4" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}><GraduationCap size={19} /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-bold">{site.name}</p><p className="text-[10.5px] font-medium text-[var(--st-muted)]">Public site navigation</p></div>
        <button type="button" autoFocus aria-label="Close menu" onClick={onClose} className="t-anim grid h-11 w-11 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]"><X size={20} aria-hidden /></button>
      </div>
      <nav aria-label="Mobile public menu" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
        <button type="button" onClick={() => go("/www")} aria-current={section === "Home" ? "page" : undefined} className="t-anim mb-3 flex min-h-12 w-full items-center gap-3 rounded-[var(--st-radius-card)] border px-3 text-left" style={{ borderColor: section === "Home" ? "var(--st-accent)" : "var(--st-border)", background: section === "Home" ? "var(--st-accent-subtle)" : "var(--st-surface)" }}><span className="grid h-8 w-8 place-items-center rounded-[9px]" style={{ background: "var(--st-surface-2)", color: "var(--st-accent)" }}><GraduationCap size={15} aria-hidden /></span><span className="flex-1 text-[13.5px] font-bold">Home</span><ChevronRight size={13} aria-hidden className="opacity-40" /></button>
        <div className="grid gap-3 sm:grid-cols-2">
          {MENU.map((group) => { const GroupIcon = group.icon; return (
            <section key={group.label} aria-labelledby={`public-mobile-${group.label}`} className="rounded-[var(--st-radius-card)] border p-2" style={{ borderColor: section === group.label ? "var(--st-accent)" : "var(--st-border)", background: "var(--st-surface)" }}>
              <h2 id={`public-mobile-${group.label}`} className="flex items-center gap-2 px-2 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]"><GroupIcon size={12} aria-hidden style={{ color: "var(--st-accent)" }} />{group.label}<span className="normal-case tracking-normal">· {group.desc}</span></h2>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-1">
                {group.items.map((item) => { const ItemIcon = item.icon; const current = path.split("?")[0] === item.to.split("?")[0]; return (
                  <button key={item.label} type="button" onClick={() => go(item.to)} aria-current={current ? "page" : undefined} className="t-anim flex min-h-[82px] min-w-0 flex-col items-start gap-2 rounded-[10px] p-2.5 text-left sm:min-h-11 sm:flex-row sm:items-center" style={current ? { background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { background: "var(--st-surface-2)", color: "var(--st-text-2)" }}><ItemIcon size={15} aria-hidden className="shrink-0" style={{ color: "var(--st-accent)" }} /><span className="min-w-0"><span className="block text-[12.5px] font-semibold leading-tight">{item.label}</span><span className="mt-0.5 line-clamp-2 block text-[10.5px] leading-tight opacity-70">{item.hint}</span></span></button>
                ); })}
              </div>
            </section>
          ); })}
        </div>
        <section className="mt-3 rounded-[var(--st-radius-card)] border p-2" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }} aria-labelledby="public-mobile-related"><h2 id="public-mobile-related" className="px-2 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Related sites</h2><div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">{RELATED_SITES.map((related) => <button key={related.label} type="button" title={related.desc} onClick={() => toast("info", `Opens ${related.url} in a new tab`)} className="t-anim flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--st-surface-2)] px-2.5 text-left text-[11.5px] font-semibold text-[var(--st-text-2)]"><ExternalLink size={13} aria-hidden className="shrink-0 text-[var(--st-accent)]" /><span className="min-w-0 line-clamp-2">{related.label}</span></button>)}</div></section>
        <div className="mt-3"><Btn block variant="primary" onClick={() => go(signedIn ? "/" : "/login")}>{signedIn ? `Open my${short} member app` : "Sign in / create account"}</Btn>{signedIn && currentMember && <p className="pt-2 text-center text-[11px] text-[var(--st-muted)]">Signed in as {currentMember.name}</p>}</div>
      </nav>
    </div>,
    document.body,
  );
}

function PublicHeader() {
  const { navigate, signedIn, site, currentMember, path } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const section = publicSectionFor(path);
  const short = site.name.split(" ")[0];
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) { setSeenPath(path); setMobileOpen(false); }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKey); };
  }, [mobileOpen]);
  return (
    <header className="sticky top-0 z-40 border-b backdrop-blur-md transition-[box-shadow] duration-300" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 94%, transparent)", boxShadow: scrolled ? "var(--st-shadow-md)" : "none" }}>
      <div className="mx-auto flex h-[56px] max-w-6xl items-center gap-3 px-4 lg:px-6">
        {/* brand block IS the site picker — current site shows here */}
        <Menu width={318} align="start" trigger={
          <button type="button" aria-label={`Switch site — current: ${site.name}`} aria-haspopup="true" title="Switch site"
            className="t-anim flex min-w-0 items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-1.5 pr-2.5 text-left hover:bg-[var(--st-surface-2)]">
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
              <GraduationCap size={18} />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="flex items-center gap-1">
                <span className="block truncate text-[13.5px] font-bold sm:text-[15px]" style={{ color: "var(--st-text)" }}>{site.name}</span>
                <span className="text-[11px] text-[var(--st-muted)] sm:hidden" aria-hidden>·</span>
                <ChevronDown size={12} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
              </span>
              <span className="hidden truncate text-[10.5px] font-medium text-[var(--st-muted)] sm:block">{site.chapter} · {site.region} · switch site</span>
            </span>
          </button>
        }>
          {(close) => <SitePickerBody close={close} />}
        </Menu>
        <nav aria-label="Public site" className="ml-1 hidden items-center gap-1 lg:flex">
          <PublicNavLink active={section === "Home"} onClick={() => navigate("/www")} />
          {MENU.map((g) => <PublicMegaMenu key={g.label} group={g} active={section === g.label} />)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {signedIn && (
            <button type="button" onClick={() => navigate("/")} aria-label="Open the member app"
              className="t-anim hidden h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold text-[var(--st-text-2)] hover:text-[var(--st-text)] lg:flex"
              style={{ borderColor: "var(--st-border-strong)" }}>
              <span aria-hidden className="rounded-full" style={currentMember ? { boxShadow: "0 0 0 2px var(--st-accent)" } : undefined}>
                <Avatar name={currentMember?.name ?? "Me"} hue={currentMember?.hue ?? 140} size={20} src={currentMember?.avatarUrl} />
              </span>
              Member app
            </button>
          )}
          <Btn variant="primary" size="sm" icon={<Sparkles size={13} aria-hidden />}
            aria-label={`my${short} — member app`}
            onClick={() => navigate(signedIn ? "/" : "/login")}>
            <span className="hidden sm:inline">my{short}</span>
          </Btn>
          <button type="button" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}
            className="t-anim grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] lg:hidden">
            {mobileOpen ? <X size={19} aria-hidden /> : <MenuIcon size={19} aria-hidden />}
          </button>
        </div>
      </div>
      <MobilePublicMenu open={mobileOpen} onClose={() => setMobileOpen(false)} />
    </header>
  );
}

function PublicFooter() {
  const { navigate, site, network, toast, locale, setLocale } = useApp();
  const [email, setEmail] = useState("");
  return (
    <footer className="mt-8 border-t" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      {/* newsletter band */}
      <div className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-accent-subtle)" }}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-2.5 lg:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>The alumni letter — once a month, no noise</p>
            <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">Event invites, obituaries, job openings and one member story. {locale === "bn" ? "বাংলায়ও পাওয়া যায়।" : ""}</p>
          </div>
          <form className="flex w-full max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); if (email.includes("@")) { toast("success", "Subscribed — the next letter lands on the 1st"); setEmail(""); } }}>
            <TextInput value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="you@example.com" aria-label="Email for newsletter" />
            <Btn variant="primary" icon={<Send size={13} aria-hidden />} aria-label="Subscribe">Subscribe</Btn>
          </form>
          <button type="button" onClick={() => setLocale(locale === "en" ? "bn" : "en")} className="t-anim rounded-full border px-3 py-1.5 text-[11.5px] font-bold" style={{ borderColor: "var(--st-border)" }}>
            {locale === "en" ? "বাংলা সংস্করণ" : "English edition"}
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-6">
        <div>
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
              <GraduationCap size={17} />
            </span>
            <span className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{site.name}</span>
          </div>
          <p className="mt-3 max-w-sm text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
            {site.tagline} — founded 1996, run by volunteers, one reunion at a time.
          </p>
          <div className="mt-4 flex flex-col gap-1.5 text-[12.5px] text-[var(--st-text-2)]">
            <span className="flex items-center gap-2"><Mail size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> office@ruaa.example</span>
            <span className="flex items-center gap-2"><Phone size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> +880 2-9661200</span>
            <span className="flex items-center gap-2"><MapPin size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> Alumni House, University Road, Dhaka</span>
          </div>
          <div className="mt-4 flex gap-2">
            {[Facebook, Linkedin, Twitter, Youtube].map((Icon, i) => (
              <button key={i} type="button" aria-label="Social link" onClick={() => toast("info", "Social profile opens in a new tab")}
                className="t-anim grid h-9 w-9 place-items-center rounded-full border text-[var(--st-text-2)] hover:text-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
                <Icon size={14} aria-hidden />
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Association</p>
          <div className="mt-2.5 flex flex-col gap-2">
            {[["/www/about", "About & constitution"], ["/www/governing", "Governing bodies"], ["/www/leaderboard", "Leaderboard & awards"], ["/governance", "Meetings & minutes"]].map(([to, label]) => (
              <button key={to} type="button" className="text-left text-[12.5px] font-medium text-[var(--st-text-2)] hover:text-[var(--st-accent)]" onClick={() => navigate(to)}>{label}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Engage</p>
          <div className="mt-2.5 flex flex-col gap-2">
            {[["/www/directory", "Member directory"], ["/network/groups", "Groups"], ["/events", "Events"], ["/network/blood-bank", "Blood bank"], ["/www/engage", "Volunteer"]].map(([to, label]) => (
              <button key={to} type="button" className="text-left text-[12.5px] font-medium text-[var(--st-text-2)] hover:text-[var(--st-accent)]" onClick={() => navigate(to)}>{label}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Resources</p>
          <div className="mt-2.5 flex flex-col gap-2">
            {[["/www/join", "Join the association"], ["/www/results", "Results & toppers"], ["/www/news", "News & notices"], ["/shop", "Shop & donate"], ["/www/contact", "Contact us"]].map(([to, label]) => (
              <button key={to} type="button" className="text-left text-[12.5px] font-medium text-[var(--st-text-2)] hover:text-[var(--st-accent)]" onClick={() => navigate(to)}>{label}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t" style={{ borderColor: "var(--st-border)" }}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 lg:px-6">
          <p className="text-[11.5px] text-[var(--st-muted)]">© 2026 {site.name} · part of {network.name}</p>
          <div className="flex gap-4">
            {[["/www/privacy", "Privacy policy"], ["/www/terms", "Terms of service"], ["/www/contact", "Contact"]].map(([to, label]) => (
              <button key={to} type="button" className="text-[11.5px] font-medium text-[var(--st-muted)] hover:text-[var(--st-accent)]" onClick={() => navigate(to)}>{label}</button>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

export function PublicChrome({ children }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="st-surface flex min-h-screen flex-col">
      <PublicTopbar />
      <PublicHeader />
      <main id="main" className="flex-1">
        {/* same container as the header: content edges always align with the brand block */}
        <div className="mx-auto w-full max-w-6xl px-4 py-5 lg:px-6">
          {children}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

/* =================== scrollytelling primitives =================== */

/** Wrap content to fade/slide in as it enters the viewport (once). */
function Reveal({ children, className, delay = 0, variant }: { children: React.ReactNode; className?: string; delay?: number; variant?: "up" | "left" | "zoom" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) { setInView(true); io.disconnect(); }
    }, { threshold: 0.1, rootMargin: "0px 0px -36px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);
  return (
    <div ref={ref} style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={cx("reveal", variant === "left" && "rv-left", variant === "zoom" && "rv-zoom", inView && "is-in", className)}>
      {children}
    </div>
  );
}

/** Chapter kicker — numbered label + self-drawing rule, above a section head. */
function ChapterHead({ n, title, hint, action, id }: { n: string; title: string; hint?: string; action?: React.ReactNode; id?: string }) {
  return (
    <Reveal>
      <div id={id} className="scroll-mt-[92px]">
        <div className="flex items-center gap-3">
          <span className="font-mono-technical text-[10.5px] font-bold uppercase tracking-[0.18em]" style={{ color: "var(--st-accent-strong)" }}>
            Chapter {n}
          </span>
          <span className="ch-rule min-w-10 flex-1" aria-hidden />
        </div>
        <div className="mt-1.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>{title}</h2>
            {hint && <p className="mt-0.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{hint}</p>}
          </div>
          {action}
        </div>
      </div>
    </Reveal>
  );
}

interface Chapter { id: string; n: string; label: string }

/** Fixed right rail — chapter dots with active tracking + jump-to-section. */
function ChapterRail({ chapters }: { chapters: Chapter[] }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const line = window.scrollY + window.innerHeight * 0.4;
      let act = 0;
      chapters.forEach((c, i) => {
        const el = document.getElementById(c.id);
        if (el && el.getBoundingClientRect().top + window.scrollY <= line) act = i;
      });
      setActive(act);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [chapters]);
  return (
    <nav className="ch-rail" aria-label="Chapters on this page">
      {chapters.map((c, i) => (
        <button key={c.id} type="button" aria-current={i === active}
          onClick={() => document.getElementById(c.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          title={`Chapter ${c.n} — ${c.label}`}>
          <span className="ch-num" aria-hidden>{c.n} · {c.label}</span>
          <span className="ch-dot" aria-hidden />
        </button>
      ))}
    </nav>
  );
}

/** Top reading-progress bar for the story. */
function ScrollProgress() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const p = h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight);
      if (ref.current) ref.current.style.width = `${Math.min(100, p * 100)}%`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return <div ref={ref} className="ch-progress" aria-hidden />;
}

/**
 * Scroll parallax layer — translates its content by `speed` (px per viewport)
 * relative to the element's distance from the viewport centre. Reduced-motion
 * aware; rAF-throttled; pauses while off-screen. Layered inside Reveal so the
 * entrance animation and the parallax drift compose (nested transforms).
 */
function Parallax({ speed = 0.08, className, children, style }: { speed?: number; className?: string; children?: React.ReactNode; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0; let inView = true;
    const io = new IntersectionObserver((en) => { inView = en[0]?.isIntersecting ?? true; }, { threshold: 0 });
    io.observe(el);
    const update = () => {
      raf = 0;
      if (!inView) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const rel = (r.top + r.height / 2 - vh / 2) / vh; /* ≈ -0.5 … 1.5 */
      el.style.transform = `translate3d(0, ${(rel * speed * 100).toFixed(2)}px, 0)`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [speed]);
  return <div ref={ref} className={cx("will-change-transform", className)} style={style}>{children}</div>;
}

/** Pointer tilt — cards lift and tilt toward the cursor (max `max` degrees). */
function TiltCard({ max = 5, className, children }: { max?: number; className?: string; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const y = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      el.style.transform = `perspective(720px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateY(-3px)`;
      el.style.setProperty("--tilt-x", String(x)); el.style.setProperty("--tilt-y", String(y));
    };
    const leave = () => { el.style.transform = ""; };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, [max]);
  return <div ref={ref} className={cx("t-anim-tilt", className)}>{children}</div>;
}

/** Count-up number — animates from 0 to `value` the first time it enters the viewport. */
function CountUp({ value, className, style, duration = 1100 }: { value: number; className?: string; style?: React.CSSProperties; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(() => {
    /* reduced-motion: skip the animation and show the final value immediately */
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return value.toLocaleString();
    return "0";
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(value * eased).toLocaleString());
      if (p < 1) raf = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver((en) => {
      if (en[0]?.isIntersecting) { io.disconnect(); raf = requestAnimationFrame(step); }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [value, duration]);
  return <span ref={ref} className={className} style={style}>{display}</span>;
}

const HOME_CHAPTERS: Chapter[] = [
  { id: "ch-network", n: "01", label: "The network" },
  { id: "ch-pulse", n: "02", label: "Pulse" },
  { id: "ch-reach", n: "03", label: "Reach" },
  { id: "ch-circles", n: "04", label: "Four circles" },
  { id: "ch-life", n: "05", label: "Community life" },
  { id: "ch-giving", n: "06", label: "Giving & partners" },
  { id: "ch-voice", n: "07", label: "Voice" },
  { id: "ch-join", n: "08", label: "Join" },
];

/* =================== HOME =================== */

export function WebsiteHome() {
  const { navigate, signedIn, memberList, eventList, content, feedItems, toast } = useApp();
  const [q, setQ] = useState("");
  const [geoView, setGeoView] = useState<"globe" | "map">("globe");
  const upcoming = eventList.filter((e) => e.status === "upcoming").slice(0, 3);
  const pastEvents = eventList.filter((e) => e.status !== "upcoming").slice(0, 3);
  const news = content.filter((c) => c.type === "post" && c.status === "published").slice(0, 3);
  const activity = feedItems.slice(0, 4);

  const mapPins: MapPinItem[] = geoCities.map((c) => ({
    id: c.id, x: ((c.lng + 180) / 360) * 100, y: ((90 - c.lat) / 180) * 100,
    lat: c.lat, lng: c.lng,
    hue: c.chapter ? 172 : 200, label: c.city, sub: `${c.members.toLocaleString()} members`, kind: c.chapter ? ("hub" as const) : ("member" as const),
  }));
  const globePins: GlobePin[] = geoCities.map((c) => ({
    id: c.id, label: `${c.city} · ${c.members.toLocaleString()} members`, lat: c.lat, lng: c.lng,
    sub: c.chapter ? "Chapter hub" : "Member cluster",
  }));
  const globeArcs: GlobeArc[] = geoCities.filter((c) => c.chapter && c.id !== "g-dhaka").map((c) => ({ from: "g-dhaka", to: c.id }));

  return (
    <PublicChrome wide>
      <ScrollProgress />
      <ChapterRail chapters={HOME_CHAPTERS} />
      {/* ---------- chapter 01 · hero: copy on a clean surface, 3D core in the empty space ---------- */}
      <section id="ch-network" className="relative flex flex-col overflow-hidden rounded-[var(--st-radius-card)] border scroll-mt-[92px] lg:block" style={{ borderColor: "var(--st-border)", minHeight: 472 }}>
        {/* 3D visual zone — on lg it is pinned to the empty right half of the hero (never behind the copy);
            on mobile it becomes an in-flow band below the intro (flex order). Drag to rotate, hover nodes for tooltips. */}
        <div className="order-2 relative z-0 h-[196px] w-full shrink-0 cursor-grab lg:absolute lg:inset-y-0 lg:right-0 lg:order-none lg:h-auto lg:w-[54%] lg:cursor-grab active:cursor-grabbing">
          <HeroConstellation3D className="absolute inset-0" interactive
            ariaLabel="Interactive 3D network core of the alumni association — lattice sphere, chapter orbits and data flow. Drag to rotate; hover nodes for details." />
          <p aria-hidden className="pointer-events-none absolute bottom-2 left-3 z-10 hidden items-center gap-1.5 font-mono-technical text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--st-muted)] lg:flex">
            <Move3d size={11} aria-hidden /> drag · hover the nodes
          </p>
        </div>
        {/* texture + halo confined to the visual zone */}
        <div aria-hidden className="pointer-events-none absolute inset-0 hidden z-[1] lg:block" style={{ background: "radial-gradient(58% 72% at 76% 46%, var(--st-accent-subtle), transparent 70%)" }} />
        <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] hidden opacity-[0.32] lg:block" style={{ backgroundImage: "linear-gradient(var(--st-border) 1px, transparent 1px), linear-gradient(90deg, var(--st-border) 1px, transparent 1px)", backgroundSize: "44px 44px", maskImage: "radial-gradient(58% 78% at 76% 44%, black 24%, transparent 76%)", WebkitMaskImage: "radial-gradient(58% 78% at 76% 44%, black 24%, transparent 76%)" }} />
        {/* copy layer — pointer-events pass through the empty middle band so the 3D stays draggable */}
        <div className="pointer-events-none relative z-10 order-1 grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_292px] lg:px-6 lg:py-5">
          <Parallax speed={0.05} className="pointer-events-auto order-1 min-w-0 lg:max-w-[468px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono-technical text-[10.5px] font-bold uppercase tracking-[0.18em]" style={{ color: "var(--st-accent-strong)" }}>Chapter 01 · The network</span>
              <span className="ch-rule min-w-10 flex-1" aria-hidden />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Pill tone="accent" dot>Recognised by Riverside University · 1996</Pill>
              <Pill tone="success" dot>98.8% of the alumni roll</Pill>
            </div>
            <h1 className="mt-2.5 text-[27px] font-bold leading-[1.12] sm:text-[31px]" style={{ color: "var(--st-text)" }}>
              Find &amp; connect with your community
            </h1>
            <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-[var(--st-text-2)]">
              The Riverside University Alumni Association unites 12,840 alumni — fostering engagement, strengthening the
              network between graduates, students and industry, and keeping the campus improving long after graduation.
              Founded by the first batch in 1996; the constitution was approved in a referendum with 100% of votes in favour.
            </p>
            <form className="mt-3.5 flex max-w-md gap-2" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(q)}`); }}>
              <div className="relative flex-1">
                <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
                <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search alumni, companies, events…" className="!h-11 !pl-9" aria-label="Search the community" />
              </div>
              <Btn variant="primary" className="!h-11">Search</Btn>
            </form>
            <div className="mt-3.5 flex flex-wrap gap-2.5">
              <Btn variant="primary" size="md" icon={<ArrowRight size={14} aria-hidden />} onClick={() => navigate(signedIn ? "/directory" : "/login")}>{signedIn ? "Open the member app" : "Register & join us"}</Btn>
              <Btn variant="secondary" size="md" onClick={() => navigate("/www/directory")}>Browse the directory</Btn>
              {/* row-balance rule: the long support line folds into a compact quiet action */}
              <Btn variant="quiet" size="md" icon={<LifeBuoy size={14} aria-hidden />} onClick={() => navigate("/www/contact")} title="office@ruaa.example">Need help?</Btn>
            </div>
            {/* live social proof — real member activity, one line each, privacy-safe */}
            <div className="mt-4 flex items-center gap-2.5 overflow-hidden" aria-label="Recent member activity">
              <span aria-hidden className="relative grid h-2 w-2 shrink-0 place-items-center">
                <span className="absolute h-2 w-2 animate-ping rounded-full" style={{ background: "var(--st-accent)" }} />
                <span className="h-2 w-2 rounded-full" style={{ background: "var(--st-accent)" }} />
              </span>
              <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-[var(--st-text-2)]">
                {activity.slice(0, 3).map((a) => {
                  const author = memberList.find((m) => m.id === a.authorId);
                  const verb = a.kind === "post" ? "shared an update" : a.kind === "job" ? "posted a job" : a.kind === "event" ? "added an event" : a.kind === "position" ? "started a new position" : a.kind === "poll" ? "started a poll" : "joined the association";
                  return (
                    <span key={a.id} className="flex min-w-0 items-center gap-1.5 truncate">
                      <Avatar name={author?.name ?? "Member"} hue={author?.hue ?? 170} size={16} />
                      <span className="truncate">{(author?.name ?? "A member").split(" ")[0]} {verb} · {a.date}</span>
                    </span>
                  );
                })}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1.5">
              {[
                { v: 12840, l: "alumni" },
                { v: 18240, l: "students" },
                { v: 840, l: "blood donors" },
                { v: 3, l: "campuses" },
                { v: 26, l: "batches" },
              ].map((x) => (
                <span key={x.l} className="flex items-baseline gap-1 whitespace-nowrap">
                  <CountUp value={x.v} duration={x.v > 999 ? 1300 : 700} className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }} />
                  <span className="text-[11px] font-semibold text-[var(--st-text-2)]">{x.l}</span>
                </span>
              ))}
            </div>
          </Parallax>
          {/* floating glass chips over the visual zone — the gap between them is empty space where the core shows */}
          <div className="pointer-events-auto order-3 hidden flex-col gap-2.5 lg:flex">
            <Parallax speed={0.1} className="w-full">
              <div className="rounded-[var(--st-radius-card)] border p-3.5 backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 72%, transparent)" }}>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Next event</p>
                {upcoming[0] && (
                  <button type="button" onClick={() => navigate(`/events/${upcoming[0].id}`)} className="mt-1.5 block w-full text-left">
                    <p className="text-[14px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{upcoming[0].title}</p>
                    <p className="mt-1 flex items-center gap-1 text-[12px] text-[var(--st-text-2)]"><MapPin size={11} aria-hidden className="shrink-0 text-[var(--st-muted)]" /> <span className="truncate">{upcoming[0].date} · {upcoming[0].time} · {upcoming[0].location}</span></p>
                  </button>
                )}
              </div>
            </Parallax>
            <div className="min-h-10 flex-1" aria-hidden />
            <Parallax speed={0.16} className="w-full">
              <div className="rounded-[var(--st-radius-card)] border p-3.5 backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 72%, transparent)" }}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <p className="font-mono-technical text-[19px] font-bold leading-none" style={{ color: "var(--st-accent-strong)" }}>{(memberList.length * 856).toLocaleString()}</p>
                    <p className="truncate text-[11px] font-semibold text-[var(--st-text-2)]">Registered alumni</p>
                  </span>
                  <span className="h-8 w-px" aria-hidden style={{ background: "var(--st-border)" }} />
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <p className="font-mono-technical text-[19px] font-bold leading-none" style={{ color: "var(--st-accent-strong)" }}>64</p>
                    <p className="truncate text-[11px] font-semibold text-[var(--st-text-2)]">Districts covered</p>
                  </span>
                </div>
              </div>
            </Parallax>
            <Parallax speed={0.2} className="w-full">
              <div className="rounded-[var(--st-radius-card)] border p-3 backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-accent-subtle) 82%, transparent)" }}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>Silver Jubilee reunion — 2027</p>
                  <Btn variant="ghost-accent" size="sm" onClick={() => navigate("/events")}>All events →</Btn>
                </div>
                <p className="mt-0.5 text-[11.5px] text-[var(--st-text-2)]">Forty years of batches in one hall. Fundraiser 68% funded.</p>
              </div>
            </Parallax>
          </div>
        </div>
      </section>

      {/* ---------- chapter 02 · pulse: stat band with sparklines ---------- */}
      <section id="ch-pulse" className="mt-5 scroll-mt-[92px]" aria-label="Association at a glance">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Registered alumni", value: publicStats[1].value, data: memberGrowth.slice(-6), key: "members" as const, href: "/www/insights" },
          { label: publicStats[0].label + " supported", value: publicStats[0].value, data: memberGrowth.slice(-6), key: "students" as const, href: "/www/insights" },
          { label: publicStats[2].label + " on the platform", value: publicStats[2].value, data: engagementWeekly.slice(-6), key: "posts" as const, href: "/www/insights" },
          { label: "Funds raised (USD)", value: money(258400), data: causeFundingSeries, key: "raised" as const, href: "/shop" },
        ].map((s, i) => (
            <Reveal key={s.label} delay={i * 70} variant="zoom" className="h-full">
            <Parallax speed={[0.02, 0.05, 0.08, 0.11][i] ?? 0.05} className="h-full">
            <button type="button" onClick={() => navigate(s.href)} className="t-anim group h-full w-full rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] px-3 py-2.5 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <p className="flex items-baseline justify-between gap-2">
                <span className={cx("font-mono-technical text-[19px] font-bold leading-none")} style={{ color: i === 3 ? "var(--st-accent-strong)" : "var(--st-text)" }}>{s.value}</span>
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)] group-hover:text-[var(--st-text-2)]">{s.label.split(" (")[0]}</span>
              </p>
              <div className="mt-1.5"><Sparkline data={s.data} valueKey={s.key} height={20} tone={i === 3 ? "accent" : "success"} /></div>
            </button>
            </Parallax>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------- chapter 03 · reach: 3D globe / map ---------- */}
      <section id="ch-reach" className="mt-6 scroll-mt-[92px]">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <ChapterHead n="03" title="Easily find your connections everywhere" hint="A living map of the network — every pin is a chapter hub or an active member cluster." />
          <GlobeMapToggle value={geoView} onChange={setGeoView} />
        </div>
        <Reveal className="mt-3">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Parallax speed={0.07} className="min-w-0">
          <Card padding="0" className="!p-0 overflow-hidden">
            {geoView === "globe" ? (
              <GlobeOrMap pins={globePins} arcs={globeArcs} height={330} mapPins={mapPins}
                ariaLabel="Community globe — chapter hubs and member clusters" />
            ) : (
              <LeafletMap pins={mapPins} height={330} ariaLabel="Community map — active member clusters" />
            )}
          </Card>
          </Parallax>
          <div className="flex flex-col gap-3">
            {[
              { icon: Users, label: "Alumni", value: "12,840", note: "across 64 districts" },
              { icon: GraduationCap, label: "Students", value: "18,240", note: "supported by mentorship" },
              { icon: Building2, label: "Companies", value: "10", note: "member-run employers" },
              { icon: Droplet, label: "Blood donors", value: "840", note: "in the donor circle" },
            ].map((row, i) => (
              <Reveal key={row.label} delay={i * 60} variant="left">
              <Card padding="0" className="!p-3.5 h-full">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                    <row.icon size={16} />
                  </span>
                  <div className="flex min-w-0 flex-1 items-baseline gap-2">
                    <p className="font-mono-technical text-[17px] font-bold" style={{ color: "var(--st-text)" }}>{row.value}</p>
                    <p className="min-w-0 truncate text-[11.5px] text-[var(--st-muted)]">{row.label} · {row.note}</p>
                  </div>
                </div>
              </Card>
              </Reveal>
            ))}
          </div>
        </div>
        </Reveal>
      </section>

      {/* sponsored placement */}
      <div className="mt-6"><AdSlot placement="public-mid" /></div>

      {/* ---------- chapter 04 · four circles (pillars) ---------- */}
      <section id="ch-circles" className="mt-6 scroll-mt-[92px]">
        <ChapterHead n="04" title="Students, alumni, sponsors, industry — one roof" hint="Four circles, every stage of the journey." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { icon: GraduationCap, title: "Students", sub: "Building tomorrow", body: "Mentoring, career guidance, internships and first jobs through seniors who've done it." },
            { icon: Users, title: "Alumni", sub: "Lifelong network", body: "Batch walls, blood bank, committees and the reunion every member comes home for." },
            { icon: HandCoins, title: "Sponsors", sub: "Supporting growth", body: "Events, scholarships and community programmes — with visibility that means something." },
            { icon: Building2, title: "Corporate", sub: "Industry collaboration", body: "Recruit from the directory, run training partnerships, sponsor causes." },
          ].map((p, i) => (
            <Reveal key={p.title} delay={i * 80} className="h-full">
            <Parallax speed={[0.03, 0.07, 0.11, 0.15][i] ?? 0.07} className="h-full">
            <TiltCard className="h-full">
            <Card className="flex h-full flex-col gap-2">
              <span aria-hidden className="grid h-11 w-11 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "var(--st-accent)" }}>
                <p.icon size={19} />
              </span>
              <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{p.title}</p>
              <p className="-mt-1 text-[12px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>{p.sub}</p>
              <p className="text-[13px] leading-relaxed text-[var(--st-text-2)]">{p.body}</p>
            </Card>
            </TiltCard>
            </Parallax>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------- chapter 05 · community life: activity + events ---------- */}
      <section id="ch-life" className="mt-6 scroll-mt-[92px]">
        <ChapterHead n="05" title="Community & activity" hint="The living feed and what's coming — one column each." />
        <Reveal className="mt-3">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* activity feed */}
          <Card className="!p-0" padding="0">
            <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
              <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>What members are doing</p>
              <Btn variant="ghost-accent" size="sm" onClick={() => navigate(signedIn ? "/" : "/login")}>Open the feed</Btn>
            </div>
            {activity.map((f) => {
              const author = memberList.find((m) => m.id === f.authorId);
              return (
                <button key={f.id} type="button" onClick={() => navigate(signedIn ? "/" : "/login")}
                  className="t-anim flex w-full items-start gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  {author && <Avatar name={author.name} hue={author.hue} size={40} src={author.avatarUrl} />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{author?.name}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-[var(--st-text-2)]">{f.text ?? "Updated their profile"}</span>
                    <span className="mt-1 block text-[11px] text-[var(--st-muted)]">{f.date}</span>
                  </span>
                </button>
              );
            })}
          </Card>

          {/* fundraising & upcoming events */}
          <div className="flex flex-col gap-4">
            <Card className="!p-0" padding="0">
              <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Fundraising &amp; upcoming events</p>
                <Btn variant="ghost-accent" size="sm" onClick={() => navigate("/events")}>All events</Btn>
              </div>
              {[...upcoming, ...pastEvents].slice(0, 4).map((e) => (
                <div key={e.id} className="flex items-center gap-3 border-b px-4 py-3 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <button type="button" onClick={() => navigate(`/events/${e.id}`)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{e.title}</p>
                    <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{e.date} · {e.online ? "Online" : e.location}</p>
                  </button>
                  <Pill tone={e.status === "upcoming" ? "success" : "muted"} dot>{e.status === "upcoming" ? "Open" : "Closed"}</Pill>
                  <Btn variant="quiet" size="sm" icon={<Send size={13} aria-hidden />} aria-label={`Share ${e.title}`}
                    onClick={() => { void navigator.clipboard?.writeText(`https://ruaa.example/events/${e.id}`).catch(() => undefined); toast("success", "Event link copied"); }} />
                </div>
              ))}
            </Card>
            <Card className="!p-0" padding="0">
              <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Causes we're funding</p>
                <Btn variant="ghost-accent" size="sm" onClick={() => navigate("/shop")}>All causes</Btn>
              </div>
              {causes.slice(0, 2).map((c) => {
                const pct = Math.round((c.raised / c.goal) * 100);
                return (
                  <div key={c.id} className="border-b p-4 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                    <div className="flex items-center gap-2">
                      <Pill tone="accent">{c.category}</Pill>
                      <p className="min-w-0 flex-1 truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{c.title}</p>
                    </div>
                    <div className="mt-2.5"><Progress value={pct} tone="accent" /></div>
                    <p className="mt-1.5 text-[12px] text-[var(--st-text-2)]">
                      <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{pct}%</span> · {money(c.raised)} of {money(c.goal)} · {c.donors} donors · closes {c.deadline}
                    </p>
                  </div>
                );
              })}
            </Card>
          </div>
        </div>
        </Reveal>
      </section>

      {/* ---------- chapter 06 · giving & partners ---------- */}
      <section id="ch-giving" className="mt-6 scroll-mt-[92px]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <ChapterHead n="06" title="Be our partner" hint="Let's build community with common efforts — professional & corporate tiers." />
          <Btn variant="secondary" onClick={() => toast("info", "Partnership deck — the contact form opens below")}>Contact us at office@ruaa.example</Btn>
        </div>
        <Reveal className="mt-3">
        <Card>
          {(["Corporate", "Professional", "Founding"] as const).map((tier) => (
            <div key={tier} className="flex flex-wrap items-center gap-3 border-b py-3.5 last:border-0 last:pb-0" style={{ borderColor: "var(--st-border)" }}>
              <Pill tone={tier === "Corporate" ? "accent" : tier === "Founding" ? "warning" : "muted"}>{tier} Partnership</Pill>
              <div className="flex flex-wrap gap-2">
                {partners.filter((p) => p.tier === tier).map((p) => (
                  <span key={p.id} className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold" style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="grid h-5 w-5 place-items-center rounded-[6px] text-[9px] font-bold text-white" style={{ background: `hsl(${p.hue} 40% 42%)` }}>
                      {p.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
                    </span>
                    {p.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </Card>
        </Reveal>
      </section>

      {/* ---------- chapter 07 · voice: announcements & highlights ---------- */}
      <section id="ch-voice" className="mt-6 scroll-mt-[92px]">
        <ChapterHead n="07" title="Announcements & highlights" hint="Latest news and publications" />
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {news.map((n, ni) => (
            <Reveal key={n.id} delay={ni * 90} className="h-full">
            <Parallax speed={[0.03, 0.08, 0.13][ni] ?? 0.08} className="h-full">
            <TiltCard className="h-full">
            <button key={n.id} type="button" onClick={() => navigate(`/post/${n.id}`)}
              className="t-anim flex h-full flex-col gap-2 rounded-[var(--st-radius-card)] border p-4 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "var(--st-accent)" }}>
                <Newspaper size={16} />
              </span>
              <span className="text-[14.5px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{n.title}</span>
              <span className="line-clamp-2 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">{n.excerpt}</span>
              <span className="mt-auto flex items-center gap-2 pt-1 text-[11px] text-[var(--st-muted)]">
                {n.date}
                <span className="flex items-center gap-1"><Send size={10} aria-hidden /> 0 comments</span>
              </span>
            </button>
            </TiltCard>
            </Parallax>
            </Reveal>
          ))}
        </div>
        <div className="mt-3 flex justify-end">
          <Btn variant="ghost-accent" size="sm" onClick={() => navigate("/www/news")}>All news →</Btn>
        </div>
      </section>

      {/* ---------- chapter 08 · join: why-join band ---------- */}
      {/* feature teasers — one safe sentence per member feature; the rest stays behind sign-in */}
      <section id="ch-inside" className="mt-6 scroll-mt-[92px]" aria-label="What members get">
        <div className="flex items-center gap-3">
          <span className="font-mono-technical text-[10.5px] font-bold uppercase tracking-[0.18em]" style={{ color: "var(--st-accent-strong)" }}>Chapter 08 · Inside</span>
          <span className="ch-rule min-w-10 flex-1" aria-hidden />
        </div>
        <h2 className="mt-2 text-[19px] font-bold" style={{ color: "var(--st-text)" }}>Everything the member app offers — a safe peek</h2>
        <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>
          Each tool in one sentence. Member details, contact information and activity always stay private — the full experience opens after you join and sign in.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[
            { icon: Users, title: "Alumni directory", line: "Find batchmates by year, department and chapter.", more: ["Full profiles with verified class of 'xx", "Mutual connections", "Contact requests with consent"] },
            { icon: Briefcase, title: "Job board", line: "Roles posted by alumni-run companies and employers.", more: ["Easy apply with your profile resume", "Application pipeline tracking", "Job alerts by keyword"] },
            { icon: BookOpen, title: "Courses", line: "Short courses taught by alumni for alumni.", more: ["Enrol with points or cash", "Certificates on completion", "Company course catalogs"] },
            { icon: Gamepad2, title: "Games", line: "Skill play — chess, quizzes and duels that earn points.", more: ["Play solo or duel the computer", "Leaderboards by game", "Suggest new games"] },
            { icon: Award, title: "Points & awards", line: "Every activity earns — points redeem for real perks.", more: ["Ledger of every point", "Levels from New to Platinum", "Redeem vouchers & tickets"] },
            { icon: HandCoins, title: "Fundraising", line: "Campaigns with live targets and donor walls.", more: ["Donate in a few taps", "Tax receipts", "Start your own cause"] },
            { icon: Building2, title: "Companies", line: "The alumni business directory — employers to vendors.", more: ["Founder product showcases", "Open roles per company", "Direct line to contacts"] },
            { icon: Handshake, title: "Mentorship", line: "Give and get guidance, one session at a time.", more: ["Book by area of expertise", "Session notes", "Become a mentor"] },
            { icon: Droplet, title: "Blood bank", line: "A responsive donor circle for emergencies.", more: ["Find donors by group & location", "Urgent request broadcasts", "Donation history"] },
            { icon: Landmark, title: "Governance", line: "Committees, elections and minutes — in the open.", more: ["Vote in elections", "Read gazettes & minutes", "Propose motions"] },
            { icon: Sparkles, title: "AI assistant", line: "Drafts, summaries and planning help.", more: ["Sits inside your workspace", "Spends points, not cash", "Never sees private data"] },
            { icon: FileText, title: "CV bank & resume", line: "Your profile doubles as a downloadable resume.", more: ["Three clean templates", "Share to the recruiter CV bank", "Masked until you approve"] },
          ].map((f, fi) => (
            <Reveal key={f.title} delay={fi * 40} className="h-full">
              <div className="h-full rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
                <div className="flex items-center gap-2.5">
                  <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                    <f.icon size={16} />
                  </span>
                  <p className="text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{f.title}</p>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{f.line}</p>
                <ul className="mt-2.5 flex flex-col gap-1.5">
                  {f.more.map((m) => (
                    <li key={m} className="flex items-center gap-1.5 text-[12px]" style={{ color: "var(--st-muted)" }}>
                      <Lock size={10} aria-hidden className="shrink-0" /> {m}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="ch-join" className="mt-6 scroll-mt-[92px] overflow-hidden rounded-[var(--st-radius-card)] border" style={{ borderColor: "var(--st-border)", background: "linear-gradient(130deg, var(--st-accent-subtle), transparent 60%)" }}>
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="font-mono-technical text-[10.5px] font-bold uppercase tracking-[0.18em]" style={{ color: "var(--st-accent-strong)" }}>Chapter 09 · Join</span>
            <span className="ch-rule min-w-10 flex-1" aria-hidden />
          </div>
          <h2 className="mt-2 text-[19px] font-bold" style={{ color: "var(--st-text)" }}>Still thinking over it? Here is why you should join us</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Users, title: "Reconnect", body: "With friends, classmates, seniors and juniors in the secured alumni network." },
              { icon: HandCoins, title: "Give back", body: "To your alma mater and fellow alumni — fundraisers, mentoring, the blood bank." },
              { icon: TrendingUp, title: "Advance", body: "Your career — post a job, find open positions in companies across your own network." },
            ].map((c, ci) => (
              <Reveal key={c.title} delay={ci * 80} className="h-full">
              <Parallax speed={[0.04, 0.09, 0.14][ci] ?? 0.09} className="h-full">
              <TiltCard className="h-full">
              <div className="h-full rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
                <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <c.icon size={17} />
                </span>
                <p className="mt-2.5 text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{c.title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--st-text-2)]">{c.body}</p>
              </div>
              </TiltCard>
              </Parallax>
              </Reveal>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Btn variant="primary" size="md" icon={<ArrowRight size={14} aria-hidden />} onClick={() => navigate(signedIn ? "/directory" : "/www/join")}>{signedIn ? "Open the member app" : "Register & join us"}</Btn>
            <Btn variant="secondary" size="md" onClick={() => navigate("/www/leaderboard")}>See the leaderboard</Btn>
          </div>
        </div>
      </section>
    </PublicChrome>
  );
}

/* =================== ABOUT =================== */

export function WebsiteAbout() {
  return (
    <PublicChrome>
      <PageHead title="About RUAA" description="Who we are, how we're run, and the constitution that binds it." />
      <div className="flex flex-col gap-6">
        <Card>
          <SectionHead title="The story" />
          <div className="flex flex-col gap-3.5 text-[14px] leading-relaxed text-[var(--st-text-2)]">
            <p>
              The Riverside University Alumni Association was founded in 1996 by the first graduating batch — 62 engineers, one borrowed office and a handwritten register. Thirty years later the register became a platform: 12,840 alumni, 38 departments, chapters in Dhaka, North America and Europe.
            </p>
            <p>
              Everything here is run by volunteers under an elected Executive Committee. The secretariat is two full-time staff; the rest of the association — blood bank, mentorship, scholarship screening, this website — is members giving an evening a week.
            </p>
            <p>
              Our promise is simple: students get a runway, alumni get a lifelong network, and the campus keeps getting a little better every year.
            </p>
          </div>
        </Card>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatTile value="1996" label="Founded" hint="first batch initiative" />
          <StatTile value="3" label="Chapters" hint="Dhaka · NA · Europe" />
          <StatTile value="30" label="Volunteer squads" hint="service circles" tone="accent" />
        </div>
        <Card>
          <SectionHead title="Constitution & bylaws" hint="The governing document — members may propose amendments at the AGM." />
          <div className="flex flex-col gap-2.5">
            {[
              { name: "RUAA Constitution (v4.2, ratified 2026).pdf", size: "412 KB", note: "Chapters I–XII: membership, dues, committees" },
              { name: "Bylaws — elections & quorum.pdf", size: "180 KB", note: "Updated after the 2024 vote audit" },
              { name: "Code of conduct (members & volunteers).pdf", size: "96 KB", note: "The moderation basis for the platform" },
            ].map((d) => (
              <div key={d.name} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <FileText size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{d.name}</p>
                  <p className="text-[11px] text-[var(--st-muted)]">{d.note}</p>
                </div>
                <span className="text-[11px] text-[var(--st-muted)]">{d.size}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Members can download the full set from Documents after signing in; printed copies live at the secretariat.</p>
        </Card>
      </div>
    </PublicChrome>
  );
}

/* =================== GOVERNING — org chart + terms timeline =================== */

const ORG_ROW2 = [
  { key: "exec", label: "Executive Committee", hint: "Day-to-day operations" },
  { key: "election", label: "Election Commission", hint: "Runs ballots & audits" },
  { key: "it", label: "IT Advisors", hint: "The platform you're on" },
  { key: "secretariat", label: "Member Secretariates", hint: "Chapter operations" },
  { key: "convenor", label: "Convenor Committee", hint: "Event taskforces" },
  { key: "coordination", label: "Co-Ordination Commission", hint: "Cross-chapter alignment" },
];

export function WebsiteGoverning() {
  const { navigate, query } = useApp();
  const filter = query.type ?? "";
  const list = committees.filter((c) => (!filter || c.type === filter) && c.status !== "upcoming");
  return (
    <PublicChrome wide>
      <PageHead title="Governing bodies" description="Executive and action committees — who runs what, and how to reach them." />

      {/* ---------- org chart (tecnaa-style, drawn better) ---------- */}
      <Card className="!p-0" padding="0">
        <div className="border-b px-5 py-3.5" style={{ borderColor: "var(--st-border)" }}>
          <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>The structure at a glance</p>
          <p className="text-[12px] text-[var(--st-text-2)]">One elected board, six action bodies — every seat is a two-year term.</p>
        </div>
        <div className="overflow-x-auto p-5">
          <div className="min-w-[560px]">
            {/* board node */}
            <button type="button" onClick={() => navigate("/governance/committee/cm-1")}
              className="t-anim mx-auto flex items-center gap-3 rounded-[var(--st-radius-card)] border p-3.5 shadow-[var(--st-shadow)] hover:bg-[var(--st-surface-2)]"
              style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }}>
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, hsl(215 40% 38%), hsl(230 35% 30%))" }}>
                <Landmark size={18} />
              </span>
              <span className="text-left">
                <span className="block text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Executive Board</span>
                <span className="block text-[11.5px] text-[var(--st-text-2)]">Active · 28 more members · elected 2026–2028</span>
              </span>
              <Pill tone="success" dot>Active</Pill>
            </button>
            {/* connector */}
            <div aria-hidden className="mx-auto h-5 w-px" style={{ background: "var(--st-border-strong)" }} />
            <div aria-hidden className="mx-auto h-[2px] rounded-full" style={{ background: "var(--st-border-strong)", width: "calc(100% - 48px)" }} />
            {/* row 2 */}
            <div className="grid grid-cols-3 gap-3 pt-0 sm:grid-cols-6">
              {ORG_ROW2.map((c) => (
                <div key={c.key} className="flex flex-col items-center">
                  <div aria-hidden className="h-4 w-px" style={{ background: "var(--st-border-strong)" }} />
                  <div className="t-anim w-full rounded-[var(--st-radius-ctl)] border p-2.5 text-center hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="mx-auto grid h-8 w-8 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                      <Users size={13} />
                    </span>
                    <p className="mt-1.5 text-[11.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{c.label}</p>
                    <p className="mt-0.5 text-[10px] leading-tight text-[var(--st-muted)]">{c.hint}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* ---------- terms timeline ---------- */}
      <Card className="mt-5">
        <SectionHead title="Term timeline" hint="Election cycles and handovers — the next ballot is highlighted." />
        <div className="mt-4">
          <div className="relative h-2 rounded-full" style={{ background: "var(--st-surface-2)" }}>
            <div className="absolute left-0 top-0 h-2 rounded-full" style={{ background: "var(--st-accent)", width: "62%" }} />
          </div>
          <div className="mt-2 grid grid-cols-4 text-center">
            {[
              { label: "2024 elected", note: "Turnout 71%", at: "0%" },
              { label: "2026 elected", note: "Turnout 84%", at: "50%" },
              { label: "2028 ballot", note: "Next election", at: "100%", next: true },
              { label: "2029 handover", note: "Term limit reached", at: "100%" },
            ].map((m, i) => (
              <div key={m.label} className="relative">
                <span aria-hidden className="absolute -top-[30px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2"
                  style={{ background: m.next ? "var(--st-surface)" : "var(--st-accent)", borderColor: m.next ? "var(--st-warning)" : "var(--st-accent)" }} />
                <p className={cx("text-[12px] font-bold", m.next ? "" : "")} style={{ color: m.next ? "var(--st-warning)" : "var(--st-text)" }}>{m.label}</p>
                <p className="text-[10.5px] text-[var(--st-muted)]">{m.note}</p>
                <span className="sr-only">marker {i + 1}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* ---------- committee cards ---------- */}
      <div className="mt-6 flex flex-wrap gap-2">
        {[["", "All committees"], ["Executive", "Executive"], ["Standing", "Standing"], ["Ad-hoc", "Ad-hoc"]].map(([k, label]) => (
          <button key={label} type="button" onClick={() => navigate(k ? `/www/governing?type=${k}` : "/www/governing")}
            className="t-anim rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold"
            style={filter === k ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => navigate(`/governance/committee/${c.id}`)}
            className="t-anim flex flex-col gap-2.5 rounded-[var(--st-radius-card)] border p-4 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, hsl(215 40% 38%), hsl(230 35% 30%))" }}>
                <Landmark size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{c.title}</p>
                <p className="text-[11.5px] text-[var(--st-text-2)]">{c.type} · {c.members.length} members · term {c.starting}–{c.ending}</p>
              </div>
              <Pill tone={c.status === "active" ? "success" : "muted"} dot>{c.status}</Pill>
            </div>
            <p className="line-clamp-2 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">{c.context}</p>
            <span className="mt-auto flex items-center gap-1 text-[12px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>Committee page <ChevronRight size={12} aria-hidden /></span>
          </button>
        ))}
      </div>
      <Card className="mt-6">
        <SectionHead title="How decisions travel" hint="Proposal → committee review → minutes → members." />
        <div className="grid gap-3 sm:grid-cols-4">
          {["Proposal submitted", "Committee review & minutes", "Executive approval", "Published to members"].map((s, i) => (
            <div key={s} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
              <span className="font-mono-technical text-[11px] font-bold" style={{ color: "var(--st-accent)" }}>STEP {i + 1}</span>
              <p className="mt-1 text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{s}</p>
            </div>
          ))}
        </div>
      </Card>
    </PublicChrome>
  );
}

/* =================== ENGAGE (volunteer) =================== */

export function WebsiteEngage() {
  const { navigate, toast } = useApp();
  return (
    <PublicChrome>
      <PageHead title="Volunteer — be part of RUAA" description="Merge your efforts together. Every squad below is members-only, one evening a week." />
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { icon: Droplet, title: "Blood Bank Responders", body: "Answer urgent requests within the hour. Training provided; points per donation.", slots: 6 },
          { icon: HandCoins, title: "Scholarship Screening", body: "Read applications every February–March and interview finalists with the committee.", slots: 9 },
          { icon: Newspaper, title: "Communications Crew", body: "The monthly letter, the website stories and the reunion exhibition wall.", slots: 4 },
          { icon: Handshake, title: "Mentorship Circle", body: "Guide final-year students; 20-minute intro calls, then monthly sessions.", slots: 12 },
          { icon: Users, title: "Chapter Activators", body: "Run the city mixers — venue, nametags, lightning-talk speakers.", slots: 8 },
          { icon: Sparkles, title: "Reunion 2027 Taskforce", body: "The biggest event in our history. Format, sponsors, archive, logistics.", slots: 15 },
        ].map((v) => (
          <Card key={v.title} className="flex flex-col gap-2.5">
            <span aria-hidden className="grid h-11 w-11 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "var(--st-accent)" }}>
              <v.icon size={18} />
            </span>
            <p className="text-[15.5px] font-bold" style={{ color: "var(--st-text)" }}>{v.title}</p>
            <p className="text-[13px] leading-relaxed text-[var(--st-text-2)]">{v.body}</p>
            <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
              <Pill tone="accent">{v.slots} open slots</Pill>
              <Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Apply to join</Btn>
            </div>
          </Card>
        ))}
      </div>
      <Card className="mt-6">
        <SectionHead title="What volunteers get" />
        <div className="grid gap-3 sm:grid-cols-3">
          {["Standing points & the donor wall", "Priority seating at the AGM & reunion", "A line on your CV that this network actually checks"].map((b) => (
            <p key={b} className="flex items-start gap-2 text-[13px] text-[var(--st-text-2)]"><CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-success)" }} /> {b}</p>
          ))}
        </div>
        <Btn variant="quiet" className="mt-3" onClick={() => toast("success", "Volunteer charter PDF opens")}>Read the volunteer charter</Btn>
      </Card>
    </PublicChrome>
  );
}

/* =================== NEWS =================== */

export function WebsiteNews() {
  const { content, navigate, query } = useApp();
  const tab = query.tab === "notices" ? "notices" : "news";
  const news = content.filter((c) => c.type === "post" && c.status === "published");
  const notices = content.filter((c) => (c.type === "notice" || c.type === "circular") && c.status === "published");
  return (
    <PublicChrome wide>
      <PageHead title="News & updates" description="Stories, notices and circulars from the association." />
      <div className="flex gap-2">
        {[["news", "News & stories"], ["notices", "Notices & circulars"]].map(([k, label]) => (
          <button key={k} type="button" onClick={() => navigate(k === "news" ? "/www/news" : "/www/news?tab=notices")}
            className="t-anim rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold"
            style={tab === k ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-5 flex flex-col gap-4">
        {(tab === "news" ? news : notices).map((n) => (
          <button key={n.id} type="button" onClick={() => navigate(`/post/${n.id}`)}
            className="t-anim flex flex-wrap items-start gap-4 rounded-[var(--st-radius-card)] border p-4 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
            <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: tab === "news" ? "var(--st-accent)" : "hsl(215 40% 38%)" }}>
              {tab === "news" ? <Newspaper size={18} /> : <FileText size={18} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                {n.categories.slice(0, 2).map((c) => <Pill key={c} tone="muted">{c}</Pill>)}
                <span className="text-[11px] text-[var(--st-muted)]">{n.date}</span>
              </span>
              <span className="mt-1.5 block text-[15.5px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{n.title}</span>
              <span className="mt-1 block line-clamp-2 text-[13px] leading-relaxed text-[var(--st-text-2)]">{n.excerpt}</span>
            </span>
            <ChevronRight size={15} className="mt-1 shrink-0 text-[var(--st-muted)]" />
          </button>
        ))}
      </div>
    </PublicChrome>
  );
}

/* =================== PUBLIC DIRECTORY (tecnaa-style) =================== */

/** deterministic member roll + course id + masked contacts */
function memberRoll(id: string, batch: string): string {
  const digits = id.replace(/\D/g, "");
  const n = parseInt(digits.slice(-2) || "7", 10) || 7;
  return `${batch}/${String(40 + n).padStart(3, "0")}`;
}
function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}${"*".repeat(Math.max(3, name.length - 3))}@${domain}`;
}
function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `+${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-3)}`;
}

export function WebsiteDirectory() {
  const { navigate, signedIn, memberList, query, toast } = useApp();
  const [view, setView] = useState("registered");
  const [q, setQ] = useState("");
  const [batch, setBatch] = useState("");
  const [dept, setDept] = useState("");
  const [plan, setPlan] = useState("");
  const [reportFor, setReportFor] = useState<string | null>(null);

  const qn = {
    get batch() { return batch || query.batch || ""; },
  };
  void qn;

  const needle = q.trim().toLowerCase();
  const filtered = memberList.filter((m) => m.status === "active" || m.status === "invited")
    .filter((m) => (!needle || `${m.name} ${m.headline} ${m.company}`.toLowerCase().includes(needle)))
    .filter((m) => (!batch || m.batch === batch))
    .filter((m) => (!dept || m.dept === dept))
    .filter((m) => (!plan || m.plan === plan));

  const batches = [...new Set(memberList.map((m) => m.batch))].sort();
  const depts = [...new Set(memberList.map((m) => m.dept))].sort();
  const plans = [...new Set(memberList.map((m) => m.plan))].sort();

  const fieldGroups: Record<string, { label: string; cols: { key: string; label: string; get: (m: typeof memberList[0]) => React.ReactNode }[] } > = {
    registered: {
      label: "Registered",
      cols: [
        { key: "roll", label: "Roll", get: (m) => <span className="font-mono-technical text-[12px]">{memberRoll(m.id, m.batch)}</span> },
        { key: "campus", label: "Campus", get: () => "Riverside" },
        { key: "batch", label: "Batch", get: (m) => `${m.batch}` },
        { key: "dept", label: "Department", get: (m) => m.dept },
        { key: "term", label: "Level · Term", get: () => "4 · 2" },
        { key: "email", label: "Email", get: (m) => <span className="font-mono-technical text-[11.5px]">{signedIn ? m.email : maskEmail(m.email)}</span> },
        { key: "phone", label: "Phone", get: (m) => <span className="font-mono-technical text-[11.5px]">{signedIn ? m.phone : maskPhone(m.phone)}</span> },
        { key: "status", label: "Status", get: (m) => <Pill tone={m.membershipStatus === "active" ? "success" : "warning"} dot>{m.membershipStatus}</Pill> },
      ],
    },
    campus: {
      label: "Campus database",
      cols: [
        { key: "roll", label: "Roll", get: (m) => <span className="font-mono-technical text-[12px]">{memberRoll(m.id, m.batch)}</span> },
        { key: "campus", label: "Campus", get: () => "Riverside" },
        { key: "batch", label: "Batch", get: (m) => `${m.batch}` },
        { key: "dept", label: "Department", get: (m) => m.dept },
        { key: "term", label: "Level · Term", get: () => "4 · 2" },
        { key: "id", label: "Course ID", get: (m) => <span className="font-mono-technical text-[11.5px]">G-001-{memberRoll(m.id, m.batch).slice(-4)}</span> },
      ],
    },
    contact: {
      label: "Contact details",
      cols: [
        { key: "email", label: "Email", get: (m) => <span className="font-mono-technical text-[11.5px]">{signedIn ? m.email : maskEmail(m.email)}</span> },
        { key: "phone", label: "Phone", get: (m) => <span className="font-mono-technical text-[11.5px]">{signedIn ? m.phone : maskPhone(m.phone)}</span> },
        { key: "city", label: "City", get: (m) => `${m.city}, ${m.country}` },
      ],
    },
    professional: {
      label: "Professional details",
      cols: [
        { key: "sector", label: "Sector", get: (m) => m.dept },
        { key: "company", label: "Company", get: (m) => m.company },
        { key: "designation", label: "Designation", get: (m) => m.roleTitle },
        { key: "city", label: "City", get: (m) => m.city },
      ],
    },
    academic: {
      label: "Academic details",
      cols: [
        { key: "institute", label: "Institute", get: () => "Riverside University" },
        { key: "degree", label: "Degree", get: (m) => `B.Sc. — ${m.dept}` },
        { key: "batch", label: "Batch", get: (m) => m.batch },
        { key: "id", label: "Course ID", get: (m) => <span className="font-mono-technical text-[11.5px]">G-001-{memberRoll(m.id, m.batch).slice(-4)}</span> },
      ],
    },
    membership: {
      label: "Membership",
      cols: [
        { key: "plan", label: "Plan", get: (m) => m.plan },
        { key: "start", label: "Start", get: (m) => m.since },
        { key: "end", label: "End", get: (m) => m.expires },
        { key: "status", label: "Status", get: (m) => <Pill tone={m.membershipStatus === "active" ? "success" : "warning"} dot>{m.membershipStatus}</Pill> },
      ],
    },
  };

  const group = fieldGroups[view];

  return (
    <PublicChrome wide>
      <PageHead title="Directory" description="Discover and connect with fellow alumni — a comprehensive network of professionals with a shared legacy of excellence." />

      {/* stats band */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile value="18,240" label="Students" hint="currently enrolled" />
        <StatTile value="12,840" label="Alumni" hint="since 1996" />
        <StatTile value="9,112" label="Users" hint="registered accounts" />
        <StatTile value="5,860" label="Members" hint="active membership" tone="accent" />
      </div>

      {!signedIn && (
        <Card className="mt-5">
          <div className="flex flex-wrap items-center gap-3">
            <Lock size={16} aria-hidden style={{ color: "var(--st-accent)" }} />
            <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
              Contact details are masked for visitors — emails and phones reveal only after sign-in. Members get full
              profiles, connection degrees and one-tap messaging.
            </p>
            <Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in to reveal</Btn>
          </div>
        </Card>
      )}

      {/* filters */}
      <Card className="mt-5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, headline, company…"
              aria-label="Search the directory" className="t-anim h-10 w-full rounded-[var(--st-radius-ctl)] border pl-9 pr-3 text-[13px]"
              style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)", color: "var(--st-text)" }} />
          </div>
          {[
            { label: "Campus", value: "Riverside University", all: "All campuses" },
            { label: "Batch", value: batch, set: setBatch, all: "Any batch", options: batches },
            { label: "Department", value: dept, set: setDept, all: "Any dept", options: depts },
            { label: "Plan", value: plan, set: setPlan, all: "Any plan", options: plans },
          ].map((f) => (
            <label key={f.label} className="relative flex items-center">
              <span className="sr-only">{f.label}</span>
              <select aria-label={f.label} value={f.value} disabled={!f.set}
                onChange={(e) => f.set?.(e.target.value)}
                className="t-anim h-10 w-full cursor-pointer rounded-[var(--st-radius-ctl)] border px-3 text-[13px] font-semibold text-[var(--st-text-2)] disabled:opacity-60"
                style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)" }}>
                <option value="">{f.all}</option>
                {f.options?.map((o) => <option key={o}>{o}</option>)}
              </select>
              <ChevronDown size={12} aria-hidden className="pointer-events-none absolute right-2.5 text-[var(--st-muted)]" />
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {Object.entries(fieldGroups).map(([k, g]) => (
            <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k}
              className="t-anim rounded-full border px-3 py-1.5 text-[12px] font-semibold"
              style={view === k
                ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                : { borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>
              {g.label}
            </button>
          ))}
          <span className="ml-auto text-[11.5px] text-[var(--st-muted)]">{filtered.length} alumni</span>
        </div>
      </Card>

      {/* rows */}
      <Card className="mt-4 !p-0" padding="0">
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
          <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{group.label}</p>
          <span className="text-[11.5px] text-[var(--st-muted)]">{signedIn ? "Full view" : "Masked view — sign in to reveal"}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                <th scope="col" className="px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Member</th>
                {group.cols.map((c) => (
                  <th key={c.key} scope="col" className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{c.label}</th>
                ))}
                <th scope="col" className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 12).map((m) => (
                <tr key={m.id} className="t-anim border-b last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="t-anim flex items-center gap-2.5 text-left">
                      <Avatar name={m.name} hue={m.hue} size={32} src={m.avatarUrl} />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</span>
                        <span className="block max-w-[200px] truncate text-[11px] text-[var(--st-muted)]">{m.headline}</span>
                      </span>
                    </button>
                  </td>
                  {group.cols.map((c) => (
                    <td key={c.key} className="px-3 py-3 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{c.get(m)}</td>
                  ))}
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Btn variant="quiet" size="sm" icon={<Flag size={13} aria-hidden />} aria-label={`Report ${m.name}`} onClick={() => setReportFor(m.id)} />
                      {signedIn
                        ? <Btn variant="ghost-accent" size="sm" onClick={() => navigate(`/member/${m.id}`)}>Profile</Btn>
                        : <Btn variant="secondary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 12 && (
          <div className="flex items-center justify-center gap-2 border-t p-3" style={{ borderColor: "var(--st-border)" }}>
            <Btn variant="secondary" size="sm" onClick={() => navigate("/login")}>Load more</Btn>
            <span className="text-[11.5px] text-[var(--st-muted)]">{filtered.length - 12} more — full list for members</span>
          </div>
        )}
        {signedIn && (
          <div className="border-t p-3" style={{ borderColor: "var(--st-border)" }}>
            <Btn variant="ghost-accent" size="sm" onClick={() => navigate("/directory")}>Open the full directory in the app →</Btn>
          </div>
        )}
      </Card>

      {/* report modal */}
      {reportFor && (() => {
        const m = memberList.find((x) => x.id === reportFor);
        return (
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.45)" }} role="dialog" aria-modal="true" aria-label="Report member">
            <div className="anim-pop w-full max-w-md rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-5 shadow-[var(--st-shadow-lg)]" style={{ borderColor: "var(--st-border)" }}>
              <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>Report {m?.name}?</p>
              <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Reports go to network moderation. Active reports subtract 25 ranking points until resolved; upheld reports suspend the account.</p>
              <div className="mt-3.5 flex flex-col gap-1.5">
                {["Harassment or bullying", "Inappropriate content", "Misinformation", "Offensive content", "Suspicious or fake profile", "Other"].map((r) => (
                  <button key={r} type="button" onClick={() => { setReportFor(null); toast("success", "Report submitted — moderation will review within 24 h"); }}
                    className="t-anim rounded-[var(--st-radius-ctl)] border px-3 py-2 text-left text-[13px] font-medium hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)", color: "var(--st-text)" }}>
                    {r}
                  </button>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <Btn variant="quiet" onClick={() => setReportFor(null)}>Cancel</Btn>
              </div>
            </div>
          </div>
        );
      })()}
    </PublicChrome>
  );
}

/* =================== RESULTS (RU — under BUTEX) =================== */

export function WebsiteResults() {
  const { toast, navigate, resultRecords, syncRuns, signedIn, memberList } = useApp();
  const [roll, setRoll] = useState("");
  const [hit, setHit] = useState<ResultRecord | null>(null);
  const [missed, setMissed] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [campusFilter, setCampusFilter] = useState<string>("all");
  const [showPipeline, setShowPipeline] = useState(false);

  const search = () => {
    const needle = roll.trim();
    if (!needle) return;
    setMissed(null);
    setHit(null);
    /* 1. live campus database by roll */
    const byRoll = resultRecords.find((r) => r.rollNo.toLowerCase() === needle.toLowerCase());
    if (byRoll) { setHit(byRoll); return; }
    /* 2. member rolls (batch/sequence pattern) */
    const m = memberList.find((mem) => mem.name.toLowerCase().includes(needle.toLowerCase()));
    const batchYear = needle.match(/(19|20)\d{2}/)?.[0];
    const mByBatch = batchYear ? memberList.find((mem) => mem.batch === batchYear) : undefined;
    const target = m ?? mByBatch;
    if (target) {
      const derived = `${target.batch}/${String(20 + (target.name.length % 60)).padStart(3, "0")}`;
      const inDb = resultRecords.find((r) => r.rollNo === derived || r.name === target.name);
      if (inDb) { setHit(inDb); setRoll(inDb.rollNo); return; }
      setMissed(needle);
      return;
    }
    setMissed(needle);
  };

  const lastSync = syncRuns.find((r) => r.status === "committed");

  const scope = campusFilter === "all" ? batchResults : batchResults.filter((r) => campuses.find((c) => c.id === campusFilter)?.batches.includes(r.year));
  const totalSeats = scope.reduce((s, r) => s + r.total, 0);
  const totalGrad = scope.reduce((s, r) => s + (typeof r.graduated === "number" ? r.graduated : 0), 0);
  const scopedRecords = campusFilter === "all" ? resultRecords : resultRecords.filter((r) => r.campusId === campusFilter);

  const resultColumns: Column<ResultRecord>[] = [
    { key: "roll", label: "Roll", mono: true, keep: true, sortValue: (r) => r.rollNo, csv: (r) => r.rollNo, render: (r) => <span className="font-mono-technical font-semibold">{r.rollNo}</span> },
    { key: "name", label: "Name", sortValue: (r) => r.name, csv: (r) => r.name, render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "campus", label: "Campus", sortValue: (r) => r.campusId, csv: (r) => campuses.find((c) => c.id === r.campusId)?.shortName ?? "", render: (r) => <span>{campuses.find((c) => c.id === r.campusId)?.shortName}</span> },
    { key: "dept", label: "Dept", sortValue: (r) => r.dept, csv: (r) => r.dept, render: (r) => r.dept },
    { key: "cgpa", label: "CGPA", align: "right", mono: true, sortValue: (r) => r.cgpa, csv: (r) => r.cgpa, render: (r) => <span className="font-semibold" style={{ color: "var(--st-accent-strong)" }}>{r.cgpa.toFixed(2)}</span> },
    { key: "standing", label: "Standing", sortValue: (r) => (r.graduated ? "a" : "b"), csv: (r) => (r.graduated ? "graduated" : "ongoing"), render: (r) => r.graduated ? <Pill tone="success" dot>Graduated {r.gradYear}</Pill> : <Pill tone="warning" dot>Ongoing</Pill> },
    { key: "sem", label: "Semesters", align: "center", sortValue: (r) => r.semesters.length, csv: (r) => r.semesters.length, render: (r) => r.semesters.length },
    { key: "verified", label: "Source", sortValue: (r) => r.source, csv: (r) => r.source, render: (r) => (
      <span className="inline-flex items-center gap-1 text-[12px]" style={{ color: "var(--st-text-2)" }}>
        {r.verified && <BadgeCheck size={13} aria-hidden style={{ color: "var(--st-success)" }} />}
        {r.source === "butex-sync" ? "BUTEX sync" : r.source === "campus-registry" ? "Registry" : "Manual"}
      </span>
    ) },
  ];

  return (
    <PublicChrome wide>
      <PageHead title="Results (RU — BUTEX)" description="All academic results under the BUTEX affiliation — searchable by roll, verified against the campus database that the association syncs from BUTEX result sheets." />

      {/* ---------- roll search ---------- */}
      <Card>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <input type="search" value={roll} onChange={(e) => setRoll(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") search(); }}
              placeholder="Enter roll number — like 2012/041, 2015/038 or 2016/023" aria-label="Roll number search"
              className="t-anim h-12 w-full rounded-[var(--st-radius-ctl)] border pl-9 pr-3 text-[14px]"
              style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)", color: "var(--st-text)" }} />
          </div>
          <Btn variant="primary" size="md" className="!h-12" onClick={search}>SEARCH</Btn>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" className="text-[12px] font-semibold hover:underline" style={{ color: "var(--st-accent)" }} onClick={() => setForgotOpen(true)}>
            Forgot roll number? click here
          </button>
          <span className="text-[11.5px] text-[var(--st-muted)]">Try: {resultRecords.slice(0, 4).map((r) => r.rollNo).join(" · ")}</span>
        </div>

        {hit && (
          <div className="anim-pop mt-4 rounded-[var(--st-radius-ctl)] border p-4" style={{ borderColor: "var(--st-success)", background: "var(--st-success-subtle, var(--st-surface-2))" }}>
            <div className="flex flex-wrap items-center gap-3">
              <CheckCircle2 size={20} aria-hidden style={{ color: "var(--st-success)" }} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{hit.name}</p>
                <p className="text-[12.5px] text-[var(--st-text-2)]">
                  Roll {hit.rollNo} · {DEPT_FULL[hit.dept] ?? hit.dept} · {hit.batch} intake · {campuses.find((c) => c.id === hit.campusId)?.name}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>CGPA {hit.cgpa.toFixed(2)}</p>
                <p className="flex items-center justify-end gap-1 text-[11.5px] text-[var(--st-muted)]">
                  <BadgeCheck size={11} aria-hidden style={{ color: "var(--st-success)" }} />
                  verified{hit.lastSyncId ? ` · ${hit.lastSyncId}` : ""} · {hit.publishedAt}
                </p>
              </div>
            </div>
            <div className="mt-4"><RecordSheet record={hit} /></div>
            {!signedIn && (
              <p className="mt-3 text-[12px] text-[var(--st-text-2)]">
                Sign in to link this record to your member profile and claim your member card.
                <button type="button" className="ml-1.5 font-semibold" style={{ color: "var(--st-link)" }} onClick={() => navigate("/login")}>Sign in →</button>
              </p>
            )}
          </div>
        )}

        {missed && (
          <div className="anim-pop mt-4 rounded-[var(--st-radius-ctl)] border p-4" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            <div className="flex items-center gap-3">
              <Search size={18} aria-hidden className="text-[var(--st-muted)]" />
              <p className="text-[13.5px] text-[var(--st-text-2)]">
                No record found for “{missed}”. The campus database currently holds {resultRecords.length} published records from {syncRuns.filter((r) => r.status === "committed").length} committed BUTEX syncs — try the sample rolls above or a full name.
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* ---------- how results get here ---------- */}
      <section className="mt-5" aria-label="How results reach this page">
        <button type="button" onClick={() => setShowPipeline((v) => !v)} aria-expanded={showPipeline}
          className="t-anim flex w-full items-center gap-3 rounded-[var(--st-radius-card)] border p-4 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
            <ScanText size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold" style={{ color: "var(--st-text)" }}>How these results get here — the BUTEX sync pipeline</span>
            <span className="mt-0.5 block text-[12.5px] text-[var(--st-text-2)]">
              Admins upload BUTEX result PDFs; an OCR pipeline reads them, validates every row against the registry and publishes here. {lastSync ? `Last committed sync: ${lastSync.id} · ${lastSync.committedAt}.` : ""}
            </span>
          </span>
          <ChevronRight size={16} aria-hidden style={{ color: "var(--st-muted)", transform: showPipeline ? "rotate(90deg)" : "none", transition: "transform 0.15s" }} />
        </button>
        {showPipeline && (
          <div className="anim-pop mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { icon: FileUp, title: "BUTEX PDF", body: "Result sheets exported from the BUTEX portal, uploaded by an administrator." },
              { icon: ScanText, title: "OCR scan", body: "Pages are rasterised and read — rolls, names, departments, semester GPAs and every course grade." },
              { icon: Table2, title: "Parse & validate", body: "Rows are cross-checked against the campus registry; conflicts go to a human review queue." },
              { icon: Database, title: "Campus database", body: "Committed rows live here — the single source for this page and for registration verification." },
              { icon: BadgeCheck, title: "Verification", body: "New members register with roll + campus; the database confirms the identity before an account is created." },
            ].map((s, i) => (
              <Card key={s.title} className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                    <s.icon size={15} />
                  </span>
                  <span className="font-mono-technical text-[11px] font-bold text-[var(--st-muted)]">0{i + 1}</span>
                </div>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{s.title}</p>
                <p className="text-[12px] leading-relaxed text-[var(--st-text-2)]">{s.body}</p>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* ---------- campus + batch overview ---------- */}
      <Card className="mt-5 !p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Overview of {campusFilter === "all" ? "Riverside University" : campuses.find((c) => c.id === campusFilter)?.name}</p>
            <p className="text-[12px] text-[var(--st-text-2)]">
              Seats, graduates and retake rates per batch · {totalSeats.toLocaleString()} seats · {totalGrad.toLocaleString()} graduated · {scopedRecords.length} verified result records in the campus database
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Campus filter">
            <button type="button" onClick={() => setCampusFilter("all")} className={cx("t-anim rounded-full border px-3 py-1 text-[11.5px] font-semibold", campusFilter === "all" ? "text-white" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}
              style={campusFilter === "all" ? { borderColor: "var(--st-accent)", background: "var(--st-accent)" } : { borderColor: "var(--st-border)" }}>All campuses</button>
            {campuses.map((c) => (
              <button key={c.id} type="button" onClick={() => setCampusFilter(c.id)} className={cx("t-anim rounded-full border px-3 py-1 text-[11.5px] font-semibold", campusFilter === c.id ? "text-white" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}
                style={campusFilter === c.id ? { borderColor: `hsl(${c.hue} 55% 40%)`, background: `hsl(${c.hue} 55% 40%)` } : { borderColor: "var(--st-border)" }}>
                {c.shortName} · {c.district}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                {["Year", "CSE", "EEE", "CE", "ME", "BBA", "Total", "Graduated", "Retakes", "%"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scope.map((r) => (
                <tr key={r.batch} className="t-anim border-b last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <td className="px-3 py-2.5 text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{r.batch} ({r.year})</td>
                  {(["CSE", "EEE", "CE", "ME", "BBA"] as const).map((d) => (
                    <td key={d} className="px-3 py-2.5 font-mono-technical text-[12.5px]" style={{ color: r.seats[d] ? "var(--st-text-2)" : "var(--st-muted)" }}>{r.seats[d] || "—"}</td>
                  ))}
                  <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{r.total}</td>
                  <td className="px-3 py-2.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.graduated === "ongoing" ? <span className="text-[11.5px] italic text-[var(--st-muted)]">ongoing · L-1 T-2</span> : r.graduated}</td>
                  <td className="px-3 py-2.5 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.retakes}</td>
                  <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: r.rate === "—" ? "var(--st-muted)" : "var(--st-accent-strong)" }}>{r.rate}</td>
                </tr>
              ))}
              <tr className="border-t-2" style={{ borderColor: "var(--st-border-strong)" }}>
                <td className="px-3 py-2.5 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>Total</td>
                {(["CSE", "EEE", "CE", "ME", "BBA"] as const).map((d) => (
                  <td key={d} className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>
                    {scope.reduce((s, r) => s + (r.seats[d] ?? 0), 0)}
                  </td>
                ))}
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{totalSeats.toLocaleString()}</td>
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{totalGrad.toLocaleString()}</td>
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{campusFilter === "all" ? 52 : scope.reduce((s, r) => s + (typeof r.retakes === "number" ? r.retakes : 0), 0)}</td>
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{totalSeats ? ((totalGrad / totalSeats) * 100).toFixed(2) + "%" : "—"}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* ---------- verified records in the database ---------- */}
      <section className="mt-5" aria-label="Verified result records">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <SectionHead title="Verified result records" hint={`Live from the campus database — ${scopedRecords.length} published records, filterable, sortable and exportable.`} />
        </div>
        <Card className="mt-3 !p-0" padding="0">
          <div className="p-4">
            <DataTable<ResultRecord>
              rows={scopedRecords}
              columns={resultColumns}
              getRowId={(r) => r.id}
              search={(r, q) => (r.rollNo + r.name + r.dept + r.batch).toLowerCase().includes(q)}
              filters={[
                { key: "dept", label: "Department", options: Object.keys(DEPT_FULL).map((d) => ({ value: d, label: d })), predicate: (r, v) => r.dept === v },
                { key: "standing", label: "Standing", options: [{ value: "graduated", label: "Graduated" }, { value: "ongoing", label: "Ongoing" }], predicate: (r, v) => (v === "graduated" ? r.graduated : !r.graduated) },
              ]}
              pageSize={6}
              density
              columnPicker
              csvName="public-result-records"
              pageSizes={[6, 12, 24]}
              caption="Course-level grades open when you search a roll above — this list is the public index."
              mobileCard={(r) => (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{r.rollNo}</p>
                    <p className="truncate text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.name} · {r.dept} · {campuses.find((c) => c.id === r.campusId)?.shortName}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{r.cgpa.toFixed(2)}</p>
                    <p className="text-[11px] text-[var(--st-muted)]">{r.graduated ? `Graduated ${r.gradYear}` : "Ongoing"}</p>
                  </div>
                </div>
              )}
              ariaLabel="Verified result records"
            />
          </div>
        </Card>
      </section>

      {/* ---------- toppers ---------- */}
      <Card className="mt-5 !p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Toppers from Riverside University</p>
            <p className="text-[12px] text-[var(--st-text-2)]">The all-time honour board — CGPA 3.70 and above, verified against BUTEX records</p>
          </div>
          <Btn variant="ghost-accent" size="sm" icon={<Award size={13} aria-hidden />} onClick={() => navigate("/www/leaderboard")}>Leaderboard &amp; awards →</Btn>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                {["#", "Batch", "Name", "Department", "CGPA"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {toppers.map((t) => (
                <tr key={t.rank} className="t-anim border-b last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <td className="px-3 py-2.5">
                    <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full font-mono-technical text-[11px] font-bold"
                      style={{ background: t.rank <= 3 ? "var(--st-accent)" : "var(--st-surface-2)", color: t.rank <= 3 ? "#fff" : "var(--st-text-2)" }}>{t.rank}</span>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{t.batch}</td>
                  <td className="px-3 py-2.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{t.name}</td>
                  <td className="px-3 py-2.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{t.dept}</td>
                  <td className="px-3 py-2.5 font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{t.cgpa.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ---------- results in charts ---------- */}
      <section className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Results charts">
        <ChartFrame title="Seats vs graduates" sub="Completed the programme, per completed batch" action={<Pill tone="muted">{totalSeats ? ((totalGrad / totalSeats) * 100).toFixed(1) : "—"}% overall</Pill>}>
          <ChartBars
            data={scope.filter((r) => typeof r.graduated === "number").map((r) => ({ batch: r.batch.replace(" Batch", ""), seats: r.total, graduated: r.graduated as number }))}
            xKey="batch" series={[{ key: "seats", label: "Seats" }, { key: "graduated", label: "Graduated", tone: "success" }]} height={190} />
        </ChartFrame>
        <ChartFrame title="Verified records by campus" sub="Published rows in the campus database right now" action={<Pill tone="muted">{resultRecords.length} records</Pill>}>
          <ChartBars
            data={campuses.map((c) => ({ campus: c.shortName, records: resultRecords.filter((r) => r.campusId === c.id).length }))}
            xKey="campus" series={[{ key: "records", label: "Records" }]} layout="horizontal" height={190} />
        </ChartFrame>
      </section>

      {/* forgot roll modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.45)" }} role="dialog" aria-modal="true" aria-label="Find your roll number">
          <div className="anim-pop w-full max-w-md rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-5 shadow-[var(--st-shadow-lg)]" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>Find your roll number</p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
              Your roll follows the pattern <span className="font-mono-technical font-bold">batch/sequence</span> — e.g. 2012/041 means the 41st seat of the 2012 batch.
              Sign in and open your profile or member card: the roll is printed there. Still stuck? The registry desk answers at office@ruaa.example and can look it up against the BUTEX registry.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Btn variant="quiet" onClick={() => setForgotOpen(false)}>Close</Btn>
              <Btn variant="primary" onClick={() => { setForgotOpen(false); navigate("/login"); }}>Sign in to see my roll</Btn>
            </div>
          </div>
        </div>
      )}
    </PublicChrome>
  );
}

/* =================== CONTACT =================== */

export function WebsiteContact() {
  const { toast, navigate, signedIn } = useApp();
  const [form, setForm] = useState({ name: "", email: "", subject: "General enquiry", message: "" });
  return (
    <PublicChrome>
      <PageHead title="Contact us" description="The secretariat replies within two working days." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <SectionHead title="Send a message" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name" required><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email" required><TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Topic" className="sm:col-span-2">
              <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}
                aria-label="Topic" className="t-anim h-10 w-full rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] px-3 text-[13px]" style={{ borderColor: "var(--st-border-strong)" }}>
                {["General enquiry", "Membership & dues", "Events & tickets", "Partnership & sponsorship", "Platform support", "Press"].map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Message" required className="sm:col-span-2"><Textarea rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
          </div>
          <div className="mt-4 flex justify-end">
            <Btn variant="primary" icon={<Send size={13} aria-hidden />} disabled={!form.name.trim() || !form.email.includes("@") || !form.message.trim()}
              onClick={() => { toast("success", "Message sent — the secretariat replies within two working days"); setForm({ name: "", email: "", subject: "General enquiry", message: "" }); }}>
              Send message
            </Btn>
          </div>
          {signedIn && <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Signed in: replies also land in your webmail inbox.</p>}
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <SectionHead title="Secretariat" />
            <div className="flex flex-col gap-2.5 text-[13px] text-[var(--st-text-2)]">
              <p className="flex items-center gap-2"><MapPin size={14} aria-hidden style={{ color: "var(--st-accent)" }} /> Alumni House, University Road, Dhaka 1000</p>
              <p className="flex items-center gap-2"><Phone size={14} aria-hidden style={{ color: "var(--st-accent)" }} /> +880 2-9661200 (Sun–Thu, 10:00–16:00)</p>
              <p className="flex items-center gap-2"><Mail size={14} aria-hidden style={{ color: "var(--st-accent)" }} /> office@ruaa.example</p>
            </div>
          </Card>
          <Card>
            <SectionHead title="Quick routes" />
            <div className="flex flex-col gap-2">
              {[["/www/engage", "Volunteer with a squad"], ["/www/join", "Membership questions"], ["/governance", "Minutes & meetings"], ["/network/blood-bank", "Urgent blood requests"]].map(([to, label]) => (
                <button key={to} type="button" onClick={() => navigate(to)} className="t-anim flex min-h-10 items-center justify-between gap-2 rounded-[var(--st-radius-ctl)] border px-3 text-[12.5px] font-semibold text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  {label} <ChevronRight size={13} aria-hidden />
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </PublicChrome>
  );
}

/* =================== JOIN =================== */

export function WebsiteJoin() {
  const { navigate, toast } = useApp();
  const plans = [
    { name: "Annual membership", price: 2500, period: "/year", perks: ["Full directory & messaging", "Member-only events", "Points & rewards", "Membership QR card"], cta: "Start annual" },
    { name: "Life membership", price: 15000, period: "one-time", perks: ["Everything in annual, forever", "AGM voting rights", "Name on the legacy wall", "Reserved reunion seating"], cta: "Go lifetime", featured: true },
    { name: "Organization plan", price: 12000, period: "/year/seat", perks: ["Up to 10 staff seats", "Job board priority", "Partner directory listing", "Event sponsor discount"], cta: "Talk to us" },
  ];
  return (
    <PublicChrome wide>
      <PageHead title="Membership & benefits" description="What membership means — and what it costs to keep this running." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.name} className="relative flex flex-col gap-3" padding="var(--st-card-pad)">
            {p.featured && <Pill tone="accent" dot className="absolute right-4 top-4">Most chosen</Pill>}
            <p className="text-[15.5px] font-bold" style={{ color: "var(--st-text)" }}>{p.name}</p>
            <p className="flex items-baseline gap-1.5">
              <span className="font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(p.price)}</span>
              <span className="text-[12px] text-[var(--st-muted)]">{p.period}</span>
            </p>
            <ul className="flex flex-col gap-2">
              {p.perks.map((perk) => (
                <li key={perk} className="flex items-start gap-2 text-[13px] text-[var(--st-text-2)]">
                  <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-success)" }} /> {perk}
                </li>
              ))}
            </ul>
            <Btn variant={p.featured ? "primary" : "secondary"} className="mt-auto" block
              onClick={() => (p.name === "Organization plan" ? toast("info", "The secretariat will reach out about org plans") : navigate("/login"))}>{p.cta}</Btn>
          </Card>
        ))}
      </div>
      <Card className="mt-6 !p-0" padding="0">
        <div className="border-b px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
          <SectionHead title="Where the money goes" hint="Published in the finance ledger every quarter." />
        </div>
        <div className="grid grid-cols-1 items-center gap-4 p-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <ChartDonut
            data={[
              { use: "Scholarships", pct: 46 },
              { use: "Events & reunion", pct: 24 },
              { use: "Platform & webmail", pct: 18 },
              { use: "Blood bank ops", pct: 12 },
            ]}
            nameKey="use" valueKey="pct" centerValue="100%" centerLabel="allocated" height={170} />
          <div className="flex flex-col gap-3">
            {[
              { label: "Scholarships", pct: 46 },
              { label: "Events & reunion", pct: 24 },
              { label: "Platform & webmail", pct: 18 },
              { label: "Blood bank ops", pct: 12 },
            ].map((s) => (
              <div key={s.label}>
                <div className="mb-1.5 flex justify-between text-[12px] font-semibold"><span style={{ color: "var(--st-text-2)" }}>{s.label}</span><span className="font-mono-technical" style={{ color: "var(--st-text)" }}>{s.pct}%</span></div>
                <Progress value={s.pct} tone="accent" />
              </div>
            ))}
            <Btn variant="quiet" className="self-start" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Latest finance summary PDF downloads")}>Finance summary 2025–26</Btn>
          </div>
        </div>
      </Card>
    </PublicChrome>
  );
}

/* =================== LEADERBOARD & AWARDS (voting, tabs, years) =================== */

const LB_TABS = [
  { key: "credits", label: "Credits" },
  { key: "popular", label: "Popular" },
  { key: "academic", label: "Academic" },
  { key: "professional", label: "Professional" },
  { key: "entrepreneur", label: "Entrepreneur" },
  { key: "organisation", label: "Organisation" },
] as const;

/** deterministic seed votes so the popular tab has a baseline */
function seedVotesFor(id: string): number {
  const digits = id.replace(/\D/g, "");
  const n = parseInt(digits.slice(-2) || "3", 10) || 3;
  return 40 + n * 7;
}

export function WebsiteLeaderboard() {
  const { memberList, signedIn, navigate, leaderVotes, voteForLeader, toast } = useApp();
  const [year, setYear] = useState("2026");
  const [tab, setTab] = useState<string>("credits");
  const [limit, setLimit] = useState(10);

  const eligible = memberList.filter((m) => m.status === "active" && m.membershipStatus !== "pending");
  const myVote = leaderVotes.find((v) => v.year === year && v.memberId === "m-009");
  const votesFor = (id: string) => leaderVotes.filter((v) => v.targetId === id && v.year === year).length + (year === "2026" ? seedVotesFor(id) : Math.round(seedVotesFor(id) / 3));

  const byCredits = [...eligible].sort((a, b) => b.points - a.points);
  const byVotes = [...eligible].sort((a, b) => votesFor(b.id) - votesFor(a.id));
  const rows = tab === "credits" ? byCredits : tab === "popular" ? byVotes : [];

  const showcases = awardShowcases.filter((a) => a.year === year);
  const showcaseFor = (cat: string) => showcases.filter((a) => a.category.toLowerCase() === cat);

  /* batch funding + membership stats (deterministic) */
  const batches = [...new Set(memberList.map((m) => m.batch))].sort();
  const batchFunding = batches.map((b, i) => ({
    batch: b,
    members: eligible.filter((m) => m.batch === b).length,
    funding: 42000 + ((b.charCodeAt(0) * (i + 3)) % 17) * 9500,
  }));

  return (
    <PublicChrome wide>
      <PageHead title="Leaderboard & awards" description="Alumni contribution and awards — credits, votes and AI-assisted excellence showcases. One member, one vote per year." />

      {/* year selector */}
      <div className="flex flex-wrap items-center gap-2">
        {["2026", "2025"].map((y) => (
          <button key={y} type="button" onClick={() => setYear(y)} aria-pressed={year === y}
            className="t-anim rounded-full border px-4 py-1.5 text-[13px] font-bold"
            style={year === y
              ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
              : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
            {y}
          </button>
        ))}
        <span className="ml-auto text-[11.5px] text-[var(--st-muted)]">
          {signedIn ? (myVote ? `You voted for ${memberList.find((m) => m.id === myVote.targetId)?.name ?? "a member"} — tap again to change` : "You haven't voted this year — pick someone below") : "Sign in to vote"}
        </span>
      </div>

      {/* stat band */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile value="10,940" label="Points awarded" hint={`in ${year}`} tone="accent" />
        <StatTile value={String(leaderVotes.filter((v) => v.year === year).length + (year === "2026" ? 121 : 34))} label="Votes cast" hint="one member, one vote" />
        <StatTile value={String(showcases.length)} label="Showcases" hint="AI-assisted picks" />
        <StatTile value="12" label="Awards given" hint="since 2019" tone="warning" />
      </div>

      {/* live vote race + turnout */}
      <section className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,0.7fr)]" aria-label="Vote standings">
        <ChartFrame title={`Vote race — ${year}`} sub="Live standings for member of the year (top 5)" action={<Pill tone="accent" dot>Updates as votes land</Pill>}>
          <ChartBars
            data={byVotes.slice(0, 5).map((m) => ({ name: m.name.split(" ")[0] + " " + (m.name.split(" ")[1]?.[0] ?? "") + ".", votes: votesFor(m.id) }))}
            xKey="name" series={[{ key: "votes", label: "Votes" }]} layout="horizontal" height={186} />
        </ChartFrame>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[11.5px] font-semibold text-[var(--st-text-2)]">Eligible voter turnout</p>
            <ChartRadial value={73} label="of active members voted" height={132} />
          </div>
          <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
            <p className="font-mono-technical text-[21px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{signedIn ? (myVote ? "1" : "0") : "—"}/1</p>
            <p className="text-[11px] text-[var(--st-muted)]">your vote {myVote ? `→ ${memberList.find((m) => m.id === myVote.targetId)?.name.split(" ")[0]}` : "not cast yet"}</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--st-text-2)]">Voting closes with the AGM in November. {signedIn ? "Tap any row below to vote or change your pick." : "Sign in to take part."}</p>
          </div>
        </div>
      </section>

      {/* tabs */}
      <div className="mt-6">
        <SegTabs ariaLabel="Leaderboard sections" value={tab} onChange={setTab} tabs={LB_TABS.map((t) => ({ key: t.key, label: t.label }))} />
      </div>

      {/* ---------- credits / popular ranking ---------- */}
      {(tab === "credits" || tab === "popular") && (
        <Card className="mt-4">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
              {tab === "credits" ? "Ranks individual members by accumulated credits" : "Ranks individual members by accumulated votes"}
            </p>
            <Pill tone="muted">{year}</Pill>
          </div>
          <div className="mt-3 flex flex-col">
            {rows.slice(0, limit).map((m, i) => {
              const voted = myVote?.targetId === m.id;
              return (
                <div key={m.id} className="flex flex-wrap items-center gap-3 border-b py-3 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full font-mono-technical text-[12px] font-bold"
                    style={{ background: i < 3 ? "var(--st-accent)" : "var(--st-surface-2)", color: i < 3 ? "#fff" : "var(--st-text-2)" }}>
                    {i + 1}
                  </span>
                  <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="t-anim flex min-w-0 flex-1 items-center gap-2.5 text-left">
                    <Avatar name={m.name} hue={m.hue} size={38} src={m.avatarUrl} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</span>
                      <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{m.memberType} · {m.dept} · {m.batch} batch</span>
                    </span>
                  </button>
                  <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>
                    {tab === "credits" ? `${m.points.toLocaleString()} credits` : `${votesFor(m.id)} votes`}
                  </span>
                  <Btn variant={voted ? "primary" : "secondary"} size="sm" icon={<Vote size={13} aria-hidden />}
                    onClick={() => {
                      if (!signedIn) { navigate("/login"); return; }
                      voteForLeader(m.id, year);
                      toast(voted ? "info" : "success", voted ? "Vote removed — you can vote again" : `Voted for ${m.name} (${year})`);
                    }}>
                    {voted ? "Voted ✓" : signedIn ? "Vote" : "Login to vote"}
                  </Btn>
                </div>
              );
            })}
          </div>
          {limit < rows.length && (
            <div className="mt-3 flex justify-center">
              <Btn variant="secondary" size="sm" onClick={() => setLimit((l) => l + 10)}>Load More</Btn>
            </div>
          )}
          <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">
            Credits come from the association rules engine — publish, attend, donate, mentor. Active community reports subtract 25 points each until resolved.
          </p>
        </Card>
      )}

      {/* ---------- showcases ---------- */}
      {tab !== "credits" && tab !== "popular" && (
        <Card className="mt-4">
          <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
            {tab === "academic" ? "Showcases alumni in academic excellence (AI driven)"
              : tab === "professional" ? "Showcases alumni in professional excellence (AI driven)"
              : tab === "entrepreneur" ? "Showcases alumni in entrepreneurship (AI driven)"
              : "Showcases alumni in organisation excellence (AI driven)"}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(showcaseFor(tab) as typeof awardShowcases).map((a) => {
              const m = memberList.find((x) => x.id === a.memberId);
              return (
                <button key={a.id} type="button" onClick={() => navigate(`/member/${a.memberId}`)}
                  className="t-anim flex items-start gap-3 rounded-[var(--st-radius-card)] border p-4 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-white"
                    style={{ background: `linear-gradient(135deg, hsl(${m?.hue ?? 42} 45% 42%), hsl(${((m?.hue ?? 42) + 30) % 360} 50% 32%))` }}>
                    <Award size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{m?.name}</span>
                      <Pill tone="muted">{m?.dept} · {m?.batch}</Pill>
                    </span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-[var(--st-text-2)]">{a.summary}</span>
                    <span className="mt-1.5 block font-mono-technical text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{a.metric}</span>
                  </span>
                </button>
              );
            })}
            {showcaseFor(tab).length === 0 && (
              <p className="py-6 text-center text-[12.5px] text-[var(--st-muted)]">No {tab} showcases published for {year} yet — the committee publishes picks each January.</p>
            )}
          </div>
        </Card>
      )}

      {/* ---------- batch leaderboard: funding + membership ---------- */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <SectionHead title="Batch leaderboard — funding" hint={`Contributions by batch for ${year}`} />
          <div className="mt-3 flex flex-col gap-2.5">
            {batchFunding.sort((a, b) => b.funding - a.funding).map((b, i) => {
              const max = Math.max(...batchFunding.map((x) => x.funding));
              return (
                <div key={b.batch}>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="font-semibold" style={{ color: "var(--st-text)" }}>#{i + 1} · {b.batch} batch</span>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(b.funding)}</span>
                  </div>
                  <Progress value={(b.funding / max) * 100} tone={i < 3 ? "accent" : undefined} />
                </div>
              );
            })}
          </div>
        </Card>
        <Card>
          <SectionHead title="Membership by batch" hint={`Active members per batch for ${year}`} />
          <div className="mt-3 flex flex-col gap-2.5">
            {batchFunding.sort((a, b) => b.members - a.members).map((b, i) => {
              const max = Math.max(...batchFunding.map((x) => x.members), 1);
              return (
                <div key={b.batch}>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="font-semibold" style={{ color: "var(--st-text)" }}>#{i + 1} · {b.batch} batch</span>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-text-2)" }}>{b.members} members</span>
                  </div>
                  <Progress value={(b.members / max) * 100} tone={i < 3 ? "accent" : undefined} />
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Seeded from the platform's live member registry — updates as members renew.</p>
        </Card>
      </div>
    </PublicChrome>
  );
}

/* =================== LEGAL =================== */

export function WebsiteLegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  return (
    <PublicChrome>
      <PageHead title={privacy ? "Privacy policy" : "Terms of service"} description={`Last updated 1 August 2026 · ${privacy ? "How member data is handled" : "The agreement between you and the association"}`} />
      <div className="flex flex-col gap-4">
        {(privacy ? [
          { h: "What we collect", p: "Profile fields you fill in, activity events (posts, RSVPs, donations) and technical logs needed to run the platform. Blood group and phone are collected only for the donor circle and event safety." },
          { h: "Who sees what", p: "Your visibility settings control email, phone and points on your profile and QR card. Documents in the CV bank stay masked until you approve an unmask request. The public directory shows only names and cities unless you opt out." },
          { h: "What we never do", p: "We don't sell data, run third-party ad trackers, or share member lists with recruiters. Job applications go only to the hiring alumni volunteer." },
          { h: "Your rights", p: "Request an archive, correct your fields, or delete your account from Settings → Data. Ledger entries and committee records are retained anonymised for statutory reasons." },
        ] : [
          { h: "Membership", p: "Dues are annual or lifetime; benefits apply while the account is in good standing. Refunds for event tickets end 48 hours before the event." },
          { h: "Conduct", p: "The code of conduct applies everywhere — messaging, groups, webmail. Reports subtract standing points until moderated; repeated violations suspend the account." },
          { h: "Payments", p: "Invoices are issued in BDT via bKash, Nagad, card or bank transfer with receipts in Payments. Points have no cash value but redeem into association perks." },
          { h: "Content", p: "Posts remain yours; you grant the association a licence to publish community stories in the newsletter with attribution." },
        ]).map((s) => (
          <Card key={s.h}>
            <h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{s.h}</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--st-text-2)]">{s.p}</p>
          </Card>
        ))}
      </div>
    </PublicChrome>
  );
}
