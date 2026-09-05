"use client";

import React, { useState } from "react";
import { Check, ChevronDown, Eye, Globe, Monitor, Palette, RotateCcw, Save, Smartphone, Tablet, X } from "lucide-react";
import { useApp, designToVars, type DesignDraft } from "./store";
import { AdminShell } from "./admin-shell";
import { Banner, Btn, Card, ColorField, Field, Pill, SegTabs, Select, Slider, TextInput, Toggle, cx } from "./ui";

/* =================== CUSTOMISER =================== */

type Group = keyof DesignDraft;

const GROUPS: { key: Group; label: string; items: { key: string; label: string; type: "color" | "px" | "select" | "toggle" | "scale"; options?: string[]; min?: number; max?: number; step?: number; suffix?: string; def: string }[] }[] = [
  { key: "colors", label: "Colors", items: [
    { key: "primary", label: "Primary (accent)", type: "color", def: "#0a66c2" },
    { key: "page", label: "Page background", type: "color", def: "#f7f9fc" },
    { key: "surface", label: "Surface", type: "color", def: "#ffffff" },
    { key: "text", label: "Text", type: "color", def: "#10192b" },
    { key: "muted", label: "Muted text", type: "color", def: "#8b99ad" },
    { key: "border", label: "Border", type: "color", def: "#e3e9f1" },
    { key: "link", label: "Links", type: "color", def: "#0a66c2" },
    { key: "focus", label: "Focus ring", type: "color", def: "#0a66c2" },
  ]},
  { key: "text", label: "Text", items: [
    { key: "baseSize", label: "Base size", type: "px", min: 13, max: 18, suffix: "px", def: "15" },
    { key: "headingScale", label: "Heading scale", type: "scale", min: 1.1, max: 1.4, step: 0.05, suffix: "", def: "1.25" },
    { key: "lineHeight", label: "Line height", type: "scale", min: 1.4, max: 1.9, step: 0.05, suffix: "", def: "1.6" },
  ]},
  { key: "spacing", label: "Spacing", items: [
    { key: "scale", label: "Overall scale", type: "scale", min: 0.8, max: 1.4, step: 0.1, suffix: "×", def: "1" },
    { key: "gutter", label: "Page gutter", type: "px", min: 12, max: 40, suffix: "px", def: "24" },
    { key: "sectionGap", label: "Section gap", type: "px", min: 20, max: 64, suffix: "px", def: "32" },
    { key: "cardPad", label: "Card padding", type: "px", min: 12, max: 32, suffix: "px", def: "20" },
  ]},
  { key: "layout", label: "Layout", items: [
    { key: "contentWidth", label: "Content width", type: "px", min: 900, max: 1400, step: 20, suffix: "px", def: "1160" },
    { key: "wideWidth", label: "Wide canvas width", type: "px", min: 1100, max: 1700, step: 20, suffix: "px", def: "1440" },
    { key: "headerHeight", label: "Header height", type: "px", min: 56, max: 80, suffix: "px", def: "64" },
  ]},
  { key: "corners", label: "Corners & borders", items: [
    { key: "controlRadius", label: "Control radius", type: "px", min: 0, max: 16, suffix: "px", def: "8" },
    { key: "cardRadius", label: "Card radius", type: "px", min: 0, max: 24, suffix: "px", def: "12" },
    { key: "shadow", label: "Shadow preset", type: "select", options: ["soft", "none", "medium"], def: "soft" },
  ]},
  { key: "controls", label: "Buttons & fields", items: [
    { key: "controlHeight", label: "Control height", type: "px", min: 32, max: 44, suffix: "px", def: "36" },
    { key: "iconSize", label: "Icon size", type: "px", min: 14, max: 22, suffix: "px", def: "16" },
    { key: "focusWidth", label: "Focus ring width", type: "px", min: 2, max: 5, suffix: "px", def: "3" },
  ]},
  { key: "treatments", label: "Cards & navigation", items: [
    { key: "card", label: "Card treatment", type: "select", options: ["border", "flat", "shadow", "inset"], def: "border" },
    { key: "nav", label: "Navigation treatment", type: "select", options: ["solid", "blend", "underline"], def: "solid" },
  ]},
];

export function CustomiserScreen() {
  const { designDraft, designSaved, setDraftValue, resetDraftKey, saveDesign, discardDraft, designIsDirty, toast, site } = useApp();
  const [open, setOpen] = useState<string | "identity" | "theme">("colors");
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [previewPath, setPreviewPath] = useState("ruaa.org");
  const [refreshing, setRefreshing] = useState(false);

  const isCustom = (g: Group, k: string) => !!(designDraft[g] as Record<string, string | undefined> | undefined)?.[k];
  const isSavedCustom = (g: Group, k: string) => !!(designSaved[g] as Record<string, string | undefined> | undefined)?.[k];
  const val = (g: Group, k: string, def: string) => (designDraft[g] as Record<string, string | undefined> | undefined)?.[k] ?? def;

  const rootSections: { key: string; label: string }[] = [
    { key: "identity", label: "Site identity" },
    { key: "theme", label: "Theme" },
    { key: "appearance", label: "Appearance" },
    { key: "colors", label: "Site style" },
    { key: "navigation", label: "Navigation" },
    { key: "widgets", label: "Widgets" },
    { key: "pages", label: "Site pages" },
  ];

  return (
    <AdminShell scope="site">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold" style={{ color: "var(--st-text)" }}>Customiser</h1>
            <p className="mt-1 text-[13px]" style={{ color: "var(--st-text-2)" }}>Typed site settings with a live preview. Changes stay draft-only until you save — previewing never publishes.</p>
          </div>
          <div className="flex items-center gap-2">
            <Btn variant="secondary" size="sm" disabled={!designIsDirty} onClick={() => { discardDraft(); toast("info", "Draft discarded"); }}>Discard draft</Btn>
            <Btn variant="primary" size="sm" icon={<Save size={14} aria-hidden />} disabled={!designIsDirty} onClick={() => { saveDesign(); toast("success", "Site style saved — theme and admin update together"); }}>Save & publish</Btn>
          </div>
        </div>

        {designIsDirty && <Banner tone="warning" title="Unsaved draft preview">The preview reflects your draft. Saving writes the typed settings; the public site, member surfaces and admin accents all update from the same values.</Banner>}

        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* settings stack */}
          <div className="flex flex-col gap-2">
            {rootSections.map((sec) => {
              const isStyle = sec.key === "colors";
              const openNow = open === sec.key;
              const subGroups = isStyle ? GROUPS : [];
              const dirtyCount = isStyle ? GROUPS.reduce((n, g) => n + Object.keys((designDraft[g.key] as Record<string, string> | undefined) ?? {}).length, 0) : 0;
              return (
                <div key={sec.key} className="overflow-hidden rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
                  <button type="button" aria-expanded={openNow} onClick={() => setOpen(openNow ? "" : sec.key)}
                    className="t-anim flex w-full items-center gap-2.5 px-3.5 py-3 text-left"
                    style={{ background: openNow ? "var(--st-accent-subtle)" : "transparent" }}>
                    <ChevronDown size={14} aria-hidden className={cx("t-anim shrink-0", openNow ? "" : "-rotate-90")} style={{ color: openNow ? "var(--st-accent)" : "var(--st-muted)" }} />
                    <span className="min-w-0 flex-1 text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{sec.label}</span>
                    {isStyle && dirtyCount > 0 && <Pill tone="warning">{dirtyCount} custom</Pill>}
                    {sec.key === "theme" && <Pill tone="success" dot>Community 1.6.0</Pill>}
                  </button>
                  {openNow && sec.key === "identity" && (
                    <div className="flex flex-col gap-3.5 border-t p-3.5" style={{ borderColor: "var(--st-border)" }}>
                      <Field label="Site title" htmlFor="id-title"><TextInput id="id-title" defaultValue={site.name} /></Field>
                      <Field label="Tagline" htmlFor="id-tag"><TextInput id="id-tag" defaultValue={site.tagline} /></Field>
                      <div className="flex flex-wrap gap-2">
                        {["Details", "Logo", "Icon", "Cover"].map((s) => <Pill key={s} tone="muted">{s}</Pill>)}
                      </div>
                      <Field label="Logo" htmlFor="id-logo">
                        <button type="button" onClick={() => toast("info", "Logo upload — SVG or 512×512 PNG, dark-mode variant optional")} className="flex w-full items-center gap-3 rounded-[var(--st-radius-ctl)] border border-dashed p-3 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }}>
                          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-lg text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}><Globe size={15} /></span>
                          <span className="text-[12.5px] font-semibold text-[var(--st-text-2)]">logo-ruaa.svg · 512×512</span>
                        </button>
                      </Field>
                    </div>
                  )}
                  {openNow && sec.key === "theme" && (
                    <div className="flex flex-col gap-2.5 border-t p-3.5" style={{ borderColor: "var(--st-border)" }}>
                      {["Community 1.6.0 — active", "Bulletin 2.9.0", "Journal 2.1.0"].map((t, i) => (
                        <div key={t} className="flex items-center justify-between rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: i === 0 ? "var(--st-accent)" : "var(--st-border)" }}>
                          <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{t}</span>
                          {i === 0 ? <Pill tone="success" dot>Active</Pill> : <Btn variant="secondary" size="sm" onClick={() => { setViewport("desktop"); toast("info", `Previewing ${t.split(" —")[0]} — the canvas re-renders, Save applies it site-wide`); }}>Preview</Btn>}
                        </div>
                      ))}
                    </div>
                  )}
                  {openNow && sec.key === "appearance" && (
                    <div className="flex flex-col gap-3.5 border-t p-3.5" style={{ borderColor: "var(--st-border)" }}>
                      <p className="text-[12px] font-semibold text-[var(--st-text-2)]">Dark mode uses the same semantic system</p>
                      <Toggle checked onChange={() => undefined} label="Follow member system preference" />
                      <Toggle checked={false} onChange={() => undefined} label="Force dark for members" />
                    </div>
                  )}
                  {openNow && (sec.key === "navigation" || sec.key === "widgets" || sec.key === "pages") && (
                    <div className="flex flex-col gap-2.5 border-t p-3.5" style={{ borderColor: "var(--st-border)" }}>
                      <p className="text-[12.5px] text-[var(--st-text-2)]">Navigation, widget areas and site page templates are managed here with the same typed contract — menus, sidebars and footers map to theme regions.</p>
                      <div className="flex flex-wrap gap-2">
                        {(sec.key === "navigation" ? ["Primary menu", "Member menu", "Footer menu"] : sec.key === "widgets" ? ["Home sidebar", "Profile rail", "Footer"] : ["Home", "Archive", "Single post", "Member profile"]).map((s) => <Pill key={s} tone="muted">{s}</Pill>)}
                      </div>
                    </div>
                  )}
                  {openNow && isStyle && (
                    <div className="border-t" style={{ borderColor: "var(--st-border)" }}>
                      {subGroups.map((g) => {
                        const gOpen = open === g.key;
                        const custom = Object.keys((designDraft[g.key] as Record<string, string> | undefined) ?? {}).length;
                        return (
                          <div key={g.key}>
                            <button type="button" aria-expanded={gOpen} onClick={() => setOpen(gOpen ? "colors" : g.key)}
                              className="t-anim flex w-full items-center gap-2.5 border-b px-3.5 py-2.5 text-left last:border-0" style={{ borderColor: "var(--st-border)", background: gOpen ? "var(--st-surface-2)" : "var(--st-surface)" }}>
                              <ChevronDown size={13} aria-hidden className={cx("t-anim shrink-0", gOpen ? "" : "-rotate-90")} style={{ color: gOpen ? "var(--st-accent)" : "var(--st-muted)" }} />
                              <span className="min-w-0 flex-1 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{g.label}</span>
                              {custom > 0 && <Pill tone="accent">{custom} custom</Pill>}
                            </button>
                            {gOpen && (
                              <div className="flex flex-col gap-3.5 border-b p-3.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
                                {g.items.map((it) => {
                                  const customNow = isCustom(g.key, it.key);
                                  const savedCustom = isSavedCustom(g.key, it.key);
                                  return (
                                    <div key={it.key}>
                                      <div className="mb-1.5 flex items-center justify-between gap-2">
                                        <span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{it.label}</span>
                                        <div className="flex items-center gap-1.5">
                                          {customNow || savedCustom ? <Pill tone="accent">{customNow ? "Custom" : "Default"}</Pill> : <Pill tone="muted">Using default</Pill>}
                                          {(customNow || savedCustom) && (
                                            <button type="button" onClick={() => { resetDraftKey(g.key, it.key); toast("info", `${it.label} reset to default`); }}
                                              className="t-anim flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-semibold text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                                              <RotateCcw size={11} aria-hidden /> Use default
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      {it.type === "color" && <ColorField value={val(g.key, it.key, it.def)} onChange={(v) => setDraftValue(g.key, it.key, v)} />}
                                      {(it.type === "px" || it.type === "scale") && <Slider value={Number(val(g.key, it.key, it.def))} min={it.min ?? 0} max={it.max ?? 100} step={it.step ?? 1} suffix={it.suffix} onChange={(v) => setDraftValue(g.key, it.key, String(v))} />}
                                      {it.type === "select" && (
                                        <Select value={val(g.key, it.key, it.def)} onChange={(e) => setDraftValue(g.key, it.key, e.target.value)}>
                                          {(it.options ?? []).map((o) => <option key={o}>{o}</option>)}
                                        </Select>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <div className="p-3.5">
                        <p className="mb-2 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>Animation</p>
                        <SegTabs ariaLabel="Motion level" value={designDraft.animation ?? "standard"} onChange={(v) => setDraftAnimation(v)} tabs={[{ key: "none", label: "None" }, { key: "reduced", label: "Reduced" }, { key: "standard", label: "Standard" }]} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* live preview */}
          <div className="flex flex-col gap-3">
            <Card padding="0">
              <div className="flex flex-wrap items-center gap-2 border-b p-3" style={{ borderColor: "var(--st-border)" }}>
                <div className="flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5" style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)" }}>
                  <Globe size={13} aria-hidden style={{ color: "var(--st-muted)" }} />
                  <input value={previewPath} onChange={(e) => setPreviewPath(e.target.value)} aria-label="Preview URL" className="bg-transparent py-1.5 font-mono-technical text-[12px] outline-none" style={{ color: "var(--st-text)" }} />
                </div>
                <Btn variant="secondary" size="sm" icon={<Check size={13} aria-hidden />} onClick={() => { setRefreshing(true); setTimeout(() => setRefreshing(false), 600); }}>Open</Btn>
                <Btn variant="quiet" size="sm" onClick={() => { setRefreshing(true); setTimeout(() => setRefreshing(false), 600); }}>Refresh</Btn>
                <div className="ml-auto flex items-center gap-1">
                  <SegTabs ariaLabel="Preview viewport" tabs={[{ key: "desktop", label: "Desktop" }, { key: "tablet", label: "Tablet" }, { key: "mobile", label: "Mobile" }]} value={viewport} onChange={setViewport} />
                </div>
              </div>
              <div className="relative flex justify-center p-4" style={{ background: "var(--st-surface-2)" }}>
                <div className={cx("t-anim origin-top overflow-hidden rounded-[var(--st-radius-ctl)] border shadow-[var(--st-shadow-md)]", refreshing && "opacity-60")} style={{ borderColor: "var(--st-border-strong)", width: viewport === "desktop" ? "100%" : viewport === "tablet" ? 640 : 360, maxWidth: "100%" }}>
                  <MiniSitePreview />
                </div>
                {refreshing && <span className="absolute bottom-6 font-mono-technical text-[12px] font-semibold text-[var(--st-text-2)]">loading…</span>}
              </div>
            </Card>
            <Banner tone="info" title="Preview is draft-only">
              Select any preview element to jump to its typed setting. The customiser writes only validated typed settings, theme template choices and registered block trees — never raw CSS or code.
            </Banner>
          </div>
        </div>
      </div>
    </AdminShell>
  );

  function setDraftAnimation(v: string) {
    setDraftValue("animation", "animation", v);
  }
}

/* mini site preview re-using the live token system (draft scope) */
function MiniSitePreview() {
  const { designDraft } = useApp();
  const vars = React.useMemo(() => designToVars(designDraft), [designDraft]);

  return (
    <div className="preview-frame" style={vars as React.CSSProperties}>
      <div className="flex items-center gap-3 border-b px-4 py-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))", fontSize: 13 }}>R</span>
        <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Riverside Alumni</span>
        <span className="ml-auto hidden gap-3 text-[12px] font-semibold sm:flex" style={{ color: "var(--st-text-2)" }}>
          {["Directory", "Jobs", "Events"].map((n) => <span key={n} className="cursor-pointer hover:underline" style={{ color: "var(--st-link)" }}>{n}</span>)}
        </span>
        <span className="rounded-full px-3 py-1 text-[11.5px] font-bold text-white" style={{ background: "var(--st-accent)" }}>Sign in</span>
      </div>
      <div className="px-[var(--st-gutter)] py-[var(--st-section-gap)]">
        <div className="rounded-[var(--st-radius-card)] border p-[var(--st-card-pad)]" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)", boxShadow: "var(--st-shadow)" }}>
          <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>Featured</span>
          <h1 className="mt-2.5 font-bold leading-tight" style={{ color: "var(--st-text)", fontSize: `calc(var(--st-size-base) * var(--st-size-scale) * 1.5)` }}>Making space for makers on the harbour</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>Workshops, exhibitions and a working studio community — run by members, for members, since 2024.</p>
          <div className="mt-3.5 flex gap-2">
            <span className="rounded-[var(--st-radius-ctl)] px-3.5 py-2 text-[12.5px] font-bold text-white" style={{ background: "var(--st-accent)" }}>Explore workshops</span>
            <span className="rounded-[var(--st-radius-ctl)] border px-3.5 py-2 text-[12.5px] font-bold" style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text)" }}>Membership</span>
          </div>
        </div>
        <div className="mt-[var(--st-comp-gap)] grid gap-[var(--st-comp-gap)] sm:grid-cols-2">
          {[["Autumn printmaking workshops", "Six-week evening courses…"], ["Member stories: boatbuilder", "Twenty years on the water…"]].map(([t, e]) => (
            <div key={t} className="rounded-[var(--st-radius-card)] border p-[var(--st-card-pad)]" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
              <div className="h-20 rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)" }} />
              <p className="mt-2.5 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{t}</p>
              <p className="mt-1 text-[12px]" style={{ color: "var(--st-text-2)" }}>{e}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t px-4 py-3 text-[11.5px]" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)", color: "var(--st-muted)" }}>
        © 2026 Riverside University Alumni Association · typed preview
      </div>
    </div>
  );
}

export const __cusUnused = { Eye, Monitor, Smartphone, Tablet, Palette, X };
