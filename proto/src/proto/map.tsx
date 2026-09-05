"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Maximize2, Minus, Navigation, Plus, Map as MapIcon, X, Layers } from "lucide-react";
import { cx } from "./ui";
import { useApp } from "./store";
import "leaflet/dist/leaflet.css";

/* Real interactive map (Leaflet + OpenStreetMap tiles) with marker pins.
 * The schematic map stays available as an offline-safe fallback. */

export interface MapPinItem {
  id: string;
  x: number; // 0..100
  y: number; // 0..100
  lat?: number; // explicit coordinates take precedence over x/y
  lng?: number;
  label: string;
  sub?: string;
  hue?: number;
  kind?: "hub" | "member" | "company" | "event" | "job";
}

/** map schematic x/y (0..100) into a Dhaka-metro bounding box */
export function xyToDhaka(x: number, y: number): [number, number] {
  const lat = 23.86 - (y / 100) * 0.22; // 23.86 → 23.64
  const lng = 90.34 + (x / 100) * 0.24; // 90.34 → 90.58
  return [lat, lng];
}

/** map schematic x/y (0..100) into a Bangladesh extent */
export function xyToBangladesh(x: number, y: number): [number, number] {
  const lat = 26.4 - (y / 100) * 5.4; // 26.4 → 21.0
  const lng = 88.1 + (x / 100) * 4.2; // 88.1 → 92.3
  return [lat, lng];
}

const KIND_GLYPH: Record<string, string> = {
  hub: "★",
  member: "●",
  company: "◆",
  event: "▲",
  job: "■",
};

export function LeafletMap({
  pins,
  height = 420,
  onSelect,
  selectedId,
  ariaLabel = "Map",
  fit = true,
  scrollWheelZoom = false,
  dark,
}: {
  pins: MapPinItem[];
  height?: number | string;
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  ariaLabel?: string;
  fit?: boolean;
  scrollWheelZoom?: boolean;
  dark?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<Record<string, any>>({});
  const [ready, setReady] = useState(false);
  const { resolvedMode } = useApp();
  const isDark = dark ?? resolvedMode === "dark";

  const points = useMemo(
    () => pins.map((p) => ({ ...p, pos: p.lat != null && p.lng != null ? ([p.lat, p.lng] as [number, number]) : xyToBangladesh(p.x, p.y) })),
    [pins],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      const map = L.map(containerRef.current, {
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom,
        worldCopyJump: true,
      });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      map.setView([23.78, 90.4], 7);
      mapRef.current = map;
      setReady(true);
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersRef.current = {};
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* draw / sync markers */
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!mapRef.current) return;
      // clear stale markers
      Object.values(markersRef.current).forEach((m: any) => m.remove());
      markersRef.current = {};
      points.forEach((p) => {
        const active = selectedId === p.id;
        const glyph = KIND_GLYPH[p.kind ?? "member"] ?? "●";
        const html = `<div class="st-leaflet-pin${active ? " is-active" : ""}" style="--pin-h:${p.hue ?? 212}">
            <span class="st-leaflet-pin-dot">${glyph}</span>
            ${p.label ? `<span class="st-leaflet-pin-label${active ? " is-active" : ""}">${p.label}</span>` : ""}
          </div>`;
        const icon = L.divIcon({ html, className: "st-leaflet-pin-wrap", iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -26] });
        const marker = L.marker(p.pos, { icon, title: p.label, alt: p.label, keyboard: true });
        marker.on("click", () => onSelect?.(p.id));
        marker.bindPopup(
          `<div class="st-leaflet-popup"><p class="st-leaflet-popup-title">${p.label}</p>${p.sub ? `<p class="st-leaflet-popup-sub">${p.sub}</p>` : ""}${onSelect ? `<p class="st-leaflet-popup-hint">Click marker to open</p>` : ""}</div>`,
        );
        marker.addTo(map);
        markersRef.current[p.id] = marker;
      });
      if (fit && points.length) {
        if (points.length === 1) map.setView(points[0].pos, 12);
        else map.fitBounds(L.latLngBounds(points.map((p) => p.pos)).pad(0.22));
      }
    })();
  }, [ready, points, selectedId, onSelect, fit]);

  /* keep map crisp when container resizes */
  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver(() => mapRef.current?.invalidateSize());
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  /* fly to selection */
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !selectedId) return;
    const marker = markersRef.current[selectedId];
    if (marker) map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 11), { duration: 0.7 });
  }, [ready, selectedId]);

  return (
    <div
      className={cx("relative overflow-hidden rounded-[var(--st-radius-card)] border", isDark && "st-leaflet-dark")}
      style={{ borderColor: "var(--st-border)", height }}
      role="application"
      aria-label={`${ariaLabel} — interactive map with ${pins.length} markers`}
    >
      <div ref={containerRef} className="absolute inset-0 z-0" style={{ background: "var(--st-surface-2)" }} />
      {!ready && (
        <div className="absolute inset-0 z-10 grid place-items-center" style={{ background: "var(--st-surface-2)" }}>
          <span className="flex items-center gap-2 text-[12px] font-medium text-[var(--st-text-2)]">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: "var(--st-accent)", borderTopColor: "transparent" }} />
            Loading live map…
          </span>
        </div>
      )}
      <div className="pointer-events-none absolute left-3 top-3 z-[500] rounded-md border bg-[var(--st-surface)]/90 px-2.5 py-1 text-[11px] font-medium text-[var(--st-text-2)] backdrop-blur" style={{ borderColor: "var(--st-border)" }}>
        <span className="inline-flex items-center gap-1"><Layers size={11} aria-hidden /> Live map · {pins.length} locations</span>
      </div>
    </div>
  );
}

export function SchematicMap({ pins, height = 420, onSelect, selectedId, ariaLabel = "Map", zoomable = true, hideHint }: {
  pins: MapPinItem[];
  height?: number | string;
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  ariaLabel?: string;
  zoomable?: boolean;
  hideHint?: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState<string | null>(null);

  const hoveredPin = useMemo(() => pins.find((p) => p.id === hover), [pins, hover]);

  return (
    <div className="relative overflow-hidden rounded-[var(--st-radius-card)] border" style={{ borderColor: "var(--st-border)", height, background: "var(--st-surface-2)" }}>
      <div className="absolute inset-0" role="img" aria-label={`${ariaLabel} — schematic view with ${pins.length} pins`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <defs>
            <pattern id="water" width="6" height="6" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill="var(--st-surface-2)" />
              <path d="M0 6 Q 1.5 4.5 3 6 T 6 6" fill="none" stroke="var(--st-border)" strokeWidth="0.4" />
            </pattern>
            <pattern id="grid" width="5" height="5" patternUnits="userSpaceOnUse">
              <path d="M5 0 L0 0 0 5" fill="none" stroke="var(--st-border)" strokeWidth="0.25" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="100" height="100" fill="url(#grid)" />
          {/* river */}
          <path d="M0 78 Q 18 70 30 76 T 55 84 T 78 76 T 100 82 L 100 100 L 0 100 Z" fill="url(#water)" stroke="var(--st-border-strong)" strokeWidth="0.5" />
          <path d="M0 18 Q 25 10 48 16 T 100 10" fill="none" stroke="var(--st-border)" strokeWidth="0.6" />
          {/* districts blocks */}
          {[[14, 30, 10, 8], [30, 24, 12, 10], [50, 28, 9, 7], [66, 22, 10, 9], [18, 48, 8, 9], [36, 50, 11, 8], [58, 46, 8, 8], [76, 40, 9, 8], [24, 62, 10, 7], [46, 60, 9, 8], [70, 58, 11, 7], [86, 64, 8, 8]].map(([x, y, w, h], i) => (
            <rect key={i} x={x} y={y} width={w} height={h} rx="1" fill="var(--st-surface)" stroke="var(--st-border)" strokeWidth="0.3" />
          ))}
          {/* roads */}
          <path d="M0 40 H 100 M0 56 H 100 M20 12 V 78 M44 10 V 74 M64 14 V 70 M88 8 V 80" stroke="var(--st-border-strong)" strokeWidth="0.7" fill="none" />
        </svg>

        {/* pins */}
        <div className="absolute inset-0" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transition: "transform var(--st-duration) ease" }}>
          {pins.map((p) => {
            const active = selectedId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-label={`${p.label}${p.sub ? ` — ${p.sub}` : ""}`}
                onClick={() => onSelect?.(p.id)}
                onMouseEnter={() => setHover(p.id)}
                onMouseLeave={() => setHover(null)}
                className="t-anim absolute -translate-x-1/2 -translate-y-full"
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
              >
                <span className="flex flex-col items-center">
                  <span className={cx("t-anim grid h-8 w-8 place-items-center rounded-full rounded-bl-none border-2 shadow-md")} style={{ background: active ? "var(--st-accent)" : `hsl(${p.hue ?? 212} 46% 40%)`, borderColor: "#fff", transform: active ? "scale(1.15)" : undefined }}>
                    <MapPin size={14} aria-hidden className="text-white" />
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* hover tooltip */}
        {hoveredPin && (
          <div className="anim-pop pointer-events-none absolute z-10 max-w-[220px] rounded-lg border bg-[var(--st-surface)] p-2.5 shadow-[var(--st-shadow-md)]"
            style={{ borderColor: "var(--st-border)", left: `min(${hoveredPin.x}%, calc(100% - 230px))`, top: `calc(${hoveredPin.y}% + 14px)` }}>
            <p className="text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{hoveredPin.label}</p>
            {hoveredPin.sub && <p className="text-[11.5px] text-[var(--st-text-2)]">{hoveredPin.sub}</p>}
          </div>
        )}
      </div>

      {/* controls */}
      {zoomable && (
        <div className="absolute right-3 top-3 flex flex-col gap-1.5">
          <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2, z + 0.25))} className="grid h-8 w-8 place-items-center rounded-md border bg-[var(--st-surface)] text-[var(--st-text-2)] shadow-sm hover:text-[var(--st-text)]" style={{ borderColor: "var(--st-border-strong)" }}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(1, z - 0.25))} className="grid h-8 w-8 place-items-center rounded-md border bg-[var(--st-surface)] text-[var(--st-text-2)] shadow-sm hover:text-[var(--st-text)]" style={{ borderColor: "var(--st-border-strong)" }}>−</button>
          <button type="button" aria-label="Reset view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="grid h-8 w-8 place-items-center rounded-md border bg-[var(--st-surface)] text-[var(--st-text-2)] shadow-sm hover:text-[var(--st-text)]" style={{ borderColor: "var(--st-border-strong)" }}>
            <Navigation size={13} aria-hidden />
          </button>
        </div>
      )}
      {!hideHint && (
        <div className="absolute bottom-3 left-3 rounded-md border bg-[var(--st-surface)]/90 px-2.5 py-1 text-[11px] font-medium text-[var(--st-text-2)] backdrop-blur" style={{ borderColor: "var(--st-border)" }}>
          Schematic map · {pins.length} locations
        </div>
      )}
    </div>
  );
}

/* ---------------- map panel (hide/show + member fullscreen) ---------------- */

export function MapPanel({
  pins, title, defaultOpen = false, height = 360, onSelect, selectedId, ariaLabel = "Locations map", compact = false,
}: {
  pins: MapPinItem[];
  title: string;
  defaultOpen?: boolean;
  height?: number;
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  ariaLabel?: string;
  compact?: boolean;
}) {
  const { signedIn, toast, navigate } = useApp();
  const [open, setOpen] = useState(defaultOpen);
  const [full, setFull] = useState(false);
  const [mode, setMode] = useState<"live" | "schematic">("live");

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [full]);

  const requestFullscreen = () => {
    if (!signedIn) {
      toast("info", "Fullscreen map is a member feature — sign in to continue");
      navigate("/login");
      return;
    }
    setFull(true);
  };

  const body = (
    <LeafletMap pins={pins} height={height} onSelect={onSelect} selectedId={selectedId} ariaLabel={ariaLabel} />
  );

  return (
    <div className={cx("flex flex-col overflow-hidden rounded-[var(--st-radius-card)] border", compact ? "" : "bg-[var(--st-surface)]")} style={{ borderColor: "var(--st-border)" }}>
      <div className="flex flex-wrap items-center gap-2 border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <MapIcon size={14} aria-hidden style={{ color: "var(--st-accent)" }} />
        <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{title}</p>
        <Pill tone="muted">{pins.length} pins</Pill>
        <span className="ml-auto flex items-center gap-1.5">
          {open && (
            <button type="button" onClick={requestFullscreen} title="Fullscreen (members)"
              className="t-anim flex h-8 items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5 text-[12px] font-semibold text-[var(--st-text-2)] hover:text-[var(--st-text)]"
              style={{ borderColor: "var(--st-border-strong)" }}>
              <Maximize2 size={13} aria-hidden /> Fullscreen
            </button>
          )}
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
            className="t-anim flex h-8 items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5 text-[12px] font-semibold text-[var(--st-text-2)] hover:text-[var(--st-text)]"
            style={{ borderColor: "var(--st-border-strong)" }}>
            {open ? <><Minus size={13} aria-hidden /> Hide map</> : <><Plus size={13} aria-hidden /> Show map</>}
          </button>
        </span>
      </div>
      {open && body}
      {!open && (
        <p className="px-3.5 py-2.5 text-[12px] text-[var(--st-muted)]" style={{ background: "var(--st-surface)" }}>
          Map hidden — locations still show on each card. {signedIn ? "Members can open a fullscreen map." : "Sign in to unlock the fullscreen map."}
        </p>
      )}

      {full && (
        <div className="fixed inset-0 z-[110] flex flex-col" role="dialog" aria-modal="true" aria-label={`${title} — fullscreen`}>
          <div className="absolute inset-0 bg-black/55" onClick={() => setFull(false)} />
          <div className="anim-pop relative z-10 mx-auto flex h-full w-full max-w-[1400px] flex-col overflow-hidden rounded-none border-x bg-[var(--st-surface)] p-3 sm:rounded-[var(--st-radius-card)] sm:p-4" style={{ borderColor: "var(--st-border)" }}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MapIcon size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
                <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{title}</p>
                <Pill tone="muted">{pins.length} pins</Pill>
                <span className="flex overflow-hidden rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border-strong)" }}>
                  {(["live", "schematic"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setMode(m)}
                      className="t-anim px-2.5 py-1 text-[11.5px] font-semibold capitalize"
                      style={{ background: mode === m ? "var(--st-accent-subtle)" : undefined, color: mode === m ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
                      {m}
                    </button>
                  ))}
                </span>
              </div>
              <button type="button" onClick={() => setFull(false)} aria-label="Exit fullscreen"
                className="t-anim grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] border text-[var(--st-text-2)] hover:text-[var(--st-text)]" style={{ borderColor: "var(--st-border-strong)" }}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              {mode === "live"
                ? <LeafletMap pins={pins} height="100%" onSelect={onSelect} selectedId={selectedId} scrollWheelZoom ariaLabel={`${ariaLabel} — fullscreen`} />
                : <SchematicMap pins={pins} height="100%" onSelect={onSelect} selectedId={selectedId} ariaLabel={`${ariaLabel} — schematic`} />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Pill({ tone, children }: { tone: "muted"; children: React.ReactNode }) {
  return (
    <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
      {children}
    </span>
  );
}
