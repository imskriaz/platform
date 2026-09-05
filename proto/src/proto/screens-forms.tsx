"use client";

/* Advanced form system — builder, runtime, submissions and the public form page.
   One typed contract: FormDef → pages → fields (repeaters nest child fields).
   The runtime engine renders any FormDef with live conditional logic, autosuggest,
   object pickers, repeaters and member auto-populate. */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft, ArrowLeft, ArrowRight, Calendar, Check, ChevronDown, ChevronUp, CircleDot, Copy,
  Database, Eye, FileText, GripVertical, Hash, Heading1, Layers, Link2, List, ListChecks, Mail,
  Minus, Paperclip, Phone, Plus, Repeat2, Save, Send, Settings2, ShieldCheck, SlidersHorizontal,
  Sparkles, SquareCheck, Star, Trash2, Type, Users, X, Zap,
} from "lucide-react";
import { useApp } from "./store";
import { AdminShell, AdminPage } from "./admin-shell";
import {
  Avatar, Banner, Btn, Card, Checkbox, ConfirmDialog, Divider, EmptyState, Field, IconButton,
  Menu, MenuItem, Modal, Pill, Progress, Radio, Rating, SegTabs, Select, StatusPill, TextInput,
  Textarea, Toggle, Tooltip, cx, inputBase,
} from "./ui";
import { DataTable, type Column } from "./table";
import { SiteShell } from "./site-shell";
import { companies as allCompanies, jobs as allJobs } from "./data";
import { NotFoundScreen } from "./screens-governance";
import {
  newFormField, newFormPage,
  type ConditionOp, type FieldType, type FormDatasource, type FormDef, type FormFieldDef,
  type FormPage, type FormSettings,
} from "./types";
import type { Member } from "./types";

/* ---------------- field type metadata ---------------- */

interface TypeMeta { label: string; icon: React.ElementType; group: "basic" | "choice" | "advanced" | "layout"; hint: string }

export const FIELD_TYPES: Record<FieldType, TypeMeta> = {
  text: { label: "Text", icon: Type, group: "basic", hint: "Single-line answer" },
  email: { label: "Email", icon: Mail, group: "basic", hint: "Validated email address" },
  phone: { label: "Phone", icon: Phone, group: "basic", hint: "Phone with dial codes" },
  number: { label: "Number", icon: Hash, group: "basic", hint: "Numeric with min/max" },
  date: { label: "Date", icon: Calendar, group: "basic", hint: "Date picker" },
  url: { label: "Link", icon: Link2, group: "basic", hint: "URL with format check" },
  textarea: { label: "Paragraph", icon: AlignLeft, group: "basic", hint: "Multi-line answer" },
  select: { label: "Dropdown", icon: ChevronDown, group: "choice", hint: "Pick one from a list" },
  radio: { label: "Single choice", icon: CircleDot, group: "choice", hint: "Radio buttons" },
  checkbox: { label: "Checkbox", icon: SquareCheck, group: "choice", hint: "One toggle" },
  "checkbox-group": { label: "Multi choice", icon: ListChecks, group: "choice", hint: "Pick many" },
  consent: { label: "Consent", icon: ShieldCheck, group: "choice", hint: "Required agreement" },
  autosuggest: { label: "Autosuggest", icon: Sparkles, group: "advanced", hint: "Types with live suggestions" },
  object: { label: "Linked object", icon: Database, group: "advanced", hint: "Pick a member, company, job…" },
  file: { label: "File upload", icon: Paperclip, group: "advanced", hint: "PDF, images, docs" },
  rating: { label: "Rating", icon: Star, group: "advanced", hint: "1–5 stars" },
  scale: { label: "Scale", icon: SlidersHorizontal, group: "advanced", hint: "1–N segmented scale" },
  repeater: { label: "Repeater", icon: Repeat2, group: "layout", hint: "Repeat a group of fields" },
  heading: { label: "Heading", icon: Heading1, group: "layout", hint: "Section label" },
  divider: { label: "Divider", icon: Minus, group: "layout", hint: "Visual separator" },
};

const PALETTE_GROUPS: { key: TypeMeta["group"]; label: string }[] = [
  { key: "basic", label: "Basic fields" },
  { key: "choice", label: "Choice fields" },
  { key: "advanced", label: "Advanced fields" },
  { key: "layout", label: "Layout blocks" },
];

/* ---------------- datasources ---------------- */

interface DsItem { id: string; title: string; sub: string; hue: number; to: string }

export const DATASOURCE_LABELS: Record<FormDatasource, string> = {
  members: "Members directory",
  companies: "Companies directory",
  jobs: "Jobs board",
  events: "Events",
  groups: "Groups",
  cities: "Cities (from members)",
};

export const AUTOFILL_PROPERTIES: { key: string; label: string; pick: (m: Member) => string }[] = [
  { key: "name", label: "Member · name", pick: (m) => m.name },
  { key: "email", label: "Member · email", pick: (m) => m.email },
  { key: "phone", label: "Member · phone", pick: (m) => m.phone },
  { key: "city", label: "Member · city", pick: (m) => m.city },
  { key: "country", label: "Member · country", pick: (m) => m.country },
  { key: "company", label: "Member · company", pick: (m) => m.company },
  { key: "roleTitle", label: "Member · job title", pick: (m) => m.roleTitle },
  { key: "batch", label: "Member · batch", pick: (m) => m.batch },
  { key: "dept", label: "Member · department", pick: (m) => m.dept },
];

export const LINKABLE_PROPERTIES: Record<FormDatasource, string[]> = {
  members: ["name", "headline", "company", "city", "phone"],
  companies: ["name", "industry", "location"],
  jobs: ["title", "company", "location"],
  events: ["title", "date"],
  groups: ["name"],
  cities: ["title"],
};

function useDatasource(kind?: FormDatasource): DsItem[] {
  const { memberList, eventList, groupList } = useApp();
  return useMemo<DsItem[]>(() => {
    switch (kind) {
      case "members": return memberList.map((m) => ({ id: m.id, title: m.name, sub: `${m.headline} · ${m.city}`, hue: m.hue, to: `/member/${m.id}` }));
      case "companies": return allCompanies.map((c) => ({ id: c.id, title: c.name, sub: `${c.kind === "vendor" ? "Vendor" : c.kind === "institute" ? "Institute" : "Company"} · ${c.city}`, hue: c.hue, to: `/companies/${c.id}` }));
      case "jobs": return allJobs.map((j) => ({ id: j.id, title: j.designation, sub: `${j.industry} · ${j.location}`, hue: 212, to: `/jobs/${j.id}` }));
      case "events": return eventList.map((e) => ({ id: e.id, title: e.title, sub: e.date, hue: 24, to: "/events" }));
      case "groups": return groupList.map((g) => ({ id: g.id, title: g.name, sub: `${g.members} members · ${g.activity}`, hue: g.hue, to: "/network/groups" }));
      case "cities": return [...new Set(memberList.map((m) => m.city))].sort().map((c) => ({ id: c, title: c, sub: "City", hue: 196, to: "/directory" }));
      default: return [];
    }
  }, [kind, memberList, eventList, groupList]);
}

/* ---------------- conditional logic engine ---------------- */

export function evalCondition(cond: FormFieldDef["conditional"], values: Record<string, string>): boolean {
  if (!cond || cond.rules.length === 0) return true;
  const results = cond.rules.map((r) => {
    const v = (values[r.field] ?? "").trim();
    switch (r.op) {
      case "equals": return v === r.value;
      case "not-equals": return v !== r.value;
      case "contains": return v.split(",").map((s) => s.trim()).includes(r.value) || v.toLowerCase().includes(r.value.toLowerCase());
      case "filled": return v !== "";
      case "empty": return v === "";
      default: return true;
    }
  });
  return cond.logic === "and" ? results.every(Boolean) : results.some(Boolean);
}

const CONDITION_OPS: { key: ConditionOp; label: string; needsValue: boolean }[] = [
  { key: "equals", label: "is equal to", needsValue: true },
  { key: "not-equals", label: "is not equal to", needsValue: true },
  { key: "contains", label: "includes", needsValue: true },
  { key: "filled", label: "is filled in", needsValue: false },
  { key: "empty", label: "is empty", needsValue: false },
];

/* ---------------- runtime: single field renderer ---------------- */

interface RuntimeCtx {
  values: Record<string, string>;
  setValue: (id: string, v: string) => void;
  rows: Record<string, number>;
  addRow: (id: string, min: number, max: number) => void;
  removeRow: (id: string, min: number) => void;
  errors: Record<string, string>;
  showErrors: boolean;
  theme: FormSettings["theme"];
  previewMode: boolean;
}

function AutosuggestBox({ field, ctx }: { field: FormFieldDef; ctx: RuntimeCtx }) {
  const list = useDatasource(field.source?.datasource);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const value = ctx.values[field.id] ?? "";
  const trimmed = value.trim().toLowerCase();
  const hits = trimmed ? list.filter((d) => d.title.toLowerCase().includes(trimmed) || d.sub.toLowerCase().includes(trimmed)).slice(0, 7) : list.slice(0, 7);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <Sparkles size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--st-accent)" }} />
        <input
          type="text" role="combobox" aria-expanded={open} aria-controls="autosuggest-panel" aria-label={field.label}
          value={value} placeholder={field.placeholder ?? "Type to search…"}
          onChange={(e) => { ctx.setValue(field.id, e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          className={cx(inputBase, "h-10 pl-9", ctx.showErrors && ctx.errors[field.id] && "border-[var(--st-danger)]")}
        />
      </div>
      {open && hits.length > 0 && (
        <div id="autosuggest-panel" role="listbox" aria-label="Suggestions"
          className="anim-pop absolute z-30 mt-1 w-full overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          {hits.map((d) => (
            <button key={d.id} type="button" role="option" aria-selected={d.title === value}
              onClick={() => { ctx.setValue(field.id, d.title); setOpen(false); }}
              className="t-anim flex w-full items-center gap-2.5 border-b px-3 py-2 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={d.title} hue={d.hue} size={26} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{d.title}</span>
                <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{d.sub}</span>
              </span>
              {d.title === value && <Check size={14} aria-hidden style={{ color: "var(--st-accent)" }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ObjectPicker({ field, ctx }: { field: FormFieldDef; ctx: RuntimeCtx }) {
  const list = useDatasource(field.source?.datasource);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const selected = list.find((d) => d.title === (ctx.values[field.id] ?? ""));
  const { navigate } = useApp();

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const trimmed = q.trim().toLowerCase();
  const hits = trimmed ? list.filter((d) => d.title.toLowerCase().includes(trimmed) || d.sub.toLowerCase().includes(trimmed)).slice(0, 8) : list.slice(0, 8);

  return (
    <div ref={boxRef}>
      {selected ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }}>
          <Avatar name={selected.title} hue={selected.hue} size={34} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{selected.title}</span>
            <span className="block truncate text-[12px] text-[var(--st-text-2)]">{selected.sub}</span>
          </span>
          <span className="flex items-center gap-1">
            <Btn variant="quiet" size="sm" onClick={() => navigate(selected.to)}>View</Btn>
            <IconButton label={`Clear ${field.label}`} onClick={() => ctx.setValue(field.id, "")}><X size={14} aria-hidden /></IconButton>
          </span>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Pick ${field.label}`}
          className={cx("t-anim flex w-full items-center gap-2.5 rounded-[var(--st-radius-ctl)] border border-dashed p-2.5 text-left hover:border-[var(--st-accent)]",
            ctx.showErrors && ctx.errors[field.id] && "border-[var(--st-danger)]")}
          style={{ borderColor: ctx.showErrors && ctx.errors[field.id] ? "var(--st-danger)" : "var(--st-border-strong)" }}>
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}><Database size={15} /></span>
          <span className="min-w-0 flex-1 text-[13px] font-medium" style={{ color: "var(--st-text-2)" }}>{field.placeholder ?? "Search and pick…"}</span>
          <ChevronDown size={15} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
        </button>
      )}
      {open && (
        <Modal open={open} onClose={() => setOpen(false)} title={field.label} description="Search the directory and pick one entry — the answer links to that object." size="md"
          footer={<Btn variant="quiet" onClick={() => setOpen(false)}>Cancel</Btn>}>
          <div className="flex flex-col gap-3">
            <div className="relative">
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label={`Search ${field.label} options`}
                className={cx(inputBase, "h-10 pl-9")} autoFocus />
              <Users size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            </div>
            <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
              {hits.map((d) => (
                <button key={d.id} type="button" onClick={() => { ctx.setValue(field.id, d.title); setOpen(false); }}
                  className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-2.5 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
                  <Avatar name={d.title} hue={d.hue} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{d.title}</span>
                    <span className="block truncate text-[12px] text-[var(--st-text-2)]">{d.sub}</span>
                  </span>
                </button>
              ))}
              {hits.length === 0 && <p className="py-4 text-center text-[13px] text-[var(--st-text-2)]">No matches.</p>}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function RepeaterField({ field, ctx }: { field: FormFieldDef; ctx: RuntimeCtx }) {
  const conf = field.repeater ?? { min: 1, max: 5, addLabel: "Add another", itemLabel: "Entry" };
  const count = ctx.rows[field.id] ?? conf.min;
  const err = ctx.showErrors ? ctx.errors[field.id] : undefined;
  return (
    <div className="flex flex-col gap-2.5">
      {Array.from({ length: count }).map((_, r) => (
        <div key={r} className="rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: err ? "var(--st-danger)" : "var(--st-border)", background: "var(--st-surface-2)" }}>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: "var(--st-text-2)" }}>
              <Layers size={13} aria-hidden style={{ color: "var(--st-accent)" }} />
              {conf.itemLabel} {r + 1}
            </p>
            {count > conf.min && (
              <IconButton label={`Remove ${conf.itemLabel} ${r + 1}`} onClick={() => ctx.removeRow(field.id, conf.min)}><Trash2 size={13} aria-hidden /></IconButton>
            )}
          </div>
          <div className="grid grid-cols-6 gap-3">
            {(field.fields ?? []).map((child) => {
              const key = `${field.id}.${r}.${child.id}`;
              const childCtx: RuntimeCtx = {
                ...ctx,
                values: { ...ctx.values, [child.id]: ctx.values[key] ?? "" },
                setValue: (id, v) => ctx.setValue(key, v),
                errors: { ...ctx.errors, [child.id]: ctx.errors[key] ?? "" },
              };
              return <FieldControl key={child.id} field={child} ctx={childCtx} />;
            })}
          </div>
        </div>
      ))}
      {err && <p className="text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}
      <div className="flex items-center gap-2">
        {count < conf.max && <Btn variant="secondary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => ctx.addRow(field.id, conf.min, conf.max)}>{conf.addLabel}</Btn>}
        <span className="text-[11.5px] text-[var(--st-muted)]">{count} of {conf.max} · at least {conf.min}</span>
      </div>
    </div>
  );
}

function FieldControl({ field, ctx }: { field: FormFieldDef; ctx: RuntimeCtx }) {
  const value = ctx.values[field.id] ?? "";
  const err = ctx.showErrors ? ctx.errors[field.id] : undefined;
  const invalid = err ? "border-[var(--st-danger)]" : "";
  const span = field.width === "third" ? "col-span-6 sm:col-span-2" : field.width === "half" ? "col-span-6 sm:col-span-3" : "col-span-6";
  const conversational = ctx.theme === "conversational";

  if (field.type === "heading") {
    return (
      <div className={`${span} pt-2`}>
        <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{field.label}</p>
        {field.help && <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{field.help}</p>}
      </div>
    );
  }
  if (field.type === "divider") {
    return <div className={`${span} py-1.5`}><Divider /></div>;
  }
  if (field.type === "repeater") {
    return <div className={span}><FieldLabel field={field} /><RepeaterField field={field} ctx={ctx} /></div>;
  }

  const control = (() => {
    switch (field.type) {
      case "textarea":
        return <Textarea rows={field.rows ?? 3} value={value} placeholder={field.placeholder} aria-label={field.label}
          onChange={(e) => ctx.setValue(field.id, e.target.value)} className={field.variant === "line" ? "rounded-none border-x-0 border-t-0" : ""} />;
      case "select":
        return (
          <select value={value} aria-label={field.label} onChange={(e) => ctx.setValue(field.id, e.target.value)}
            className={cx(inputBase, "h-10 cursor-pointer", invalid)}>
            <option value="">{field.placeholder ?? "Choose…"}</option>
            {(field.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        );
      case "radio":
        return (
          <div className="flex flex-col gap-2">
            {(field.options ?? []).map((o) => (
              <label key={o} className="t-anim flex cursor-pointer items-center gap-2.5">
                <input type="radio" name={field.id} value={o} checked={value === o} onChange={() => ctx.setValue(field.id, o)} className="h-4 w-4 accent-[var(--st-accent)]" />
                <span className="text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{o}</span>
              </label>
            ))}
            {err && <p className="text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}
          </div>
        );
      case "checkbox-group":
        return (
          <div className="flex flex-wrap gap-2">
            {(field.options ?? []).map((o) => {
              const parts = value ? value.split(",").map((s) => s.trim()) : [];
              const on = parts.includes(o);
              return (
                <button key={o} type="button" role="checkbox" aria-checked={on} onClick={() => {
                  const next = on ? parts.filter((p) => p !== o) : [...parts, o];
                  ctx.setValue(field.id, next.join(", "));
                }}
                  className={cx("t-anim rounded-full border px-3.5 py-1.5 text-[13px] font-semibold")}
                  style={on
                    ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                    : { borderColor: err ? "var(--st-danger)" : "var(--st-border-strong)", color: "var(--st-text-2)" }}>
                  {on && <Check size={12} aria-hidden className="mr-1 inline" />}{o}
                </button>
              );
            })}
            {err && <p className="w-full text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}
          </div>
        );
      case "checkbox":
      case "consent":
        return (
          <div className="flex flex-col gap-1">
            <Checkbox label={<span className="text-[13px] leading-relaxed" style={{ color: "var(--st-text)" }}>{field.type === "consent" ? field.label : field.label}</span>}
              checked={value === "yes"} onChange={(v) => ctx.setValue(field.id, v ? "yes" : "")} />
            {err && <p className="text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}
          </div>
        );
      case "rating":
        return <div className="flex flex-col gap-1"><Rating value={Number(value) || 0} onChange={(v) => ctx.setValue(field.id, String(v))} size={22} />{err && <p className="text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}</div>;
      case "scale":
        return (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: (field.max ?? 5) - (field.min ?? 1) + 1 }).map((_, i) => {
                const n = (field.min ?? 1) + i;
                return (
                  <button key={n} type="button" aria-label={`${n}`} onClick={() => ctx.setValue(field.id, String(n))}
                    className="t-anim h-9 w-9 rounded-[var(--st-radius-ctl)] border text-[13px] font-bold"
                    style={String(n) === value
                      ? { borderColor: "var(--st-accent)", background: "var(--st-accent)", color: "#fff" }
                      : { borderColor: err ? "var(--st-danger)" : "var(--st-border-strong)", color: "var(--st-text-2)" }}>
                    {n}
                  </button>
                );
              })}
            </div>
            {err && <p className="text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}
          </div>
        );
      case "file":
        return (
          <button type="button" onClick={() => ctx.setValue(field.id, value ? "" : "portfolio-final.pdf · 1.2 MB")}
            className={cx("t-anim flex w-full items-center gap-2.5 rounded-[var(--st-radius-ctl)] border border-dashed p-3 text-left hover:border-[var(--st-accent)]")}
            style={{ borderColor: err ? "var(--st-danger)" : "var(--st-border-strong)" }}>
            <Paperclip size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold" style={{ color: value ? "var(--st-text)" : "var(--st-text-2)" }}>{value || (field.placeholder ?? "Attach a file…")}</span>
              {!value && field.help && <span className="block text-[11.5px] text-[var(--st-muted)]">{field.help}</span>}
            </span>
            {value && <IconButton label="Remove file" onClick={() => ctx.setValue(field.id, "")}><X size={13} aria-hidden /></IconButton>}
          </button>
        );
      case "autosuggest":
        return <AutosuggestBox field={field} ctx={ctx} />;
      case "object":
        return <ObjectPicker field={field} ctx={ctx} />;
      default:
        return (
          <div className="flex flex-col gap-1">
            <input
              type={field.type === "email" ? "email" : field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "url" ? "url" : "text"}
              value={value} placeholder={field.placeholder} aria-label={field.label}
              min={field.min} max={field.max}
              onChange={(e) => ctx.setValue(field.id, e.target.value)}
              className={cx(inputBase, "h-10", conversational && "rounded-none border-x-0 border-t-0 !bg-transparent text-[15px]", invalid)}
            />
            {err && <p className="text-[12px] font-semibold" style={{ color: "var(--st-danger)" }}>{err}</p>}
          </div>
        );
    }
  })();

  if (field.type === "checkbox" || field.type === "consent") {
    return <div className={span}>{control}</div>;
  }

  return (
    <div className={span}>
      <FieldLabel field={field} />
      {control}
    </div>
  );
}

function FieldLabel({ field }: { field: FormFieldDef }) {
  const conversationalQ = field.help?.startsWith("q:") ? field.help.slice(2) : null;
  return (
    <label className="mb-1.5 block">
      <span className={cx("font-semibold", conversationalQ ? "text-[15px]" : "text-[13px]")} style={{ color: "var(--st-text)" }}>
        {field.label}{field.required && <span aria-hidden className="ml-1" style={{ color: "var(--st-danger)" }}>*</span>}
      </span>
      {field.help && !conversationalQ && <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--st-text-2)]">{field.help}</span>}
      {conversationalQ && <span className="mt-0.5 block text-[12.5px] leading-snug text-[var(--st-text-2)]">{conversationalQ}</span>}
      {field.source?.autofill && (
        <span className="ml-1.5 inline-flex items-center gap-1 align-middle text-[10.5px] font-bold text-[var(--st-accent)]"><Zap size={10} aria-hidden /> auto-fills from profile</span>
      )}
    </label>
  );
}

/* ---------------- runtime: the form engine ---------------- */

/** All fields flattened (repeater children included) — used for validation + submission values. */
export function flattenFields(pages: FormPage[]): FormFieldDef[] {
  const out: FormFieldDef[] = [];
  pages.forEach((p) => p.fields.forEach((f) => {
    out.push(f);
    (f.fields ?? []).forEach((c) => out.push(c));
  }));
  return out;
}

export function fieldById(pages: FormPage[], id: string): FormFieldDef | undefined {
  return flattenFields(pages).find((f) => f.id === id);
}

function validateValue(field: FormFieldDef, value: string): string | null {
  const v = value.trim();
  if (field.required && !v) return "This answer is required.";
  if (!v) return null;
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Enter a valid email address.";
  if (field.type === "url" && !/^https?:\/\/.+\..+/.test(v)) return "Enter a full URL (https://…).";
  if (field.type === "number") {
    const n = Number(v);
    if (Number.isNaN(n)) return "Numbers only.";
    if (field.min != null && n < field.min) return `Must be ${field.min} or more.`;
    if (field.max != null && n > field.max) return `Must be ${field.max} or less.`;
  }
  if (field.pattern) {
    try {
      if (!new RegExp(field.pattern).test(v)) return field.patternHint ?? "Doesn't match the expected format.";
    } catch { /* invalid regex in prototype data — ignore */ }
  }
  return null;
}

function sumValue(values: Record<string, string>, field: FormFieldDef, row?: number): string {
  if (field.type === "repeater") {
    const count = Number(values[`${field.id}.__count`] ?? 0);
    if (!count) return "";
    const lines: string[] = [];
    for (let r = 0; r < count; r++) {
      const parts = (field.fields ?? []).map((c) => values[`${field.id}.${r}.${c.id}`]).filter(Boolean);
      if (parts.length) lines.push(parts.join(" · "));
    }
    return lines.length ? `${lines.length} ${field.repeater?.itemLabel.toLowerCase() ?? "entry"}(s): ${lines.join(" | ")}` : "";
  }
  void row;
  return values[field.id] ?? "";
}

export function FormRuntime({ form, previewMode }: { form: FormDef; previewMode?: boolean }) {
  const { currentMember, addSubmission, toast, navigate } = useApp();
  const settings = form.settings;
  const [pageIdx, setPageIdx] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [done, setDone] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const appliedAutofill = useRef<string>("");

  /* auto-populate from the signed-in member (runs once per member+form) */
  useEffect(() => {
    const key = `${form.id}-${currentMember?.id ?? "guest"}`;
    if (appliedAutofill.current === key) return;
    appliedAutofill.current = key;
    if (!currentMember) return;
    const prefill: Record<string, string> = {};
    flattenFields(form.pages).forEach((f) => {
      if (f.source?.autofill) {
        const prop = AUTOFILL_PROPERTIES.find((p) => p.key === f.source?.autofill);
        const v = prop ? prop.pick(currentMember) : "";
        if (v && !(f.type === "object" || f.type === "autosuggest")) prefill[f.id] = v;
        else if (v) prefill[f.id] = v;
      }
    });
    const initRows: Record<string, number> = {};
    flattenFields(form.pages).filter((f) => f.type === "repeater").forEach((f) => {
      initRows[f.id] = f.repeater?.min ?? 1;
      if (initRows[f.id] > 0) prefill[`${f.id}.__count`] = String(initRows[f.id]);
    });
    setValues((prev) => ({ ...prefill, ...prev }));
    setRows((prev) => ({ ...initRows, ...prev }));
  }, [currentMember, form.id, form.pages]);

  const page = form.pages[Math.min(pageIdx, form.pages.length - 1)];
  const isLast = pageIdx === form.pages.length - 1;
  const progress = Math.round(((pageIdx + (done ? 1 : 0)) / form.pages.length) * 100);

  const setValue = (id: string, v: string) => {
    setValues((prev) => ({ ...prev, [id]: v }));
    setErrors((prev) => (prev[id] ? { ...prev, [id]: "" } : prev));
  };
  const addRow = (id: string, min: number, max: number) => {
    setRows((prev) => {
      const next = Math.min((prev[id] ?? min) + 1, max);
      setValues((v) => ({ ...v, [`${id}.__count`]: String(next) }));
      return { ...prev, [id]: next };
    });
  };
  const removeRow = (id: string, min: number) => {
    setRows((prev) => {
      const next = Math.max((prev[id] ?? min) - 1, min);
      setValues((v) => ({ ...v, [`${id}.__count`]: String(next) }));
      return { ...prev, [id]: next };
    });
  };

  /* page validation — only visible (conditional-passing) fields count */
  const validatePage = (): boolean => {
    const errs: Record<string, string> = {};
    page.fields.forEach((f) => {
      if (!evalCondition(f.conditional, values)) return;
      if (f.type === "repeater") {
        const count = rows[f.id] ?? f.repeater?.min ?? 1;
        if (f.required && count < (f.repeater?.min ?? 1)) errs[f.id] = `Add at least ${f.repeater?.min ?? 1} ${f.repeater?.itemLabel.toLowerCase() ?? "entry"}(s).`;
        for (let r = 0; r < count; r++) {
          (f.fields ?? []).forEach((c) => {
            const key = `${f.id}.${r}.${c.id}`;
            const e = validateValue(c, values[key] ?? "");
            if (e) errs[key] = e;
          });
        }
      } else if (f.type !== "heading" && f.type !== "divider") {
        const e = validateValue(f, values[f.id] ?? "");
        if (e) errs[f.id] = e;
      }
    });
    setErrors(errs);
    setShowErrors(true);
    return Object.values(errs).every((e) => !e);
  };

  const nextPage = () => {
    if (!validatePage()) return;
    setPageIdx((i) => Math.min(i + 1, form.pages.length - 1));
  };

  const submit = () => {
    if (!validatePage()) return;
    /* validate every earlier page too (safe on the happy path) */
    const all = flattenFields(form.pages);
    const nameField = all.find((f) => f.source?.autofill === "name") ?? all.find((f) => f.type === "text" && /name/i.test(f.label));
    const emailField = all.find((f) => f.type === "email");
    const sub = {
      id: `fs-${Date.now()}`,
      date: new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", ","),
      memberId: currentMember?.id,
      name: (nameField && values[nameField.id]) || currentMember?.name || "Guest visitor",
      email: (emailField && values[emailField.id]) || currentMember?.email || "—",
      status: "new" as const,
      summary: all.filter((f) => ["select", "radio", "checkbox-group"].includes(f.type)).slice(0, 2).map((f) => sumValue(values, f)).filter(Boolean).join(" · ") || "Submitted",
      values: { ...values },
    };
    if (!previewMode) {
      addSubmission(form.id, sub);
      toast("success", `Response recorded — notified ${settings.notifyEmail}`);
    }
    setSubmittedId(sub.id);
    setDone(true);
  };

  const ctx: RuntimeCtx = { values, setValue, rows, addRow, removeRow, errors, showErrors, theme: settings.theme, previewMode: !!previewMode };

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <span aria-hidden className="grid h-14 w-14 place-items-center rounded-full" style={{ background: "var(--st-success-subtle)", color: "var(--st-success)" }}>
          <Check size={26} />
        </span>
        <p className="text-[19px] font-bold" style={{ color: "var(--st-text)" }}>{settings.successTitle}</p>
        <p className="max-w-md text-[13.5px] leading-relaxed text-[var(--st-text-2)]">{settings.successBody}</p>
        {submittedId && <p className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">Reference {submittedId}</p>}
        {previewMode && <Pill tone="info">Preview mode — nothing was saved</Pill>}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {!settings.oneResponsePerMember && <Btn variant="secondary" onClick={() => { setDone(false); setPageIdx(0); setValues({}); setRows({}); appliedAutofill.current = ""; }}>Submit another response</Btn>}
          <Btn variant="quiet" onClick={() => navigate("/")}>Back to the site</Btn>
        </div>
      </div>
    );
  }

  return (
    <div className={cx("flex flex-col gap-5", settings.theme === "boxed" && "")}>
      {settings.progressBar && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px] font-semibold">
            <span style={{ color: "var(--st-text)" }}>{page.title}</span>
            <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">Page {pageIdx + 1} of {form.pages.length}</span>
          </div>
          <Progress value={progress} />
        </div>
      )}

      <div className={cx(settings.theme === "boxed" && "rounded-[var(--st-radius-card)] border p-4 sm:p-5", settings.theme === "clean" && "pt-1")}
        style={settings.theme === "boxed" ? { borderColor: "var(--st-border)", background: "var(--st-surface)" } : undefined}>
        {page.description && <p className="mb-4 text-[13px] leading-relaxed text-[var(--st-text-2)]">{page.description}</p>}
        <div className="grid grid-cols-6 gap-x-3 gap-y-4">
          {page.fields
            .filter((f) => !f.hidden && evalCondition(f.conditional, values))
            .map((f) => <FieldControl key={f.id} field={f} ctx={ctx} />)}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {pageIdx > 0 && <Btn variant="secondary" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => setPageIdx((i) => i - 1)}>Back</Btn>}
          {form.pages.length > 1 && (
            <div className="hidden items-center gap-1.5 sm:flex">
              {form.pages.map((p, i) => (
                <button key={p.id} type="button" aria-label={`Go to ${p.title}`} onClick={() => i <= pageIdx && setPageIdx(i)} disabled={i > pageIdx}
                  className="t-anim h-2 rounded-full" style={{ width: i === pageIdx ? 22 : 8, background: i <= pageIdx ? "var(--st-accent)" : "var(--st-border-strong)" }} />
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {settings.requireSignIn && !currentMember && <Pill tone="warning">Sign-in required to submit</Pill>}
          {isLast ? (
            <Btn variant="primary" icon={<Send size={14} aria-hidden />} onClick={submit}>{settings.submitLabel || "Submit"}</Btn>
          ) : (
            <Btn variant="primary" onClick={nextPage}>Continue <ArrowRight size={14} aria-hidden /></Btn>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- submissions detail modal ---------------- */

export function SubmissionDetailModal({ open, onClose, form, submission }: {
  open: boolean; onClose: () => void; form?: FormDef; submission?: { id: string; name: string; email: string; date: string; status: string; summary: string; values: Record<string, string> };
}) {
  if (!form || !submission) return null;
  const labelFor = (id: string): { label: string; mono?: boolean } => {
    const f = fieldById(form.pages, id);
    if (f) return { label: f.label };
    const repeaterMatch = id.match(/^(.+)\.(\d+)\.(.+)$/);
    if (repeaterMatch) {
      const parent = fieldById(form.pages, repeaterMatch[1]);
      const child = fieldById(form.pages, repeaterMatch[3]);
      if (parent && child) return { label: `${parent.label} — ${(parent.repeater?.itemLabel ?? "Entry")} ${Number(repeaterMatch[2]) + 1} · ${child.label}` };
    }
    if (id.endsWith(".__count")) return { label: "", mono: true };
    return { label: id };
  };
  const entries = Object.entries(submission.values).filter(([k]) => !k.endsWith(".__count"));
  return (
    <Modal open={open} onClose={onClose} title={`${submission.name} — response`} description={`Received ${submission.date} · ${submission.email}`} size="md"
      footer={<Btn variant="quiet" onClick={onClose}>Close</Btn>}>
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={submission.status} />
          <Pill tone="muted">{entries.length} answers</Pill>
          {submission.summary && <Pill tone="info">{submission.summary}</Pill>}
        </div>
        <div className="flex flex-col divide-y rounded-[var(--st-radius-card)] border" style={{ borderColor: "var(--st-border)" }}>
          {entries.map(([k, v]) => {
            const { label, mono } = labelFor(k);
            if (!label) return null;
            return (
              <div key={k} className="grid gap-1 p-3 sm:grid-cols-[minmax(120px,38%)_1fr] sm:gap-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[12.5px] font-semibold text-[var(--st-text-2)]">{label}</p>
                <p className={cx("min-w-0 break-words text-[13px]", mono && "font-mono-technical")} style={{ color: "var(--st-text)" }}>{v || <span className="text-[var(--st-muted)]">—</span>}</p>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

/* =================== BUILDER =================== */

function blankForm(): FormDef {
  return {
    id: `f-${Date.now()}`, title: "Untitled form", description: "", status: "draft", responses: 0, updated: "just now",
    settings: {
      successTitle: "Thanks — we've got it", successBody: "We'll be in touch by email.", submitLabel: "Submit",
      visibility: "public", requireSignIn: false, oneResponsePerMember: true, notifyEmail: "admin@ruaa.org",
      theme: "boxed", progressBar: true,
    },
    pages: [newFormPage(1)],
    submissions: [],
  };
}

function cloneForm(f: FormDef): FormDef {
  return JSON.parse(JSON.stringify(f)) as FormDef;
}

function findField(pages: FormPage[], id: string): { field: FormFieldDef; parent: FormFieldDef | null; page: FormPage } | null {
  for (const p of pages) {
    for (const f of p.fields) {
      if (f.id === id) return { field: f, parent: null, page: p };
      const child = (f.fields ?? []).find((c) => c.id === id);
      if (child) return { field: child, parent: f, page: p };
    }
  }
  return null;
}

/* --- small inspector row --- */
function InsRow({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12px] font-bold text-[var(--st-text-2)]">{label}</span>
      {children}
      {hint && <span className="text-[11px] leading-snug text-[var(--st-muted)]">{hint}</span>}
    </label>
  );
}

/* --- options editor for choice fields --- */
function OptionsEditor({ options, onChange }: { options: string[]; onChange: (next: string[]) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          <span aria-hidden className="font-mono-technical w-4 text-center text-[11px] text-[var(--st-muted)]">{i + 1}</span>
          <TextInput value={o} aria-label={`Option ${i + 1}`} className="h-8 text-[12.5px]"
            onChange={(e) => onChange(options.map((x, j) => (j === i ? e.target.value : x)))} />
          <IconButton label={`Delete option ${i + 1}`} onClick={() => onChange(options.filter((_, j) => j !== i))}><X size={12} aria-hidden /></IconButton>
        </div>
      ))}
      <Btn variant="quiet" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => onChange([...options, `Option ${options.length + 1}`])}>Add option</Btn>
    </div>
  );
}

/* --- conditional logic editor --- */
function ConditionalEditor({ field, allFields, onChange }: {
  field: FormFieldDef; allFields: FormFieldDef[]; onChange: (cond: FormFieldDef["conditional"]) => void;
}) {
  const cond = field.conditional;
  const available = allFields.filter((f) => f.id !== field.id && f.type !== "heading" && f.type !== "divider");
  const optionsFor = (id: string) => (findFieldInList(allFields, id)?.options ?? []);
  return (
    <div className="flex flex-col gap-2.5">
      {!cond || cond.rules.length === 0 ? (
        <Btn variant="secondary" size="sm" icon={<Zap size={12} aria-hidden />} onClick={() => onChange({ logic: "and", rules: [{ field: available[0]?.id ?? "", op: "filled", value: "" }] })}>
          Add a visibility rule
        </Btn>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <span className="text-[11.5px] font-semibold text-[var(--st-text-2)]">Show this field when</span>
            <div className="flex items-center rounded-[var(--st-radius-ctl)] border p-0.5" style={{ borderColor: "var(--st-border-strong)" }}>
              {(["and", "or"] as const).map((l) => (
                <button key={l} type="button" onClick={() => onChange({ ...cond, logic: l })}
                  className="rounded-[calc(var(--st-radius-ctl)-2px)] px-2 py-0.5 text-[11px] font-bold uppercase"
                  style={{ background: cond.logic === l ? "var(--st-accent)" : "transparent", color: cond.logic === l ? "#fff" : "var(--st-muted)" }}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {cond.rules.map((rule, i) => {
            const meta = CONDITION_OPS.find((op) => op.key === rule.op);
            return (
              <div key={i} className="flex flex-col gap-1.5 rounded-[var(--st-radius-ctl)] border p-2" style={{ borderColor: "var(--st-border)" }}>
                <div className="flex items-center gap-1">
                  <Select value={rule.field} aria-label={`Rule ${i + 1} field`} className="h-8 flex-1 text-[12.5px]"
                    onChange={(e) => onChange({ ...cond, rules: cond.rules.map((r, j) => (j === i ? { ...r, field: e.target.value } : r)) })}>
                    <option value="">Pick a field…</option>
                    {available.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </Select>
                  <IconButton label={`Remove rule ${i + 1}`} onClick={() => onChange({ ...cond, rules: cond.rules.filter((_, j) => j !== i) })}><X size={12} aria-hidden /></IconButton>
                </div>
                <div className="flex items-center gap-1">
                  <Select value={rule.op} aria-label={`Rule ${i + 1} operator`} className="h-8 flex-1 text-[12.5px]"
                    onChange={(e) => onChange({ ...cond, rules: cond.rules.map((r, j) => (j === i ? { ...r, op: e.target.value as ConditionOp } : r)) })}>
                    {CONDITION_OPS.map((op) => <option key={op.key} value={op.key}>{op.label}</option>)}
                  </Select>
                </div>
                {meta?.needsValue && (
                  optionsFor(rule.field).length > 0 ? (
                    <Select value={rule.value} aria-label={`Rule ${i + 1} value`} className="h-8 text-[12.5px]"
                      onChange={(e) => onChange({ ...cond, rules: cond.rules.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)) })}>
                      <option value="">Pick a value…</option>
                      {optionsFor(rule.field).map((o) => <option key={o} value={o}>{o}</option>)}
                    </Select>
                  ) : (
                    <TextInput value={rule.value} aria-label={`Rule ${i + 1} value`} className="h-8 text-[12.5px]" placeholder="value…"
                      onChange={(e) => onChange({ ...cond, rules: cond.rules.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)) })} />
                  )
                )}
              </div>
            );
          })}
          <Btn variant="quiet" size="sm" icon={<Plus size={12} aria-hidden />}
            onClick={() => onChange({ ...cond, rules: [...cond.rules, { field: available[0]?.id ?? "", op: "filled", value: "" }] })}>
            Add another rule
          </Btn>
        </>
      )}
    </div>
  );
}

function findFieldInList(fields: FormFieldDef[], id: string): FormFieldDef | undefined {
  for (const f of fields) {
    if (f.id === id) return f;
    const c = (f.fields ?? []).find((ch) => ch.id === id);
    if (c) return c;
  }
  return undefined;
}

/* --- data source editor (autosuggest / object / autofill / link) --- */
function SourceEditor({ field, onChange }: { field: FormFieldDef; onChange: (patch: Partial<FormFieldDef>) => void }) {
  const isData = field.type === "autosuggest" || field.type === "object";
  const source = field.source ?? {};
  const linkKind = source.linkObject?.kind ?? source.datasource ?? "members";
  return (
    <div className="flex flex-col gap-3.5">
      {isData && (
        <InsRow label="Datasource" hint="Where suggestions and picks come from.">
          <Select value={source.datasource ?? "members"} aria-label="Datasource"
            onChange={(e) => onChange({ source: { ...source, datasource: e.target.value as FormDatasource, linkObject: field.type === "object" ? { kind: e.target.value as FormDatasource, property: (LINKABLE_PROPERTIES[e.target.value as FormDatasource] ?? ["name"])[0] } : source.linkObject } })}>
            {(Object.keys(DATASOURCE_LABELS) as FormDatasource[]).map((k) => <option key={k} value={k}>{DATASOURCE_LABELS[k]}</option>)}
          </Select>
        </InsRow>
      )}
      <InsRow label="Auto-populate from profile" hint="Pre-fills for signed-in members; they can still edit the answer.">
        <Select value={source.autofill ?? ""} aria-label="Auto-populate property"
          onChange={(e) => onChange({ source: { ...source, autofill: e.target.value || undefined } })}>
          <option value="">Don't pre-fill</option>
          {AUTOFILL_PROPERTIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </Select>
      </InsRow>
      {field.type === "object" && (
        <>
          <div className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold" style={{ color: "var(--st-text)" }}><Database size={12} aria-hidden style={{ color: "var(--st-accent)" }} /> Link field to object</p>
            <p className="mt-1 text-[11px] leading-snug text-[var(--st-text-2)]">On submit, the picked value writes into the linked object's property.</p>
          </div>
          <InsRow label="Object type">
            <Select value={linkKind} aria-label="Linked object kind"
              onChange={(e) => onChange({ source: { ...source, linkObject: { kind: e.target.value as FormDatasource, property: (LINKABLE_PROPERTIES[e.target.value as FormDatasource] ?? ["name"])[0] } } })}>
              {(Object.keys(LINKABLE_PROPERTIES) as FormDatasource[]).map((k) => <option key={k} value={k}>{DATASOURCE_LABELS[k]}</option>)}
            </Select>
          </InsRow>
          <InsRow label="Writes to property">
            <Select value={source.linkObject?.property ?? "name"} aria-label="Linked object property"
              onChange={(e) => onChange({ source: { ...source, linkObject: { kind: linkKind, property: e.target.value } } })}>
              {(LINKABLE_PROPERTIES[linkKind] ?? ["name"]).map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
          </InsRow>
        </>
      )}
    </div>
  );
}

/* --- the field inspector --- */
function FieldInspector({ field, allFields, onPatch, onRemoveChild, onMoveChild, onAddChild }: {
  field: FormFieldDef; allFields: FormFieldDef[];
  onPatch: (patch: Partial<FormFieldDef>) => void;
  onRemoveChild: (id: string) => void;
  onMoveChild: (id: string, dir: -1 | 1) => void;
  onAddChild: (type: FieldType) => void;
}) {
  const meta = FIELD_TYPES[field.type];
  const isChoice = ["select", "radio", "checkbox-group"].includes(field.type);
  const isLayout = ["heading", "divider"].includes(field.type);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}><meta.icon size={15} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{field.label || meta.label}</p>
          <p className="text-[11px] text-[var(--st-muted)]">{meta.label} · {meta.hint}</p>
        </div>
        <code className="hidden font-mono-technical text-[10px] text-[var(--st-muted)] sm:block">{field.id}</code>
      </div>

      <InsRow label="Label"><TextInput value={field.label} aria-label="Field label" onChange={(e) => onPatch({ label: e.target.value })} /></InsRow>
      <InsRow label="Type">
        <Select value={field.type} aria-label="Field type" onChange={(e) => {
          const t = e.target.value as FieldType;
          onPatch({ type: t, options: ["select", "radio", "checkbox-group"].includes(t) ? (field.options ?? ["Option 1", "Option 2"]) : undefined });
        }}>
          {PALETTE_GROUPS.flatMap((g) => (Object.keys(FIELD_TYPES) as FieldType[]).filter((t) => FIELD_TYPES[t].group === g.key).map((t) => (
            <option key={t} value={t}>{g.label.replace(" fields", "").replace(" blocks", "")} · {FIELD_TYPES[t].label}</option>
          )))}
        </Select>
      </InsRow>
      {!isLayout && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-[var(--st-text-2)]">Required</span>
            <Toggle small checked={field.required} onChange={(v) => onPatch({ required: v })} />
          </div>
          <InsRow label="Placeholder"><TextInput value={field.placeholder ?? ""} aria-label="Placeholder" placeholder="Hint inside the field" onChange={(e) => onPatch({ placeholder: e.target.value || undefined })} /></InsRow>
          <InsRow label="Help text"><TextInput value={field.help ?? ""} aria-label="Help text" placeholder="Shown under the label" onChange={(e) => onPatch({ help: e.target.value || undefined })} /></InsRow>
          <InsRow label="Default value"><TextInput value={field.default ?? ""} aria-label="Default value" onChange={(e) => onPatch({ default: e.target.value || undefined })} /></InsRow>
          <InsRow label="Width on the page">
            <div className="flex items-center gap-1.5">
              {(["full", "half", "third"] as const).map((w) => (
                <button key={w} type="button" onClick={() => onPatch({ width: w })}
                  className="t-anim flex-1 rounded-[var(--st-radius-ctl)] border py-1.5 text-[12px] font-bold capitalize"
                  style={field.width === w ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
                  {w}
                </button>
              ))}
            </div>
          </InsRow>
        </>
      )}

      {isChoice && <InsRow label="Options"><OptionsEditor options={field.options ?? []} onChange={(options) => onPatch({ options })} /></InsRow>}

      {field.type === "textarea" && (
        <InsRow label="Rows"><TextInput type="number" value={String(field.rows ?? 3)} aria-label="Textarea rows" className="h-8" onChange={(e) => onPatch({ rows: Number(e.target.value) || 3 })} /></InsRow>
      )}
      {(field.type === "textarea" || field.type === "text" || field.type === "email") && (
        <InsRow label="Input variant" hint="Controls the rendered style of this field.">
          <div className="flex items-center gap-1.5">
            {(["default", "line", "box"] as const).map((v) => (
              <button key={v} type="button" onClick={() => onPatch({ variant: v })}
                className="t-anim flex-1 rounded-[var(--st-radius-ctl)] border py-1.5 text-[12px] font-bold capitalize"
                style={(field.variant ?? "default") === v ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
                {v}
              </button>
            ))}
          </div>
        </InsRow>
      )}

      {(field.type === "number" || field.type === "scale" || field.type === "rating") && (
        <div className="grid grid-cols-2 gap-2">
          <InsRow label="Min"><TextInput type="number" value={String(field.min ?? 1)} aria-label="Minimum" className="h-8" onChange={(e) => onPatch({ min: Number(e.target.value) })} /></InsRow>
          <InsRow label="Max"><TextInput type="number" value={String(field.max ?? 5)} aria-label="Maximum" className="h-8" onChange={(e) => onPatch({ max: Number(e.target.value) })} /></InsRow>
        </div>
      )}
      {field.type === "text" && (
        <>
          <InsRow label="Pattern (regex)" hint="Validates the answer, e.g. ^[A-Z]{2}\\d{4}$"><TextInput value={field.pattern ?? ""} aria-label="Validation pattern" placeholder="Optional regex" onChange={(e) => onPatch({ pattern: e.target.value || undefined })} /></InsRow>
          <InsRow label="Pattern hint"><TextInput value={field.patternHint ?? ""} aria-label="Pattern hint" placeholder="Shown when validation fails" onChange={(e) => onPatch({ patternHint: e.target.value || undefined })} /></InsRow>
        </>
      )}

      {!isLayout && (
        <>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-[var(--st-text-2)]"><Zap size={12} aria-hidden style={{ color: "var(--st-accent)" }} /> Conditional logic</p>
            <ConditionalEditor field={field} allFields={allFields} onChange={(cond) => onPatch({ conditional: cond && cond.rules.length > 0 ? cond : undefined })} />
          </div>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-[var(--st-text-2)]"><Database size={12} aria-hidden style={{ color: "var(--st-accent)" }} /> Data & linking</p>
            <SourceEditor field={field} onChange={onPatch} />
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[var(--st-text-2)]">Hidden (admin note only)</span>
              <Toggle small checked={!!field.hidden} onChange={(v) => onPatch({ hidden: v || undefined })} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[var(--st-text-2)]">Answers hidden from member</span>
              <Toggle small checked={!!field.adminOnly} onChange={(v) => onPatch({ adminOnly: v || undefined })} />
            </div>
          </div>
        </>
      )}

      {field.type === "repeater" && (
        <div className="flex flex-col gap-4 rounded-[var(--st-radius-card)] border p-3" style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }}>
          <p className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}><Repeat2 size={13} aria-hidden /> Repeater settings</p>
          <div className="grid grid-cols-2 gap-2">
            <InsRow label="Min entries"><TextInput type="number" value={String(field.repeater?.min ?? 1)} aria-label="Minimum entries" className="h-8" onChange={(e) => onPatch({ repeater: { ...(field.repeater ?? { min: 1, max: 5, addLabel: "Add another", itemLabel: "Entry" }), min: Math.max(0, Number(e.target.value) || 0) } })} /></InsRow>
            <InsRow label="Max entries"><TextInput type="number" value={String(field.repeater?.max ?? 5)} aria-label="Maximum entries" className="h-8" onChange={(e) => onPatch({ repeater: { ...(field.repeater ?? { min: 1, max: 5, addLabel: "Add another", itemLabel: "Entry" }), max: Math.max(1, Number(e.target.value) || 5) } })} /></InsRow>
          </div>
          <InsRow label="Add button label"><TextInput value={field.repeater?.addLabel ?? "Add another"} aria-label="Add button label" className="h-8" onChange={(e) => onPatch({ repeater: { ...(field.repeater ?? { min: 1, max: 5, addLabel: "Add another", itemLabel: "Entry" }), addLabel: e.target.value } })} /></InsRow>
          <InsRow label="Entry label"><TextInput value={field.repeater?.itemLabel ?? "Entry"} aria-label="Entry label" className="h-8" onChange={(e) => onPatch({ repeater: { ...(field.repeater ?? { min: 1, max: 5, addLabel: "Add another", itemLabel: "Entry" }), itemLabel: e.target.value } })} /></InsRow>
          <div>
            <p className="mb-1.5 text-[12px] font-bold text-[var(--st-text-2)]">Fields inside each entry</p>
            <div className="flex flex-col gap-1">
              {(field.fields ?? []).map((c, i) => {
                const cm = FIELD_TYPES[c.type];
                return (
                  <div key={c.id} className="flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] p-1.5" style={{ borderColor: "var(--st-border)" }}>
                    <cm.icon size={13} aria-hidden style={{ color: "var(--st-accent)" }} />
                    <span className="min-w-0 flex-1 truncate text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{c.label}</span>
                    <IconButton label="Move child up" onClick={() => onMoveChild(c.id, -1)}><ChevronUp size={12} aria-hidden /></IconButton>
                    <IconButton label="Move child down" onClick={() => onMoveChild(c.id, 1)}><ChevronDown size={12} aria-hidden /></IconButton>
                    <IconButton label="Delete child" onClick={() => onRemoveChild(c.id)}><Trash2 size={12} aria-hidden /></IconButton>
                  </div>
                );
              })}
              <Menu width={210} align="start" trigger={
                <button type="button" className="t-anim flex w-full items-center gap-1.5 rounded-[var(--st-radius-ctl)] border border-dashed p-1.5 text-[12px] font-semibold text-[var(--st-text-2)] hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }}>
                  <Plus size={12} aria-hidden /> Add a field to each entry
                </button>
              }>
                {(close) => (
                  <div className="flex flex-col">
                    {(Object.keys(FIELD_TYPES) as FieldType[]).filter((t) => !["repeater", "heading", "divider"].includes(t)).map((t) => {
                      const m = FIELD_TYPES[t];
                      return (
                        <MenuItem key={t} icon={<m.icon size={14} />} onClick={() => { onAddChild(t); close(); }}>{m.label}</MenuItem>
                      );
                    })}
                  </div>
                )}
              </Menu>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* --- page + form inspectors --- */
function PageInspector({ page, onPatch, pages, onPageOps, pageIndex }: {
  page: FormPage; onPatch: (patch: Partial<FormPage>) => void; pages: FormPage[];
  onPageOps: { move: (dir: -1 | 1) => void; remove: () => void }; pageIndex: number;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)] font-mono-technical text-[13px] font-bold" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>{pageIndex + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{page.title}</p>
          <p className="text-[11px] text-[var(--st-muted)]">Page {pageIndex + 1} of {pages.length} · {page.fields.length} fields</p>
        </div>
      </div>
      <InsRow label="Page title"><TextInput value={page.title} aria-label="Page title" onChange={(e) => onPatch({ title: e.target.value })} /></InsRow>
      <InsRow label="Page description" hint="Shown at the top of this page."><Textarea rows={3} value={page.description ?? ""} aria-label="Page description" onChange={(e) => onPatch({ description: e.target.value })} /></InsRow>
      <div className="flex flex-wrap gap-2">
        <Btn variant="secondary" size="sm" icon={<ChevronUp size={12} aria-hidden />} disabled={pageIndex === 0} onClick={() => onPageOps.move(-1)}>Move up</Btn>
        <Btn variant="secondary" size="sm" icon={<ChevronDown size={12} aria-hidden />} disabled={pageIndex === pages.length - 1} onClick={() => onPageOps.move(1)}>Move down</Btn>
        <Btn variant="danger" size="sm" icon={<Trash2 size={12} aria-hidden />} disabled={pages.length <= 1} onClick={onPageOps.remove}>Delete page</Btn>
      </div>
    </div>
  );
}

function FormSettingsInspector({ form, onFormPatch, onSettingsPatch }: {
  form: FormDef; onFormPatch: (patch: Partial<FormDef>) => void; onSettingsPatch: (patch: Partial<FormSettings>) => void;
}) {
  const s = form.settings;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
        <Settings2 size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{form.title}</p>
          <p className="text-[11px] text-[var(--st-muted)]">{form.pages.length} pages · {flattenFields(form.pages).length} fields · {form.responses} responses</p>
        </div>
        <StatusPill status={form.status} />
      </div>

      <InsRow label="Form title"><TextInput value={form.title} aria-label="Form title" onChange={(e) => onFormPatch({ title: e.target.value })} /></InsRow>
      <InsRow label="Description" hint="Shown under the title on the public form."><Textarea rows={2} value={form.description ?? ""} aria-label="Form description" onChange={(e) => onFormPatch({ description: e.target.value })} /></InsRow>

      <div className="grid grid-cols-2 gap-2">
        <InsRow label="Visibility">
          <Select value={s.visibility} aria-label="Visibility" onChange={(e) => onSettingsPatch({ visibility: e.target.value as FormSettings["visibility"] })}>
            <option value="public">Public link</option>
            <option value="members">Members only</option>
          </Select>
        </InsRow>
        <InsRow label="Status">
          <Select value={form.status} aria-label="Status" onChange={(e) => onFormPatch({ status: e.target.value as FormDef["status"] })}>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="closed">Closed</option>
          </Select>
        </InsRow>
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between"><span className="text-[12px] font-bold text-[var(--st-text-2)]">Require sign-in to submit</span><Toggle small checked={s.requireSignIn} onChange={(v) => onSettingsPatch({ requireSignIn: v })} /></div>
        <div className="flex items-center justify-between"><span className="text-[12px] font-bold text-[var(--st-text-2)]">One response per member</span><Toggle small checked={s.oneResponsePerMember} onChange={(v) => onSettingsPatch({ oneResponsePerMember: v })} /></div>
        <div className="flex items-center justify-between"><span className="text-[12px] font-bold text-[var(--st-text-2)]">Show progress bar</span><Toggle small checked={s.progressBar} onChange={(v) => onSettingsPatch({ progressBar: v })} /></div>
      </div>
      <InsRow label="Response limit" hint="Blank = unlimited."><TextInput type="number" value={s.responseLimit ? String(s.responseLimit) : ""} aria-label="Response limit" placeholder="e.g. 120" onChange={(e) => onSettingsPatch({ responseLimit: e.target.value ? Number(e.target.value) : undefined })} /></InsRow>
      <InsRow label="Closes at" hint="Blank = no deadline."><TextInput type="date" value={s.closesAt ?? ""} aria-label="Closes at" onChange={(e) => onSettingsPatch({ closesAt: e.target.value || undefined })} /></InsRow>
      <InsRow label="Notify email" hint="Every submission emails this address."><TextInput value={s.notifyEmail} aria-label="Notify email" onChange={(e) => onSettingsPatch({ notifyEmail: e.target.value })} /></InsRow>
      <InsRow label="Submit button label"><TextInput value={s.submitLabel} aria-label="Submit label" onChange={(e) => onSettingsPatch({ submitLabel: e.target.value })} /></InsRow>
      <InsRow label="Success title"><TextInput value={s.successTitle} aria-label="Success title" onChange={(e) => onSettingsPatch({ successTitle: e.target.value })} /></InsRow>
      <InsRow label="Success body"><Textarea rows={2} value={s.successBody} aria-label="Success body" onChange={(e) => onSettingsPatch({ successBody: e.target.value })} /></InsRow>
      <InsRow label="Theme">
        <Select value={s.theme} aria-label="Form theme" onChange={(e) => onSettingsPatch({ theme: e.target.value as FormSettings["theme"] })}>
          <option value="boxed">Boxed — card per page</option>
          <option value="clean">Clean — flat with dividers</option>
          <option value="conversational">Conversational — question style</option>
        </Select>
      </InsRow>
    </div>
  );
}

/* --- canvas field card --- */

function CanvasFieldCard({ field, index, selected, onSelect, onMove, onDuplicate, onRemove, childrenCount }: {
  field: FormFieldDef; index: number; selected: boolean; onSelect: () => void;
  onMove: (dir: -1 | 1) => void; onDuplicate: () => void; onRemove: () => void; childrenCount?: number;
}) {
  const meta = FIELD_TYPES[field.type];
  return (
    <div role="button" tabIndex={0} onClick={onSelect} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(); } }}
      className={cx("t-anim flex cursor-pointer items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 transition-colors", selected && "ring-1")}
      style={{ borderColor: selected ? "var(--st-accent)" : "var(--st-border)", background: selected ? "var(--st-accent-subtle)" : "var(--st-surface)" }}>
      <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]"
        style={{ background: selected ? "var(--st-accent)" : "var(--st-surface-2)", color: selected ? "#fff" : "var(--st-accent-strong)" }}>
        <meta.icon size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{field.label || meta.label}</span>
          {field.required && <Pill tone="danger">Required</Pill>}
          {field.hidden && <Pill tone="muted">Hidden</Pill>}
          {field.conditional && <Pill tone="warning"><Zap size={10} aria-hidden /> conditional</Pill>}
          {field.source?.autofill && <Pill tone="accent"><Zap size={10} aria-hidden /> auto-fill</Pill>}
          {field.type === "object" && field.source?.linkObject && <Pill tone="info"><Database size={10} aria-hidden /> linked</Pill>}
          {field.type === "repeater" && childrenCount != null && <Pill tone="info"><Repeat2 size={10} aria-hidden /> {childrenCount} sub-fields</Pill>}
        </span>
        <span className="mt-0.5 flex items-center gap-2 text-[11.5px] text-[var(--st-muted)]">
          <span>{meta.label}</span>
          <span aria-hidden>·</span>
          <span className="capitalize">{field.width}</span>
          {field.options && <><span aria-hidden>·</span><span>{field.options.length} options</span></>}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
        <IconButton label="Move up" onClick={() => onMove(-1)}><ChevronUp size={13} aria-hidden /></IconButton>
        <IconButton label="Move down" onClick={() => onMove(1)}><ChevronDown size={13} aria-hidden /></IconButton>
        <IconButton label="Duplicate field" onClick={onDuplicate}><Copy size={13} aria-hidden /></IconButton>
        <IconButton label="Delete field" onClick={onRemove}><Trash2 size={13} aria-hidden /></IconButton>
      </span>
      <span aria-hidden className="font-mono-technical hidden w-5 text-center text-[11px] font-bold text-[var(--st-muted)] sm:block">{index + 1}</span>
    </div>
  );
}

/* --- palette (used in left pane and mobile add sheet) --- */

function FieldPalette({ onAdd }: { onAdd: (type: FieldType) => void }) {
  return (
    <div className="flex flex-col gap-3 p-2">
      {PALETTE_GROUPS.map((g) => (
        <div key={g.key}>
          <p className="px-1.5 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{g.label}</p>
          <div className="grid grid-cols-2 gap-1">
            {(Object.keys(FIELD_TYPES) as FieldType[]).filter((t) => FIELD_TYPES[t].group === g.key).map((t) => {
              const m = FIELD_TYPES[t];
              return (
                <Tooltip key={t} label={m.hint} side="bottom">
                  <button type="button" onClick={() => onAdd(t)} title={m.hint}
                    className="t-anim flex w-full items-center gap-1.5 rounded-[var(--st-radius-ctl)] border p-2 text-left text-[12px] font-semibold hover:border-[var(--st-accent)]"
                    style={{ borderColor: "var(--st-border)", color: "var(--st-text)" }}>
                    <m.icon size={13} aria-hidden className="shrink-0" style={{ color: "var(--st-accent)" }} />
                    <span className="min-w-0 truncate">{m.label}</span>
                  </button>
                </Tooltip>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* =================== the editor screen =================== */

export function FormEditorScreen({ id }: { id: string }) {
  const { formList, patchForm, addForm, toast, navigate } = useApp();
  const isNew = id === "new";
  const existing = formList.find((f) => f.id === id);

  const [draft, setDraft] = useState<FormDef>(() => (isNew ? blankForm() : existing ? cloneForm(existing) : blankForm()));
  const [dirty, setDirty] = useState(false);
  const [selPageId, setSelPageId] = useState(draft.pages[0]?.id ?? "");
  const [selFieldId, setSelFieldId] = useState<string | null>(null);
  const [insTab, setInsTab] = useState<"field" | "page" | "settings">("settings");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: "page" | "field"; id: string } | null>(null);
  const [mobilePane, setMobilePane] = useState<"structure" | "canvas" | "inspector">("canvas");

  const pageIdx = Math.max(0, draft.pages.findIndex((p) => p.id === selPageId));
  const page = draft.pages[pageIdx] ?? draft.pages[0];
  const allFields = useMemo(() => flattenFields(draft.pages), [draft.pages]);
  const selField = selFieldId ? allFields.find((f) => f.id === selFieldId) : undefined;

  /* generic mutation — deep-clones, mutates, marks dirty */
  const update = (fn: (d: FormDef) => void) => {
    setDraft((prev) => {
      const next = cloneForm(prev);
      fn(next);
      return next;
    });
    setDirty(true);
  };

  const selectField = (fieldId: string) => { setSelFieldId(fieldId); setInsTab("field"); setMobilePane("inspector"); };
  const selectPage = (pageId: string) => { setSelPageId(pageId); setSelFieldId(null); setInsTab("page"); setMobilePane("canvas"); };

  /* --- field ops --- */
  const addField = (type: FieldType) => {
    const f = newFormField(type, page.fields.length + 1);
    update((d) => { d.pages[pageIdx].fields.push(f); });
    selectField(f.id);
    setMobilePane("canvas");
  };
  const patchField = (fieldId: string, patch: Partial<FormFieldDef>) => {
    update((d) => {
      for (const p of d.pages) {
        const fi = p.fields.findIndex((x) => x.id === fieldId);
        if (fi !== -1) { p.fields[fi] = { ...p.fields[fi], ...patch }; return; }
        for (const parent of p.fields) {
          const ci = (parent.fields ?? []).findIndex((x) => x.id === fieldId);
          if (ci !== -1) { parent.fields![ci] = { ...parent.fields![ci], ...patch }; return; }
        }
      }
    });
  };
  const moveField = (fieldId: string, dir: -1 | 1) => {
    update((d) => {
      for (const p of d.pages) {
        const i = p.fields.findIndex((x) => x.id === fieldId);
        if (i !== -1) {
          const j = i + dir;
          if (j < 0 || j >= p.fields.length) return;
          [p.fields[i], p.fields[j]] = [p.fields[j], p.fields[i]];
          return;
        }
      }
    });
  };
  const moveChildField = (parentSel: string, childId: string, dir: -1 | 1) => {
    update((d) => {
      for (const p of d.pages) {
        const parent = p.fields.find((x) => x.id === parentSel);
        if (parent?.fields) {
          const i = parent.fields.findIndex((x) => x.id === childId);
          const j = i + dir;
          if (i !== -1 && j >= 0 && j < parent.fields.length) {
            [parent.fields[i], parent.fields[j]] = [parent.fields[j], parent.fields[i]];
          }
          return;
        }
      }
    });
  };
  const duplicateField = (fieldId: string) => {
    update((d) => {
      for (const p of d.pages) {
        const i = p.fields.findIndex((x) => x.id === fieldId);
        if (i !== -1) {
          const copy = cloneForm({ ...d, pages: [{ ...p, fields: [p.fields[i]] }] } as FormDef).pages[0].fields[0];
          copy.id = `${fieldId}-copy-${Date.now().toString(36).slice(-4)}`;
          copy.label = `${copy.label} (copy)`;
          p.fields.splice(i + 1, 0, copy);
          return;
        }
      }
    });
    setMobilePane("canvas");
  };
  const removeField = (fieldId: string) => {
    update((d) => {
      for (const p of d.pages) {
        p.fields = p.fields.filter((x) => x.id !== fieldId);
        for (const parent of p.fields) {
          if (parent.fields) parent.fields = parent.fields.filter((x) => x.id !== fieldId);
        }
      }
    });
    if (selFieldId === fieldId) setSelFieldId(null);
  };
  const addChildField = (parentSel: string, type: FieldType) => {
    update((d) => {
      for (const p of d.pages) {
        const parent = p.fields.find((x) => x.id === parentSel);
        if (parent) {
          parent.fields = parent.fields ?? [];
          const f = newFormField(type, parent.fields.length + 1);
          f.id = `${parent.id}-${parent.fields.length + 1}-${Date.now().toString(36).slice(-4)}`;
          parent.fields.push(f);
        }
      }
    });
  };
  const removeChildField = (parentSel: string, childId: string) => {
    update((d) => {
      for (const p of d.pages) {
        const parent = p.fields.find((x) => x.id === parentSel);
        if (parent?.fields) parent.fields = parent.fields.filter((x) => x.id !== childId);
      }
    });
  };

  /* --- page ops --- */
  const addPage = () => {
    const p = newFormPage(draft.pages.length + 1);
    update((d) => { d.pages.push(p); });
    selectPage(p.id);
  };
  const patchPage = (pageId: string, patch: Partial<FormPage>) => {
    update((d) => {
      const i = d.pages.findIndex((p) => p.id === pageId);
      if (i !== -1) d.pages[i] = { ...d.pages[i], ...patch };
    });
  };
  const movePage = (dir: -1 | 1) => {
    update((d) => {
      const i = d.pages.findIndex((p) => p.id === selPageId);
      const j = i + dir;
      if (i !== -1 && j >= 0 && j < d.pages.length) [d.pages[i], d.pages[j]] = [d.pages[j], d.pages[i]];
    });
  };
  const removePage = (pageId: string) => {
    update((d) => {
      if (d.pages.length <= 1) return;
      d.pages = d.pages.filter((p) => p.id !== pageId);
    });
    const next = draft.pages.find((p) => p.id !== pageId);
    if (next && pageId === selPageId) selectPage(next.id);
  };

  const save = (publish?: boolean) => {
    if (!draft.title.trim()) return;
    const finalDraft: FormDef = publish ? { ...draft, status: "published" } : draft;
    if (isNew) {
      addForm(finalDraft.id, finalDraft.title);
      patchForm(finalDraft.id, finalDraft);
      navigate(`/admin/forms/${finalDraft.id}`);
      toast("success", `"${finalDraft.title}" created as draft — now keep editing or publish`);
    } else {
      patchForm(draft.id, { ...finalDraft, updated: "just now" });
      toast("success", publish ? `"${finalDraft.title}" published — live on the public form page` : `"${finalDraft.title}" saved — ${finalDraft.pages.length} pages, ${allFields.length} fields`);
    }
    setDraft(finalDraft);
    setDirty(false);
  };

  const structurePane = (
    <div className="flex min-h-0 flex-col">
      <p className="border-b p-3 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Structure</p>
      <div className="flex flex-col gap-2 p-2">
        {draft.pages.map((p, i) => (
          <div key={p.id}>
            <button type="button" onClick={() => selectPage(p.id)}
              className={cx("t-anim flex w-full items-center gap-2 rounded-[var(--st-radius-ctl)] border p-2 text-left", i === pageIdx && "ring-1")}
              style={{ borderColor: i === pageIdx ? "var(--st-accent)" : "var(--st-border)", background: i === pageIdx ? "var(--st-accent-subtle)" : "var(--st-surface)" }}>
              <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-[6px] font-mono-technical text-[11px] font-bold"
                style={{ background: i === pageIdx ? "var(--st-accent)" : "var(--st-surface-2)", color: i === pageIdx ? "#fff" : "var(--st-text-2)" }}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{p.title}</span>
                <span className="block text-[10.5px] text-[var(--st-muted)]">{p.fields.length} fields</span>
              </span>
            </button>
            {i === pageIdx && (
              <div className="ml-3.5 mt-1 flex flex-col gap-1 border-l pl-2.5" style={{ borderColor: "var(--st-border)" }}>
                {p.fields.map((f, fi) => {
                  const m = FIELD_TYPES[f.type];
                  return (
                    <button key={f.id} type="button" onClick={() => selectField(f.id)}
                      className="t-anim flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] px-1.5 py-1 text-left text-[12px] font-medium hover:bg-[var(--st-surface-2)]"
                      style={{ color: selFieldId === f.id ? "var(--st-accent-strong)" : "var(--st-text-2)", background: selFieldId === f.id ? "var(--st-accent-subtle)" : undefined }}>
                      <m.icon size={12} aria-hidden className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{f.label}</span>
                      <span className="font-mono-technical text-[9.5px] text-[var(--st-muted)]">{fi + 1}</span>
                    </button>
                  );
                })}
                <button type="button" onClick={() => { setSelFieldId(null); setInsTab("page"); setMobilePane("structure"); }}
                  className="t-anim flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] px-1.5 py-1 text-left text-[11.5px] font-semibold text-[var(--st-muted)] hover:bg-[var(--st-surface-2)]">
                  <Plus size={11} aria-hidden /> Page settings
                </button>
              </div>
            )}
          </div>
        ))}
        <Btn variant="secondary" size="sm" icon={<Plus size={12} aria-hidden />} onClick={addPage}>Add page</Btn>
      </div>
      <p className="border-t p-3 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Field palette</p>
      <FieldPalette onAdd={addField} />
    </div>
  );

  const canvasPane = (
    <div className="flex min-w-0 flex-col gap-4">
      {/* page tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {draft.pages.map((p, i) => (
          <button key={p.id} type="button" onClick={() => selectPage(p.id)}
            className="t-anim flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold"
            style={i === pageIdx ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
            {i + 1} · <span className="max-w-[120px] truncate">{p.title}</span>
          </button>
        ))}
        <IconButton label="Add page" onClick={addPage}><Plus size={14} aria-hidden /></IconButton>
      </div>

      <Card padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div className="min-w-0">
            <p className="truncate text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{page.title}</p>
            {page.description && <p className="mt-0.5 truncate text-[12px] text-[var(--st-text-2)]">{page.description}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <Btn variant="quiet" size="sm" onClick={() => { setSelFieldId(null); setInsTab("page"); setMobilePane("inspector"); }}>Page settings</Btn>
            <Pill tone="muted">{page.fields.length} fields</Pill>
          </div>
        </div>
        <div className="flex flex-col gap-2.5 p-3.5">
          {page.fields.length === 0 && (
            <EmptyState icon={<List size={20} aria-hidden />} title="This page is empty" body="Add fields from the palette on the left — conditionals, repeaters and linked objects all render live in the preview."
              action={<Btn variant="primary" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => addField("text")}>Add a text field</Btn>} />
          )}
          {page.fields.map((f, i) => (
            <CanvasFieldCard key={f.id} field={f} index={i} selected={selFieldId === f.id} childrenCount={f.fields?.length}
              onSelect={() => selectField(f.id)}
              onMove={(dir) => moveField(f.id, dir)}
              onDuplicate={() => duplicateField(f.id)}
              onRemove={() => setConfirmDelete({ kind: "field", id: f.id })} />
          ))}
        </div>
      </Card>

      <Banner tone="info" title="Everything renders live">
        Conditionals, repeaters, autosuggest, object pickers and profile auto-fill all run in the preview — the same engine renders the public form page.
      </Banner>
    </div>
  );

  const inspectorPane = (
    <div className="flex min-w-0 flex-col">
      <SegTabs ariaLabel="Inspector" value={insTab} onChange={setInsTab}
        tabs={[{ key: "field", label: "Field" }, { key: "page", label: "Page" }, { key: "settings", label: "Form" }]} />
      <div className="flex flex-col gap-4 p-3.5">
        {insTab === "field" && (
          selField ? (
            <FieldInspector field={selField} allFields={allFields}
              onPatch={(patch) => patchField(selField.id, patch)}
              onRemoveChild={(cid) => removeChildField(selField.id, cid)}
              onMoveChild={(cid, dir) => moveChildField(selField.id, cid, dir)}
              onAddChild={(t) => addChildField(selField.id, t)} />
          ) : (
            <EmptyState icon={<Type size={20} aria-hidden />} title="No field selected" body="Pick a field on the canvas to edit its label, options, conditional logic, data linking and render options." />
          )
        )}
        {insTab === "page" && (
          <PageInspector page={page} pages={draft.pages} pageIndex={pageIdx} onPatch={(patch) => patchPage(page.id, patch)}
            onPageOps={{ move: movePage, remove: () => setConfirmDelete({ kind: "page", id: page.id }) }} />
        )}
        {insTab === "settings" && (
          <FormSettingsInspector form={draft}
            onFormPatch={(patch) => update((d) => { Object.assign(d, patch); })}
            onSettingsPatch={(patch) => update((d) => { d.settings = { ...d.settings, ...patch }; })} />
        )}
      </div>
    </div>
  );

  return (
    <AdminShell scope="site">
      <div className="flex flex-col gap-4">
        {/* top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Btn variant="quiet" size="sm" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => navigate("/admin/forms")}>Forms</Btn>
            <span aria-hidden className="text-[var(--st-muted)]">/</span>
            <input
              value={draft.title} aria-label="Form title" onChange={(e) => update((d) => { d.title = e.target.value; })}
              className="t-anim min-w-0 max-w-full flex-1 rounded-[var(--st-radius-ctl)] border border-transparent bg-transparent px-1.5 py-0.5 text-[18px] font-bold text-[var(--st-text)] hover:border-[var(--st-border-strong)] focus:border-[var(--st-accent)]"
              placeholder="Untitled form" />
            <StatusPill status={draft.status} />
            {dirty && <Pill tone="warning" dot>Unsaved</Pill>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="secondary" size="sm" icon={<Eye size={14} aria-hidden />} onClick={() => setPreviewOpen(true)}>Preview</Btn>
            <Btn variant="secondary" size="sm" icon={<FileText size={14} aria-hidden />} onClick={() => { patchForm(draft.id, draft); navigate(`/admin/forms/${draft.id}/submissions`); }}>Submissions ({draft.responses})</Btn>
            {!isNew && draft.status !== "published" && (
              <Btn variant="secondary" size="sm" onClick={() => save(true)}>Publish</Btn>
            )}
            <Btn variant="primary" size="sm" icon={<Save size={14} aria-hidden />} disabled={!draft.title.trim() || (!dirty && !isNew)} onClick={() => save(false)}>
              {isNew ? "Create form" : "Save"}
            </Btn>
          </div>
        </div>

        {/* stats strip */}
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--st-text-2)]">
          <Pill tone="neutral">{draft.pages.length} pages</Pill>
          <Pill tone="neutral">{allFields.length} fields</Pill>
          <Pill tone="neutral">{allFields.filter((f) => f.conditional).length} conditionals</Pill>
          <Pill tone="neutral">{allFields.filter((f) => f.type === "repeater").length} repeaters</Pill>
          <Pill tone="neutral">{allFields.filter((f) => f.source?.autofill).length} auto-fill</Pill>
          <Pill tone="neutral">{allFields.filter((f) => f.type === "object" && f.source?.linkObject).length} linked</Pill>
          {draft.settings.visibility === "members" && <Pill tone="info">Members only</Pill>}
          {draft.settings.responseLimit && <Pill tone="warning">Limit {draft.settings.responseLimit}</Pill>}
          {draft.settings.closesAt && <Pill tone="warning">Closes {draft.settings.closesAt}</Pill>}
        </div>

        {/* mobile pane switch */}
        <div className="lg:hidden">
          <SegTabs ariaLabel="Builder panes" value={mobilePane} onChange={setMobilePane}
            tabs={[{ key: "structure", label: "Structure" }, { key: "canvas", label: "Canvas" }, { key: "inspector", label: "Inspector" }]} />
        </div>

        {/* 3-pane layout */}
        <div className="grid gap-4 lg:grid-cols-[248px_minmax(0,1fr)_300px]">
          <Card padding="0" className={cx("min-w-0 overflow-y-auto", mobilePane !== "structure" && "hidden lg:block")} style={{ maxHeight: "min(78vh, 720px)" }}>{structurePane}</Card>
          <div className={cx("min-w-0", mobilePane !== "canvas" && "hidden lg:block")}>{canvasPane}</div>
          <Card padding="0" className={cx("min-w-0 overflow-y-auto", mobilePane !== "inspector" && "hidden lg:block")} style={{ maxHeight: "min(78vh, 720px)" }}>{inspectorPane}</Card>
        </div>
      </div>

      {/* preview */}
      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Form preview" description="Exactly what members see — pages, conditionals, repeaters and auto-fill included." size="lg"
        footer={<Btn variant="quiet" onClick={() => setPreviewOpen(false)}>Close preview</Btn>}>
        <FormRuntime form={draft} previewMode />
      </Modal>

      <ConfirmDialog open={!!confirmDelete} onClose={() => setConfirmDelete(null)}
        title={confirmDelete?.kind === "page" ? "Delete this page?" : "Delete this field?"}
        body={confirmDelete?.kind === "page"
          ? `Fields on "${page.title}" will be removed too. This can't be undone after saving.`
          : `"${selField?.label}" will disappear from every response view after saving.`}
        confirmLabel={confirmDelete?.kind === "page" ? "Delete page" : "Delete field"} danger
        onConfirm={() => {
          if (confirmDelete?.kind === "page") removePage(confirmDelete.id);
          else if (confirmDelete?.id) removeField(confirmDelete.id);
          setConfirmDelete(null);
          toast("info", "Deleted in the draft — save to apply");
        }} />
    </AdminShell>
  );
}

/* =================== LIST =================== */

export function FormsListScreen() {
  const { formList, navigate, toast, patchForm, addForm } = useApp();
  const totalResponses = formList.reduce((s, f) => s + f.responses, 0);
  const published = formList.filter((f) => f.status === "published").length;

  const duplicate = (f: FormDef) => {
    const copy = cloneForm(f);
    copy.id = `f-${Date.now().toString(36)}`;
    copy.title = `${f.title} (copy)`;
    copy.status = "draft";
    copy.responses = 0;
    copy.submissions = [];
    copy.updated = "just now";
    addForm(copy.id, copy.title);
    patchForm(copy.id, copy);
    toast("success", `Duplicated "${f.title}" — opened the copy`);
    navigate(`/admin/forms/${copy.id}`);
  };

  return (
    <AdminShell scope="site">
      <AdminPage title="Forms" description="Multi-page forms with conditional logic, repeaters, autosuggest and object-linked fields. Every change renders live in the public page."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate("/admin/forms/new")}>New form</Btn>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Total responses</p><p className="mt-1 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{totalResponses}</p></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Published</p><p className="mt-1 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{published} <span className="text-[13px] text-[var(--st-muted)]">/ {formList.length} forms</span></p></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Features in use</p><p className="mt-1 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{formList.reduce((s, f) => s + f.pages.filter((p) => p.fields.some((x) => x.conditional)).length, 0)} conditional pages · {formList.reduce((s, f) => s + f.pages.flatMap((p) => p.fields).filter((x) => x.type === "repeater").length, 0)} repeaters</p></Card>
        </div>

        <Card className="!p-0" padding="0">
          {formList.map((f) => {
            const fields = flattenFields(f.pages).length;
            return (
              <div key={f.id} className="flex flex-wrap items-center gap-3.5 border-b p-4 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <ListChecks size={17} />
                </span>
                <button type="button" onClick={() => navigate(`/admin/forms/${f.id}`)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{f.title}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-[var(--st-muted)]">{f.description || "No description"}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Pill tone="muted">{f.pages.length} pages</Pill>
                    <Pill tone="muted">{fields} fields</Pill>
                    <Pill tone="muted">{f.submissions.length} recent</Pill>
                    {f.settings.theme !== "boxed" && <Pill tone="neutral">{f.settings.theme}</Pill>}
                  </span>
                </button>
                <div className="flex items-center gap-2.5">
                  <StatusPill status={f.status} />
                  <Pill tone="info">{f.responses} responses</Pill>
                  <Menu width={230} trigger={
                    <Btn variant="quiet" size="sm" aria-label={`Actions for ${f.title}`}>Actions</Btn>
                  }>
                    {(close) => (
                      <div className="flex flex-col">
                        <MenuItem icon={<Settings2 size={14} />} onClick={() => { navigate(`/admin/forms/${f.id}`); close(); }}>Open builder</MenuItem>
                        <MenuItem icon={<Eye size={14} />} onClick={() => { navigate(`/form/${f.id}`); close(); }}>View public page</MenuItem>
                        <MenuItem icon={<FileText size={14} />} onClick={() => { navigate(`/admin/forms/${f.id}/submissions`); close(); }}>Submissions ({f.responses})</MenuItem>
                        <MenuItem icon={<Copy size={14} />} onClick={() => { duplicate(f); close(); }}>Duplicate</MenuItem>
                        <div className="my-1.5 border-t" style={{ borderColor: "var(--st-border)" }} />
                        <MenuItem icon={f.status === "published" ? <X size={14} /> : <Check size={14} />} danger={f.status === "published"}
                          onClick={() => {
                            const next = f.status === "published" ? "draft" : "published";
                            patchForm(f.id, { status: next, updated: "just now" });
                            toast("success", next === "published" ? `"${f.title}" published` : `"${f.title}" unpublished — draft again`);
                            close();
                          }}>
                          {f.status === "published" ? "Unpublish" : "Publish"}
                        </MenuItem>
                      </div>
                    )}
                  </Menu>
                </div>
              </div>
            );
          })}
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== SUBMISSIONS =================== */

export function FormSubmissionsScreen({ id }: { id: string }) {
  const { formList, navigate, toast, patchForm } = useApp();
  const form = formList.find((f) => f.id === id);
  const [detail, setDetail] = useState<{ name: string; email: string; date: string; status: string; summary: string; values: Record<string, string>; id: string } | null>(null);

  if (!form) {
    return (
      <AdminShell scope="site">
        <AdminPage title="Form not found" description="The form you're looking for was removed.">
          <EmptyState icon={<ListChecks size={20} aria-hidden />} title="Form not found" body="It may have been deleted in this session." action={<Btn variant="primary" onClick={() => navigate("/admin/forms")}>Back to forms</Btn>} />
        </AdminPage>
      </AdminShell>
    );
  }

  const rows = form.submissions;
  const markAllRead = () => {
    patchForm(form.id, { submissions: form.submissions.map((s) => ({ ...s, status: "read" as const })) });
    toast("success", `${rows.filter((r) => r.status === "new").length} submissions marked read`);
  };

  const columns: Column<(typeof rows)[number]>[] = [
    { key: "date", label: "Received", sortable: true, mono: true, width: "160px", render: (r) => r.date, sortValue: (r) => r.date },
    { key: "name", label: "Name", sortable: true, render: (r) => (
      <span className="flex items-center gap-2.5">
        <Btn variant="quiet" size="sm" onClick={() => setDetail(r)} className="!px-0 !font-bold">{r.name}</Btn>
      </span>
    ), sortValue: (r) => r.name },
    { key: "email", label: "Email", mono: true, hideOn: "sm", render: (r) => r.email },
    { key: "summary", label: "Summary", hideOn: "md", render: (r) => <span className="text-[var(--st-text-2)]">{r.summary}</span> },
    { key: "status", label: "Status", width: "110px", render: (r) => <StatusPill status={r.status} /> },
    { key: "actions", label: "", width: "140px", align: "right", render: (r) => (
      <span className="flex justify-end gap-1.5">
        <Btn variant="quiet" size="sm" onClick={() => setDetail(r)}>View</Btn>
        {r.status === "new" && (
          <Btn variant="quiet" size="sm" onClick={() => { patchForm(form.id, { submissions: form.submissions.map((s) => (s.id === r.id ? { ...s, status: "read" as const } : s)) }); }}>
            Mark read
          </Btn>
        )}
      </span>
    ) },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title={`Submissions — ${form.title}`} description={`${form.responses} total responses · ${rows.filter((r) => r.status === "new").length} unread. Rows show answers exactly as the form recorded them.`}
        breadcrumb={[{ label: "Forms", to: "/admin/forms" }, { label: form.title, to: `/admin/forms/${form.id}` }, { label: "Submissions" }]}
        actions={
          <>
            <Btn variant="secondary" icon={<Settings2 size={14} aria-hidden />} onClick={() => navigate(`/admin/forms/${form.id}`)}>Open builder</Btn>
            <Btn variant="secondary" onClick={markAllRead}>Mark all read</Btn>
            <Btn variant="primary" icon={<Send size={14} aria-hidden />} onClick={() => toast("success", `Export queued — ${form.title} · ${rows.length} rows · CSV with field labels`)}>Export CSV</Btn>
          </>
        }>
        {rows.length === 0 ? (
          <EmptyState icon={<ListChecks size={20} aria-hidden />} title="No submissions yet"
            body="Fill in the public form page once and the response lands here instantly — values, timestamps and linked objects."
            action={<Btn variant="primary" onClick={() => navigate(`/form/${form.id}`)}>Open the public form</Btn>} />
        ) : (
          <Card padding="0" className="!p-0">
            <DataTable rows={rows} columns={columns} getRowId={(r) => r.id} ariaLabel="Form submissions"
              search={(r, q) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q) || r.summary.toLowerCase().includes(q)}
              filters={[{ key: "status", label: "Status", options: [{ value: "new", label: "Unread" }, { value: "read", label: "Read" }], predicate: (r, v) => r.status === v }]}
              onRowClick={(r) => setDetail(r)} />
          </Card>
        )}
      </AdminPage>
      <SubmissionDetailModal open={!!detail} onClose={() => setDetail(null)} form={form} submission={detail ?? undefined} />
    </AdminShell>
  );
}

/* =================== PUBLIC FORM PAGE =================== */

export function PublicFormScreen({ id }: { id: string }) {
  const { formList, signedIn, navigate, site } = useApp();
  const form = formList.find((f) => f.id === id);

  if (!form) return <NotFoundScreen />;

  const closed = form.status === "closed" || (form.settings.closesAt && new Date(form.settings.closesAt) < new Date("2026-09-01"));
  const full = form.settings.responseLimit != null && form.responses >= form.settings.responseLimit;
  const gated = (form.settings.visibility === "members" || form.settings.requireSignIn) && !signedIn;

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-[720px] grid-cols-1 gap-4">
        {/* hero */}
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={form.status} />
                {form.settings.visibility === "members" && <Pill tone="info">Members only</Pill>}
                {form.settings.oneResponsePerMember && <Pill tone="muted">One response per member</Pill>}
                {form.settings.responseLimit && <Pill tone="warning">{Math.max(0, form.settings.responseLimit - form.responses)} spots left</Pill>}
              </div>
              <h1 className="mt-2 text-[24px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{form.title}</h1>
              {form.description && <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{form.description}</p>}
              <p className="mt-2.5 text-[12px] text-[var(--st-muted)]">{site.name} · {form.pages.length} pages · about {Math.max(1, form.pages.length * 2)} minutes</p>
            </div>
            <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
              <ListChecks size={20} />
            </span>
          </div>
        </Card>

        {closed || full ? (
          <Card>
            <EmptyState icon={<Calendar size={22} aria-hidden />}
              title={closed ? "This form is closed" : "This form is full"}
              body={closed
                ? `It stopped accepting responses${form.settings.closesAt ? ` on ${form.settings.closesAt}` : ""}. Contact ${form.settings.notifyEmail} if you still need to submit.`
                : `The ${form.settings.responseLimit}-response limit was reached. Join the waitlist by emailing ${form.settings.notifyEmail}.`}
              action={<Btn variant="secondary" onClick={() => navigate("/")}>Back to the site</Btn>} />
          </Card>
        ) : gated ? (
          <Card>
            <EmptyState icon={<Users size={22} aria-hidden />} title="Members only"
              body={`Sign in with your ${site.name} account to fill this form — your answers pre-fill from your profile.`}
              action={<Btn variant="primary" onClick={() => navigate("/login")}>Sign in to continue</Btn>} />
          </Card>
        ) : (
          <>
            {signedIn && (
              <Banner tone="info" title="Answers pre-filled from your profile">
                Signed in as a member — fields marked with a lightning bolt auto-fill, and your response links to your account.
              </Banner>
            )}
            <FormRuntime form={form} />
          </>
        )}

        <p className="pb-2 text-center text-[11.5px] text-[var(--st-muted)]">
          Answers go to {form.settings.notifyEmail} · one response per member is recorded · {site.name}
        </p>
      </div>
    </SiteShell>
  );
}

