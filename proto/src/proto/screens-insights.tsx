"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpDown, BadgeCheck, Info, MapPin, Users } from "lucide-react";
import { useApp } from "./store";
import { Btn, Pill, SectionHead, cx, money } from "./ui";
import { PublicChrome } from "./screens-website";
import {
  ChartBars, ChartDonut, ChartFrame, ChartLine, DataToolbar, GlobeMapToggle, GlobeOrMap, Sparkline,
  NetworkGraph3D, exportCsv, type GlobeArc, type GlobePin, type GraphLink, type GraphNode,
} from "./visuals";
import { SchematicMap } from "./map";
import {
  batchDistribution, causeFundingSeries, chapterStats, cityCoverage, engagementWeekly, eventAttendanceSeries,
  geoCities, memberGrowth, planDistribution,
} from "./data";

/* =================== /www/insights — public data & insights =================== */

type SortKey = "members" | "growth" | "events" | "volunteers" | "fund";

export function WebsiteInsights() {
  const { navigate, signedIn, memberList, connectionList, toast } = useApp();
  const [geoView, setGeoView] = useState<"globe" | "map">("globe");
  const [selCity, setSelCity] = useState<string | null>(null);
  const [chapterView, setChapterView] = useState<"chart" | "table">("chart");
  const [sortKey, setSortKey] = useState<SortKey>("members");
  const [asc, setAsc] = useState(false);

  /* ---- globe pins + arcs ---- */
  const globePins: GlobePin[] = useMemo(() => geoCities.map((c) => ({
    id: c.id, label: `${c.city} · ${c.members.toLocaleString()} members`, lat: c.lat, lng: c.lng,
    sub: c.chapter ? "Chapter hub" : "Member cluster",
  })), []);
  const globeArcs: GlobeArc[] = useMemo(() => geoCities.filter((c) => c.chapter && c.id !== "g-dhaka").map((c) => ({ from: "g-dhaka", to: c.id })), []);
  const mapPins = useMemo(() => geoCities.map((c) => ({
    id: c.id, label: c.city, sub: `${c.members.toLocaleString()} members${c.chapter ? " · chapter" : ""}`,
    x: ((c.lng + 180) / 360) * 100, y: ((90 - c.lat) / 180) * 100, hue: c.chapter ? 172 : 200,
  })), []);

  /* ---- 3D network graph ---- */
  const graphNodes: GraphNode[] = useMemo(() => {
    const degree = new Map<string, number>();
    connectionList.forEach((c) => {
      degree.set(c.aId, (degree.get(c.aId) ?? 0) + 1);
      degree.set(c.bId, (degree.get(c.bId) ?? 0) + 1);
    });
    return memberList.map((m) => ({
      id: m.id, label: m.name, sub: m.headline?.slice(0, 46), hue: m.hue,
      degree: degree.get(m.id) ?? 0,
    }));
  }, [memberList, connectionList]);
  const graphLinks: GraphLink[] = useMemo(() => connectionList.map((c) => ({ source: c.aId, target: c.bId })), [connectionList]);

  /* ---- chapters table ---- */
  const sortedChapters = useMemo(() => {
    const rows = [...chapterStats];
    rows.sort((a, b) => {
      const av = a[sortKey] as number; const bv = b[sortKey] as number;
      return asc ? av - bv : bv - av;
    });
    return rows;
  }, [sortKey, asc]);
  const sortBy = (k: SortKey) => {
    if (k === sortKey) setAsc((a) => !a);
    else { setSortKey(k); setAsc(false); }
  };

  const kpis = [
    { label: "Registered alumni", value: "12,840", delta: 6.8, deltaLabel: "12m", data: memberGrowth.slice(-6), valueKey: "members" as const },
    { label: "Weekly activity", value: "316", delta: 18.4, deltaLabel: "4w", data: engagementWeekly.slice(-6), valueKey: "posts" as const },
    { label: "Active chapters", value: "6", delta: 20, data: chapterStats.map((c, i) => ({ v: i + 1 })), valueKey: "v" as const },
    { label: "Causes funded (2026)", value: money(258400), delta: 31.2, deltaLabel: "8m", data: causeFundingSeries, valueKey: "raised" as const },
  ];

  return (
    <PublicChrome wide>
      <SectionHead
        title="Data & insights"
        hint="The network, in numbers — growth, engagement, geography and funding. Aggregated, member privacy preserved."
        action={
          <span className="flex items-center gap-2">
            <Pill tone="success" dot>Updated weekly</Pill>
            <Btn variant="secondary" size="sm" onClick={() => exportCsv("ruaa-insights-snapshot.csv", [
              { metric: "Registered alumni", value: 12840 }, { metric: "Weekly activity", value: 316 },
              { metric: "Active chapters", value: 6 }, { metric: "Causes funded 2026 (USD)", value: 258400 },
            ])}>Download snapshot</Btn>
          </span>
        }
      />

      {/* ---------- KPI band with sparklines ---------- */}
      <section className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Key indicators">
        {kpis.map((k) => (
          <MiniTrendPublic key={k.label} {...k} />
        ))}
      </section>

      {/* ---------- geography: 3D globe / map ---------- */}
      <section className="mt-6" aria-label="Geography">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <SectionHead title="Where the network lives" hint="Every pin is a chapter hub or member cluster — click to inspect, drag to spin the globe." />
          <GlobeMapToggle value={geoView} onChange={setGeoView} />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="overflow-hidden rounded-[var(--st-radius-card)] border" style={{ borderColor: "var(--st-border)" }}>
            {geoView === "globe" ? (
              <GlobeOrMap pins={globePins} arcs={globeArcs} height={360} mapPins={mapPins}
                selectedId={selCity} onSelect={setSelCity} ariaLabel="3D globe of the RUAA network" />
            ) : (
              <SchematicMap pins={mapPins} height={360} selectedId={selCity} onSelect={setSelCity} ariaLabel="Schematic map of the RUAA network" />
            )}
          </div>
          <div className="flex flex-col gap-2">
            {(selCity ? geoCities.filter((c) => c.id === selCity) : geoCities).slice(0, selCity ? 1 : 6).map((c) => (
              <button key={c.id} type="button" onClick={() => setSelCity(selCity === c.id ? null : c.id)}
                className={cx("t-anim flex items-center gap-3 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3 text-left hover:bg-[var(--st-surface-2)]")}
                style={{ borderColor: selCity === c.id ? "var(--st-accent)" : "var(--st-border)" }}>
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]"
                  style={{ background: c.chapter ? "var(--st-accent-subtle)" : "var(--st-surface-2)", color: c.chapter ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
                  <MapPin size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{c.city}</span>
                    {c.chapter && <BadgeCheck size={13} aria-hidden style={{ color: "var(--st-accent)" }} />}
                  </span>
                  <span className="block text-[11.5px] text-[var(--st-text-2)]">{c.members.toLocaleString()} members · {c.country}</span>
                </span>
                {selCity === c.id && <Pill tone="accent">Selected</Pill>}
              </button>
            ))}
            {selCity && (
              <Btn variant="ghost-accent" size="sm" className="self-start" onClick={() => setSelCity(null)}>Show all cities</Btn>
            )}
            {!selCity && (
              <p className="px-1 text-[11.5px] leading-relaxed text-[var(--st-muted)]">
                64 districts total · 10 clusters shown. City-level details are public; individual addresses stay private.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ---------- growth + engagement ---------- */}
      <section className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Growth and engagement">
        <ChartFrame title="Membership growth" sub="Alumni and supported students, 1996–2026" action={<Pill tone="accent">+6.8% 12m</Pill>}>
          <ChartLine data={memberGrowth} xKey="year" series={[{ key: "members", label: "Alumni" }, { key: "students", label: "Students", tone: "success" }]} area xTick={1} height={200} />
        </ChartFrame>
        <ChartFrame title="Engagement pulse" sub="Weekly posts, connections and reactions — last 12 weeks" action={<Pill tone="success">Trending up</Pill>}>
          <ChartLine data={engagementWeekly} xKey="week" series={[{ key: "posts", label: "Posts" }, { key: "connections", label: "Connections", tone: "success" }, { key: "reactions", label: "Reactions", tone: "warning" }]} height={200} />
        </ChartFrame>
      </section>

      {/* ---------- 3D network graph ---------- */}
      <section className="mt-6" aria-label="Network structure">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <SectionHead title="The network, connected" hint="A live 3-D view of connections between members — node size shows how connected someone is." />
          <Btn variant="ghost-accent" size="sm" onClick={() => navigate(signedIn ? "/directory" : "/www/directory")}>{signedIn ? "Open my network" : "Browse the directory"}</Btn>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <NetworkGraph3D nodes={graphNodes} links={graphLinks} height={340} ariaLabel="3D connection graph of the RUAA demo community" />
          <div className="flex flex-col gap-2">
            <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3.5" style={{ borderColor: "var(--st-border)" }}>
              <p className="flex items-center gap-1.5 text-[13px] font-bold" style={{ color: "var(--st-text)" }}><Users size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> Demo sample — the real graph is bigger</p>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">
                This visualisation runs on the seed community of {memberList.length} members and {connectionList.length} connections. In production it renders your
                first-degree network — the people you actually know — with privacy-preserving counts beyond that circle.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex min-w-0 items-baseline gap-2 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-accent-strong)" }}>1.9</p>
                <p className="min-w-0 flex-1 text-[11px] leading-tight text-[var(--st-muted)]">avg connections per new member</p>
              </div>
              <div className="flex min-w-0 items-baseline gap-2 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-accent-strong)" }}>62%</p>
                <p className="min-w-0 flex-1 text-[11px] leading-tight text-[var(--st-muted)]">reach 2+ connections in month 1</p>
              </div>
            </div>
            <div className="rounded-[var(--st-radius-card)] border p-3" style={{ borderColor: "var(--st-border)", background: "var(--st-accent-subtle)" }}>
              <p className="text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>Tip: drag to rotate the graph</p>
              <p className="mt-0.5 text-[11.5px] text-[var(--st-text-2)]">Hover a node to see who it is and what they do.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- community composition ---------- */}
      <section className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Composition">
        <ChartFrame title="By batch" sub="Members and active volunteers" action={<Pill tone="muted">6 cohorts</Pill>}>
          <ChartBars data={batchDistribution} xKey="batch" series={[{ key: "members", label: "Members" }, { key: "volunteers", label: "Volunteers", tone: "success" }]} layout="horizontal" height={190} />
        </ChartFrame>
        <ChartFrame title="By membership plan" sub="Share of 12,840 members" action={<Pill tone="muted">4 plans</Pill>}>
          <ChartDonut data={planDistribution} nameKey="plan" valueKey="members" centerValue="12,840" centerLabel="members" height={180} />
        </ChartFrame>
        <ChartFrame title="Top cities" sub="Where members live today" action={<Pill tone="muted">10 clusters</Pill>}>
          <ChartBars data={cityCoverage.slice(0, 6)} xKey="city" series={[{ key: "members", label: "Members" }]} layout="horizontal" height={190} />
        </ChartFrame>
      </section>

      {/* ---------- chapters: chart or table + CSV ---------- */}
      <section className="mt-6" aria-label="Chapter performance">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <SectionHead title="Chapter performance" hint="Growth, events, volunteers and local funds — the six active chapters." />
          <DataToolbar
            view={chapterView} onView={setChapterView}
            onExport={() => {
              exportCsv("ruaa-chapters.csv", sortedChapters.map((c) => ({ chapter: c.chapter, members: c.members, growth_pct: c.growth, events: c.events, volunteers: c.volunteers, fund_usd: c.fund })));
              toast("success", "Chapter data exported as CSV");
            }}
            chartLabel="Chart view" tableLabel="Table view"
          />
        </div>
        <div className="mt-3">
          {chapterView === "chart" ? (
            <ChartFrame title="Members by chapter" sub="Volunteers shown alongside · toggle to a sortable table above" minHeight={220}>
              <ChartBars data={sortedChapters} xKey="chapter" series={[{ key: "members", label: "Members" }, { key: "volunteers", label: "Volunteers", tone: "success" }]} layout="horizontal" height={210} />
            </ChartFrame>
          ) : (
            <div className="overflow-x-auto rounded-[var(--st-radius-card)] border bg-[var(--st-surface)]" style={{ borderColor: "var(--st-border)" }}>
              <table className="w-full min-w-[640px] text-left text-[12.5px]">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                    {([["Chapter", null], ["Members", "members"], ["Growth %", "growth"], ["Events (12m)", "events"], ["Volunteers", "volunteers"], ["Local fund", "fund"]] as const).map(([label, key]) => (
                      <th key={label} className={cx("px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]", key && "cursor-pointer select-none hover:text-[var(--st-text-2)]")} {...(key ? { onClick: () => sortBy(key as SortKey) } : {})}>
                        <span className="flex items-center gap-1">{label}{key && <ArrowUpDown size={11} aria-hidden />}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedChapters.map((c) => (
                    <tr key={String(c.chapter)} className="border-b last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                      <td className="px-3.5 py-2.5 font-semibold" style={{ color: "var(--st-text)" }}>{String(c.chapter)}</td>
                      <td className="px-3.5 py-2.5 font-mono-technical">{String(c.members).toLocaleString?.() ?? c.members}</td>
                      <td className="px-3.5 py-2.5">
                        <span className="rounded-full px-1.5 py-0.5 font-mono-technical text-[11px] font-bold"
                          style={{ background: "var(--st-success-subtle)", color: "var(--st-success)" }}>+{String(c.growth)}%</span>
                      </td>
                      <td className="px-3.5 py-2.5">{String(c.events)}</td>
                      <td className="px-3.5 py-2.5">{String(c.volunteers)}</td>
                      <td className="px-3.5 py-2.5 font-mono-technical">{money(Number(c.fund))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* ---------- funding + attendance ---------- */}
      <section className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Funding and attendance">
        <ChartFrame title="Fundraising momentum" sub="Monthly contributions to causes — 2026" action={<Pill tone="accent">+31% 8m</Pill>}>
          <ChartLine data={causeFundingSeries} xKey="month" series={[{ key: "raised", label: "Raised (USD)" }]} area height={200} />
        </ChartFrame>
        <ChartFrame title="Event turnout" sub="RSVP vs attended — last six events" action={<Pill tone="muted">86% show-rate</Pill>}>
          <ChartBars data={eventAttendanceSeries} xKey="event" series={[{ key: "rsvp", label: "RSVP" }, { key: "attended", label: "Attended", tone: "success" }]} height={200} />
        </ChartFrame>
      </section>

      {/* ---------- methodology ---------- */}
      <section className="mt-6 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }} aria-label="Methodology">
        <p className="flex items-center gap-1.5 text-[13px] font-bold" style={{ color: "var(--st-text)" }}>
          <Info size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> How this data is produced
        </p>
        <div className="mt-2 grid gap-3 text-[12px] leading-relaxed text-[var(--st-text-2)] sm:grid-cols-3">
          <p><strong className="font-semibold">Aggregation.</strong> Counts update weekly from the member database. Individual rows are never published — only chapter, batch and city roll-ups.</p>
          <p><strong className="font-semibold">Privacy.</strong> Geography is resolved to city level at most. The 3-D network graph shows structure, not contact details; the public build renders a demo sample.</p>
          <p><strong className="font-semibold">Export.</strong> Every chart carries its data — use the CSV buttons for spreadsheets. Numbered figures cite the audited yearbook (September reset).</p>
        </div>
      </section>
    </PublicChrome>
  );
}

/* small helper — MiniTrend lives in visuals but with prototype-styled wrapper */
function MiniTrendPublic({ label, value, delta, deltaLabel, data, valueKey }: {
  label: string; value: string; delta?: number; deltaLabel?: string;
  data: Array<Record<string, string | number>>; valueKey: string;
}) {
  const up = (delta ?? 0) >= 0;
  return (
    <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 text-[11.5px] font-semibold leading-snug text-[var(--st-text-2)]">{label}</p>
        {delta !== undefined && (
          <span className="shrink-0 rounded-full px-1.5 py-0.5 font-mono-technical text-[10.5px] font-bold"
            style={{ background: up ? "var(--st-success-subtle)" : "var(--st-danger-subtle)", color: up ? "var(--st-success)" : "var(--st-danger)" }}>
            {up ? "+" : ""}{delta}%{deltaLabel ? ` ${deltaLabel}` : ""}
          </span>
        )}
      </div>
      <p className="mt-0.5 font-mono-technical text-[22px] font-bold leading-tight" style={{ color: "var(--st-accent-strong)" }}>{value}</p>
      <div className="mt-1.5">
        <PublicSpark data={data} valueKey={valueKey} />
      </div>
    </div>
  );
}

function PublicSpark({ data, valueKey }: { data: Array<Record<string, string | number>>; valueKey: string }) {
  return <Sparkline data={data} valueKey={valueKey} height={34} />;
}
