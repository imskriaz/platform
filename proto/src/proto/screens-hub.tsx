"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bell, Briefcase, Building2, Calendar, CheckCircle2, ChevronDown, ChevronRight, Clock, Droplet, FileText,
  FolderOpen, Gift, GraduationCap, Handshake, Heart, Landmark, MapPin, MessageSquare, Plus, Search, SlidersHorizontal, Sparkles,
  Star, TrendingUp, UserPlus, Users, Video, X, ArrowUpDown,
} from "lucide-react";
import { useApp } from "./store";
import { ChartBars, ChartLine } from "./visuals";
import { SiteShell, frameShadow } from "./site-shell";
import { openCreate } from "./create-flows";
import { MapPanel, type MapPinItem } from "./map";
import {
  Avatar, Banner, Btn, Card, EmptyState, Field, KeyValue, Menu, MenuItem, Modal, PageHead, Pill, Progress,
  Rating, SegTabs, Select, StatusPill, TextInput, Textarea, cx, money, useClickAway,
} from "./ui";
import {
  bloodBank, committees, companies, cvBank, events, jobs,
  mentorshipOffers, memberById, bloodStockLevels, donationTrend,
} from "./data";

/* =================== SHARED DIRECTORY BODY (Peoples) =================== */

/* =================== SHARED DIRECTORY BODY (Peoples) =================== */

const BATCHES = ["1998", "1999", "2003", "2005", "2008", "2009", "2011", "2012", "2013", "2014", "2015", "2016"];
const DEPTS = ["CSE", "EEE", "CE", "ME", "BBA", "English", "Sociology"];
const CHAPTERS = ["Dhaka", "North America", "Europe"];

const DIR_SORTS: { key: string; label: string }[] = [
  { key: "match", label: "Best match" },
  { key: "points", label: "Community points" },
  { key: "batch", label: "Newest batch" },
  { key: "name", label: "Name A–Z" },
  { key: "rating", label: "Peer rating" },
];

/** small query-param nav shared by the directory's filters */
interface DirNav {
  get: (k: string) => string;
  set: (k: string, v: string) => void;
}

/** read a comma-list query param */
const listOf = (v?: string) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);

/** removable active-filter chip shown inline in the toolbar row */
function DirChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="t-anim flex shrink-0 items-center gap-1 rounded-full border py-[3px] pl-2.5 pr-1 text-[11.5px] font-semibold"
      style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
      {label}
      <button type="button" aria-label={`Remove ${label} filter`} onClick={onRemove}
        className="t-anim grid h-4 w-4 place-items-center rounded-full hover:bg-black/10">
        <X size={10} aria-hidden />
      </button>
    </span>
  );
}

/** one facet group inside the advanced filter popover — chips toggle a comma-list param */
function DirFacet({ label, values, param, qn }: { label: string; values: string[]; param: string; qn: DirNav }) {
  const active = listOf(qn.get(param));
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
        {label}
        {active.length > 0 && (
          <span aria-hidden className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>{active.length}</span>
        )}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => {
          const on = active.includes(v);
          return (
            <button key={v} type="button" aria-pressed={on}
              onClick={() => { const next = on ? active.filter((x) => x !== v) : [...active, v]; qn.set(param, next.join(",")); }}
              className={cx("t-anim rounded-full border px-2.5 py-1 text-[11.5px] font-semibold")}
              style={on ? { borderColor: "transparent", background: "var(--st-accent)", color: "#fff" } : { borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
              {v}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The advanced filter popover — search + facet chips + toggles.
 *  Closes on outside click and Escape (the interaction contract). */
function DirFilterPopover({ qn, cities, count, onReset }: { qn: DirNav; cities: string[]; count: number; onReset: () => void }) {
  const [open, setOpen] = useState(false);
  const awayRef = useClickAway<HTMLDivElement>(() => setOpen(false), open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const flags = [
    { key: "open", label: "Open to work" },
    { key: "mentor", label: "Willing to mentor" },
    { key: "mybatch", label: "My batch" },
  ];
  const activeFlags = listOf(qn.get("flag"));
  const activeCount = ["q", "batch", "dept", "chapter", "city", "flag"].filter((k) => qn.get(k)).length;

  return (
    <div ref={awayRef} className="relative flex">
      <button type="button" aria-label={`Advanced filters — ${count} alumni match`} aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="t-anim flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5 text-[12.5px] font-semibold"
        style={activeCount
          ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
          : { borderColor: "var(--st-border-strong)", background: "var(--st-surface)", color: "var(--st-text-2)" }}>
        <SlidersHorizontal size={13} aria-hidden /> Filters
        {activeCount > 0 && (
          <span aria-hidden className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>{activeCount}</span>
        )}
        <ChevronDown size={11} aria-hidden className={cx("t-anim", open && "rotate-180")} />
      </button>
      {open && (
        <div role="dialog" aria-label="Advanced alumni filters"
          className="anim-pop absolute right-0 top-11 z-50 flex max-h-[min(580px,calc(100dvh-140px))] w-[min(342px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          <div className="flex items-center justify-between border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>Filter alumni</p>
            {activeCount > 0 && (
              <button type="button" onClick={onReset}
                className="t-anim text-[11.5px] font-semibold hover:underline" style={{ color: "var(--st-accent-strong)" }}>
                Reset all
              </button>
            )}
          </div>
          <div className="flex flex-col gap-3.5 overflow-y-auto p-3.5">
            <Field label="Search" htmlFor="dir-pop-q">
              <TextInput id="dir-pop-q" type="search" value={qn.get("q")} onChange={(e) => qn.set("q", e.target.value)} placeholder="Name, skill, company, city…" />
            </Field>
            <DirFacet label="Batch" values={BATCHES} param="batch" qn={qn} />
            <DirFacet label="Department" values={DEPTS} param="dept" qn={qn} />
            <DirFacet label="Chapter" values={CHAPTERS} param="chapter" qn={qn} />
            {cities.length > 1 && <DirFacet label="City" values={cities} param="city" qn={qn} />}
            <div>
              <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Quick signals</p>
              <div className="flex flex-wrap gap-1.5">
                {flags.map((fl) => {
                  const on = activeFlags.includes(fl.key);
                  return (
                    <button key={fl.key} type="button" aria-pressed={on}
                      onClick={() => {
                        const next = on ? activeFlags.filter((x) => x !== fl.key) : [...activeFlags, fl.key];
                        qn.set("flag", next.join(","));
                      }}
                      className={cx("t-anim flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold")}
                      style={on ? { borderColor: "transparent", background: "var(--st-accent)", color: "#fff" } : { borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
                      {fl.key === "open" && <Briefcase size={11} aria-hidden />}
                      {fl.key === "mentor" && <Handshake size={11} aria-hidden />}
                      {fl.key === "mybatch" && <GraduationCap size={11} aria-hidden />}
                      {fl.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 border-t px-3.5 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            <p className="text-[12px] font-semibold text-[var(--st-text-2)]" role="status"><b style={{ color: "var(--st-text)" }}>{count}</b> alumni</p>
            <Btn variant="primary" size="sm" onClick={() => setOpen(false)}>Done</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

/** sort control — a compact menu that stays in the toolbar row */
function DirSortMenu({ qn }: { qn: DirNav }) {
  const sort = qn.get("sort") || "match";
  const active = DIR_SORTS.find((s) => s.key === sort) ?? DIR_SORTS[0];
  return (
    <Menu width={196} align="end" trigger={
      <button type="button" aria-label={`Sort alumni — ${active.label}`} title="Sort"
        className="t-anim flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5 text-[12.5px] font-semibold"
        style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)", color: "var(--st-text-2)" }}>
        <ArrowUpDown size={13} aria-hidden /> <span className="hidden sm:inline">{active.label}</span>
      </button>
    }>
      {(close) => DIR_SORTS.map((s) => (
        <MenuItem key={s.key} onClick={() => { qn.set("sort", s.key === "match" ? "" : s.key); close(); }}
          icon={<span aria-hidden style={{ color: s.key === sort ? "var(--st-accent)" : "transparent" }}>●</span>}>
          {s.label}
        </MenuItem>
      ))}
    </Menu>
  );
}

export function DirectoryBody({ pathBase }: { pathBase: string }) {
  const { navigate, memberList, signedIn, query, openChatWith, currentMember, toast } = useApp();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmails, setInviteEmails] = useState("");
  const view = (query.view as "grid" | "map" | "list") ?? "map";
  const q = query.q ?? "";
  const batches = listOf(query.batch);
  const depts = listOf(query.dept);
  const chapters = listOf(query.chapter);
  const cities = listOf(query.city);
  const flags = listOf(query.flag);
  const sort = query.sort || "match";
  const [selected, setSelected] = useState<string | null>(null);

  const qn: DirNav = {
    get: (k) => query[k] ?? "",
    set: (k, v) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([key, val]) => { if (val && key !== k) params.set(key, val); });
      if (v) params.set(k, v);
      const qs = params.toString();
      navigate(qs ? `${pathBase}?${qs}` : pathBase);
    },
  };

  const allCities = useMemo(() => Array.from(new Set(memberList.map((m) => m.city))).sort(), [memberList]);

  const filtered = useMemo(() => memberList.filter((m) => {
    if (m.status === "pending") return false;
    if (q && !`${m.name} ${m.headline} ${m.company} ${m.skills.join(" ")} ${m.city}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (batches.length && !batches.includes(m.batch)) return false;
    if (depts.length && !depts.includes(m.dept)) return false;
    if (chapters.length && !chapters.includes(m.chapter)) return false;
    if (cities.length && !cities.includes(m.city)) return false;
    if (flags.includes("open") && !m.openToWork) return false;
    if (flags.includes("mentor") && !m.willingToMentor) return false;
    if (flags.includes("mybatch") && m.batch !== (currentMember?.batch ?? "2009")) return false;
    return true;
  }), [memberList, q, batches, depts, chapters, cities, flags, currentMember]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    if (sort === "points") arr.sort((a, b) => b.points - a.points);
    else if (sort === "name") arr.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "batch") arr.sort((a, b) => Number(b.batch) - Number(a.batch));
    else if (sort === "rating") arr.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    return arr;
  }, [filtered, sort]);

  const stats = {
    total: memberList.length,
    chapters: new Set(memberList.map((m) => m.chapter)).size,
    open: memberList.filter((m) => m.openToWork).length,
    mentors: memberList.filter((m) => m.willingToMentor).length,
  };

  const pins: MapPinItem[] = sorted.map((m) => ({
    id: m.id,
    x: m.id === "m-009" ? 61 : m.id === "m-008" ? 78 : 60 + (parseInt(m.id.slice(-1)) % 5) * 5,
    y: m.id === "m-012" ? 84 : 30 + (parseInt(m.id.slice(-2)) % 6) * 7,
    label: m.name, sub: `${m.roleTitle} · ${m.city}`, hue: m.hue,
  }));

  /* active-filter chips — live in the toolbar row, one per facet value */
  const chips: { label: string; clear: () => void }[] = [
    ...batches.map((v) => ({ label: `Batch ${v}`, clear: () => qn.set("batch", batches.filter((x) => x !== v).join(",")) })),
    ...depts.map((v) => ({ label: v, clear: () => qn.set("dept", depts.filter((x) => x !== v).join(",")) })),
    ...chapters.map((v) => ({ label: `${v} chapter`, clear: () => qn.set("chapter", chapters.filter((x) => x !== v).join(",")) })),
    ...cities.map((v) => ({ label: v, clear: () => qn.set("city", cities.filter((x) => x !== v).join(",")) })),
    ...flags.map((v) => ({ label: v === "open" ? "Open to work" : v === "mentor" ? "Mentors" : "My batch", clear: () => qn.set("flag", flags.filter((x) => x !== v).join(",")) })),
    ...(q ? [{ label: `“${q}”`, clear: () => qn.set("q", "") }] : []),
  ];
  const anyFilter = chips.length > 0 || sort !== "match";

  const toggleFlag = (key: string) => {
    const next = flags.includes(key) ? flags.filter((x) => x !== key) : [...flags, key];
    qn.set("flag", next.join(","));
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Alumni directory"
        description="Find classmates, mentors and collaborators across every chapter. Open a profile to connect, message or view shared history."
        action={<Btn variant="primary" size="sm" icon={<UserPlus size={13} aria-hidden />} onClick={() => signedIn ? setInviteOpen(true) : navigate("/login")}>Invite alumni</Btn>}
      />
      {/* immersive stat band — each tile is a live shortcut into the matching filter */}
      <div className="grid grid-cols-2 gap-3 rounded-[var(--st-radius-card)] border p-4 sm:grid-cols-4"
        style={{ borderColor: "var(--st-border)", background: "linear-gradient(135deg, color-mix(in srgb, var(--st-accent) 12%, var(--st-surface)), var(--st-surface))" }}>
        <button type="button" onClick={() => navigate(pathBase)} className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-black/[.03]"
          title="Everyone in the directory">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}><Users size={17} /></span>
          <span>
            <span className="font-mono-technical block text-[19px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{stats.total.toLocaleString()}</span>
            <span className="mt-1 block text-[11.5px] font-semibold text-[var(--st-text-2)]">Alumni tracked</span>
          </span>
        </button>
        <button type="button" onClick={() => toggleFlag("open")} aria-pressed={flags.includes("open")} className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-black/[.03]"
          title="Members currently open to work">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-success-subtle, rgba(22,163,74,.12))", color: "var(--st-success)" }}><Briefcase size={17} /></span>
          <span>
            <span className="font-mono-technical block text-[19px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{stats.open}</span>
            <span className="mt-1 block text-[11.5px] font-semibold text-[var(--st-text-2)]">Open to work{flags.includes("open") ? " · on" : ""}</span>
          </span>
        </button>
        <button type="button" onClick={() => toggleFlag("mentor")} aria-pressed={flags.includes("mentor")} className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-black/[.03]"
          title="Members who take mentees">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}><Handshake size={17} /></span>
          <span>
            <span className="font-mono-technical block text-[19px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{stats.mentors}</span>
            <span className="mt-1 block text-[11.5px] font-semibold text-[var(--st-text-2)]">Mentors{flags.includes("mentor") ? " · on" : ""}</span>
          </span>
        </button>
        <button type="button" onClick={() => qn.set("view", view === "map" ? "grid" : "map")} className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-black/[.03]"
          title="Switch between map and grid">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}><MapPin size={17} /></span>
          <span>
            <span className="font-mono-technical block text-[19px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{stats.chapters}</span>
            <span className="mt-1 block text-[11.5px] font-semibold text-[var(--st-text-2)]">Chapters worldwide</span>
          </span>
        </button>
      </div>

      {/* toolbar — ONE row: view toggle, live count, removable chips, then sort + advanced filters on the right */}
      <div className="flex flex-wrap items-center gap-2">
        <SegTabs ariaLabel="Directory view" tabs={[{ key: "grid", label: "Grid" }, { key: "map", label: "Map" }, { key: "list", label: "List" }]}
          value={view} onChange={(v) => qn.set("view", v)} />
        <p className="text-[13px] text-[var(--st-text-2)]" role="status">
          <span className="font-semibold" style={{ color: "var(--st-text)" }}>{sorted.length}</span> alumni{anyFilter ? " match your filters" : " on the map"}
        </p>
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {chips.map((c) => <DirChip key={c.label} label={c.label} onRemove={c.clear} />)}
        </span>
        {anyFilter && (
          <Btn variant="quiet" size="sm" className="ml-auto shrink-0" onClick={() => navigate(`${pathBase}?view=${view}`)}>
            Clear all
          </Btn>
        )}
        <span className={cx("flex shrink-0 items-center gap-2", !anyFilter && "ml-auto")}>
          <DirSortMenu qn={qn} />
          <DirFilterPopover qn={qn} cities={allCities} count={sorted.length} onReset={() => navigate(`${pathBase}?view=${view}`)} />
        </span>
      </div>

      {view === "map" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <MapPanel pins={pins} title="Alumni locations" defaultOpen height={460} selectedId={selected}
            onSelect={(id) => { setSelected(id); }} ariaLabel="Alumni by city" />
          <Card className="flex max-h-[520px] flex-col overflow-y-auto">
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Nearest to you</p>
            <div className="mt-2 flex flex-col gap-1.5">
              {sorted.slice(0, 12).map((m) => (
                <button key={m.id} type="button" onClick={() => { setSelected(m.id); navigate(`/member/${m.id}`); }}
                  className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]"
                  style={selected === m.id ? { background: "var(--st-accent-subtle)" } : undefined}>
                  <span className="rounded-full" style={frameShadow(m.highlight)}>
                    <Avatar name={m.name} hue={m.hue} size={32} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                    <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.city} · {m.batch}</span>
                  </span>
                </button>
              ))}
              {sorted.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-[var(--st-muted)]">No alumni match — clear a filter to repopulate the map.</p>}
            </div>
          </Card>
        </div>
      )}

      {view === "grid" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {sorted.map((m) => (
            <Card key={m.id} hoverable onClick={() => navigate(`/member/${m.id}`)} padding="0" className="flex flex-col overflow-hidden border-[var(--st-border)] shadow-[var(--st-shadow-sm)] transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[var(--st-shadow-md)]">
              <div aria-hidden className="relative h-[76px] w-full overflow-hidden" style={{ background: `linear-gradient(125deg, hsl(${m.hue} 48% 38%), hsl(${(m.hue + 48) % 360} 54% 62%))` }}>
                <span className="absolute -right-5 -top-8 h-24 w-24 rounded-full border border-white/20 bg-white/10" />
                <span className="absolute bottom-2 left-3 rounded-full bg-black/20 px-2 py-0.5 text-[10px] font-semibold text-white/90">{m.chapter} chapter</span>
              </div>
              <div className="flex flex-1 flex-col items-center px-4 pb-4 text-center">
                <span className="-mt-8 rounded-full" style={frameShadow(m.highlight)}>
                  <span className="block rounded-full" style={{ boxShadow: "0 0 0 3px var(--st-surface)" }}>
                    <Avatar name={m.name} hue={m.hue} size={64} />
                  </span>
                </span>
                <p className="mt-2.5 text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</p>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] text-[var(--st-text-2)]">{m.headline}</p>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                  <Pill tone="muted">{m.dept} · {m.batch}</Pill>
                  {m.openToWork && <Pill tone="success" dot>Open to work</Pill>}
                  {m.willingToMentor && <Pill tone="accent">Mentor</Pill>}
                </div>
                <p className="mt-2.5 flex items-center gap-1 text-[12px] text-[var(--st-text-2)]"><MapPin size={12} aria-hidden /> {m.city}, {m.country}</p>
                <div className="mt-3 flex w-full items-center justify-between border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
                  <span className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--st-text-2)]"><Sparkles size={12} aria-hidden style={{ color: "var(--st-accent)" }} /> {m.points} pts · {m.level}</span>
                  {m.rating ? <Rating value={m.rating} size={11} /> : null}
                </div>
                <button type="button" className="mt-2 flex w-full items-center justify-center gap-1 rounded-[var(--st-radius-ctl)] py-1.5 text-[11.5px] font-semibold text-[var(--st-accent-strong)] hover:bg-[var(--st-accent-subtle)]" onClick={(e) => { e.stopPropagation(); navigate(`/member/${m.id}`); }}>
                  View profile <ChevronRight size={12} aria-hidden />
                </button>
                {signedIn && (
                  <div className="mt-3 flex w-full gap-2">
                    <ConnectButton memberId={m.id} block />
                    <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} aria-label={`Message ${m.name}`}
                      onClick={() => openChatWith(m.id, { label: `From directory · ${m.name.split(" ")[0]}`, to: `/member/${m.id}` })} />
                  </div>
                )}
              </div>
            </Card>
          ))}
          {sorted.length === 0 && <div className="col-span-full"><EmptyState title="No alumni match" body="Try widening the batch or chapter filters, or clear the search." action={<Btn variant="secondary" size="sm" onClick={() => navigate(pathBase)}>Clear filters</Btn>} /></div>}
        </div>
      )}

      {view === "list" && (
        <Card className="!p-0" padding="0">
          {sorted.map((m) => (
            <div key={m.id} className="t-anim flex flex-wrap items-center gap-3 border-b p-3.5 last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
                <span className="rounded-full" style={frameShadow(m.highlight)}>
                  <Avatar name={m.name} hue={m.hue} size={44} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</span>
                    <Pill tone="muted">{m.dept} · {m.batch}</Pill>
                    {m.openToWork && <Pill tone="success" dot>Open to work</Pill>}
                    {m.willingToMentor && <Pill tone="accent">Mentor</Pill>}
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-[var(--st-text-2)]">{m.headline}</span>
                </span>
              </button>
              <span className="hidden items-center gap-1.5 text-[12px] text-[var(--st-text-2)] md:flex"><MapPin size={12} aria-hidden /> {m.city}</span>
              {m.rating ? <Rating value={m.rating} size={11} /> : null}
              <span className="font-mono-technical hidden text-[12px] font-bold sm:block" style={{ color: "var(--st-accent)" }}>{m.points}</span>
              {signedIn ? (
                <span className="flex shrink-0 items-center gap-1.5">
                  <ConnectButton memberId={m.id} />
                  <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} aria-label={`Message ${m.name}`}
                    onClick={() => openChatWith(m.id, { label: `From directory · ${m.name.split(" ")[0]}`, to: `/member/${m.id}` })} />
                </span>
              ) : (
                <ChevronRight size={15} aria-hidden className="text-[var(--st-muted)]" />
              )}
            </div>
          ))}
          {sorted.length === 0 && <div className="p-6"><EmptyState title="No alumni match" body="Try clearing the search or filters." /></div>}
        </Card>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite alumni" description="Send a join link to classmates. Each invitation expires in 7 days." size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setInviteOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!inviteEmails.trim()} onClick={() => {
            const count = inviteEmails.split(",").map((e) => e.trim()).filter((e) => /.+@.+\..+/.test(e)).length;
            setInviteOpen(false); setInviteEmails("");
            toast("success", `${count} invitation${count === 1 ? "" : "s"} queued — join links expire in 7 days`);
          }}>Send invitations</Btn>
        </>}>
        <Field label="Email addresses" required htmlFor="directory-invite-emails" hint="Separate multiple addresses with commas">
          <Textarea id="directory-invite-emails" rows={4} value={inviteEmails} onChange={(e) => setInviteEmails(e.target.value)} placeholder="nadia@example.com, rafiq@example.com" />
        </Field>
      </Modal>
    </div>
  );
}

/* =================== shared connect button (degree-aware) =================== */

export function ConnectButton({ memberId, block, size = "sm" }: { memberId: string; block?: boolean; size?: "sm" | "md" }) {
  const { signedIn, navigate, connectTo, degreeWith, invitationList, currentMember, mutualsWith, memberList } = useApp();
  const degree = degreeWith(memberId);
  const pending = invitationList.some((i) => i.status === "pending" && ((i.fromId === currentMember?.id && i.toId === memberId) || (i.toId === currentMember?.id && i.fromId === memberId)));
  const mutuals = mutualsWith(memberId);
  const other = memberList.find((m) => m.id === memberId);

  if (!signedIn) {
    return <Btn variant="ghost-accent" size={size} className={block ? "w-full" : undefined} icon={<UserPlus size={13} aria-hidden />} onClick={() => navigate("/login")}>Connect</Btn>;
  }
  if (pending) {
    return <Btn variant="secondary" size={size} className={block ? "w-full" : undefined} disabled>Requested</Btn>;
  }
  if (degree === 1) {
    return (
      <span className={cx("inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold", block && "w-full")}
        style={{ borderColor: "var(--st-success)", background: "var(--st-success-subtle, rgba(22,163,74,.1))", color: "var(--st-success)" }}>
        <CheckCircle2 size={13} aria-hidden /> Connected
      </span>
    );
  }
  return (
    <Btn variant="ghost-accent" size={size} className={block ? "w-full" : undefined} icon={<UserPlus size={13} aria-hidden />}
      title={degree === 2 && mutuals.length ? `${mutuals.length} mutual: ${mutuals.slice(0, 2).map((id) => memberList.find((m) => m.id === id)?.name.split(" ")[0]).join(", ")}` : undefined}
      onClick={() => connectTo(memberId)}>
      {degree === 2 ? `Connect · 2nd` : "Connect"}
    </Btn>
  );
}

/* =================== MY NETWORK LANDING =================== */

export function GroupsScreen() {
  const { navigate, groupList, toggleGroupJoin, signedIn, toast, query, openGroupChat, conversationList } = useApp();
  const privacy = query.privacy ?? "";
  const filtered = groupList.filter((g) => (!privacy || g.privacy === privacy) && g.status !== "archived");

  return (
    <SiteShell wide>
      <p className="text-[13px] text-[var(--st-text-2)]" role="status"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{filtered.length}</span> groups · {groupList.filter((g) => g.joined).length} joined · every group has a chat room</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((g) => {
          const room = conversationList.find((c) => c.groupId === g.id);
          return (
          <Card key={g.id} hoverable onClick={() => navigate(`/network/groups/${g.id}`)} className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${g.hue} 42% 44%)` }}>
                {g.photoUrl ? <img src={g.photoUrl} alt="" className="h-full w-full object-cover" /> : <FolderOpen size={20} />}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[15.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{g.name}</h2>
                <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{g.category} · {g.privacy}</p>
              </div>
              {g.joined && <Pill tone="success" dot>Joined</Pill>}
              {g.status === "paused" && <Pill tone="warning" dot>Paused</Pill>}
            </div>
            <p className="text-[13px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{g.description}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1"><Users size={12} aria-hidden /> {g.members.toLocaleString()} members</span>
              <span className="flex items-center gap-1"><MessageSquare size={12} aria-hidden /> {g.posts} posts this month</span>
              <span className="flex items-center gap-1"><TrendingUp size={12} aria-hidden /> {g.activity}</span>
            </div>
            <div className="mt-auto flex items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
              <span className="flex min-w-0 items-center gap-2 text-[12px] text-[var(--st-muted)]">
                <Avatar name={memberById(g.organizerId)?.name ?? "Organizer"} hue={memberById(g.organizerId)?.hue ?? 200} size={24} />
                <span className="truncate">{memberById(g.organizerId)?.name}</span>
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-1.5">
                <button type="button" title="Open the group chat" aria-label={`Open ${g.name} chat`}
                  onClick={(e) => { e.stopPropagation(); if (!signedIn) { navigate("/login"); return; } openGroupChat(g.id); }}
                  className="t-anim relative grid h-8 w-8 place-items-center rounded-full text-[var(--st-accent-strong)] hover:bg-[var(--st-accent-subtle)]">
                  <MessageSquare size={15} aria-hidden />
                  {room && room.unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full px-0.5 text-[9.5px] font-bold text-white" style={{ background: "var(--st-danger)" }}>{room.unread}</span>
                  )}
                </button>
                {g.joined ? (
                  <Btn variant="secondary" size="sm" onClick={(e) => { e.stopPropagation(); toggleGroupJoin(g.id); toast("info", `Left ${g.name}`); }}>Leave</Btn>
                ) : g.status === "paused" ? (
                  <Btn variant="secondary" size="sm" onClick={(e) => e.stopPropagation()} disabled>Paused</Btn>
                ) : (
                  <Btn variant="primary" size="sm" onClick={(e) => { e.stopPropagation(); if (!signedIn) { navigate("/login"); return; } toggleGroupJoin(g.id); toast("success", `Joined ${g.name} (+5 pts)`); }}>Join</Btn>
                )}
              </span>
            </div>
          </Card>
          );
        })}
        {filtered.length === 0 && (
          <div className="sm:col-span-2 xl:col-span-3">
            <EmptyState title="No groups match" body="Try the other privacy filter — or start the circle you wish existed."
              action={signedIn ? <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("group")}>Create group</Btn> : undefined} />
          </div>
        )}
      </div>
    </SiteShell>
  );
}

/* =================== BLOOD BANK =================== */

export function BloodBankScreen() {
  const { navigate, signedIn, toast, memberList, patchMember, patchDonor, donorList, currentMember, query } = useApp();
  const groupFilter = query.group ?? "";
  const donors = donorList.map((b) => ({ entry: b, member: memberList.find((m) => m.id === b.memberId) })).filter((x) => x.member);
  const filtered = donors.filter(({ entry }) => !groupFilter || entry.bloodGroup === groupFilter);
  const groups = ["O+", "O−", "A+", "A−", "B+", "B−", "AB+", "AB−"];
  const countFor = (g: string) => donors.filter(({ entry }) => entry.bloodGroup === g).length;
  const isDonor = currentMember?.bloodDonor ?? false;
  const [requestOpen, setRequestOpen] = useState(false);
  const [rq, setRq] = useState({ group: "O+", when: "", hospital: "", note: "" });

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{donors.length}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Registered donors</span></Card>
          <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{donors.filter(({ entry }) => entry.available).length}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Available now</span></Card>
          <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{donors.reduce((s, { entry }) => s + entry.donations, 0)}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Lifetime donations</span></Card>
          <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>42 min</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Median response time</span></Card>
        </div>

        {/* stock levels + donation trend */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Current stock by group</p>
                <p className="text-[12px] text-[var(--st-text-2)]">Units on shelf vs the 40-unit safety target — O− and AB− run low first.</p>
              </div>
              <Pill tone="warning" dot>2 groups below target</Pill>
            </div>
            <div className="mt-2">
              <ChartBars data={bloodStockLevels} xKey="group" series={[{ key: "units", label: "Units" }, { key: "target", label: "Target", tone: "warning" }]} height={180} />
            </div>
          </Card>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Donations vs requests</p>
                <p className="text-[12px] text-[var(--st-text-2)]">Monthly fulfilled donations against broadcast requests.</p>
              </div>
              <Pill tone="success" dot>Surplus every month</Pill>
            </div>
            <div className="mt-2">
              <ChartLine data={donationTrend} xKey="month" series={[{ key: "donations", label: "Donations" }, { key: "requests", label: "Requests", tone: "warning" }]} height={190} />
            </div>
          </Card>
        </div>

        {signedIn ? (
          <Banner tone={isDonor ? "success" : "info"} title={isDonor ? "You're on the donor list — thank you" : "You're not on the donor list yet"}
            action={isDonor ? undefined : (
              <Btn variant="primary" size="sm" icon={<Heart size={13} aria-hidden />} onClick={() => { patchMember(currentMember!.id, { bloodDonor: true }); toast("success", "Registered as a donor (+25 pts)"); }}>
                Become a donor
              </Btn>
            )}>
            {isDonor ? `Blood group ${currentMember?.bloodGroup ?? "—"} · you'll be pinged for urgent matching requests.` : "Members with any blood group can register. Requests go out as notifications."}
          </Banner>
        ) : (
          <Banner tone="info" title="Sign in to request blood or register as a donor" action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}>
            Browsing is public; requests and donor registration are member features.
          </Banner>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map(({ entry, member }) => (
            <Card key={entry.memberId} className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="rounded-full" style={frameShadow(member!.highlight)}>
                  <Avatar name={member!.name} hue={member!.hue} size={46} />
                </span>
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => navigate(`/member/${member!.id}`)} className="t-anim text-left text-[14.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{member!.name}</button>
                  <p className="text-[12px] text-[var(--st-text-2)]">{member!.dept} · {member!.batch} · {member!.city}</p>
                </div>
                <span aria-hidden className="grid h-11 w-11 place-items-center rounded-[var(--st-radius-ctl)] font-mono-technical text-[14px] font-bold" style={{ background: "var(--st-danger-subtle, rgba(190,18,60,0.1))", color: "var(--st-danger)" }}>
                  {entry.bloodGroup}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--st-text-2)]">
                <span className="flex items-center gap-1"><Droplet size={12} aria-hidden /> {entry.donations} donations</span>
                <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> Last: {entry.lastDonation}</span>
              </div>
              <div className="mt-auto flex items-center justify-between border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
                {entry.available ? <Pill tone="success" dot>Available</Pill> : <Pill tone="warning" dot>Recovering</Pill>}
                <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => { if (!signedIn) { navigate("/login"); return; } toast("success", `Contact request sent to ${member!.name.split(" ")[0]}`); }}>
                  Request contact
                </Btn>
              </div>
            </Card>
          ))}
          {filtered.length === 0 && <div className="sm:col-span-2 xl:col-span-3"><EmptyState title="No donors in this group yet" body="Try another blood group or broadcast a request." /></div>}
        </div>
      </div>

      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title="Request blood" description="Matching donors get a notification with your hospital and needed-by date." size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setRequestOpen(false)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => { setRequestOpen(false); toast("success", `Request broadcast to ${Math.max(1, countFor(rq.group))} ${rq.group} donors`); }}>Broadcast request</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <Field label="Blood group" htmlFor="bb-group">
            <Select id="bb-group" value={rq.group} onChange={(e) => setRq({ ...rq, group: e.target.value })}>
              {groups.map((g) => <option key={g}>{g}</option>)}
            </Select>
          </Field>
          <Field label="Needed by" htmlFor="bb-when"><TextInput id="bb-when" value={rq.when} onChange={(e) => setRq({ ...rq, when: e.target.value })} placeholder="e.g. 4 Sep 2026" /></Field>
          <Field label="Hospital / location" htmlFor="bb-hosp"><TextInput id="bb-hosp" value={rq.hospital} onChange={(e) => setRq({ ...rq, hospital: e.target.value })} placeholder="Hospital name, area" /></Field>
          <Field label="Note for donors" htmlFor="bb-note"><Textarea id="bb-note" rows={3} value={rq.note} onChange={(e) => setRq({ ...rq, note: e.target.value })} placeholder="Patient condition, units needed, contact person…" /></Field>
        </div>
      </Modal>

      <div className="fixed bottom-4 right-4 z-40">
        <Btn variant="primary" icon={<Droplet size={15} aria-hidden />} onClick={() => { if (!signedIn) { navigate("/login"); return; } setRequestOpen(true); }}>Request blood</Btn>
      </div>
    </SiteShell>
  );
}

/* =================== CV BANK =================== */

export function CvBankScreen() {
  const { navigate, signedIn, toast, query, memberList, currentMember } = useApp();
  const deptFilter = query.dept ?? "";
  const q = (query.q ?? "").toLowerCase();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);

  /* CV bank + profile resume are linked: entries show whether the member shares a
   * profile-built resume; the bottom card builds one instead of uploading. */
  const memberHasResume = (id: string) => !!memberList.find((m) => m.id === id)?.resume?.enabled;

  const rows = cvBank.map((c) => ({ cv: c, member: memberById(c.memberId) })).filter((x) => x.member)
    .filter(({ member }) => !deptFilter || member!.dept === deptFilter)
    .filter(({ member, cv }) => !q || `${member!.name} ${member!.headline} ${member!.skills.join(" ")} ${cv.file}`.toLowerCase().includes(q));
  const requestMember = requestId ? memberById(requestId) : null;

  return (
    <SiteShell wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{cvBank.length}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">CVs on file</span></Card>
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{cvBank.filter((c) => memberById(c.memberId)?.openToWork).length}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Open to work</span></Card>
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{cvBank.reduce((s, c) => s + c.views, 0).toLocaleString()}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Recruiter views this year</span></Card>
      </div>

      <Card className="mt-5 !p-0" padding="0">
        {rows.map(({ cv, member }) => (
          <div key={cv.memberId} className="flex flex-wrap items-center gap-3 border-b p-3.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
            <span className="rounded-full" style={frameShadow(member!.highlight)}>
              <Avatar name={member!.name} hue={member!.hue} size={44} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => navigate(`/member/${member!.id}`)} className="t-anim text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{member!.name}</button>
                <Pill tone="muted">{member!.dept} · {member!.batch}</Pill>
                {member!.openToWork && <Pill tone="success" dot>Open to work</Pill>}
                {member!.willingToMentor && <Pill tone="accent">Mentor</Pill>}
                {memberHasResume(member!.id) && <Pill tone="accent">Profile resume</Pill>}
              </div>
              <p className="mt-0.5 truncate text-[12.5px] text-[var(--st-text-2)]">{member!.headline}</p>
              <p className="mt-1 flex flex-wrap gap-x-4 text-[11.5px] text-[var(--st-muted)]">
                <span className="font-mono-technical">{cv.file}</span>
                <span>Updated {cv.updated}</span>
                <span>{cv.views} recruiter views</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Btn variant="secondary" size="sm" icon={<FileText size={13} aria-hidden />} onClick={() => { if (!signedIn) { navigate("/login"); return; } setRequestId(member!.id); }}>Request CV</Btn>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="p-6"><EmptyState title="No CVs match" body="Adjust the department filter or clear the search." /></div>}
      </Card>

      {signedIn && (
        <Card className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{currentMember?.resume?.enabled ? "Your profile resume is shared here" : "Build your resume from your profile"}</p>
            <p className="mt-0.5 max-w-lg text-[12.5px] text-[var(--st-text-2)]">
              {currentMember?.resume?.enabled
                ? `Recruiters see the ${currentMember.resume.template} template — contact details stay masked until you approve a request.`
                : "No upload needed — your profile turns into a clean resume: pick a design, download it, and choose what the CV bank shares. A PDF upload still works if you prefer."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Btn variant="primary" size="sm" onClick={() => navigate("/me?tab=profile&view=resume")}>Build my resume</Btn>
            <Btn variant="secondary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setUploadOpen(true)}>Upload a PDF</Btn>
          </div>
        </Card>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload CV" description="PDF up to 5 MB. Contact details stay masked until you approve a request." size="sm"
        footer={<><Btn variant="quiet" onClick={() => setUploadOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setUploadOpen(false); toast("success", "CV uploaded (+20 pts)"); }}>Upload</Btn></>}>
        <div className="flex flex-col gap-3.5">
          <Field label="File" htmlFor="cv-file"><TextInput id="cv-file" defaultValue="sofia-jensen-cv-2026.pdf" /></Field>
          <Field label="Visible to" htmlFor="cv-vis" hint="Members requesting your CV see the file only after you approve.">
            <Select id="cv-vis" defaultValue="Members only"><option>Members only</option><option>Admins only</option><option>Public</option></Select>
          </Field>
        </div>
      </Modal>

      <Modal open={!!requestMember} onClose={() => setRequestId(null)} title="Request CV access" description="Your name and role go with the request — nothing is shared before approval." size="sm"
        footer={<><Btn variant="quiet" onClick={() => setRequestId(null)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => { setRequestId(null); toast("success", `Request sent to ${requestMember?.name.split(" ")[0]}`); }}>Send request</Btn></>}>
        {requestMember && (
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-3">
              <Avatar name={requestMember.name} hue={requestMember.hue} size={46} />
              <div><p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{requestMember.name}</p><p className="text-[12px] text-[var(--st-text-2)]">{requestMember.headline}</p></div>
            </div>
            <KeyValue columns={2} items={[
              { k: "CV file", v: cvBank.find((c) => c.memberId === requestMember.id)?.file ?? "—", mono: true },
              { k: "Updated", v: cvBank.find((c) => c.memberId === requestMember.id)?.updated ?? "—" },
            ]} />
            <Field label="Why you're reaching out" htmlFor="cv-note"><Textarea id="cv-note" rows={3} placeholder="Role, company, why this profile fits…" /></Field>
          </div>
        )}
      </Modal>
    </SiteShell>
  );
}

/* =================== MY ASSOCIATION LANDING =================== */
