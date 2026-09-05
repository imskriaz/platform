"use client";

import React, { useState } from "react";
import { Check, ChevronRight, Monitor, Moon, Sun } from "lucide-react";
import { useApp, scopesFor } from "./store";
import { Avatar, Banner, Btn, Card, Checkbox, Field, OtpCells, PasswordInput, Pill, Progress, Radio, Rating, SegTabs, Select, Slider, StatusPill, Tabs, TextInput, Textarea, Toggle, cx, money } from "./ui";
import { BadgeCount } from "./site-shell";
import { SiteShell } from "./site-shell";

/* =================== DESIGN SYSTEM PAGE =================== */

const SWATCHES: { group: string; items: { label: string; cssVar: string; role: string }[] }[] = [
  { group: "Core surfaces", items: [
    { label: "Page", cssVar: "--st-page", role: "App background" },
    { label: "Surface", cssVar: "--st-surface", role: "Cards, panels, bars" },
    { label: "Surface 2", cssVar: "--st-surface-2", role: "Quiet fills, table heads" },
  ]},
  { group: "Text", items: [
    { label: "Primary text", cssVar: "--st-text", role: "Body & headings" },
    { label: "Secondary text", cssVar: "--st-text-2", role: "Supporting copy" },
    { label: "Muted text", cssVar: "--st-muted", role: "Meta, placeholders" },
  ]},
  { group: "Brand & semantics", items: [
    { label: "Accent", cssVar: "--st-accent", role: "Primary actions, links" },
    { label: "Accent strong", cssVar: "--st-accent-strong", role: "Hover / emphasis" },
    { label: "Accent subtle", cssVar: "--st-accent-subtle", role: "Selected rows, chips" },
    { label: "Danger", cssVar: "--st-danger", role: "Destructive, errors" },
    { label: "Warning", cssVar: "--st-warning-dot", role: "Attention, pending" },
    { label: "Success", cssVar: "--st-success-dot", role: "Done, approved" },
  ]},
  { group: "Lines", items: [
    { label: "Border", cssVar: "--st-border", role: "Dividers, cards" },
    { label: "Border strong", cssVar: "--st-border-strong", role: "Inputs, emphasis" },
  ]},
];

export function DesignSystemScreen() {
  const { navigate, appearance, setAppearance, designSaved } = useApp();
  const [tab, setTab] = useState<"tokens" | "type" | "components" | "states">("tokens");
  const counter = { label: "Semantic role", value: "Single source of truth" };

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[24px] font-bold" style={{ color: "var(--st-text)" }}>Design system</h1>
              <Pill tone="accent" dot>Typed Site Design System</Pill>
            </div>
            <p className="mt-1.5 max-w-2xl text-[13.5px]" style={{ color: "var(--st-text-2)" }}>
              One semantic system drives the public theme, member surfaces and the admin accents. Changing values in the
              Customiser re-skins every screen below — {Object.keys(designSaved).length > 0 ? "custom values are active right now" : "defaults are active right now"}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegTabs ariaLabel="Appearance" tabs={[{ key: "light", label: "Light" }, { key: "dark", label: "Dark" }, { key: "system", label: "System" }]} value={appearance} onChange={setAppearance as never} />
            <Btn variant="secondary" size="sm" icon={<Monitor size={13} aria-hidden />} onClick={() => navigate("/admin/customiser")}>Open customiser</Btn>
          </div>
        </div>

        <Tabs ariaLabel="Design system sections" value={tab} onChange={setTab} tabs={[
          { key: "tokens", label: "Colour tokens" },
          { key: "type", label: "Typography & geometry" },
          { key: "components", label: "Components" },
          { key: "states", label: "States & matrix" },
        ]} />

        {tab === "tokens" && (
          <div className="flex flex-col gap-4">
            {SWATCHES.map((g) => (
              <Card key={g.group}>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{g.group}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {g.items.map((s) => (
                    <div key={s.label}>
                      <div className="h-16 rounded-[var(--st-radius-ctl)] border" style={{ background: `var(${s.cssVar})`, borderColor: "var(--st-border)" }} />
                      <p className="mt-1.5 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{s.label}</p>
                      <p className="text-[11px]" style={{ color: "var(--st-muted)" }}>{s.role}</p>
                      <p className="font-mono-technical text-[10.5px]" style={{ color: "var(--st-text-2)" }}>{s.cssVar}</p>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
            <Banner tone="info" title={counter.label}>{counter.value} — these swatches are live components, not images: they re-render when the customiser saves or appearance changes.</Banner>
          </div>
        )}

        {tab === "type" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Type scale (base × scale)</p>
              <div className="mt-3 flex flex-col gap-3">
                {[
                  ["Display / H1", "calc(var(--st-size-base) × scale² × 1.5)", 26], ["H2", "scale²", 21], ["H3", "scale", 17],
                  ["Body", "base", 15], ["Small", "0.87×base", 13], ["Meta", "0.8×base", 12],
                ].map(([label, formula, px]) => (
                  <div key={label as string} className="flex items-baseline gap-4 border-b pb-2 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                    <span style={{ color: "var(--st-text)", fontSize: px as number, fontWeight: (px as number) > 16 ? 700 : 500, lineHeight: "var(--st-line-height)" }} className="min-w-0 flex-1 truncate">Alumni communities, accountable finance</span>
                    <span className="text-right">
                      <span className="block text-[11.5px] font-bold" style={{ color: "var(--st-text-2)" }}>{label}</span>
                      <span className="font-mono-technical block text-[10.5px]" style={{ color: "var(--st-muted)" }}>{formula} ≈ {px}px</span>
                    </span>
                  </div>
                ))}
                <div>
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Technical values — DM Mono</p>
                  <p className="mt-1.5 font-mono-technical text-[14px]" style={{ color: "var(--st-text)" }}>INV-2026-0412 · k-8801 · BDT 4,000 · 2005</p>
                </div>
              </div>
            </Card>
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Geometry & spacing</p>
              <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
                {[
                  ["Content width", "var(--st-content-w)", "1160px"], ["Wide canvas", "var(--st-wide-w)", "1440px"],
                  ["Header height", "var(--st-header-h)", "64px"], ["Card padding", "var(--st-card-pad)", "20px"],
                  ["Control height", "var(--st-ctl-h)", "36px (44 touch)"], ["Control radius", "var(--st-radius-ctl)", "8px"],
                  ["Card radius", "var(--st-radius-card)", "12px"], ["Focus ring", "var(--st-focus-w)", "3px"],
                ].map(([label, v, def]) => (
                  <div key={label} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>{label}</p>
                    <p className="font-mono-technical text-[11.5px]" style={{ color: "var(--st-text-2)" }}>{v}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <span aria-hidden className="h-1.5 rounded-full" style={{ background: "var(--st-accent)", width: v.includes("1440") ? "100%" : v.includes("1160") ? "78%" : v.includes("44") ? "60%" : "38%" }} />
                      <span className="text-[10.5px]" style={{ color: "var(--st-muted)" }}>{def}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4">
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Motion</p>
                <div className="mt-2 flex items-center gap-3">
                  <Btn variant="secondary" size="sm">Hover me</Btn>
                  <span className="font-mono-technical text-[11.5px]" style={{ color: "var(--st-text-2)" }}>--st-duration = 160ms · reduced-motion respected</span>
                </div>
              </div>
            </Card>
          </div>
        )}

        {tab === "components" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Buttons — variants & states</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn variant="primary">Primary</Btn>
                <Btn variant="secondary">Secondary</Btn>
                <Btn variant="quiet">Quiet</Btn>
                <Btn variant="ghost-accent">Ghost accent</Btn>
                <Btn variant="danger">Danger</Btn>
                <Btn variant="primary" disabled>Disabled</Btn>
                <Btn variant="primary" loading>Loading</Btn>
              </div>
            </Card>
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Pills & status</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <StatusPill status="published" /><StatusPill status="draft" /><StatusPill status="scheduled" /><StatusPill status="pending" />
                <StatusPill status="failed" /><StatusPill status="approved" /><StatusPill status="expiring" /><StatusPill status="inactive" />
                <StatusPill status="running" /><StatusPill status="offer" /><StatusPill status="interview" /><StatusPill status="appointed" />
              </div>
            </Card>
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Inputs</p>
              <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
                <Field label="Text" htmlFor="ds-text" hint="Standard input."><TextInput id="ds-text" placeholder="Placeholder" /></Field>
                <Field label="Select" htmlFor="ds-select"><Select id="ds-select"><option>Option A</option><option>Option B</option></Select></Field>
                <Field label="Search" htmlFor="ds-search"><TextInput id="ds-search" placeholder="Search…" /></Field>
                <Field label="Invalid" htmlFor="ds-bad" error="Enter a valid email address"><TextInput id="ds-bad" defaultValue="not-an-email" invalid /></Field>
                <Field label="Password" htmlFor="ds-pw"><PasswordInput id="ds-pw" placeholder="Password with reveal" /></Field>
                <div><p className="mb-1.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>One-time code</p><OtpCells value="" onChange={() => undefined} /></div>
                <div className="sm:col-span-2"><Field label="Textarea" htmlFor="ds-ta"><Textarea id="ds-ta" placeholder="Multi-line…" /></Field></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-5">
                <Checkbox label="Checkbox" defaultChecked />
                <Radio label="Radio" name="ds-r" defaultChecked />
                <Toggle checked label="Toggle" onChange={() => undefined} />
                <Rating value={4} count={12} />
              </div>
            </Card>
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Selection & progress</p>
              <div className="mt-3 flex flex-col gap-4">
                <div><p className="mb-1.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Slider — spacing scale</p><Slider value={24} min={12} max={40} suffix="px" onChange={() => undefined} /></div>
                <div><p className="mb-1.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Progress bars</p><div className="flex flex-col gap-2"><Progress value={35} /><Progress value={70} tone="warning" /><Progress value={100} tone="success" /></div></div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="relative inline-flex"><Btn variant="secondary" size="sm">Notifications</Btn><BadgeCount>7</BadgeCount></span>
                  <Avatar name="Sofia Jensen" hue={52} size={40} />
                  <Avatar name="Priya Rahman" hue={12} size={32} />
                  <Avatar name="Dev Patel" hue={210} size={28} />
                  <span className="flex -space-x-2">{[12, 205, 52, 265].map((h) => <Avatar key={h} name="A" hue={h} size={26} ring />)}</span>
                  <Pill tone="accent" dot>Platinum · 2,380 pts</Pill>
                </div>
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Notices, skeletons & money</p>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <Banner tone="info" title="Info">Delivery provider timeout — retry queued.</Banner>
                <Banner tone="success" title="Saved quietly">Draft saved at 14:02.</Banner>
                <Banner tone="warning" title="Another revision detected">Compare, reload or keep yours.</Banner>
                <Banner tone="danger" title="Request failed">Nothing was changed. Retry is safe.</Banner>
                <div className="flex flex-col gap-2 lg:col-span-2">
                  <div className="skeleton h-4 w-2/5" /><div className="skeleton h-4 w-3/5" /><div className="skeleton h-4 w-1/3" />
                  <p className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(1842600)} — ledger format</p>
                </div>
              </div>
            </Card>
          </div>
        )}

        {tab === "states" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">State matrix — every template</p>
              <div className="mt-3 flex flex-col">
                {[
                  ["Loading", "Skeleton rows with aria-busy status", "skeleton"],
                  ["Empty", "One useful next action, no dead ends", "quiet"],
                  ["Active/selected", "Accent-tinted row + left-item dot", "accent"],
                  ["Permission denied", "Names the missing capability, offers persona switch", "warning"],
                  ["Validation error", "Field-level message + summary banner", "danger"],
                  ["Recoverable error", "Retry button, data unchanged", "danger"],
                  ["Dependency unavailable", "Names the missing provider/plugin", "warning"],
                  ["Concurrency conflict", "Compare / reload / keep decision", "warning"],
                  ["Unsaved & saving", "Dirty pill + saving pill + saved pill", "warning"],
                  ["Quiet success", "Inline confirmation, reversible work", "success"],
                  ["Destructive confirm", "Typed consequences before acting", "danger"],
                  ["No search results", "Suggests clearing filters", "quiet"],
                ].map(([state, behavior, tone], i) => (
                  <div key={state} className={cx("flex items-center gap-3 border-b py-2.5 last:border-0", i > 0 && "border-t")} style={{ borderColor: "var(--st-border)" }}>
                    <Pill tone={tone as never} dot>{state}</Pill>
                    <span className="min-w-0 flex-1 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{behavior}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Localisation & stress</p>
              <div className="mt-3 flex flex-col gap-3.5">
                <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Long English label (button stress)</p>
                  <div className="mt-2 flex flex-wrap gap-2"><Btn variant="primary" size="sm">Request a video call with this member</Btn><Btn variant="secondary" size="sm">Approve membership in bulk after review</Btn></div>
                </div>
                <div className="rounded-[var(--st-radius-ctl)] border p-3 bangla" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Bangla stress case</p>
                  <p className="mt-1.5 text-[14px]" style={{ color: "var(--st-text)" }}>শরৎ মৌসুমে ছাপচিত্র কর্মশালার নিবন্ধন শুরু — সদস্যতা নবায়নের শেষ তারিখ ১৪ সেপ্টেম্বর।</p>
                  <p className="mt-1.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>প্রোফাইল ভিজিটর, পয়েন্ট ও লেভেল — সব একই ডিজাইন সিস্টেম থেকে।</p>
                  <div className="mt-2 flex flex-wrap gap-2"><Btn variant="primary" size="sm">নিশ্চিত করুন</Btn><Pill tone="warning" dot>অনুবাদ ফলব্যাক</Pill></div>
                </div>
                <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Fallback contract</p>
                  <p className="mt-1.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>Missing translations show the primary language as an explicit, read-only fallback marked <Pill tone="warning">bn ↩</Pill> until the user saves the translation. Nothing is silently copied or detached.</p>
                </div>
                <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Appearance parity</p>
                  <p className="mt-1.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>system / light / dark use one semantic palette — {appearance} is active. <button type="button" className="font-semibold underline" style={{ color: "var(--st-link)" }} onClick={() => setAppearance(appearance === "dark" ? "light" : "dark")}>Toggle now</button></p>
                </div>
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Accessibility contract</p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  "Skip-to-content on every shell", "Visible 3px focus ring on all controls", "44×44px minimum touch targets",
                  "Status never by colour alone (dot + text)", "Dialogs trap focus and close on Esc", "Tables become cards on mobile",
                  "aria-current on nav and tabs", "aria-busy on loading regions", "Reduced-motion honoured globally",
                ].map((s) => (
                  <div key={s} className="flex items-start gap-2 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>
                    <Check size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-success)" }} /> {s}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    </SiteShell>
  );
}

export const __dsUnused = { ChevronRight, Moon, Sun, scopesFor };
