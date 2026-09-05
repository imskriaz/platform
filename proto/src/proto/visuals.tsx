"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart,
  RadialBar, RadialBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ChartColumn, Download, Map as MapIcon, Globe2, Table2 } from "lucide-react";
import { cx } from "./ui";
import { SchematicMap, LeafletMap, type MapPinItem } from "./map";

/* ============================================================
   Theme-aware chart tokens — re-read when data-appearance flips
   ============================================================ */

export interface ChartTokens {
  accent: string;
  accentStrong: string;
  success: string;
  warning: string;
  danger: string;
  text: string;
  text2: string;
  muted: string;
  border: string;
  surface: string;
}

const FALLBACK_TOKENS: ChartTokens = {
  accent: "#0a66c2", accentStrong: "#084f96", success: "#067647", warning: "#b54708", danger: "#d92d20",
  text: "#10192b", text2: "#44536b", muted: "#8b99ad", border: "#e3e9f1", surface: "#ffffff",
};

export function useChartTokens(): ChartTokens {
  const [tokens, setTokens] = useState<ChartTokens>(FALLBACK_TOKENS);
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      const g = (k: string, d: string) => cs.getPropertyValue(k).trim() || d;
      setTokens({
        accent: g("--st-accent", FALLBACK_TOKENS.accent),
        accentStrong: g("--st-accent-strong", FALLBACK_TOKENS.accentStrong),
        success: g("--st-success", FALLBACK_TOKENS.success),
        warning: g("--st-warning", FALLBACK_TOKENS.warning),
        danger: g("--st-danger", FALLBACK_TOKENS.danger),
        text: g("--st-text", FALLBACK_TOKENS.text),
        text2: g("--st-text-2", FALLBACK_TOKENS.text2),
        muted: g("--st-muted", FALLBACK_TOKENS.muted),
        border: g("--st-border", FALLBACK_TOKENS.border),
        surface: g("--st-surface", FALLBACK_TOKENS.surface),
      });
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
    return () => obs.disconnect();
  }, []);
  return tokens;
}

/* ============================================================
   Chart frame — compact card with title / sub / optional action
   ============================================================ */

export function ChartFrame({
  title, sub, action, children, className, minHeight = 190,
}: {
  title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode;
  className?: string; minHeight?: number;
}) {
  return (
    <div className={cx("overflow-hidden rounded-[var(--st-radius-card)] border bg-[var(--st-surface)]", className)} style={{ borderColor: "var(--st-border)" }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{title}</p>
          {sub && <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{sub}</p>}
        </div>
        {action && <span className="ml-auto shrink-0">{action}</span>}
      </div>
      <div className="p-3" style={{ minHeight }}>
        {children}
      </div>
    </div>
  );
}

function ChartTipBox({ tokens }: { tokens: ChartTokens }) {
  /* shared tooltip contentStyle */
  return {
    background: tokens.surface, border: `1px solid ${tokens.border}`, borderRadius: 10,
    fontSize: 12, color: tokens.text, boxShadow: "var(--st-shadow-md)", padding: "8px 10px",
  } as React.CSSProperties;
}

const AXIS_STYLE = (tokens: ChartTokens) => ({
  tick: { fill: tokens.text2, fontSize: 10.5, fontWeight: 600 },
  axisLine: { stroke: tokens.border },
  tickLine: { stroke: tokens.border },
});

/* ============================================================
   Line chart
   ============================================================ */

export interface ChartSeriesDef { key: string; label: string; tone?: "accent" | "success" | "warning" | "danger"; dashed?: boolean }

export function ChartLine({
  data, xKey, series, height = 180, area = false, xTick = 2, legend = true,
}: {
  data: Array<Record<string, string | number>>; xKey: string; series: ChartSeriesDef[];
  height?: number; area?: boolean; xTick?: number; legend?: boolean;
}) {
  const t = useChartTokens();
  const tone = (s: ChartSeriesDef) => s.tone === "success" ? t.success : s.tone === "warning" ? t.warning : s.tone === "danger" ? t.danger : t.accent;
  const Chart = area ? AreaChart : LineChart;
  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <Chart data={data} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke={t.border} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey={xKey} {...AXIS_STYLE(t)} interval={xTick} />
          <YAxis {...AXIS_STYLE(t)} width={46} />
          <Tooltip contentStyle={ChartTipBox({ tokens: t })} cursor={{ stroke: t.border }} />
          {series.map((s) => area ? (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={tone(s)} strokeWidth={2} fill={tone(s)} fillOpacity={0.14} dot={false} activeDot={{ r: 3.5 }} strokeDasharray={s.dashed ? "5 4" : undefined} isAnimationActive={false} />
          ) : (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={tone(s)} strokeWidth={2} dot={false} activeDot={{ r: 3.5 }} strokeDasharray={s.dashed ? "5 4" : undefined} isAnimationActive={false} />
          ))}
        </Chart>
      </ResponsiveContainer>
      {legend && series.length > 1 && <ChartLegend series={series} toneOf={tone} />}
    </div>
  );
}

function ChartLegend({ series, toneOf }: { series: ChartSeriesDef[]; toneOf: (s: ChartSeriesDef) => string }) {
  return (
    <div className="mt-1 flex flex-wrap justify-center gap-x-3.5 gap-y-1">
      {series.map((s) => (
        <span key={s.key} className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--st-text-2)]">
          <span aria-hidden className="h-[3px] w-4 shrink-0 rounded-full" style={{ background: toneOf(s) }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

/* ============================================================
   Bar chart
   ============================================================ */

export function ChartBars({
  data, xKey, series, height = 180, layout = "vertical", stacked = false, radius = 5, xTick = 0, legend = true,
}: {
  data: Array<Record<string, string | number>>; xKey: string; series: ChartSeriesDef[];
  height?: number; layout?: "vertical" | "horizontal"; stacked?: boolean; radius?: number; xTick?: number; legend?: boolean;
}) {
  const t = useChartTokens();
  const tone = (s: ChartSeriesDef) => s.tone === "success" ? t.success : s.tone === "warning" ? t.warning : s.tone === "danger" ? t.danger : t.accent;
  const horiz = layout === "horizontal";
  /* NOTE recharts semantics: layout="horizontal" => categorical X (vertical bars);
     layout="vertical" => categorical Y (horizontal bars). Our `layout` prop names the BAR direction. */
  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout={horiz ? "vertical" : "horizontal"} margin={{ top: 6, right: 10, bottom: 0, left: horiz ? 14 : -18 }} barCategoryGap={horiz ? "24%" : "18%"} barGap={3}>
        <CartesianGrid stroke={t.border} strokeDasharray="3 4" vertical={horiz} horizontal={!horiz} />
        {horiz ? <XAxis type="number" {...AXIS_STYLE(t)} /> : <XAxis dataKey={xKey} {...AXIS_STYLE(t)} interval={xTick} />}
        {horiz ? <YAxis type="category" dataKey={xKey} {...AXIS_STYLE(t)} width={110} /> : <YAxis {...AXIS_STYLE(t)} width={42} />}
        <Tooltip contentStyle={ChartTipBox({ tokens: t })} cursor={{ fill: t.border, opacity: 0.25 }} />
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? "a" : undefined} fill={tone(s)} radius={horiz ? [0, radius, radius, 0] : [radius, radius, 0, 0]} maxBarSize={horiz ? 16 : 26} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
      {legend && series.length > 1 && <ChartLegend series={series} toneOf={tone} />}
    </div>
  );
}

/* ============================================================
   Donut chart
   ============================================================ */

export function ChartDonut({
  data, nameKey, valueKey, height = 190, centerLabel, centerValue,
}: {
  data: Array<Record<string, string | number>>; nameKey: string; valueKey: string;
  height?: number; centerLabel?: string; centerValue?: string;
}) {
  const t = useChartTokens();
  const palette = [t.accent, t.warning, t.success, t.danger, t.accentStrong, t.muted];
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={data} dataKey={valueKey} nameKey={nameKey} innerRadius="62%" outerRadius="88%" paddingAngle={2} strokeWidth={0} isAnimationActive={false}>
            {data.map((_, i) => <Cell key={i} fill={palette[i % palette.length]} />)}
          </Pie>
          <Tooltip contentStyle={ChartTipBox({ tokens: t })} />
        </PieChart>
      </ResponsiveContainer>
      {(centerValue || centerLabel) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
          <span className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-text)" }}>{centerValue}</span>
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{centerLabel}</span>
        </div>
      )}
      <div className="mt-1 flex flex-wrap justify-center gap-x-3.5 gap-y-1">
        {data.map((d, i) => (
          <span key={String(d[nameKey])} className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--st-text-2)]">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: palette[i % palette.length] }} />
            {String(d[nameKey])} · <span className="font-mono-technical">{String(d[valueKey])}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   Radial gauge (single value)
   ============================================================ */

export function ChartRadial({
  value, label, height = 150, sub,
}: { value: number; label: string; height?: number; sub?: string }) {
  const t = useChartTokens();
  const data = [{ name: label, value, fill: t.accent }];
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <RadialBarChart data={data} innerRadius="66%" outerRadius="100%" startAngle={210} endAngle={-30}>
          <RadialBar dataKey="value" cornerRadius={8} background={{ fill: t.border }} isAnimationActive={false} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-3" aria-hidden>
        <span className="font-mono-technical text-[21px] font-bold" style={{ color: t.accentStrong }}>{value}%</span>
        <span className="max-w-[140px] text-center text-[11px] font-semibold text-[var(--st-text-2)]">{label}</span>
        {sub && <span className="mt-0.5 text-[10px] text-[var(--st-muted)]">{sub}</span>}
      </div>
    </div>
  );
}

/* ============================================================
   Sparkline + mini trend (compact data tool)
   ============================================================ */

export function Sparkline({
  data, valueKey, height = 34, tone = "accent",
}: { data: Array<Record<string, string | number>>; valueKey: string; height?: number; tone?: "accent" | "success" | "danger" | "warning" }) {
  const t = useChartTokens();
  const color = tone === "success" ? t.success : tone === "danger" ? t.danger : tone === "warning" ? t.warning : t.accent;
  const cid = useMemo(() => `spark-${Math.random().toString(36).slice(2, 8)}`, []);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={cid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.32} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey={valueKey} stroke={color} strokeWidth={1.6} fill={`url(#${cid})`} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function MiniTrend({
  label, value, delta, deltaLabel, data, valueKey, tone, chartTone,
}: {
  label: string; value: string; delta?: number; deltaLabel?: string;
  data: Array<Record<string, string | number>>; valueKey: string;
  tone?: "accent" | "success" | "warning" | "danger"; chartTone?: "accent" | "success" | "danger" | "warning";
}) {
  const up = (delta ?? 0) >= 0;
  return (
    <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-[11.5px] font-semibold text-[var(--st-text-2)]">{label}</p>
        {delta !== undefined && (
          <span className="shrink-0 rounded-full px-1.5 py-0.5 font-mono-technical text-[10.5px] font-bold"
            style={{ background: up ? "var(--st-success-subtle)" : "var(--st-danger-subtle)", color: up ? "var(--st-success)" : "var(--st-danger)" }}>
            {up ? "+" : ""}{delta}%{deltaLabel ? ` ${deltaLabel}` : ""}
          </span>
        )}
      </div>
      <p className="mt-0.5 font-mono-technical text-[21px] font-bold leading-tight" style={{ color: tone === "accent" ? "var(--st-accent-strong)" : "var(--st-text)" }}>{value}</p>
      <div className="mt-1.5"><Sparkline data={data} valueKey={valueKey} tone={chartTone ?? "accent"} /></div>
    </div>
  );
}

/* ============================================================
   CSV export + chart/table view toggle (data tools)
   ============================================================ */

export function exportCsv(filename: string, rows: Array<Record<string, string | number>>) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const esc = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 400);
}

export function DataToolbar({
  view, onView, onExport, chartLabel = "Chart", tableLabel = "Table",
}: { view: "chart" | "table"; onView: (v: "chart" | "table") => void; onExport?: () => void; chartLabel?: string; tableLabel?: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="flex rounded-[var(--st-radius-ctl)] border p-0.5" style={{ borderColor: "var(--st-border)" }} role="tablist" aria-label="Data view">
        {([["chart", ChartColumn, chartLabel], ["table", Table2, tableLabel]] as const).map(([k, Icon, label]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} title={label}
            onClick={() => onView(k)}
            className={cx("t-anim grid h-7 w-7 place-items-center rounded-[6px]", view === k ? "text-white" : "text-[var(--st-text-2)] hover:text-[var(--st-text)]")}
            style={{ background: view === k ? "var(--st-accent)" : undefined }}>
            <Icon size={13} aria-hidden />
          </button>
        ))}
      </span>
      {onExport && (
        <button type="button" onClick={onExport} title="Download CSV"
          className="t-anim flex h-7 items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2 text-[11.5px] font-semibold text-[var(--st-text-2)] hover:text-[var(--st-text)]"
          style={{ borderColor: "var(--st-border)" }}>
          <Download size={12} aria-hidden /> CSV
        </button>
      )}
    </span>
  );
}

/* ============================================================
   View toggle for globe vs schematic map
   ============================================================ */

export function GlobeMapToggle({ value, onChange }: { value: "globe" | "map"; onChange: (v: "globe" | "map") => void }) {
  return (
    <span className="flex rounded-[var(--st-radius-ctl)] border p-0.5" style={{ borderColor: "var(--st-border)" }} role="tablist" aria-label="Geography view">
      <button type="button" role="tab" aria-selected={value === "globe"} onClick={() => onChange("globe")}
        className={cx("t-anim flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[11.5px] font-bold", value === "globe" ? "text-white" : "text-[var(--st-text-2)] hover:text-[var(--st-text)]")}
        style={{ background: value === "globe" ? "var(--st-accent)" : undefined }}>
        <Globe2 size={12} aria-hidden /> 3D globe
      </button>
      <button type="button" role="tab" aria-selected={value === "map"} onClick={() => onChange("map")}
        className={cx("t-anim flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[11.5px] font-bold", value === "map" ? "text-white" : "text-[var(--st-text-2)] hover:text-[var(--st-text)]")}
        style={{ background: value === "map" ? "var(--st-accent)" : undefined }}>
        <MapIcon size={12} aria-hidden /> Map
      </button>
    </span>
  );
}

/* ============================================================
   ============  THREE.JS — 3D dotted globe ============
   ============================================================ */

export interface GlobePin {
  id: string;
  label: string;
  sub?: string;
  lat: number;
  lng: number;
}

export interface GlobeArc { from: string; to: string }

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
  } catch { return false; }
}

function latLngToVec3(lat: number, lng: number, r: number): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * Interactive 3D dotted globe with member pins + connection arcs.
 * Drag to rotate, hover pins for details, click to select.
 * Falls back to a schematic map when WebGL is unavailable.
 */
export function Globe3D({
  pins, arcs = [], height = 320, onSelect, selectedId, ariaLabel = "3D globe of the network",
}: {
  pins: GlobePin[]; arcs?: GlobeArc[]; height?: number | string;
  onSelect?: (id: string) => void; selectedId?: string | null; ariaLabel?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => (typeof window !== "undefined" ? !webglAvailable() : false));
  const [ready, setReady] = useState(false);
  const selectedRef = useRef<string | null>(selectedId ?? null);
  useEffect(() => { selectedRef.current = selectedId ?? null; }, [selectedId]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { queueMicrotask(() => setFailed(true)); return undefined; }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0.55, 9.0);
    camera.lookAt(0, 0, 0);

    const accent = cssVar("--st-accent", "#0a66c2");
    const dot = cssVar("--st-text-2", "#475569");
    const border = cssVar("--st-border", "#e2e8f0");

    const world = new THREE.Group();
    /* start facing the dense member cluster (South Asia) and slightly tilted */
    world.rotation.y = Math.PI;
    world.rotation.x = 0.14;
    scene.add(world);
    const R = 2.4;

    /* --- dotted sphere (fibonacci lattice) --- */
    const N = 2100;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * 2.399963;
      pos[i * 3] = Math.cos(theta) * rad * R;
      pos[i * 3 + 1] = y * R;
      pos[i * 3 + 2] = Math.sin(theta) * rad * R;
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const dotMat = new THREE.PointsMaterial({ color: dot, size: 0.048, sizeAttenuation: true, transparent: true, opacity: 0.95 });
    world.add(new THREE.Points(dotGeo, dotMat));

    /* --- tinted core so back dots fade and the sphere reads on light bg --- */
    const coreMat = new THREE.MeshBasicMaterial({ color: cssVar("--st-surface-2", "#f1f5f9"), transparent: true, opacity: 0.96 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(R * 0.965, 32, 24), coreMat);
    world.add(core);

    /* --- atmosphere halo --- */
    const glowMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.1, side: THREE.BackSide, depthWrite: false });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(R * 1.16, 32, 24), glowMat);
    world.add(glow);

    /* --- equator ring --- */
    const ringMat = new THREE.MeshBasicMaterial({ color: border, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 1.001, 0.004, 8, 96), ringMat);
    ring.rotation.x = Math.PI / 2;
    world.add(ring);

    /* --- pins --- */
    const pinMeshes: THREE.Mesh[] = [];
    const pinMat = new THREE.MeshBasicMaterial({ color: accent });
    const pinMatSel = new THREE.MeshBasicMaterial({ color: cssVar("--st-accent-strong", "#084f96") });
    const pinGeo = new THREE.SphereGeometry(0.075, 14, 10);
    const stemGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6);
    pins.forEach((p) => {
      const m = new THREE.Mesh(pinGeo, pinMat);
      m.position.copy(latLngToVec3(p.lat, p.lng, R * 1.055));
      m.userData = { pin: p };
      world.add(m); pinMeshes.push(m);
      const stem = new THREE.Mesh(stemGeo, pinMat);
      stem.position.copy(latLngToVec3(p.lat, p.lng, R * 1.02));
      stem.lookAt(0, 0, 0);
      stem.rotateX(Math.PI / 2);
      world.add(stem);
    });

    /* --- arcs between pins --- */
    const pinById = new Map(pins.map((p) => [p.id, p]));
    const arcMats: THREE.LineBasicMaterial[] = [];
    arcs.forEach((a) => {
      const A = pinById.get(a.from); const B = pinById.get(a.to);
      if (!A || !B) return;
      const va = latLngToVec3(A.lat, A.lng, R * 1.05);
      const vb = latLngToVec3(B.lat, B.lng, R * 1.05);
      const mid = va.clone().add(vb).multiplyScalar(0.5).normalize().multiplyScalar(R * (1 + va.distanceTo(vb) / R * 0.3));
      const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
      const g = new THREE.BufferGeometry().setFromPoints(curve.getPoints(42));
      const m = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.38 });
      arcMats.push(m);
      world.add(new THREE.Line(g, m));
    });

    /* --- sizing --- */
    const size = () => {
      const w = wrap.clientWidth || 480; const h = typeof height === "number" ? height : (wrap.clientHeight || 320);
      renderer.setSize(w, h);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      camera.position.z = 9.0;
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(wrap);

    /* --- interaction --- */
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let dragging = false; let moved = 0;
    let lastX = 0; let lastY = 0;
    let spin = reduce ? 0 : 0.0022;
    let hoverId: string | null = null;
    const canvas = renderer.domElement;
    canvas.style.touchAction = "pan-y";
    canvas.style.cursor = "grab";

    const project = (m: THREE.Mesh) => {
      const v = m.getWorldPosition(new THREE.Vector3()).project(camera);
      return { x: ((v.x + 1) / 2) * (wrap.clientWidth || 1), y: ((1 - v.y) / 2) * (wrap.clientHeight || 1), z: v.z };
    };

    const setHover = (id: string | null) => {
      if (id === hoverId) return;
      hoverId = id;
      const tip = tipRef.current;
      if (tip) {
        if (id) {
          const p = pins.find((x) => x.id === id);
          tip.style.opacity = "1";
          tip.querySelector("[data-tip-title]")!.textContent = p?.label ?? "";
          tip.querySelector("[data-tip-sub]")!.textContent = p?.sub ?? "";
          tip.style.display = "block";
        } else { tip.style.opacity = "0"; tip.style.display = "none"; }
      }
      canvas.style.cursor = id ? "pointer" : dragging ? "grabbing" : "grab";
    };

    const cast = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(pinMeshes, false);
      return hits.length ? (hits[0].object.userData.pin as GlobePin) : null;
    };

    const onDown = (e: PointerEvent) => { dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); };
    const onUp = (e: PointerEvent) => {
      if (dragging && moved < 6) {
        const hit = cast(e);
        if (hit && onSelect) onSelect(hit.id);
      }
      dragging = false; spin = reduce ? 0 : 0.0022;
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX; const dy = e.clientY - lastY;
        moved += Math.abs(dx) + Math.abs(dy);
        world.rotation.y += dx * 0.0052;
        world.rotation.x = Math.max(-0.9, Math.min(0.9, world.rotation.x + dy * 0.0035));
        lastX = e.clientX; lastY = e.clientY;
        setHover(null);
      } else {
        const hit = cast(e);
        setHover(hit ? hit.id : null);
      }
    };
    const onLeave = () => setHover(null);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);

    /* --- visibility pause + theme reactivity --- */
    let visible = true;
    const io = new IntersectionObserver((en) => { visible = en[0]?.isIntersecting ?? true; }, { threshold: 0.05 });
    io.observe(wrap);
    const themeObs = new MutationObserver(() => {
      dotMat.color.set(cssVar("--st-text-2", "#475569"));
      coreMat.color.set(cssVar("--st-surface-2", "#f1f5f9"));
      pinMat.color.set(cssVar("--st-accent", "#0a66c2"));
      pinMatSel.color.set(cssVar("--st-accent-strong", "#084f96"));
      ringMat.color.set(cssVar("--st-border", "#e2e8f0"));
      glowMat.color.set(cssVar("--st-accent", "#0a66c2"));
      arcMats.forEach((m) => m.color.set(cssVar("--st-accent", "#0a66c2")));
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });

    /* --- loop --- */
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(48, now - last); last = now;
      if (!visible) return;
      if (!dragging && spin) world.rotation.y += spin * (dt / 16.7);
      /* pulse selected pin */
      const pulse = 1 + Math.sin(now / 240) * 0.18;
      pinMeshes.forEach((m) => {
        const isSel = selectedRef.current && (m.userData.pin as GlobePin).id === selectedRef.current;
        m.material = isSel ? pinMatSel : pinMat;
        m.scale.setScalar(isSel ? pulse * 1.25 : 1);
      });
      /* keep tooltip glued to its pin */
      if (hoverId) {
        const m = pinMeshes.find((x) => (x.userData.pin as GlobePin).id === hoverId);
        const tip = tipRef.current;
        if (m && tip) {
          const p = project(m);
          tip.style.transform = `translate(${Math.min(Math.max(p.x, 70), (wrap.clientWidth || 1) - 70)}px, ${p.y - 14}px) translate(-50%, -100%)`;
        }
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);
    queueMicrotask(() => setReady(true));

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); themeObs.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      dotGeo.dispose(); dotMat.dispose(); core.geometry.dispose(); coreMat.dispose();
      glow.geometry.dispose(); glowMat.dispose();
      pinGeo.dispose(); pinMat.dispose(); pinMatSel.dispose(); stemGeo.dispose();
      ring.geometry.dispose(); ringMat.dispose();
      arcMats.forEach((m) => m.dispose());
      renderer.dispose();
      canvas.remove();
      setReady(false);
    };
  }, [pins, arcs, height, onSelect]);

  /* schematic fallback (no WebGL) */
  if (failed) {
    return null; /* parent decides fallback via <GlobeOrMap> */
  }

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-[var(--st-radius-card)]"
      style={{ height, background: "radial-gradient(75% 90% at 50% 12%, var(--st-accent-subtle), transparent 70%), var(--st-surface-2)" }}
      role="img" aria-label={ariaLabel}>
      {/* loading shimmer */}
      {!ready && (
        <div className="absolute inset-0 grid place-items-center">
          <span className="anim-ping h-10 w-10 rounded-full border-2" style={{ borderColor: "var(--st-accent)" }} />
        </div>
      )}
      <div ref={tipRef} style={{ display: "none", opacity: 0 }} className="pointer-events-none absolute left-0 top-0 z-10 w-max max-w-[230px] rounded-lg border bg-[var(--st-surface)] px-2.5 py-1.5 shadow-[var(--st-shadow-md)] transition-opacity">
        <p data-tip-title className="text-[12.5px] font-bold" style={{ color: "var(--st-text)" }} />
        <p data-tip-sub className="text-[11.5px] text-[var(--st-text-2)]" />
      </div>
      <div className="pointer-events-none absolute bottom-1.5 left-2.5 flex items-center gap-2 rounded-md border bg-[var(--st-surface)]/90 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--st-text-2)] backdrop-blur" style={{ borderColor: "var(--st-border)" }}>
        <Globe2 size={11} aria-hidden style={{ color: "var(--st-accent)" }} /> 3D · drag to rotate · {pins.length} pins
      </div>
    </div>
  );
}

/** Globe with automatic schematic-map fallback when WebGL is unavailable. */
export function GlobeOrMap({
  pins, arcs, height = 320, onSelect, selectedId, ariaLabel = "Network geography",
  mapPins,
}: {
  pins: GlobePin[]; arcs?: GlobeArc[]; height?: number | string;
  onSelect?: (id: string) => void; selectedId?: string | null; ariaLabel?: string;
  mapPins: Array<{ id: string; x: number; y: number; label: string; sub?: string }>;
}) {
  const [globeFailed, setGlobeFailed] = useState(false);
  if (globeFailed) {
    return <SchematicMap pins={mapPins} height={height} onSelect={onSelect} selectedId={selectedId} ariaLabel={ariaLabel} zoomable={false} />;
  }
  return <Globe3DErrorBoundary onFail={() => setGlobeFailed(true)}>
    <Globe3D pins={pins} arcs={arcs} height={height} onSelect={onSelect} selectedId={selectedId} ariaLabel={ariaLabel} />
  </Globe3DErrorBoundary>;
}

/* Live Leaflet fallback (used when WebGL / the globe can't run) */
export function LiveOrMap({
  pins, height = 320, onSelect, selectedId, ariaLabel = "Network geography",
  mapPins,
}: {
  pins: GlobePin[]; arcs?: GlobeArc[]; height?: number | string;
  onSelect?: (id: string) => void; selectedId?: string | null; ariaLabel?: string;
  mapPins: MapPinItem[];
}) {
  const [globeFailed, setGlobeFailed] = useState(false);
  if (globeFailed) {
    return <LeafletMap pins={mapPins} height={height} onSelect={onSelect} selectedId={selectedId} ariaLabel={ariaLabel} />;
  }
  return <Globe3DErrorBoundary onFail={() => setGlobeFailed(true)}>
    <Globe3D pins={pins} arcs={[]} height={height} onSelect={onSelect} selectedId={selectedId} ariaLabel={ariaLabel} />
  </Globe3DErrorBoundary>;
}

class Globe3DErrorBoundary extends React.Component<{ onFail: () => void; children: React.ReactNode }, { err: boolean }> {
  constructor(props: { onFail: () => void; children: React.ReactNode }) { super(props); this.state = { err: false }; }
  static getDerivedStateFromError() { return { err: true }; }
  componentDidUpdate(_: unknown, prev: { err: boolean }) {
    if (this.state.err && !prev.err) this.props.onFail();
  }
  render() { return this.state.err ? null : this.props.children; }
}

/* ============================================================
   ============  THREE.JS — 3D network graph ============
   ============================================================ */

export interface GraphNode { id: string; label: string; sub?: string; hue: number; degree: number }
export interface GraphLink { source: string; target: string }

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function forceLayout(nodes: GraphNode[], links: GraphLink[]): Map<string, [number, number, number]> {
  const rnd = mulberry32(7);
  const p = new Map<string, [number, number, number]>();
  nodes.forEach((n) => {
    const th = rnd() * Math.PI * 2; const ph = Math.acos(2 * rnd() - 1); const r = 2.2 + rnd() * 0.7;
    p.set(n.id, [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.75, r * Math.sin(ph) * Math.sin(th)]);
  });
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  for (let it = 0; it < 140; it++) {
    /* repulsion */
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = p.get(nodes[i].id)!; const b = p.get(nodes[j].id)!;
        const dx = a[0] - b[0]; const dy = a[1] - b[1]; const dz = a[2] - b[2];
        const d2 = Math.max(0.04, dx * dx + dy * dy + dz * dz);
        const f = 0.9 / d2;
        const d = Math.sqrt(d2);
        a[0] += (dx / d) * f; a[1] += (dy / d) * f; a[2] += (dz / d) * f;
        b[0] -= (dx / d) * f; b[1] -= (dy / d) * f; b[2] -= (dz / d) * f;
      }
    }
    /* link attraction */
    links.forEach((l) => {
      const a = p.get(l.source); const b = p.get(l.target);
      if (!a || !b) return;
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const dz = b[2] - a[2];
      const d = Math.max(0.2, Math.hypot(dx, dy, dz));
      const f = Math.min(0.24, (d - 1.7) * 0.07);
      a[0] += (dx / d) * f; a[1] += (dy / d) * f; a[2] += (dz / d) * f;
      b[0] -= (dx / d) * f; b[1] -= (dy / d) * f; b[2] -= (dz / d) * f;
    });
    /* center gravity */
    nodes.forEach((n) => {
      const a = p.get(n.id)!;
      a[0] -= a[0] * 0.012; a[1] -= a[1] * 0.012; a[2] -= a[2] * 0.012;
    });
  }
  /* normalise into ~[-2.6, 2.6] */
  let max = 0.6;
  p.forEach((v) => { max = Math.max(max, Math.hypot(v[0], v[1], v[2])); });
  const k = 2.55 / max; void idx;
  const out = new Map<string, [number, number, number]>();
  p.forEach((v, id) => out.set(id, [v[0] * k, v[1] * k, v[2] * k]));
  return out;
}

/** 3D member-connection graph — nodes sized by degree, drag to rotate, hover for names. */
export function NetworkGraph3D({
  nodes, links, height = 340, ariaLabel = "3D network graph",
}: { nodes: GraphNode[]; links: GraphLink[]; height?: number | string; ariaLabel?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => (typeof window !== "undefined" ? !webglAvailable() : false));
  const [ready, setReady] = useState(false);
  const layout = useMemo(() => forceLayout(nodes, links), [nodes, links]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { queueMicrotask(() => setFailed(true)); return undefined; }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 1.4, 8.2);
    camera.lookAt(0, 0, 0);

    const accent = cssVar("--st-accent", "#0a66c2");
    const world = new THREE.Group();
    scene.add(world);

    /* links */
    const linePos: number[] = [];
    links.forEach((l) => {
      const a = layout.get(l.source); const b = layout.get(l.target);
      if (!a || !b) return;
      linePos.push(...a, ...b);
    });
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(linePos), 3));
    const lineMat = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.3 });
    world.add(new THREE.LineSegments(lineGeo, lineMat));

    /* nodes */
    const nodeMeshes: THREE.Mesh[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];
    nodes.forEach((n) => {
      const p = layout.get(n.id); if (!p) return;
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(n.hue / 360, 0.42, 0.52) });
      mats.push(mat);
      const size = 0.11 + Math.min(0.14, n.degree * 0.03);
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 10), mat);
      m.position.set(p[0], p[1], p[2]);
      m.userData = { node: n };
      world.add(m); nodeMeshes.push(m);
    });

    const size = () => {
      const w = wrap.clientWidth || 480; const h = typeof height === "number" ? height : (wrap.clientHeight || 340);
      renderer.setSize(w, h);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      camera.position.z = 8.4;
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(wrap);

    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
    let dragging = false; let moved = 0; let lastX = 0; let lastY = 0;
    let spin = reduce ? 0 : 0.0016;
    let hoverId: string | null = null;
    const canvas = renderer.domElement;
    canvas.style.touchAction = "pan-y";
    canvas.style.cursor = "grab";

    const setHover = (id: string | null) => {
      if (id === hoverId) return;
      hoverId = id;
      const tip = tipRef.current;
      if (tip) {
        if (id) {
          const n = nodes.find((x) => x.id === id);
          tip.style.display = "block"; tip.style.opacity = "1";
          tip.querySelector("[data-tip-title]")!.textContent = n?.label ?? "";
          tip.querySelector("[data-tip-sub]")!.textContent = n?.sub ?? "";
        } else { tip.style.opacity = "0"; tip.style.display = "none"; }
      }
      canvas.style.cursor = id ? "pointer" : dragging ? "grabbing" : "grab";
    };
    const cast = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(nodeMeshes, false);
      return hits.length ? (hits[0].object.userData.node as GraphNode) : null;
    };
    const onDown = (e: PointerEvent) => { dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); };
    const onUp = () => { dragging = false; spin = reduce ? 0 : 0.0016; };
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX; const dy = e.clientY - lastY;
        moved += Math.abs(dx) + Math.abs(dy);
        world.rotation.y += dx * 0.005;
        world.rotation.x = Math.max(-0.8, Math.min(0.8, world.rotation.x + dy * 0.0032));
        lastX = e.clientX; lastY = e.clientY; setHover(null);
      } else {
        const hit = cast(e); setHover(hit ? hit.id : null);
      }
    };
    const onLeave = () => setHover(null);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);

    let visible = true;
    const io = new IntersectionObserver((en) => { visible = en[0]?.isIntersecting ?? true; }, { threshold: 0.05 });
    io.observe(wrap);
    const graphThemeObs = new MutationObserver(() => { lineMat.color.set(cssVar("--st-accent", "#0a66c2")); });
    graphThemeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });

    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(48, now - last); last = now;
      if (!visible) return;
      if (!dragging && spin) world.rotation.y += spin * (dt / 16.7);
      nodeMeshes.forEach((m) => {
        const d = (m.userData.node as GraphNode).degree;
        m.scale.setScalar(1 + Math.sin(now / (420 + d * 40)) * 0.055);
      });
      if (hoverId) {
        const m = nodeMeshes.find((x) => (x.userData.node as GraphNode).id === hoverId);
        const tip = tipRef.current;
        if (m && tip) {
          const v = m.getWorldPosition(new THREE.Vector3()).project(camera);
          tip.style.transform = `translate(${Math.min(Math.max(((v.x + 1) / 2) * (wrap.clientWidth || 1), 80), (wrap.clientWidth || 1) - 80)}px, ${((1 - v.y) / 2) * (wrap.clientHeight || 1) - 12}px) translate(-50%, -100%)`;
        }
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);
    queueMicrotask(() => setReady(true));

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); graphThemeObs.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      lineGeo.dispose(); lineMat.dispose();
      nodeMeshes.forEach((m) => { m.geometry.dispose(); }); mats.forEach((m) => m.dispose());
      renderer.dispose(); canvas.remove(); setReady(false);
    };
  }, [nodes, links, layout, height]);

  if (failed) return null;
  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-[var(--st-radius-card)]"
      style={{ height, background: "radial-gradient(70% 85% at 50% 10%, var(--st-accent-subtle), transparent 65%), var(--st-surface-2)" }}
      role="img" aria-label={`${ariaLabel} — ${nodes.length} members, ${links.length} connections`}>
      {!ready && <div className="absolute inset-0 grid place-items-center"><span className="anim-ping h-10 w-10 rounded-full border-2" style={{ borderColor: "var(--st-accent)" }} /></div>}
      <div ref={tipRef} style={{ display: "none", opacity: 0 }} className="pointer-events-none absolute left-0 top-0 z-10 w-max max-w-[230px] rounded-lg border bg-[var(--st-surface)] px-2.5 py-1.5 shadow-[var(--st-shadow-md)] transition-opacity">
        <p data-tip-title className="text-[12.5px] font-bold" style={{ color: "var(--st-text)" }} />
        <p data-tip-sub className="text-[11.5px] text-[var(--st-text-2)]" />
      </div>
      <div className="pointer-events-none absolute bottom-2.5 left-3 rounded-md border bg-[var(--st-surface)]/90 px-2 py-1 text-[10.5px] font-semibold text-[var(--st-text-2)] backdrop-blur" style={{ borderColor: "var(--st-border)" }}>
        {nodes.length} members · {links.length} connections · drag to rotate
      </div>
    </div>
  );
}

/* ============================================================
   ============  THREE.JS — hero network core (professional) ============
   A corporate-grade "association core": a precise lattice sphere
   (the alumni roll), tilted orbital rings (chapters) with
   revolving chapter nodes, and data packets flowing along the
   rings. The canvas lives ONLY in the empty right side of the
   hero — never behind the copy. Interactive: drag to rotate,
   hover chapter/cohort nodes for tooltips, click to pulse.
   Mouse parallax + scroll-linked pull-back for depth.
   ============================================================ */

const HERO_HUBS: { label: string; sub: string }[] = [
  { label: "Dhaka", sub: "HQ chapter · 4,860 members" },
  { label: "Chattogram", sub: "chapter · 1,840 members" },
  { label: "Sylhet", sub: "chapter · 1,240 members" },
  { label: "Singapore", sub: "overseas chapter · 980 members" },
  { label: "London", sub: "Europe chapter · 860 members" },
  { label: "Toronto", sub: "chapter · 720 members" },
];

const HERO_RING_NODES: { label: string; sub: string }[][] = [
  [
    { label: "Executive committee", sub: "governing body · meets monthly" },
    { label: "Election commission", sub: "governing body · runs ballots" },
    { label: "IT advisors", sub: "governing body · the platform" },
    { label: "Member secretariat", sub: "governing body · chapter ops" },
    { label: "Convenor circle", sub: "governing body · event taskforces" },
  ],
  [
    { label: "Batch 1996", sub: "founding cohort · 44 members" },
    { label: "Batch 1998", sub: "cohort wall · 61 members" },
    { label: "Batch 2000", sub: "cohort wall · 72 members" },
    { label: "Batch 2002", sub: "cohort wall · 85 members" },
    { label: "Batch 2005", sub: "cohort wall · 102 members" },
    { label: "Batch 2008", sub: "cohort wall · 124 members" },
    { label: "Batch 2012", sub: "cohort wall · 143 members" },
  ],
  [
    { label: "Mentorship", sub: "service circle · 214 pairs" },
    { label: "Blood bank", sub: "service circle · 840 donors" },
    { label: "Jobs board", sub: "service circle · 36 openings" },
    { label: "Housing", sub: "service circle · city guides" },
    { label: "Sports", sub: "service circle · 5 leagues" },
    { label: "Culture", sub: "service circle · annual gala" },
    { label: "Newsletter", sub: "service circle · monthly" },
    { label: "Women's forum", sub: "service circle · 320 members" },
    { label: "Volunteers", sub: "service circle · 30 squads" },
  ],
];

export function HeroConstellation3D({
  className, ariaLabel = "Interactive 3D network core of the alumni association — lattice sphere, chapter orbits and data flow. Drag to rotate; hover nodes for details.",
  interactive = true,
}: { className?: string; ariaLabel?: string; interactive?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => (typeof window !== "undefined" ? !webglAvailable() : false));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { queueMicrotask(() => setFailed(true)); return undefined; }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.pointerEvents = "none";
    renderer.domElement.classList.add("hero-canvas");
    wrap.appendChild(renderer.domElement);

    /* --- hover tooltip (DOM, glued to the projected node position) --- */
    const tip = document.createElement("div");
    tip.setAttribute("aria-hidden", "true");
    tip.style.cssText = "position:absolute;z-index:20;pointer-events:none;white-space:nowrap;transform:translate(-50%,-130%);opacity:0;transition:opacity .15s;border-radius:8px;padding:4px 9px;font:600 11px/1.35 var(--st-font-sans, system-ui, sans-serif);box-shadow:var(--st-shadow-md, 0 4px 12px rgba(0,0,0,.12));";
    const applyTipTheme = () => {
      const surface = cssVar("--st-surface", "#ffffff");
      tip.style.background = `color-mix(in srgb, ${surface} 94%, transparent)`;
      tip.style.border = `1px solid ${cssVar("--st-border", "#e2e8f0")}`;
      tip.style.color = cssVar("--st-text", "#0f172a");
    };
    applyTipTheme();
    wrap.appendChild(tip);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    const CAM_Z = 9.2;
    camera.position.set(0, 0.35, CAM_Z);
    camera.lookAt(0, 0, 0);

    const accent = new THREE.Color(cssVar("--st-accent", "#0a66c2"));
    const accentStrong = new THREE.Color(cssVar("--st-accent-strong", "#084f96"));
    const ink = new THREE.Color(cssVar("--st-text-2", "#475569"));

    const world = new THREE.Group();
    world.rotation.y = -0.42;
    world.rotation.x = 0.14;
    scene.add(world);
    const CORE_R = 1.52;

    /* --- core: precise fibonacci lattice (the alumni roll) --- */
    const N = 1500;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * 2.399963;
      pos[i * 3] = Math.cos(theta) * rad * CORE_R;
      pos[i * 3 + 1] = y * CORE_R;
      pos[i * 3 + 2] = Math.sin(theta) * rad * CORE_R;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({ color: ink, size: 0.026, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false });
    world.add(new THREE.Points(pGeo, pMat));

    /* --- core wireframe: structured great circles --- */
    const wireGroup = new THREE.Group();
    world.add(wireGroup);
    const wireMat = new THREE.LineBasicMaterial({ color: accentStrong, transparent: true, opacity: 0.1, depthWrite: false });
    const wireLines: THREE.LineLoop[] = [];
    const mkRing = (radius: number, segments = 96, rot?: [number, number, number]) => {
      const pts: number[] = [];
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        pts.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const line = new THREE.LineLoop(geo, wireMat);
      if (rot) { line.rotation.set(rot[0], rot[1], rot[2]); }
      return line;
    };
    /* 3 parallels + 4 meridians = a clean globe scaffold */
    [0.42, 0.86, 1.24].forEach((y) => { const r = Math.sqrt(Math.max(0, CORE_R * CORE_R - y * y)); const l = mkRing(r); l.position.y = y; wireGroup.add(l); wireLines.push(l); });
    [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4].forEach((ry) => { const l = mkRing(CORE_R, 96, [0, ry, Math.PI / 2]); wireGroup.add(l); wireLines.push(l); });

    /* --- chapter hub dots on the core (6 chapter cities, hoverable) --- */
    const hubMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.85, depthWrite: false });
    const hubGeo = new THREE.SphereGeometry(0.038, 10, 8);
    const hubs: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const idx = Math.floor((i * 251 + 97) % N);
      const m = new THREE.Mesh(hubGeo, hubMat);
      m.position.set(pos[idx * 3], pos[idx * 3 + 1], pos[idx * 3 + 2]);
      m.userData.phase = i * 1.1;
      m.userData.base = 1;
      m.userData.scaleTarget = 1;
      m.userData.pulse = 0;
      m.userData.label = HERO_HUBS[i].label;
      m.userData.sub = HERO_HUBS[i].sub;
      world.add(m);
      hubs.push(m);
    }

    /* --- orbital rings (chapters) with nodes + data packets --- */
    interface Ring { group: THREE.Group; radius: number; nodes: THREE.Mesh[]; packets: { mesh: THREE.Mesh; angle: number; speed: number }[] }
    const rings: Ring[] = [];
    const nodeGeo = new THREE.SphereGeometry(0.055, 10, 8);
    const nodeMat = new THREE.MeshBasicMaterial({ color: accentStrong, transparent: true, opacity: 0.92, depthWrite: false });
    const packetGeo = new THREE.SphereGeometry(0.032, 8, 6);
    const pktMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const RING_DEFS: { radius: number; tilt: [number, number]; nodeCount: number; packets: number; speed: number }[] = [
      { radius: 2.14, tilt: [0.42, 0.2], nodeCount: 5, packets: 2, speed: 0.12 },
      { radius: 2.62, tilt: [-0.34, 0.66], nodeCount: 7, packets: 3, speed: 0.085 },
      { radius: 3.06, tilt: [0.18, -0.5], nodeCount: 9, packets: 2, speed: 0.06 },
    ];
    const ringMats: THREE.LineBasicMaterial[] = [];
    const hoverables: THREE.Mesh[] = [];
    RING_DEFS.forEach((def, ri) => {
      const group = new THREE.Group();
      group.rotation.set(def.tilt[0], def.tilt[1], 0);
      world.add(group);
      /* ring path */
      const pts: number[] = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push(Math.cos(a) * def.radius, 0, Math.sin(a) * def.radius);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const rMat = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.16, depthWrite: false });
      group.add(new THREE.Line(geo, rMat));
      ringMats.push(rMat);
      /* chapter nodes on the ring (hoverable) */
      const nodes: THREE.Mesh[] = [];
      for (let i = 0; i < def.nodeCount; i++) {
        const a = (i / def.nodeCount) * Math.PI * 2;
        const node = new THREE.Mesh(nodeGeo, nodeMat);
        node.position.set(Math.cos(a) * def.radius, 0, Math.sin(a) * def.radius);
        const meta = HERO_RING_NODES[ri]?.[i];
        node.userData.base = 1;
        node.userData.scaleTarget = 1;
        node.userData.pulse = 0;
        node.userData.label = meta?.label ?? `Node ${ri + 1}.${i + 1}`;
        node.userData.sub = meta?.sub ?? "";
        group.add(node);
        nodes.push(node);
        hoverables.push(node);
      }
      /* data packets travelling along the ring */
      const packets: { mesh: THREE.Mesh; angle: number; speed: number }[] = [];
      for (let i = 0; i < def.packets; i++) {
        const mesh = new THREE.Mesh(packetGeo, pktMat);
        const angle = (i / def.packets) * Math.PI * 2 + 0.7;
        packets.push({ mesh, angle, speed: def.speed * (i % 2 === 0 ? 1 : -1) });
        group.add(mesh);
      }
      rings.push({ group, radius: def.radius, nodes, packets });
    });
    hubs.forEach((h) => hoverables.push(h));

    /* ============ interaction state ============ */
    let targetX = 0, targetY = 0, curX = 0, curY = 0;
    let dragging = false; let moved = 0;
    let downAt = 0; let downX = 0; let downY = 0; let lastX = 0; let lastY = 0;
    let hovered: THREE.Mesh | null = null;
    const v = new THREE.Vector3();

    const project = (mesh: THREE.Object3D) => {
      mesh.getWorldPosition(v);
      v.project(camera);
      return { x: (v.x * 0.5 + 0.5) * (wrap.clientWidth || 1), y: (-v.y * 0.5 + 0.5) * (wrap.clientHeight || 1) };
    };

    const setHover = (mesh: THREE.Mesh | null) => {
      if (hovered === mesh) return;
      if (hovered) hovered.userData.scaleTarget = hovered.userData.base ?? 1;
      hovered = mesh;
      if (mesh) {
        mesh.userData.scaleTarget = 1.9;
        tip.innerHTML = `<b>${mesh.userData.label as string}</b><br><span style="opacity:.72">${mesh.userData.sub as string}</span>`;
        tip.style.opacity = "1";
        if (interactive) wrap.style.cursor = "pointer";
      } else {
        tip.style.opacity = "0";
        if (interactive) wrap.style.cursor = "grab";
      }
    };

    const onDown = (e: PointerEvent) => {
      if (!interactive) return;
      downAt = performance.now(); downX = e.clientX; downY = e.clientY; lastX = e.clientX; lastY = e.clientY; moved = 0;
      wrap.setPointerCapture?.(e.pointerId);
    };

    const onMove = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      /* mouse parallax target — eased in the loop */
      targetY = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 0.3;
      targetX = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 0.16;

      if (downAt > 0 && !reduce) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) {
          if (!dragging) { dragging = true; setHover(null); wrap.style.cursor = "grabbing"; }
          world.rotation.y += dx * 0.005;
          world.rotation.x = Math.min(0.68, Math.max(-0.55, world.rotation.x + dy * 0.0025));
        }
        lastX = e.clientX; lastY = e.clientY;
      }

      /* hover pick — screen-space proximity (forgiving for small nodes) */
      if (interactive && !dragging) {
        const px = e.clientX - r.left, py = e.clientY - r.top;
        let best: THREE.Mesh | null = null; let bestD = 30;
        for (const m of hoverables) {
          const s = project(m);
          const d = Math.hypot(s.x - px, s.y - py);
          if (d < bestD) { bestD = d; best = m; }
        }
        setHover(best);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!interactive) return;
      const quick = performance.now() - downAt < 350;
      const still = Math.hypot(e.clientX - downX, e.clientY - downY) < 6;
      if (dragging) { wrap.style.cursor = "grab"; }
      else if (quick && still && hovered) {
        /* click on a node → pulse it */
        hovered.userData.pulse = 1;
      }
      dragging = false; downAt = 0;
      try { wrap.releasePointerCapture?.(e.pointerId); } catch { /* not captured */ }
    };

    const onLeave = () => { setHover(null); targetX = 0; targetY = 0; };

    wrap.addEventListener("pointerdown", onDown);
    wrap.addEventListener("pointermove", onMove);
    wrap.addEventListener("pointerup", onUp);
    wrap.addEventListener("pointercancel", onUp);
    wrap.addEventListener("pointerleave", onLeave);
    if (interactive) { wrap.style.cursor = "grab"; wrap.style.touchAction = "pan-y"; }

    /* --- scroll-linked: camera pull-back + fade as hero exits --- */
    let scrollP = 0;
    const onScroll = () => {
      const r = wrap.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      /* hero top sliding above viewport → progress 0..1 by the time it's gone */
      scrollP = Math.min(1, Math.max(0, -r.top / Math.max(1, Math.min(r.height, vh))));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    /* --- resize: the canvas IS the empty-space zone; keep the core centred in it --- */
    let wide = false;
    const resize = () => {
      const w = wrap.clientWidth || 640, h = wrap.clientHeight || 400;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      wide = w >= 480 && h >= 300;
      /* bias the core toward the empty band between the copy column and the glass chips */
      world.position.x = wide ? -0.85 : 0;
      world.position.y = wide ? 0.05 : 0.1;
      const s = wide ? 1.06 : 0.8;
      world.scale.setScalar(s);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    /* --- visibility + theme --- */
    let visible = true;
    const io = new IntersectionObserver((en) => { visible = en[0]?.isIntersecting ?? true; }, { threshold: 0.05 });
    io.observe(wrap);
    const applyTheme = () => {
      accent.set(cssVar("--st-accent", "#0a66c2"));
      accentStrong.set(cssVar("--st-accent-strong", "#084f96"));
      ink.set(cssVar("--st-text-2", "#475569"));
      /* light mode: navy-tinted lattice reads far better on white than plain grey */
      const dark = document.documentElement.getAttribute("data-appearance") === "dark";
      const lattice = ink.clone().lerp(accent, dark ? 0 : 0.45);
      pMat.color.copy(lattice);
      wireMat.color.copy(accentStrong);
      hubMat.color.copy(accent);
      nodeMat.color.copy(accentStrong);
      pktMat.color.copy(accent);
      ringMats.forEach((m) => m.color.copy(accent));
      /* light mode: boost contrast of the lattice so the core reads on white */
      pMat.opacity = dark ? 0.5 : 0.72;
      pMat.size = dark ? 0.026 : 0.03;
      wireMat.opacity = dark ? 0.1 : 0.2;
      hubMat.opacity = dark ? 0.85 : 0.95;
      nodeMat.opacity = dark ? 0.92 : 1;
      ringMats.forEach((m) => { m.opacity = dark ? 0.16 : 0.28; });
      applyTipTheme();
    };
    applyTheme();
    const themeObs = new MutationObserver(applyTheme);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });

    /* --- loop --- */
    let raf = 0; let last = performance.now(); let t = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(48, now - last); last = now;
      if (!visible) return;
      t += dt / 1000;
      const k = dt / 16.7;

      /* scroll-linked exit: pull camera back, dim canvas, core rises slowly (layered parallax) */
      const p = scrollP;
      camera.position.z = CAM_Z + p * 2.2;
      renderer.domElement.style.opacity = String((wide ? 0.95 : 0.85) * (1 - p * 0.72));

      /* slow, deliberate rotation (paused while the user drags) */
      if (!reduce && !dragging) world.rotation.y += 0.0011 * k;
      rings.forEach((r, i) => { if (!reduce && !dragging) r.group.rotation.y += (0.0016 + i * 0.0007) * k * (i % 2 === 0 ? 1 : -1); });

      /* packets travel along ring paths */
      rings.forEach((r) => {
        r.packets.forEach((pk) => {
          if (!reduce) pk.angle += pk.speed * (dt / 1000);
          pk.mesh.position.set(Math.cos(pk.angle) * r.radius, 0, Math.sin(pk.angle) * r.radius);
          const pulse = 0.8 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2.2 + pk.angle * 3));
          pk.mesh.scale.setScalar(pulse);
        });
      });

      /* hubs breathe gently; hovered node lerps up; clicks pulse and decay */
      hubs.forEach((m) => {
        const b = 1 + Math.sin(t * 1.4 + (m.userData.phase as number)) * 0.16;
        m.userData.base = b;
        if (m !== hovered) m.scale.setScalar(b);
      });
      rings.forEach((r) => r.nodes.forEach((n) => { if (n !== hovered) n.scale.setScalar(1); }));
      if (hovered) {
        const target = (hovered.userData.base ?? 1) * (hovered.userData.scaleTarget as number);
        const s = (hovered.scale.x + (target - hovered.scale.x) * 0.25) + (hovered.userData.pulse as number) * 0.7;
        hovered.scale.setScalar(s);
        /* keep the tooltip glued to the (rotating) node — clamped inside the zone so it never clips */
        const pt = project(hovered);
        const tw = tip.offsetWidth || 140; const th = tip.offsetHeight || 34;
        const cw = wrap.clientWidth || 1; const chh = wrap.clientHeight || 1;
        tip.style.left = `${Math.min(Math.max(pt.x, tw / 2 + 6), Math.max(tw / 2 + 6, cw - tw / 2 - 6)).toFixed(1)}px`;
        tip.style.top = `${Math.min(Math.max(pt.y, th + 8), Math.max(th + 8, chh - 6)).toFixed(1)}px`;
      }
      hoverables.forEach((m) => { if (m.userData.pulse) { m.userData.pulse = Math.max(0, (m.userData.pulse as number) - 0.035 * k); } });

      /* mouse parallax easing — the scene leans toward the cursor */
      curX += (targetX - curX) * 0.05;
      curY += (targetY - curY) * 0.05;
      camera.position.x = curY * 1.35;
      camera.position.y = 0.35 - curX * 1.35;
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);
    queueMicrotask(() => setReady(true));

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); themeObs.disconnect();
      wrap.removeEventListener("pointerdown", onDown);
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerup", onUp);
      wrap.removeEventListener("pointercancel", onUp);
      wrap.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      pGeo.dispose(); pMat.dispose();
      wireLines.forEach((l) => l.geometry.dispose());
      wireMat.dispose();
      hubGeo.dispose(); hubMat.dispose();
      rings.forEach((r) => {
        r.group.children.forEach((c) => { if ((c as THREE.Line).geometry) (c as THREE.Line).geometry.dispose(); });
        r.packets.forEach((pk) => pk.mesh.geometry.dispose());
      });
      nodeGeo.dispose(); nodeMat.dispose(); packetGeo.dispose(); pktMat.dispose();
      ringMats.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      tip.remove();
      setReady(false);
    };
  }, [interactive]);

  if (failed) return null;

  return (
    /* positioning + sizing come from className (the caller places the zone);
       the wrap is the containing block for the canvas, tooltip and hint layers */
    <div ref={wrapRef} className={cx("overflow-hidden", className)} role="img" aria-label={ariaLabel}>
      {!ready && <div className="absolute inset-0 grid place-items-center"><span className="anim-ping h-10 w-10 rounded-full border-2" style={{ borderColor: "var(--st-accent)" }} /></div>}
    </div>
  );
}
