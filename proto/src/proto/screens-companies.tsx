"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck, Banknote, BookOpen, Building2, Calendar, CheckCircle2, ChevronDown, ChevronRight, Globe, Landmark,
  Mail, MapPin, MessageSquare, Package, Phone, Plus, RefreshCw, Rocket, Search, Settings2, Share2, Star, SlidersHorizontal, Users, Briefcase, FileText, Video, ThumbsUp, PenSquare, Copy, Link2,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell, frameShadow } from "./site-shell";
import { openCreate } from "./create-flows";
import { MapPanel, type MapPinItem } from "./map";
import { JobRow } from "./screens-public";
import { AdSlot } from "./ads";
import {
  Avatar, Banner, Btn, Card, Checkbox, Crumbs, EmptyState, Field, KeyValue, Menu, MenuItem, Modal, PageHead, Pill, Rating, Select,
  SegTabs, StatusPill, Textarea, TextInput, cx, money, useClickAway,
} from "./ui";
import { companies, companyById, jobs, ledger, memberById } from "./data";
import type { Company, PageRoleLevel } from "./types";

/* =================== COMPANIES DIRECTORY =================== */

const KIND_BADGE: Record<string, { label: string; tone: "accent" | "success" | "muted" }> = {
  company: { label: "Company", tone: "accent" },
  business: { label: "Business", tone: "accent" },
  institute: { label: "Academic institute", tone: "success" },
  vendor: { label: "Transaction party", tone: "muted" },
  community: { label: "Community", tone: "success" },
  brand: { label: "Brand", tone: "accent" },
  "public-figure": { label: "Public figure", tone: "accent" },
};

const ROLE_META: Record<PageRoleLevel, { label: string; note: string }> = {
  admin: { label: "Admin", note: "Settings, roles, posts and promotions" },
  editor: { label: "Editor", note: "Posts, photos and events" },
  moderator: { label: "Moderator", note: "Messages and replies" },
  analyst: { label: "Analyst", note: "Insights and performance" },
  advertiser: { label: "Advertiser", note: "Promotions and ad budget" },
};

export function CompanyLogo({ name, hue, size = 48 }: { name: string; hue: number; size?: number }) {
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white"
      style={{ background: `hsl(${hue} 42% 44%)`, width: size, height: size, fontSize: size * 0.3 }}>
      {name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
    </span>
  );
}

export function CompaniesScreen() {
  const { navigate, memberList, companyList, jobList, toast, query } = useApp();
  const [view, setView] = useState<"grid" | "map" | "list">("map");
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState(query.q ?? query.category ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<string[]>([]);
  const [cityFilter, setCityFilter] = useState<string[]>([]);
  const [sizeFilter, setSizeFilter] = useState<string[]>([]);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [showcaseOnly, setShowcaseOnly] = useState(false);

  /* interaction contract: the filter popover closes on outside click + Escape */
  const filtersAway = useClickAway<HTMLDivElement>(() => setFiltersOpen(false), filtersOpen);
  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFiltersOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

  const allCities = useMemo(() => Array.from(new Set(companyList.map((c) => c.city))).sort(), [companyList]);
  const allSizes = useMemo(() => Array.from(new Set(companyList.map((c) => c.size).filter(Boolean))) as string[], [companyList]);

  const filtered = companyList.filter((c) => {
    if (kindFilter.length && !kindFilter.includes(KIND_BADGE[c.kind].label)) return false;
    if (cityFilter.length && !cityFilter.includes(c.city)) return false;
    if (sizeFilter.length && !sizeFilter.includes(c.size ?? "")) return false;
    if (verifiedOnly && c.status !== "verified") return false;
    if (showcaseOnly && !(c.products?.length)) return false;
    if (q.trim() && !`${c.name} ${c.categories.join(" ")} ${c.city} ${c.contactPerson} ${c.description} ${c.sector ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const activeFilterCount = kindFilter.length + cityFilter.length + sizeFilter.length + (verifiedOnly ? 1 : 0) + (showcaseOnly ? 1 : 0);

  const toggleIn = (list: string[], setList: (v: string[]) => void, v: string) =>
    setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const memberCountFor = (name: string) => memberList.filter((m) => m.company === name).length;
  const openJobsFor = (id: string) => jobList.filter((j) => j.companyId === id && j.status !== "closed").length;
  const pins: MapPinItem[] = filtered.map((c) => ({ id: c.id, x: c.map.x, y: c.map.y, lat: c.lat, lng: c.lng, label: c.name, sub: `${KIND_BADGE[c.kind].label} · ${c.city}`, hue: c.hue, kind: "company" as const }));

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-4">
        <PageHead
          title="Pages"
          description="Explore alumni-founded businesses, institutes, communities and public profiles. Every page has its own home for updates, people, jobs and showcases."
        />
        {/* stat band */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Businesses", value: companyList.filter((c) => c.kind === "company" || c.kind === "business").length },
            { label: "Institutes", value: companyList.filter((c) => c.kind === "institute").length },
            { label: "Vendors", value: companyList.filter((c) => c.kind === "vendor").length },
            { label: "Other pages", value: companyList.filter((c) => ["brand", "community", "public-figure"].includes(c.kind)).length },
            { label: "Open roles", value: jobList.filter((j) => j.status !== "closed").length },
          ].map((s) => (
            <Card key={s.label} padding="12px">
              <p className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{s.value}</p>
              <p className="text-[11.5px] font-semibold text-[var(--st-text-2)]">{s.label}</p>
            </Card>
          ))}
        </div>

        {/* entrepreneurship tools — alumni founders list & showcase here */}
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
              <Rocket size={18} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>For entrepreneurs</p>
              <p className="text-[12px] text-[var(--st-text-2)]">Alumni founders list their company, showcase products and keep their details fresh in one tap.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn variant="secondary" size="sm" icon={<Package size={13} aria-hidden />} onClick={() => { setShowcaseOnly(true); toast("info", "Showing founder-run companies with a product showcase"); }}>Browse showcases</Btn>
              <Btn variant="secondary" size="sm" icon={<RefreshCw size={13} aria-hidden />} onClick={() => toast("success", `${companyList.length} company-backed page records checked — details are fresh as of today`)}>Refresh page details</Btn>
              <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("page")}>Create a page</Btn>
            </div>
          </div>
        </Card>

        {/* search + view + compact filter popover */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages, sectors, cities…" aria-label="Search pages"
              className="h-9 w-full rounded-full border bg-[var(--st-surface)] pl-9 pr-3.5 text-[12.5px] outline-none" style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text)" }} />
          </div>
          <div ref={filtersAway} className="relative">
            <button type="button" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}
              className="t-anim flex h-9 items-center gap-2 rounded-full border px-3.5 text-[12.5px] font-semibold"
              style={{ borderColor: activeFilterCount ? "var(--st-accent)" : "var(--st-border-strong)", background: activeFilterCount ? "var(--st-accent-subtle)" : "var(--st-surface)", color: activeFilterCount ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
              <SlidersHorizontal size={13} aria-hidden /> Filters{activeFilterCount ? ` · ${activeFilterCount}` : ""} <ChevronDown size={11} aria-hidden className={filtersOpen ? "rotate-180" : ""} style={{ transition: "transform var(--st-duration)" }} />
            </button>
            {filtersOpen && (
              <div className="anim-pop absolute left-0 top-11 z-40 w-[290px] rounded-[var(--st-radius-card)] border p-3.5 shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
                <div className="flex items-center justify-between">
                  <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Refine</p>
                  {activeFilterCount > 0 && (
                    <button type="button" className="text-[11px] font-semibold text-[var(--st-accent-strong)] hover:underline" onClick={() => { setKindFilter([]); setCityFilter([]); setSizeFilter([]); setVerifiedOnly(false); setShowcaseOnly(false); }}>Reset all</button>
                  )}
                </div>
                {[
                  { label: "Type", values: Object.values(KIND_BADGE).map((k) => k.label), current: kindFilter, set: setKindFilter },
                  { label: "City", values: allCities, current: cityFilter, set: setCityFilter },
                  { label: "Size", values: allSizes, current: sizeFilter, set: setSizeFilter },
                ].map((group) => (
                  <div key={group.label} className="mt-2.5">
                    <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{group.label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {group.values.map((v) => {
                        const on = group.current.includes(v);
                        return (
                          <button key={v} type="button" onClick={() => toggleIn(group.current, group.set, v)}
                            className="t-anim rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                            style={{ borderColor: on ? "transparent" : "var(--st-border-strong)", background: on ? "var(--st-accent)" : "var(--st-surface-2)", color: on ? "#fff" : "var(--st-text-2)" }}>
                            {v}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className="mt-3 border-t pt-2.5" style={{ borderColor: "var(--st-border)" }}>
                  <Checkbox checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} label="Verified entities only" />
                  <div className="mt-1.5"><Checkbox checked={showcaseOnly} onChange={(e) => setShowcaseOnly(e.target.checked)} label="Founder-run (product showcase)" /></div>
                </div>
              </div>
            )}
          </div>
          <SegTabs ariaLabel="Pages view" tabs={[{ key: "map", label: "Map" }, { key: "grid", label: "Grid" }, { key: "list", label: "List" }]}
            value={view} onChange={(v) => setView(v)} />
          <p className="ml-auto text-[13px] text-[var(--st-text-2)]" role="status">
            <span className="font-semibold" style={{ color: "var(--st-text)" }}>{filtered.length}</span> of {companyList.length} entities
          </p>
          <Btn variant="primary" size="sm" className="shrink-0" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("page")}>Create page</Btn>
        </div>

        <AdSlot placement="directory" />

        {view === "map" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <MapPanel pins={pins} title="Page locations" defaultOpen height={460} selectedId={selected}
              onSelect={(id) => setSelected(id)} ariaLabel="Pages by city" />
            <Card className="flex max-h-[520px] flex-col overflow-y-auto">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Entities</p>
              <div className="mt-2 flex flex-col gap-1.5">
                {filtered.map((c) => (
                  <button key={c.id} type="button" onClick={() => { setSelected(c.id); navigate(`/pages/${c.id}`); }}
                    className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]"
                    style={selected === c.id ? { background: "var(--st-accent-subtle)" } : undefined}>
                    <CompanyLogo name={c.name} hue={c.hue} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{c.name}</span>
                      <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{KIND_BADGE[c.kind].label} · {c.city}</span>
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          </div>
        )}

        {view === "grid" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((c) => (
              <Card key={c.id} hoverable onClick={() => navigate(`/pages/${c.id}`)} className="group relative flex flex-col gap-3 overflow-hidden border-[var(--st-border)] shadow-[var(--st-shadow-sm)] transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[var(--st-shadow-md)]">
                <div aria-hidden className="-mx-4 -mt-4 h-2" style={{ background: `linear-gradient(90deg, hsl(${c.hue} 48% 42%), hsl(${(c.hue + 48) % 360} 54% 62%))` }} />
                <div className="flex items-start gap-3">
                  <CompanyLogo name={c.name} hue={c.hue} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[15px] font-bold" style={{ color: "var(--st-text)" }}>
                      {c.name}
                      {c.status === "verified" && <BadgeCheck size={15} aria-hidden style={{ color: "var(--st-accent)" }} />}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[12px] text-[var(--st-text-2)]"><MapPin size={11} aria-hidden /> {c.city}{c.size ? ` · ${c.size}` : ""}</p>
                    {c.rating != null && (
                      <span className="mt-1 flex items-center gap-1.5"><Rating value={c.rating} size={11} /><span className="text-[11.5px] text-[var(--st-text-2)]">{c.rating} · {c.reviewCount} reviews</span></span>
                    )}
                  </div>
                  <Pill tone={KIND_BADGE[c.kind].tone}>{KIND_BADGE[c.kind].label}</Pill>
                </div>
                <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--st-text-2)]">{c.description}</p>
                {c.perks && c.perks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.perks.slice(0, 3).map((p) => <Pill key={p} tone="muted">{p}</Pill>)}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {c.categories.map((cat) => <Pill key={cat} tone="accent">{cat}</Pill>)}
                </div>
                <div className="mt-auto flex items-center gap-4 border-t pt-3 text-[12px] text-[var(--st-text-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <span className="flex items-center gap-1"><Users size={12} aria-hidden /> {memberCountFor(c.name) || c.associatedMembers} alumni</span>
                  {openJobsFor(c.id) > 0 && <span className="flex items-center gap-1"><Briefcase size={12} aria-hidden /> {openJobsFor(c.id)} open roles</span>}
                  <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--st-accent-strong)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">Open page <ChevronRight size={14} aria-hidden /></span>
                </div>
              </Card>
            ))}
            {filtered.length === 0 && <div className="sm:col-span-2 lg:col-span-3"><EmptyState title="No entities match" body="Try clearing a filter or widening the search." action={<Btn variant="secondary" size="sm" onClick={() => { setQ(""); setKindFilter([]); setCityFilter([]); setSizeFilter([]); setVerifiedOnly(false); }}>Reset filters</Btn>} /></div>}
          </div>
        )}

        {view === "list" && (
          <Card className="!p-0" padding="0">
            {filtered.map((c) => (
              <button key={c.id} type="button" onClick={() => navigate(`/pages/${c.id}`)}
                className="t-anim flex w-full flex-wrap items-center gap-3 border-b p-3.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                <CompanyLogo name={c.name} hue={c.hue} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{c.name}</span>
                    <Pill tone={KIND_BADGE[c.kind].tone}>{KIND_BADGE[c.kind].label}</Pill>
                    {c.status === "pending" && <Pill tone="warning" dot>Unverified</Pill>}
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-[var(--st-text-2)]">{c.categories.join(" · ")} — {c.city}</span>
                </span>
                <span className="hidden items-center gap-1.5 text-[12px] text-[var(--st-text-2)] md:flex"><Users size={12} aria-hidden /> {memberCountFor(c.name) || c.associatedMembers}</span>
                <ChevronRight size={15} aria-hidden className="text-[var(--st-muted)]" />
              </button>
            ))}
            {filtered.length === 0 && <div className="p-6"><EmptyState title="No entities match" body="Try another category or kind filter." /></div>}
          </Card>
        )}

        <Banner tone="info" title="How entities link together">
          Pages reuse the company graph: member profiles, open jobs, products and ledger transactions stay connected to the same record. Brands, communities and public figures can use the social page features without breaking those links.
        </Banner>
      </div>
    </SiteShell>
  );
}

/* =================== COMPANY PROFILE (all linked objects) =================== */

export function CompanyProfileScreen({ id }: { id: string }) {
  const { navigate, memberList, toast, signedIn, openChatWith, startCall, companyList, jobList, currentMember, addCompanyProduct, syncCompany, awardPoints, courseList, persona, query, toggleCompanyFollow, addCompanyPagePost, toggleCompanyPostLike, actingPageId, setActingPage } = useApp();
  const company = companyList.find((c) => c.id === id) ?? companyById(id);
  type CompanyTab = "overview" | "activity" | "people" | "members" | "jobs" | "courses" | "showcase" | "reviews" | "transactions";
  const validTabs: CompanyTab[] = ["overview", "activity", "people", "members", "jobs", "courses", "showcase", "reviews", "transactions"];
  const tab: CompanyTab = validTabs.includes(query.tab as CompanyTab) ? query.tab as CompanyTab : "overview";
  const setTab = (next: CompanyTab) => navigate(`/companies/${id}?tab=${next}`);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [helpfulIds, setHelpfulIds] = useState<string[]>([]);
  /* entrepreneurship: product showcase additions + one-tap detail refresh */
  const [productOpen, setProductOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pTagline, setPTagline] = useState("");
  const [pPrice, setPPrice] = useState("");
  const [pStage, setPStage] = useState<"Idea" | "Beta" | "Live">("Idea");
  const [syncing, setSyncing] = useState(false);
  /* page-mode composer (founder posts as the page) */
  const [postBody, setPostBody] = useState("");
  const [postKind, setPostKind] = useState<"update" | "product" | "hiring" | "milestone">("update");
  const founder = company?.founderId ? memberList.find((m) => m.id === company.founderId) : undefined;

  if (!company) {
    return (
      <SiteShell>
        <EmptyState title="Page not found" body="This page doesn't exist or was removed." action={<Btn variant="primary" size="sm" onClick={() => navigate("/pages")}>Back to pages</Btn>} />
      </SiteShell>
    );
  }

  const linkedMembers = memberList.filter((m) => m.company === company.name);
  const contactMember = linkedMembers.find((m) => m.name === company.contactPerson);
  const openJobs = jobList.filter((j) => j.companyId === company.id);
  /* LinkedIn-page context: followers, my-page check */
  const meId = currentMember?.id;
  const followerCount = company.followers?.length ?? 0;
  const isFollowing = !!(meId && company.followers?.includes(meId));
  const pageRoles = company.roles ?? (company.founderId ? [{ memberId: company.founderId, role: "admin" as const, since: "Sep 2026", active: true }] : []);
  const myRole = pageRoles.find((r) => r.memberId === meId && r.active)?.role;
  const isMyPage = !!(meId && (company.founderId === meId || myRole));
  /* cross-link: courses taught by alumni at this company (data lives on /courses — this is only a link) */
  const companyCourses = courseList.filter((c) => {
    const instructor = memberList.find((m) => m.id === c.instructorId);
    return instructor?.company === company.name;
  });
  const txns = ledger.filter((l) => l.payee === company.name || l.paidTo === company.name);
  const batchSpread = memberList.reduce<Record<string, number>>((acc, m) => { acc[m.batch] = (acc[m.batch] ?? 0) + 1; return acc; }, {});
  /* owners + admins manage this page from HERE — no admin detour */
  const canManage = !!currentMember && (company.founderId === currentMember.id || contactMember?.id === currentMember.id || !!myRole || persona !== "visitor" && persona !== "member" && persona !== "hr");

  return (
    <SiteShell wide>
      <Crumbs items={[{ label: "Pages", to: "/pages" }, { label: company.name }]} />
      <div className="flex flex-col gap-5">
        <Card className="!p-0" padding="0">
          <div className="h-28" style={{ background: `linear-gradient(120deg, hsl(${company.hue} 40% 32%), var(--st-accent-strong))` }} />
          <div className="px-5 pb-5">
            <div className="-mt-9 flex flex-wrap items-end justify-between gap-3">
              <span className="rounded-[calc(var(--st-radius-ctl)+4px)] border-[3px]" style={{ borderColor: "var(--st-surface)", background: `hsl(${company.hue} 42% 44%)`, width: 76, height: 76, display: "grid", placeItems: "center" }}>
                <span className="text-[22px] font-bold text-white">{company.logo}</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {openJobs.filter((j) => j.status !== "closed").length > 0 && <Btn variant="primary" size="sm" icon={<Briefcase size={13} aria-hidden />} onClick={() => setTab("jobs")}>{openJobs.filter((j) => j.status !== "closed").length} open roles</Btn>}
                {/* LinkedIn-page parity: real follow state, message the page, founder switch */}
                {signedIn && (
                  <Btn variant={isFollowing ? "secondary" : "primary"} size="sm" icon={isFollowing ? <CheckCircle2 size={13} aria-hidden /> : <Users size={13} aria-hidden />} onClick={() => {
                    toggleCompanyFollow(company.id);
                    toast("success", isFollowing ? `Unfollowed ${company.name}` : `Following ${company.name} — page updates land in your feed`);
                  }}>
                    {isFollowing ? "Following" : `Follow · ${followerCount}`}
                  </Btn>
                )}
                {(contactMember || founder) && (
                  <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => openChatWith((founder ?? contactMember)!.id, { label: `Message to ${company.name} page`, to: `/pages/${company.id}` })}>
                    Message the page
                  </Btn>
                )}
                <Btn variant="secondary" size="sm" icon={<Share2 size={13} aria-hidden />} onClick={() => setShareOpen(true)}>Share</Btn>
                {isMyPage && (
                  <Btn variant={actingPageId === company.id ? "primary" : "secondary"} size="sm" icon={<Building2 size={13} aria-hidden />} onClick={() => {
                    if (actingPageId === company.id) { setActingPage(null); toast("info", "Back to your own profile context"); }
                    else { setActingPage(company.id); toast("success", `You're now acting as ${company.name} — posts publish as the page`); }
                  }}>
                    {actingPageId === company.id ? "Back to my profile" : "Switch to my page"}
                  </Btn>
                )}
                {canManage && <Btn variant="secondary" size="sm" icon={<Settings2 size={13} aria-hidden />} onClick={() => setSettingsOpen(true)}>Settings</Btn>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{company.name}</h1>
              {company.status === "verified" && <Pill tone="success" dot><BadgeCheck size={11} aria-hidden className="mr-0.5" /> Verified</Pill>}
              {company.status === "pending" && <Pill tone="warning" dot>Pending verification</Pill>}
              <Pill tone={KIND_BADGE[company.kind].tone}>{KIND_BADGE[company.kind].label}</Pill>
            </div>
            <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{company.tagline ?? company.description}</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1"><MapPin size={12} aria-hidden /> {company.address}, {company.city}</span>
              <span className="flex items-center gap-1"><Phone size={12} aria-hidden /> {company.phone}</span>
              <span className="flex items-center gap-1"><Mail size={12} aria-hidden /> {company.email}</span>
              <span className="flex items-center gap-1"><Globe size={12} aria-hidden /> {company.website.replace("https://", "")}</span>
            </div>
          </div>
        </Card>

        {/* zero-count tabs never render — a tab with nothing in it is noise */}
        <SegTabs ariaLabel="Page sections" tabs={[
          { key: "overview", label: "Overview" },
          ...((company.pagePosts?.length ?? 0) > 0 || canManage ? [{ key: "activity" as const, label: `Activity (${company.pagePosts?.length ?? 0})` }] : []),
          ...((pageRoles.length > 0 || canManage) ? [{ key: "people" as const, label: `People (${pageRoles.length})` }] : []),
          ...(linkedMembers.length > 0 ? [{ key: "members" as const, label: `Alumni (${linkedMembers.length})` }] : []),
          ...(openJobs.length > 0 ? [{ key: "jobs" as const, label: `Jobs (${openJobs.length})` }] : []),
          ...(companyCourses.length > 0 ? [{ key: "courses" as const, label: `Courses (${companyCourses.length})` }] : []),
          ...(company.products && company.products.length > 0 ? [{ key: "showcase" as const, label: `Showcase (${company.products.length})` }] : []),
          ...((company.kind === "company" || company.kind === "business" || company.reviews?.length) && (company.reviews?.length ?? 0) > 0 ? [{ key: "reviews" as const, label: `Reviews (${company.reviews!.length})` }] : []),
          ...(txns.length > 0 ? [{ key: "transactions" as const, label: `Ledger (${txns.length})` }] : []),
        ]} value={tab} onChange={setTab} />

        {tab === "activity" && (
          <div className="flex flex-col gap-4">
            {/* founder/admin composer — posts publish AS the page */}
            {canManage && (
              <Card>
                <div className="flex items-start gap-3">
                  <CompanyLogo name={company.name} hue={company.hue} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>
                      Post as {company.name}
                      {actingPageId === company.id && <Pill tone="accent" className="ml-2" dot>Page mode</Pill>}
                    </p>
                    <div className="mt-2">
                      <Textarea value={postBody} onChange={(e) => setPostBody(e.target.value)} placeholder="Share an update, a milestone or a hiring note with followers…" aria-label={`Post as ${company.name}`} />
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {(["update", "product", "hiring", "milestone"] as const).map((k) => (
                        <button key={k} type="button" onClick={() => setPostKind(k)}
                          className={cx("t-anim rounded-full border px-3 py-1 text-[11.5px] font-semibold capitalize")}
                          style={postKind === k
                            ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                            : { borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>
                          {k}
                        </button>
                      ))}
                      <Btn variant="primary" size="sm" className="ml-auto" disabled={postBody.trim().length < 8} onClick={() => {
                        addCompanyPagePost(company.id, postBody.trim(), postKind);
                        setPostBody("");
                      }}>Publish as page</Btn>
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {/* the page's activity feed */}
            {(company.pagePosts ?? []).map((p) => {
              const liked = !!meId && p.likes.includes(meId);
              return (
                <Card key={p.id}>
                  <div className="flex items-center gap-3">
                    <CompanyLogo name={company.name} hue={company.hue} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{company.name}</p>
                      <p className="text-[11.5px] text-[var(--st-muted)]">{p.date}</p>
                    </div>
                    <Pill tone={p.kind === "hiring" ? "success" : p.kind === "milestone" ? "accent" : "muted"}>{p.kind}</Pill>
                  </div>
                  <p className="mt-2.5 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{p.body}</p>
                  <div className="mt-3 flex items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
                    <Btn variant={liked ? "primary" : "secondary"} size="sm" icon={<ThumbsUp size={13} aria-hidden />} onClick={() => toggleCompanyPostLike(company.id, p.id)}>
                      {liked ? "Liked" : "Like"}{p.likes.length > 0 ? ` · ${p.likes.length}` : ""}
                    </Btn>
                    <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => openChatWith((founder ?? contactMember)?.id ?? "", { label: `About a post by ${company.name}`, to: `/pages/${company.id}?tab=activity` })}>
                      Reply
                    </Btn>
                    <Btn variant="secondary" size="sm" icon={<Share2 size={13} aria-hidden />} onClick={() => setShareOpen(true)}>Share</Btn>
                    <span className="ml-auto text-[11.5px] text-[var(--st-muted)]">{followerCount} followers see this</span>
                  </div>
                </Card>
              );
            })}
            {(company.pagePosts ?? []).length === 0 && (
              <EmptyState icon={<Building2 size={18} />} title="No page activity yet" body={canManage ? "Publish the first update — followers get it in their feed." : `Follow ${company.name} to see updates here.`}
                action={canManage ? <Btn variant="primary" size="sm" icon={<PenSquare size={13} aria-hidden />} onClick={() => setTab("activity")}>Write the first post</Btn> : undefined} />
            )}
          </div>
        )}

        {tab === "people" && (
          <Card>
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>People who manage this page</p>
                <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">Roles keep publishing, moderation, insights and promotion access explicit.</p>
              </div>
              {canManage && <Btn variant="secondary" size="sm" icon={<Settings2 size={13} aria-hidden />} onClick={() => setSettingsOpen(true)}>Manage roles</Btn>}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {pageRoles.map((role) => {
                const member = memberList.find((m) => m.id === role.memberId);
                return (
                  <button key={role.memberId} type="button" onClick={() => navigate(`/member/${role.memberId}`)}
                    className="t-anim flex min-w-0 items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]"
                    style={{ borderColor: "var(--st-border)" }}>
                    <Avatar name={member?.name ?? "Page manager"} hue={member?.hue ?? company.hue} size={42} src={member?.avatarUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{member?.name ?? "Page manager"}</span>
                      <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{ROLE_META[role.role].label} · {ROLE_META[role.role].note}</span>
                    </span>
                    <Pill tone={role.role === "admin" ? "accent" : role.role === "editor" ? "success" : "muted"}>{ROLE_META[role.role].label}</Pill>
                  </button>
                );
              })}
            </div>
            {pageRoles.length === 0 && <div className="mt-3"><EmptyState title="No page managers listed" body="An admin can add editors, moderators, analysts and advertisers from page settings." /></div>}
          </Card>
        )}

        {tab === "courses" && (
          <div className="flex flex-col gap-3">
            {companyCourses.map((c) => {
              const instructor = memberList.find((m) => m.id === c.instructorId);
              return (
                <Card key={c.id} hoverable onClick={() => navigate(`/courses/${c.id}`)} className="flex items-start gap-3">
                  <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${c.hue} 55% 40%)` }}>
                    <BookOpen size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-bold hover:underline" style={{ color: "var(--st-link)" }}>{c.title}</p>
                    <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{c.subtitle} · by {instructor?.name ?? "Alumni instructor"}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-[var(--st-muted)]">
                      <span>{c.level}</span><span>{Math.round(c.durationMinutes / 60)} h · {c.modules.length} modules</span>
                      <span>{c.enrolled.toLocaleString()} enrolled</span>
                      <span className="font-mono-technical">{c.price === 0 ? "Free" : `৳${c.price.toLocaleString()}`}</span>
                    </p>
                  </div>
                  <Btn variant="secondary" size="sm" className="shrink-0">View course</Btn>
                </Card>
              );
            })}
            {canManage && (
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Teach a course under {company.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">Alumni-taught courses listed on the company page — a natural showcase for your team's expertise.</p>
                </div>
                <Btn variant="primary" size="sm" icon={<BookOpen size={13} aria-hidden />} onClick={() => openCreate("course")}>Create a course</Btn>
              </Card>
            )}
          </div>
        )}

        {tab === "showcase" && (
          <div className="flex flex-col gap-4">
            {/* showcase header — product grid + one-tap refresh for founders */}
            <Card>
              <div className="flex flex-wrap items-center gap-3">
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Package size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Product showcase</p>
                  <p className="text-[12px] text-[var(--st-text-2)]">
                    {company.products?.length
                      ? `${company.products.length} products listed${founder ? ` · founded by ${founder.name}` : ""}`
                      : founder ? `No products yet — ${founder.name} can add the first` : "No products listed — founder-run alumni companies can showcase theirs"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn variant="secondary" size="sm" icon={<RefreshCw size={13} aria-hidden />} onClick={() => {
                    if (!signedIn) { navigate("/login"); return; }
                    setSyncing(true);
                    syncCompany(company.id);
                    setTimeout(() => { setSyncing(false); toast("success", `${company.name} details refreshed from the official registry`); }, 700);
                  }}>
                    {syncing ? "Refreshing…" : "Refresh details"}
                  </Btn>
                  <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => {
                    if (!signedIn) { navigate("/login"); return; }
                    setPName(""); setPTagline(""); setPPrice(""); setPStage("Idea"); setProductOpen(true);
                  }}>Add product</Btn>
                </div>
              </div>
              {company.apiSync && (
                <p className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-[var(--st-muted)]">
                  <RefreshCw size={11} aria-hidden /> {company.apiSync.source} · last sync {company.apiSync.lastSync}
                </p>
              )}
            </Card>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {(company.products ?? []).map((p) => (
                <Card key={p.id} className="flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${p.hue} 55% 42%)` }}>
                      <Package size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{p.name}</p>
                      <p className="mt-0.5 text-[12px] leading-snug text-[var(--st-text-2)]">{p.tagline}</p>
                    </div>
                    <Pill tone={p.stage === "Live" ? "success" : p.stage === "Beta" ? "warning" : "muted"}>{p.stage}</Pill>
                  </div>
                  <div className="mt-auto flex items-center justify-between border-t pt-3 text-[12.5px]" style={{ borderColor: "var(--st-border)" }}>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{p.price}</span>
                    <Btn variant="ghost-accent" size="sm" icon={<MessageSquare size={12} aria-hidden />} onClick={() => {
                      const target = founder ?? contactMember;
                      if (!target) { toast("info", "No contact to message yet — follow the company for updates"); return; }
                      openChatWith(target.id, { label: `About ${p.name} · ${company.name}`, to: `/pages/${company.id}` });
                    }}>Enquire</Btn>
                  </div>
                </Card>
              ))}
              {!(company.products ?? []).length && (
                <div className="sm:col-span-2 xl:col-span-3">
                  <EmptyState title="No products showcased yet" body="Founder-run alumni companies list their products here — with stage, pricing and an enquiry line to the founder."
                    action={signedIn ? <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setProductOpen(true)}>Add the first product</Btn> : undefined} />
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "overview" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex min-w-0 flex-col gap-5">
              <Card>
                <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">At a glance</p>
                <div className="mt-3">
                  <KeyValue columns={3} items={[
                    { k: "Sector", v: company.sector ?? company.categories[0] ?? "—" },
                    { k: "Size", v: company.size ?? "—" },
                    { k: "Founded", v: company.founded ? String(company.founded) : "—" },
                    { k: "City", v: company.city },
                    { k: "Followers", v: `${followerCount}` },
                    { k: "Open roles", v: `${openJobs.filter((j) => j.status !== "closed").length}` },
                  ]} />
                </div>
                {company.services && company.services.length > 0 && (
                  <div className="mt-3.5">
                    <p className="mb-1.5 text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Services</p>
                    <div className="flex flex-wrap gap-1.5">{company.services.map((s) => <Pill key={s} tone="accent">{s}</Pill>)}</div>
                  </div>
                )}
                {company.perks && company.perks.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Perks reported by alumni</p>
                    <div className="flex flex-wrap gap-1.5">{company.perks.map((p) => <Pill key={p} tone="muted">{p}</Pill>)}</div>
                  </div>
                )}
              </Card>

              <Card>
                <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Contact person</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <CompanyLogo name={company.contactPerson} hue={company.hue} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{company.contactPerson}</p>
                    <p className="text-[12.5px] text-[var(--st-text-2)]">{company.contactPosition} · {company.contactType}</p>
                  </div>
                  {contactMember && (
                    <div className="flex gap-2">
                      <Btn variant="ghost-accent" size="sm" onClick={() => navigate(`/member/${contactMember.id}`)}>View profile</Btn>
                      <Btn variant="secondary" size="sm" icon={<Phone size={13} aria-hidden />} onClick={() => startCall(contactMember.id, "voice")} aria-label={`Call ${contactMember.name}`} />
                      <Btn variant="secondary" size="sm" icon={<Video size={13} aria-hidden />} onClick={() => startCall(contactMember.id, "video")} aria-label={`Video call ${contactMember.name}`} />
                    </div>
                  )}
                </div>
              </Card>

              {openJobs.length > 0 && (
                <Card>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Hiring now</p>
                    <Btn variant="quiet" size="sm" onClick={() => setTab("jobs")}>See all</Btn>
                  </div>
                  <div className="mt-2">{openJobs.filter((j) => j.status !== "closed").slice(0, 2).map((j) => <JobRow key={j.id} jobId={j.id} />)}</div>
                </Card>
              )}

              {txns.length > 0 && (
                <Card>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Association dealings</p>
                    <Btn variant="quiet" size="sm" onClick={() => setTab("transactions")}>See ledger</Btn>
                  </div>
                  <KeyValue columns={2} items={[
                    { k: "Entries", v: `${txns.length}` },
                    { k: "Total value", v: money(txns.reduce((s, t) => s + t.amount, 0)) },
                  ]} />
                </Card>
              )}

              {company.kind === "institute" && (
                <Card>
                  <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">The institute in numbers</p>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[["Departments", "38"], ["Alumni", "12,840"], ["Chapters", "4"], ["Research centres", "22"]].map(([k, v]) => (
                      <div key={k} className="flex min-w-0 items-baseline justify-between gap-2 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                        <p className="min-w-0 truncate text-[11.5px] font-semibold text-[var(--st-text-2)]">{k}</p>
                        <p className="font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{v}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4">
                    <p className="text-[12px] font-semibold text-[var(--st-text-2)]">Registered members by batch</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {Object.entries(batchSpread).sort().slice(0, 10).map(([batch, count]) => (
                        <Pill key={batch} tone="muted">{batch} · {count}</Pill>
                      ))}
                    </div>
                  </div>
                </Card>
              )}
            </div>
            <aside className="flex flex-col gap-5">
              <MapPanel pins={[{ id: company.id, x: company.map.x, y: company.map.y, label: company.name, sub: company.city, hue: company.hue }]}
                title="Location" defaultOpen height={220} ariaLabel={`${company.name} location`} />
              <Card>
                <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Categories</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {company.categories.map((cat) => (
                    <button key={cat} type="button" onClick={() => navigate(`/pages?category=${encodeURIComponent(cat)}`)}>
                      <Pill tone="accent">{cat}</Pill>
                    </button>
                  ))}
                </div>
              </Card>
              <Card>
                <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Linked objects</p>
                <div className="mt-2.5 flex flex-col gap-2 text-[13px]">
                  <button type="button" onClick={() => setTab("members")} className="t-anim flex items-center gap-2.5 text-left hover:opacity-80">
                    <Users size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
                    <span className="flex-1 text-[var(--st-text-2)]">Alumni profiles</span>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-text)" }}>{linkedMembers.length}</span>
                  </button>
                  <button type="button" onClick={() => setTab("jobs")} className="t-anim flex items-center gap-2.5 text-left hover:opacity-80">
                    <Briefcase size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
                    <span className="flex-1 text-[var(--st-text-2)]">Job postings</span>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-text)" }}>{openJobs.length}</span>
                  </button>
                  <button type="button" onClick={() => setTab("transactions")} className="t-anim flex items-center gap-2.5 text-left hover:opacity-80">
                    <Banknote size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
                    <span className="flex-1 text-[var(--st-text-2)]">Ledger transactions</span>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-text)" }}>{txns.length}</span>
                  </button>
                </div>
              </Card>
            </aside>
          </div>
        )}

        {tab === "members" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {linkedMembers.map((m) => (
              <Card key={m.id} hoverable onClick={() => navigate(`/member/${m.id}`)} className="flex flex-col items-center text-center">
                <span className="rounded-full" style={frameShadow(m.highlight)}>
                  <Avatar name={m.name} hue={m.hue} size={60} />
                </span>
                <p className="mt-3 text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</p>
                <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{m.roleTitle}</p>
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  <Pill tone="muted">{m.dept} · {m.batch}</Pill>
                  {m.openToWork && <Pill tone="success" dot>Open to work</Pill>}
                </div>
              </Card>
            ))}
            {company.kind === "institute" && (
              <Card className="flex flex-col items-center justify-center text-center" hoverable onClick={() => navigate("/directory")}>
                <span aria-hidden className="grid h-14 w-14 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Plus size={22} />
                </span>
                <p className="mt-3 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>All 12,840 alumni</p>
                <p className="mt-1 text-[12px] text-[var(--st-text-2)]">Every member links back to the institute.</p>
              </Card>
            )}
            {linkedMembers.length === 0 && company.kind !== "institute" && (
              <div className="sm:col-span-2 lg:col-span-3"><EmptyState title="No alumni listed" body={`${company.name} has no members with this employer on their profile yet.`} /></div>
            )}
          </div>
        )}

        {tab === "jobs" && (
          <Card className="!p-0" padding="0">
            {openJobs.map((j) => <JobRow key={j.id} jobId={j.id} />)}
            {openJobs.length === 0 && <div className="p-6"><EmptyState title="No job postings" body={`${company.name} has no roles posted on the board right now.`} action={<Btn variant="secondary" size="sm" onClick={() => navigate("/jobs")}>Browse all jobs</Btn>} /></div>}
          </Card>
        )}

        {tab === "reviews" && (
          <div className="flex flex-col gap-4">
            <Card>
              <div className="flex flex-wrap items-center gap-4">
                <div className="text-center">
                  <p className="font-mono-technical text-[34px] font-bold leading-none" style={{ color: "var(--st-accent-strong)" }}>{company.rating?.toFixed(1) ?? "—"}</p>
                  <Rating value={company.rating ?? 0} size={12} />
                  <p className="mt-1 text-[11.5px] text-[var(--st-text-2)]">{company.reviewCount ?? 0} alumni reviews</p>
                </div>
                <div className="h-12 w-px" style={{ background: "var(--st-border)" }} />
                <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>
                  Reviews are written by verified alumni who work or worked here. They cover culture, growth and pay honesty — the same trust system as the member directory ratings.
                </div>
                <Btn variant="primary" size="sm" icon={<PenSquare size={13} aria-hidden />} onClick={() => (signedIn ? setReviewOpen(true) : navigate("/login"))}>Write a review</Btn>
              </div>
            </Card>
            {(company.reviews ?? []).map((r) => {
              const author = memberById(r.memberId);
              const helped = helpfulIds.includes(r.id);
              return (
                <Card key={r.id}>
                  <div className="flex items-start gap-3">
                    <Avatar name={author?.name ?? "Alumnus"} hue={author?.hue ?? 140} size={40} src={author?.avatarUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{author?.name ?? "Alumnus"}</p>
                        <Rating value={r.rating} size={11} />
                        <span className="text-[11.5px] text-[var(--st-muted)]">{r.date}</span>
                      </div>
                      <p className="mt-1.5 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{r.title}</p>
                      <p className="mt-1 text-[13px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{r.body}</p>
                      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-success)", background: "var(--st-success-subtle)" }}>
                          <p className="text-[10.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-success)" }}>Pros</p>
                          <p className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{r.pros}</p>
                        </div>
                        <div className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-warning)", background: "var(--st-warning-subtle)" }}>
                          <p className="text-[10.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-warning)" }}>Cons</p>
                          <p className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{r.cons}</p>
                        </div>
                      </div>
                      <button type="button" onClick={() => setHelpfulIds((ids) => helped ? ids.filter((i) => i !== r.id) : [...ids, r.id])}
                        className="t-anim mt-2.5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold"
                        style={{ borderColor: helped ? "var(--st-accent)" : "var(--st-border-strong)", color: helped ? "var(--st-accent-strong)" : "var(--st-text-2)", background: helped ? "var(--st-accent-subtle)" : undefined }}>
                        <ThumbsUp size={11} aria-hidden /> Helpful ({r.helpful + (helped ? 1 : 0)})
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}
            {(company.reviews ?? []).length === 0 && (
              <EmptyState icon={<Star size={18} aria-hidden />} title="No reviews yet" body="Be the first alum to review this employer — anonymous to recruiters, visible to members." action={<Btn variant="primary" size="sm" onClick={() => (signedIn ? setReviewOpen(true) : navigate("/login"))}>Write the first review</Btn>} />
            )}
          </div>
        )}

        {tab === "transactions" && (
          <Card className="!p-0" padding="0">
            {txns.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-3 border-b p-3.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Banknote size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{t.subject}</p>
                  <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{t.date} · {t.account} · {t.mode}</p>
                </div>
                <StatusPill status={t.status} />
                <span className="font-mono-technical text-[13px] font-bold" style={{ color: t.type === "Credit" ? "var(--st-accent-strong)" : "var(--st-text)" }}>
                  {t.type === "Debit" ? "−" : "+"}{money(t.amount)}
                </span>
              </div>
            ))}
            {txns.length === 0 && (
              <div className="p-6"><EmptyState title="No ledger entries" body={`${company.name} doesn't appear in the association ledger. Companies appear here once a proposal or payment references them.`}
                action={<Btn variant="secondary" size="sm" onClick={() => navigate("/governance")}>About the finance trail</Btn>} /></div>
            )}
          </Card>
        )}
      </div>

      {/* write review modal */}
      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title={`Review ${company.name}`} description="Visible to members — recruiters never see who wrote what." size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setReviewOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!reviewTitle.trim() || !reviewBody.trim()} onClick={() => {
            setReviewOpen(false);
            toast("success", `Review published — thanks for helping ${company.name}'s next hire (+5 points)`);
            setReviewTitle("");
            setReviewBody("");
          }}>Publish review</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <Field label="Overall rating" required>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <button key={s} type="button" onClick={() => setReviewRating(s)} aria-label={`${s} star${s > 1 ? "s" : ""}`}>
                  <Star size={22} aria-hidden style={{ color: s <= reviewRating ? "var(--st-warning)" : "var(--st-border-strong)" }} className={s <= reviewRating ? "fill-current" : ""} />
                </button>
              ))}
              <span className="ml-1 text-[12.5px] font-bold" style={{ color: "var(--st-text-2)" }}>{reviewRating}/5</span>
            </div>
          </Field>
          <Field label="Headline" required htmlFor="rv-title">
            <TextInput id="rv-title" value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} placeholder="Sum up the culture in one line" />
          </Field>
          <Field label="Your experience" required htmlFor="rv-body">
            <Textarea id="rv-body" value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} rows={4} placeholder="What should an alum know before applying here?" />
          </Field>
        </div>
      </Modal>

      {/* add product modal (founder showcase) */}
      <Modal open={productOpen} onClose={() => setProductOpen(false)} title="Add a product" description={`Showcase on ${company.name} — visible to every alumnus.`} size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setProductOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!pName.trim() || !pTagline.trim() || !pPrice.trim()} onClick={() => {
            addCompanyProduct(company.id, {
              name: pName.trim(),
              tagline: pTagline.trim(),
              price: pPrice.trim(),
              stage: pStage,
              hue: 185 + Math.floor(Math.random() * 130),
            });
            setProductOpen(false);
            toast("success", `${pName.trim()} added to the showcase — enquiries go to your chat`);
            if (signedIn) awardPoints("company.showcase", 15, "showcasing a product");
          }}>Add to showcase</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <Field label="Product name" required htmlFor="pr-name">
            <TextInput id="pr-name" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. Rooftop Solar Kit 3kW" />
          </Field>
          <Field label="One-line pitch" required htmlFor="pr-tag">
            <TextInput id="pr-tag" value={pTagline} onChange={(e) => setPTagline(e.target.value)} placeholder="What it is and why alumni care" />
          </Field>
          <Field label="Price" required htmlFor="pr-price">
            <TextInput id="pr-price" value={pPrice} onChange={(e) => setPPrice(e.target.value)} placeholder="e.g. BDT 185,000 or On quote" />
          </Field>
          <Field label="Stage">
            <Select value={pStage} onChange={(e) => setPStage(e.target.value as "Idea" | "Beta" | "Live")}>
              <option value="Idea">Idea — building it</option>
              <option value="Beta">Beta — early users</option>
              <option value="Live">Live — shipping today</option>
            </Select>
          </Field>
          <p className="text-[11.5px] leading-relaxed text-[var(--st-muted)]">
            Products link to your founder profile and feed the "Founder-run" filter on the companies page. A one-tap refresh keeps your public details current.
          </p>
        </div>
      </Modal>

      <PageSettingsModal key={`settings-${company.id}-${settingsOpen}`} open={settingsOpen} onClose={() => setSettingsOpen(false)} page={company} />
      <SharePageModal key={`share-${company.id}-${shareOpen}`} open={shareOpen} onClose={() => setShareOpen(false)} page={company} />
    </SiteShell>
  );
}

function PageSettingsModal({ open, onClose, page }: { open: boolean; onClose: () => void; page: Company }) {
  const { patchCompany, addCompanyPageRole, patchCompanyPageRole, removeCompanyPageRole, memberList, currentMember, toast, navigate } = useApp();
  const [tab, setTab] = useState<"general" | "contact" | "roles">("general");
  const [name, setName] = useState(page.name);
  const [tagline, setTagline] = useState(page.tagline ?? "");
  const [description, setDescription] = useState(page.description);
  const [address, setAddress] = useState(page.address);
  const [phone, setPhone] = useState(page.phone);
  const [email, setEmail] = useState(page.email);
  const [website, setWebsite] = useState(page.website);
  const [addMemberId, setAddMemberId] = useState("");

  const roles = page.roles ?? (page.founderId ? [{ memberId: page.founderId, role: "admin" as const, since: "Sep 2026", active: true }] : []);
  const myRole = roles.find((r) => r.memberId === currentMember?.id && r.active)?.role;
  const isAdmin = myRole === "admin" || page.founderId === currentMember?.id;
  const candidates = memberList.filter((m) => !roles.some((r) => r.memberId === m.id));

  return (
    <Modal open={open} onClose={onClose} title={`${page.name} settings`} description="Update the public page and control who can act on its behalf." size="lg"
      footer={<>
        <Btn variant="quiet" onClick={onClose}>Close</Btn>
        <Btn variant="primary" disabled={tab === "roles"} onClick={() => {
          patchCompany(page.id, tab === "general"
            ? { name: name.trim() || page.name, tagline: tagline.trim(), description: description.trim() || page.description }
            : { address: address.trim(), phone: phone.trim(), email: email.trim(), website: website.trim() });
          toast("success", "Page settings saved");
          onClose();
        }}>Save changes</Btn>
      </>}>
      <div className="flex flex-col gap-4">
        <SegTabs ariaLabel="Page settings sections" tabs={[
          { key: "general", label: "General" },
          { key: "contact", label: "Contact" },
          { key: "roles", label: `Roles (${roles.length})` },
        ]} value={tab} onChange={setTab} />

        {tab === "general" && (
          <div className="flex flex-col gap-3.5">
            <Field label="Page name" required htmlFor="pg-name"><TextInput id="pg-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Tagline" htmlFor="pg-tag" hint="One line under the page name"><TextInput id="pg-tag" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="What this page is, in one line" /></Field>
            <Field label="Description" htmlFor="pg-description"><Textarea id="pg-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} /></Field>
          </div>
        )}

        {tab === "contact" && (
          <div className="flex flex-col gap-3.5">
            <Field label="Address" htmlFor="pg-address"><TextInput id="pg-address" value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Phone" htmlFor="pg-phone"><TextInput id="pg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
              <Field label="Email" htmlFor="pg-email"><TextInput id="pg-email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            </div>
            <Field label="Website" htmlFor="pg-website"><TextInput id="pg-website" value={website} onChange={(e) => setWebsite(e.target.value)} /></Field>
          </div>
        )}

        {tab === "roles" && (
          <div className="flex flex-col gap-3">
            <p className="text-[12.5px] text-[var(--st-text-2)]">Admins manage the page and roles. Editors publish, moderators handle replies, analysts view insights, and advertisers run promotions.</p>
            {roles.map((role) => {
              const member = memberList.find((m) => m.id === role.memberId);
              return (
                <div key={role.memberId} className="flex min-w-0 flex-wrap items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                  <button type="button" onClick={() => navigate(`/member/${role.memberId}`)} aria-label={`Open ${member?.name ?? "member"} profile`}>
                    <Avatar name={member?.name ?? "Member"} hue={member?.hue ?? page.hue} size={36} src={member?.avatarUrl} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{member?.name ?? "Member"}</p>
                    <p className="truncate text-[11px] text-[var(--st-text-2)]">{ROLE_META[role.role].note}</p>
                  </div>
                  <Menu trigger={<button type="button" disabled={!isAdmin} className="t-anim flex h-9 items-center gap-1 rounded-full border px-3 text-[11.5px] font-bold disabled:opacity-50" style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>{ROLE_META[role.role].label}<ChevronDown size={11} aria-hidden /></button>}>
                    {(close) => <>
                      {(Object.keys(ROLE_META) as PageRoleLevel[]).map((level) => <MenuItem key={level} icon={level === role.role ? <CheckCircle2 size={14} /> : <span className="w-[14px]" aria-hidden />} onClick={() => { patchCompanyPageRole(page.id, role.memberId, level); toast("success", `${member?.name ?? "Member"} is now ${ROLE_META[level].label}`); close(); }}>{ROLE_META[level].label}</MenuItem>)}
                      {roles.length > 1 && <MenuItem danger onClick={() => { removeCompanyPageRole(page.id, role.memberId); toast("info", `${member?.name ?? "Member"} removed from page roles`); close(); }}>Remove role</MenuItem>}
                    </>}
                  </Menu>
                </div>
              );
            })}
            {isAdmin && candidates.length > 0 && (
              <div className="flex flex-wrap items-end gap-2 rounded-[var(--st-radius-ctl)] border border-dashed p-2.5" style={{ borderColor: "var(--st-border-strong)" }}>
                <Field label="Add a person" htmlFor="pg-add-person" className="min-w-0 flex-1">
                  <Select id="pg-add-person" value={addMemberId} onChange={(e) => setAddMemberId(e.target.value)}>
                    <option value="">Pick a member…</option>
                    {candidates.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.dept} '{member.batch.slice(2)}</option>)}
                  </Select>
                </Field>
                <Btn variant="secondary" size="sm" disabled={!addMemberId} onClick={() => {
                  addCompanyPageRole(page.id, addMemberId, "editor");
                  toast("success", `${memberList.find((m) => m.id === addMemberId)?.name} added as Editor`);
                  setAddMemberId("");
                }}>Add as editor</Btn>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function SharePageModal({ open, onClose, page }: { open: boolean; onClose: () => void; page: Company }) {
  const { toast, memberList, openChatWith, signedIn, navigate } = useApp();
  const [mode, setMode] = useState<"message" | "link">("message");
  const [memberId, setMemberId] = useState("");
  const link = `https://ruaa.example/#/pages/${page.id}`;

  const copyLink = () => {
    navigator.clipboard?.writeText(link).then(
      () => toast("success", "Page link copied"),
      () => toast("info", "Copy the page link from the field"),
    );
  };

  return (
    <Modal open={open} onClose={onClose} title={`Share ${page.name}`} description="Send the page to a member or copy its public link." size="sm" footer={<Btn variant="quiet" onClick={onClose}>Close</Btn>}>
      <div className="flex flex-col gap-3.5">
        <SegTabs ariaLabel="Share page options" tabs={[{ key: "message", label: "Message" }, { key: "link", label: "Copy link" }]} value={mode} onChange={setMode} />
        <div className="flex min-w-0 items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
          <CompanyLogo name={page.name} hue={page.hue} size={38} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{page.name}</p>
            <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{KIND_BADGE[page.kind].label} · {page.city} · {page.followers?.length ?? 0} followers</p>
          </div>
        </div>
        {mode === "message" && (
          <div className="flex flex-col gap-2.5">
            <Select value={memberId} onChange={(e) => setMemberId(e.target.value)} aria-label="Pick a member to share with">
              <option value="">Pick a member…</option>
              {memberList.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.company}</option>)}
            </Select>
            <Btn variant="primary" block disabled={!memberId} onClick={() => {
              if (!signedIn) { onClose(); navigate("/login"); return; }
              openChatWith(memberId, { label: `Shared page · ${page.name}`, to: `/pages/${page.id}` });
              toast("success", `Page sent to ${memberList.find((member) => member.id === memberId)?.name}`);
              onClose();
            }}>Send in message</Btn>
          </div>
        )}
        {mode === "link" && (
          <div className="flex flex-col gap-2.5">
            <div className="flex min-w-0 items-center gap-2 rounded-[var(--st-radius-ctl)] border px-3 py-2 text-[12px]" style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
              <Link2 size={13} aria-hidden className="shrink-0" /><span className="truncate">{link}</span>
            </div>
            <Btn variant="primary" block icon={<Copy size={13} aria-hidden />} onClick={copyLink}>Copy page link</Btn>
          </div>
        )}
      </div>
    </Modal>
  );
}
