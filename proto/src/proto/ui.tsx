"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, AlertTriangle, CheckCircle2, Info, Loader2, MoreHorizontal, Search, X, Eye, EyeOff, Star, MapPin } from "lucide-react";
import { useApp } from "./store";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info" | "muted";

/* ---------------- class helpers ---------------- */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/* ---------------- click-away ---------------- */

/** Calls onAway when a pointer-down lands outside the returned ref while active.
 *  Systemic fix: every popover/menu (portal or anchored) closes when the user
 *  clicks anywhere else on the page — the interaction contract of production UIs. */
export function useClickAway<T extends HTMLElement = HTMLDivElement>(onAway: () => void, active: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!active) return;
    const onDoc = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node | null;
      if (t && ref.current && !ref.current.contains(t)) onAway();
    };
    /* mousedown so it closes BEFORE the other click's own action, not after */
    document.addEventListener("mousedown", onDoc, true);
    document.addEventListener("touchstart", onDoc, true);
    return () => {
      document.removeEventListener("mousedown", onDoc, true);
      document.removeEventListener("touchstart", onDoc, true);
    };
  }, [active, onAway]);
  return ref;
}

export function avatarStyle(hue: number, size: number): React.CSSProperties {
  return {
    background: `linear-gradient(135deg, hsl(${hue} 45% 42%), hsl(${(hue + 30) % 360} 42% 30%))`,
    color: "#fff",
    width: size, height: size,
    fontFamily: "var(--font-sans)",
  };
}

export function Avatar({ name, hue, size = 36, className, ring, src }: { name: string; hue: number; size?: number; className?: string; ring?: boolean; src?: string }) {
  const initials = name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  if (src) {
    return (
      <img
        src={src} alt="" aria-hidden="true"
        className={cx("inline-block rounded-full object-cover shrink-0 select-none", ring && "ring-2 ring-white", className)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx("inline-flex items-center justify-center rounded-full font-semibold select-none shrink-0", ring && "ring-2 ring-white", className)}
      style={avatarStyle(hue, size)}
    >
      <span style={{ fontSize: Math.max(10, size * 0.38) }}>{initials}</span>
    </span>
  );
}

/** Member avatar that prefers an uploaded photo (m.avatarUrl) over initials. */
export function MemberAvatar({ member, size = 36, className, ring }: { member?: { name: string; hue: number; avatarUrl?: string } | null; size?: number; className?: string; ring?: boolean }) {
  if (!member) return <Avatar name="?" hue={140} size={size} className={className} ring={ring} />;
  return <Avatar name={member.name} hue={member.hue} size={size} className={className} ring={ring} src={member.avatarUrl} />;
}

/* ---------------- buttons ---------------- */

type BtnVariant = "primary" | "secondary" | "quiet" | "danger" | "ghost-accent";

interface BtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  loading?: boolean;
  icon?: React.ReactNode;
  size?: "sm" | "md";
  block?: boolean;
}

export function Btn({ variant = "secondary", loading, icon, size = "md", block, className, children, disabled, ...rest }: BtnProps) {
  const base = "t-anim inline-flex items-center justify-center gap-2 font-semibold rounded-[var(--st-radius-ctl)] border whitespace-nowrap select-none disabled:opacity-50 disabled:cursor-not-allowed";
  const sizes = size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-[var(--st-ctl-h)] px-4 text-[13.5px]";
  const styles: Record<BtnVariant, string> = {
    primary: "text-[var(--st-accent-contrast)] border-transparent hover:brightness-[0.97] active:brightness-95",
    secondary: "bg-[var(--st-surface)] text-[var(--st-text)] border-[var(--st-border-strong)] hover:bg-[var(--st-surface-2)]",
    quiet: "bg-transparent text-[var(--st-text-2)] border-transparent hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]",
    danger: "bg-[var(--st-danger)] text-white border-transparent hover:brightness-95",
    "ghost-accent": "bg-transparent text-[var(--st-accent)] border-transparent hover:bg-[var(--st-accent-subtle)]",
  };
  const styleVar: React.CSSProperties = variant === "primary"
    ? { background: "var(--st-accent)" }
    : variant === "danger"
      ? { background: "var(--st-danger)" }
      : {};
  return (
    <button
      type={rest.type ?? "button"}
      className={cx(base, sizes, styles[variant], block && "w-full", className)}
      style={styleVar}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={15} className="spinner" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function LinkBtn({ to, variant = "secondary", size = "md", block, className, icon, children, ...rest }: BtnProps & { to: string }) {
  const { navigate } = useApp();
  return (
    <Btn variant={variant} size={size} block={block} className={cx(className, "cursor-pointer")} icon={icon} onClick={() => navigate(to)} {...rest}>
      {children}
    </Btn>
  );
}

/* ---------------- balanced action rows ---------------- */

/** One action in a RowActions bar. Icons render as same-height icon buttons;
 *  actions without icons (beyond the primary) fold into the "More" popover. */
export interface RowAction {
  key: string;
  label: string;
  icon?: React.ElementType;
  onClick?: () => void;
  to?: string;
  variant?: BtnVariant;
  /** force-keep the label even when rendered inline (primary-style) */
  labeled?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

/** The row-balance rule, as a component: every control in a card/row footer
 *  renders at the SAME height (sm = 32px). The primary action keeps its label,
 *  the next 1–2 icon-ful actions render icon-only (title tooltip), and the tail
 *  folds into a "⋯" More popover — so no element ever stretches the row. */
export function RowActions({ actions, max = 4, size = "sm", className, ariaLabel = "Row actions" }: {
  actions: RowAction[]; max?: number; size?: "sm" | "md"; className?: string; ariaLabel?: string;
}) {
  const { navigate } = useApp();
  if (actions.length === 0) return null;

  const run = (a: RowAction) => { if (a.to) navigate(a.to); a.onClick?.(); };

  /* choose the primary: first "primary"-variant action, else first action */
  const primary = actions.find((a) => a.variant === "primary") ?? actions[0];
  const rest = actions.filter((a) => a !== primary);

  /* inline slots: icon actions fill them (icon-only keeps the row compact) */
  const inlineIcons = rest.filter((a) => a.icon).slice(0, Math.max(0, max - 1));
  const overflow = rest.filter((a) => !inlineIcons.includes(a));

  const iconBtn = (a: RowAction) => {
    const Icon = a.icon as React.ElementType;
    return (
    <button key={a.key} type="button" onClick={() => run(a)} disabled={a.disabled} title={a.label} aria-label={a.label}
      className={cx("t-anim inline-grid place-items-center rounded-[var(--st-radius-ctl)] border disabled:opacity-50",
        size === "sm" ? "h-8 w-8" : "h-[var(--st-ctl-h)] w-[var(--st-ctl-h)]",
        a.danger
          ? "border-transparent text-[var(--st-danger)] hover:bg-[var(--st-danger-subtle)]"
          : a.variant === "ghost-accent"
            ? "border-transparent text-[var(--st-accent)] hover:bg-[var(--st-accent-subtle)]"
            : "border-[var(--st-border-strong)] bg-[var(--st-surface)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]")}>
      <Icon size={15} aria-hidden />
    </button>
    );
  };

  return (
    <div className={cx("inline-flex items-center gap-1.5", className)} role="group" aria-label={ariaLabel}>
      <Btn variant={primary.variant === "primary" ? "primary" : primary.variant ?? "secondary"} size={size}
        icon={primary.icon ? (() => { const PIcon = primary.icon as React.ElementType; return <PIcon size={14} aria-hidden />; })() : undefined}
        disabled={primary.disabled} onClick={() => run(primary)}>
        {primary.label}
      </Btn>
      {inlineIcons.map(iconBtn)}
      {overflow.length > 0 && (
        <Menu width={220} trigger={
          <button type="button" title="More actions" aria-label="More actions"
            className={cx("t-anim inline-grid place-items-center rounded-[var(--st-radius-ctl)] border border-[var(--st-border-strong)] bg-[var(--st-surface)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]",
              size === "sm" ? "h-8 w-8" : "h-[var(--st-ctl-h)] w-[var(--st-ctl-h)]")}>
            <MoreHorizontal size={15} aria-hidden />
          </button>
        }>
          {(close) => (
            <div className="p-1">
              {overflow.map((a) => {
                const OIcon = a.icon as React.ElementType | undefined;
                return (
                  <MenuItem key={a.key} icon={OIcon ? <OIcon size={14} aria-hidden /> : undefined} danger={a.danger} disabled={a.disabled}
                    onClick={() => { close(); run(a); }}>
                    {a.label}
                  </MenuItem>
                );
              })}
            </div>
          )}
        </Menu>
      )}
    </div>
  );
}

/* ---------------- pills / badges ---------------- */

const pillStyles: Record<Tone, string> = {
  neutral: "bg-[var(--st-surface-2)] text-[var(--st-text-2)] border-transparent",
  accent: "bg-[var(--st-accent-subtle)] text-[var(--st-accent-strong)] border-transparent",
  success: "bg-[var(--st-success-subtle)] text-[var(--st-success)] border-transparent",
  warning: "bg-[var(--st-warning-subtle)] text-[var(--st-warning)] border-transparent",
  danger: "bg-[var(--st-danger-subtle)] text-[var(--st-danger)] border-transparent",
  info: "bg-[var(--st-surface-2)] text-[var(--st-text-2)] border-[var(--st-border)]",
  muted: "bg-transparent text-[var(--st-muted)] border-[var(--st-border)]",
};

export function Pill({ tone = "neutral", dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold leading-5", pillStyles[tone], className)}>
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: "currentColor" }} />}
      {children}
    </span>
  );
}

export function Dot({ tone = "neutral", className }: { tone?: Tone; className?: string }) {
  const colors: Record<Tone, string> = {
    neutral: "var(--st-muted)", accent: "var(--st-accent)", success: "var(--st-success-dot)",
    warning: "var(--st-warning-dot)", danger: "var(--st-danger)", info: "var(--st-muted)", muted: "var(--st-border-strong)",
  };
  return <span aria-hidden className={cx("h-2 w-2 rounded-full", className)} style={{ background: colors[tone] }} />;
}

/* status pill with semantic mapping */
export function StatusPill({ status }: { status: string }) {
  const map: Record<string, Tone> = {
    published: "success", active: "success", approved: "success", paid: "success", completed: "success", present: "success", counted: "success", appointed: "success", verified: "success", open: "success", yes: "success", accepted: "success",
    pending: "warning", "pending-approval": "warning", draft: "muted", submitted: "info", scheduled: "info", upcoming: "info", invited: "info", "under-review": "info", expiring: "warning", closing: "warning", "closing-soon": "warning", retrying: "warning", late: "warning", maybe: "warning", shortlisted: "info", interview: "info", offer: "accent",
    failed: "danger", rejected: "danger", error: "danger", expired: "danger", trash: "danger", spam: "danger", suspended: "danger", cancelled: "danger", absent: "muted", closed: "muted", inactive: "muted", concluded: "muted", exhausted: "warning", frozen: "warning", "not-installed": "muted", update: "warning", withdrawn: "danger", no: "danger", running: "accent", open_ballot: "accent",
  };
  const tone = map[status] ?? "neutral";
  return <Pill tone={tone} dot>{statusLabel(status)}</Pill>;
}

export function statusLabel(s: string): string {
  return s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/* ---------------- card ---------------- */

export function Card({ className, children, padding = "var(--st-card-pad)", hoverable, ...rest }: { className?: string; children: React.ReactNode; padding?: string; hoverable?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  const cardVar = useCardVar();
  return (
    <div
      data-card-treatment
      className={cx("t-anim rounded-[var(--st-radius-card)] border border-[var(--st-border)]", cardVar, hoverable && "hover:border-[var(--st-border-strong)] hover:-translate-y-[1px] cursor-pointer", className)}
      style={{ padding }}
      {...rest}
    >
      {children}
    </div>
  );
}

export function useCardVar(): string {
  const { designSaved } = useApp();
  const tr = designSaved.treatments ?? {};
  if (tr.card === "flat") return "bg-[var(--st-surface)]";
  if (tr.card === "shadow") return "bg-[var(--st-surface)] shadow-[var(--st-shadow)]";
  if (tr.card === "inset") return "bg-[var(--st-surface-2)]";
  return "bg-[var(--st-surface)] shadow-[var(--st-shadow)]";
}

/* ---------------- inputs ---------------- */

interface FieldShellProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
}

export function Field({ label, hint, error, required, children, htmlFor, className }: FieldShellProps) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={htmlFor} className="text-[13px] font-semibold text-[var(--st-text)]">
          {label}
          {required && <span aria-label="required" className="ml-0.5 text-[var(--st-danger)]">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--st-danger)]">
          <AlertTriangle size={13} aria-hidden /> {error}
        </p>
      ) : hint ? <p className="text-[12px] text-[var(--st-muted)]">{hint}</p> : null}
    </div>
  );
}

export const inputBase = "t-anim w-full rounded-[var(--st-radius-ctl)] border border-[var(--st-border-strong)] bg-[var(--st-surface)] px-3 text-[14px] text-[var(--st-text)] placeholder:text-[var(--st-muted)] hover:border-[var(--st-muted)] focus:border-[var(--st-accent)]";

export function TextInput({ className, invalid, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      className={cx(inputBase, "h-[var(--st-ctl-h)]", invalid && "border-[var(--st-danger)]", className)}
      style={{ paddingTop: "var(--st-input-pad)", paddingBottom: "var(--st-input-pad)" }}
      {...rest}
    />
  );
}

export function Textarea({ className, invalid, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea rows={4} className={cx(inputBase, "min-h-24 py-2.5", invalid && "border-[var(--st-danger)]", className)} {...rest} />;
}

export function SearchInput({ value, onChange, placeholder, className, label }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; label?: string }) {
  return (
    <div className={cx("relative", className)}>
      <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
      <input
        type="search"
        aria-label={label ?? placeholder ?? "Search"}
        className={cx(inputBase, "h-[var(--st-ctl-h)] pl-9")}
        style={{ paddingTop: "var(--st-input-pad)", paddingBottom: "var(--st-input-pad)" }}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function PasswordInput({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  const [reveal, setReveal] = useState(false);
  return (
    <div className="relative">
      <input type={reveal ? "text" : "password"} className={cx(inputBase, "h-[var(--st-ctl-h)] pr-10", className)} style={{ paddingTop: "var(--st-input-pad)", paddingBottom: "var(--st-input-pad)" }} {...rest} />
      <button
        type="button"
        aria-label={reveal ? "Hide password" : "Show password"}
        onClick={() => setReveal((r) => !r)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded text-[var(--st-muted)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]"
      >
        {reveal ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
      </button>
    </div>
  );
}

export function OtpCells({ value, onChange, length = 6, invalid }: { value: string; onChange: (v: string) => void; length?: number; invalid?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = value.padEnd(length, " ").slice(0, length).split("");

  const setAt = (i: number, char: string) => {
    const chars = value.padEnd(length, " ").split("");
    chars[i] = char || " ";
    const next = chars.join("").replace(/\s/g, "");
    onChange(next);
    if (char && i < length - 1) refs.current[i + 1]?.focus();
  };

  return (
    <div role="group" aria-label="One-time code" className="flex gap-2">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          inputMode="numeric"
          aria-label={`Digit ${i + 1}`}
          maxLength={1}
          value={d.trim()}
          onChange={(e) => setAt(i, e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d.trim() && i > 0) refs.current[i - 1]?.focus();
          }}
          className={cx("h-12 w-10 rounded-[var(--st-radius-ctl)] border text-center font-mono-technical text-lg font-medium",
            invalid ? "border-[var(--st-danger)]" : "border-[var(--st-border-strong)]",
            "bg-[var(--st-surface)] text-[var(--st-text)] focus:border-[var(--st-accent)]")}
        />
      ))}
    </div>
  );
}

export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cx(inputBase, "h-[var(--st-ctl-h)] appearance-none pr-9", className)}
        style={{ paddingTop: "var(--st-input-pad)", paddingBottom: "var(--st-input-pad)" }}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
    </div>
  );
}

export function Checkbox({ label, className, ...rest }: { label: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx("t-anim inline-flex cursor-pointer items-center gap-2.5 text-[13.5px] text-[var(--st-text)]", className)}>
      <input type="checkbox" className="peer sr-only" {...rest} />
      <span aria-hidden className="t-anim grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-2 border-[var(--st-border-strong)] bg-[var(--st-surface)] text-transparent peer-checked:border-[var(--st-accent)] peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--st-focus)]" style={{ background: rest.checked ? "var(--st-accent)" : undefined }}>
        <Check size={12} strokeWidth={3} />
      </span>
      <span className="font-medium">{label}</span>
    </label>
  );
}

export function Radio({ label, className, ...rest }: { label: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx("t-anim inline-flex cursor-pointer items-center gap-2.5 text-[13.5px] text-[var(--st-text)]", className)}>
      <input type="radio" className="peer sr-only" {...rest} />
      <span aria-hidden className="t-anim grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 border-[var(--st-border-strong)] bg-[var(--st-surface)] peer-checked:border-[var(--st-accent)]">
        <span className="h-2 w-2 rounded-full scale-0 bg-[var(--st-accent)] transition-transform peer-checked:scale-100" />
      </span>
      <span className="font-medium">{label}</span>
    </label>
  );
}

export function Toggle({ checked, onChange, label, small }: { checked: boolean; onChange: (v: boolean) => void; label?: string; small?: boolean }) {
  const dims = small ? { w: 34, h: 20, k: 14 } : { w: 40, h: 24, k: 18 };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="t-anim relative inline-flex shrink-0 cursor-pointer items-center rounded-full border"
      style={{ width: dims.w, height: dims.h, background: checked ? "var(--st-accent)" : "var(--st-border-strong)", borderWidth: "var(--st-border-w)" }}
    >
      <span aria-hidden className="t-anim absolute rounded-full bg-white shadow-sm" style={{ width: dims.k, height: dims.k, left: checked ? dims.w - dims.k - 3 : 3 }} />
    </button>
  );
}

export function ColorField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <label className="relative h-9 w-9 shrink-0 overflow-hidden rounded-[var(--st-radius-ctl)] border-2 border-[var(--st-border-strong)]" style={{ background: value }}>
        <input type="color" aria-label="Pick colour" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <input value={value} onChange={(e) => onChange(e.target.value)} aria-label="Colour value" className="font-mono-technical h-9 w-[92px] rounded-[var(--st-radius-ctl)] border border-[var(--st-border-strong)] bg-[var(--st-surface)] px-2 text-[13px] text-[var(--st-text)]" />
    </div>
  );
}

export function Slider({ value, min, max, step = 1, onChange, suffix }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={suffix}
        min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--st-accent)] [&::-webkit-slider-thumb]:shadow"
        style={{ background: `linear-gradient(to right, var(--st-accent) ${pct}%, var(--st-border-strong) ${pct}%)` }}
      />
      <span className="font-mono-technical w-[64px] shrink-0 text-right text-[12.5px] font-medium text-[var(--st-text-2)]">{value}{suffix}</span>
    </div>
  );
}

/* ---------------- tabs ---------------- */

export function Tabs<T extends string>({ tabs, value, onChange, className, ariaLabel }: { tabs: { key: T; label: string; badge?: React.ReactNode }[]; value: T; onChange: (t: T) => void; className?: string; ariaLabel?: string }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={cx("flex gap-1 overflow-x-auto border-b border-[var(--st-border)]", className)}>
      {tabs.map((tb) => {
        const active = tb.key === value;
        return (
          <button
            key={tb.key}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tb.key)}
            className={cx(
              "t-anim relative -mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[13.5px] font-semibold",
              active ? "border-[var(--st-accent)] text-[var(--st-accent-strong)]" : "border-transparent text-[var(--st-text-2)] hover:border-[var(--st-border-strong)] hover:text-[var(--st-text)]"
            )}
          >
            {tb.label}
            {tb.badge}
          </button>
        );
      })}
    </div>
  );
}

export function SegTabs<T extends string>({ tabs, value, onChange, className, ariaLabel }: { tabs: { key: T; label: string }[]; value: T; onChange: (t: T) => void; className?: string; ariaLabel?: string }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={cx("t-anim no-scrollbar inline-flex max-w-full overflow-x-auto rounded-[var(--st-radius-ctl)] border border-[var(--st-border)] bg-[var(--st-surface-2)] p-1", className)}>
      {tabs.map((tb) => (
        <button
          key={tb.key}
          role="tab"
          aria-selected={tb.key === value}
          onClick={() => onChange(tb.key)}
          className={cx("t-anim shrink-0 whitespace-nowrap rounded-[calc(var(--st-radius-ctl)-2px)] px-3 py-1.5 text-[13px] font-semibold",
            tb.key === value ? "bg-[var(--st-surface)] text-[var(--st-text)] shadow-sm" : "text-[var(--st-text-2)] hover:text-[var(--st-text)]")}
        >
          {tb.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- notices / banners ---------------- */

export function Banner({ tone = "info", title, children, action, onDismiss, className }: { tone?: "info" | "success" | "warning" | "danger"; title?: string; children: React.ReactNode; action?: React.ReactNode; onDismiss?: () => void; className?: string }) {
  const icons = { info: <Info size={16} />, success: <CheckCircle2 size={16} />, warning: <AlertTriangle size={16} />, danger: <AlertTriangle size={16} /> };
  const colors = {
    info: { bg: "var(--st-surface-2)", fg: "var(--st-text-2)", icon: "var(--st-accent)", border: "var(--st-border)" },
    success: { bg: "var(--st-success-subtle)", fg: "var(--st-text)", icon: "var(--st-success)", border: "transparent" },
    warning: { bg: "var(--st-warning-subtle)", fg: "var(--st-text)", icon: "var(--st-warning)", border: "transparent" },
    danger: { bg: "var(--st-danger-subtle)", fg: "var(--st-text)", icon: "var(--st-danger)", border: "transparent" },
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("anim-pop flex items-start gap-3 rounded-[var(--st-radius-ctl)] border p-3.5", className)} style={{ background: colors.bg, borderColor: colors.border }}>
      <span aria-hidden className="mt-0.5 shrink-0" style={{ color: colors.icon }}>{icons[tone]}</span>
      <div className="min-w-0 flex-1">
        {title && <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{title}</p>}
        <div className="text-[13px]" style={{ color: colors.fg }}>{children}</div>
      </div>
      {action}
      {onDismiss && (
        <button type="button" aria-label="Dismiss" onClick={onDismiss} className="grid h-7 w-7 shrink-0 place-items-center rounded text-[var(--st-muted)] hover:bg-[var(--st-surface)] hover:text-[var(--st-text)]">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/* ---------------- data-state views ---------------- */

export function LoadingView({ rows = 4, label }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label ?? "Loading"} className="flex flex-col gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="skeleton h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-2/5" />
            <div className="skeleton h-3 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--st-radius-card)] border border-dashed border-[var(--st-border-strong)] px-6 py-12 text-center">
      <span aria-hidden className="grid h-11 w-11 place-items-center rounded-full bg-[var(--st-surface-2)] text-[var(--st-text-2)]">{icon ?? <Search size={18} />}</span>
      <p className="text-[15px] font-semibold text-[var(--st-text)]">{title}</p>
      <p className="max-w-sm text-[13px] text-[var(--st-text-2)]">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorView({ title = "Couldn't load this", body, onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-[var(--st-radius-card)] border border-[var(--st-danger)]/30 bg-[var(--st-danger-subtle)] p-5">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-[var(--st-text)]"><AlertTriangle size={15} aria-hidden style={{ color: "var(--st-danger)" }} /> {title}</p>
      {body && <p className="text-[13px] text-[var(--st-text-2)]">{body}</p>}
      {onRetry && <Btn variant="secondary" size="sm" icon={<span aria-hidden>↻</span>} onClick={onRetry} className="mt-1">Retry</Btn>}
    </div>
  );
}

export function PermissionView({ scope, required }: { scope: string; required: string }) {
  const { setPersona } = useApp();
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--st-radius-card)] border border-[var(--st-border)] bg-[var(--st-surface)] px-6 py-16 text-center">
      <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-[var(--st-warning-subtle)] text-[var(--st-warning)]"><AlertTriangle size={20} /></span>
      <div>
        <p className="text-[16px] font-semibold text-[var(--st-text)]">You don't have access to {scope}</p>
        <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--st-text-2)]">This workspace needs the <strong>{required}</strong> capability. Ask a network administrator, or switch persona from the account menu to preview it.</p>
      </div>
      <Btn variant="primary" size="sm" onClick={() => setPersona("network-admin")}>Preview as network administrator</Btn>
    </div>
  );
}

/* ---------------- dialog primitives ---------------- */

export function Modal({ open, onClose, title, description, children, footer, size = "md", danger }: {
  open: boolean; onClose: () => void; title: string; description?: string;
  children?: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl"; danger?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const descriptionId = React.useId();
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const isTopDialog = () => {
      const dialogs = document.querySelectorAll('[data-modal-dialog="true"]');
      return dialogs.item(dialogs.length - 1) === dialog;
    };
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]',
    )).filter(element => element.tabIndex >= 0 && !element.matches(':disabled, [hidden], [aria-disabled="true"]') && element.getClientRects().length > 0);
    const initialFocus = dialog.querySelector<HTMLElement>('[autofocus]');
    (initialFocus ?? dialog).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopDialog()) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key !== "Tab") return;
      const targets = focusable();
      const first = targets[0];
      const last = targets[targets.length - 1];
      if (!first) {
        e.preventDefault();
        dialog.focus();
      } else if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog || !dialog.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (isTopDialog() && e.target instanceof Node && !dialog.contains(e.target)) dialog.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center">
      <button type="button" tabIndex={-1} aria-label="Close dialog" className="fade-in absolute inset-0 bg-black/45 backdrop-blur-[1px]" onClick={onClose} style={{ height: "100dvh" }} />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} aria-describedby={description ? descriptionId : undefined} data-modal-dialog="true" tabIndex={-1} className={cx("anim-pop relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[var(--st-radius-card)] sm:rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] shadow-[var(--st-shadow-md)]", widths[size])} style={{ borderColor: "var(--st-border)" }}>
        <div className="flex items-start justify-between gap-4 border-b p-5" style={{ borderColor: "var(--st-border)" }}>
          <div>
            <h2 className={cx("text-[16px] font-bold", danger && "text-[var(--st-danger)]")} style={{ color: danger ? undefined : "var(--st-text)" }}>{title}</h2>
            {description && <p id={descriptionId} className="mt-1 text-[13px] text-[var(--st-text-2)]">{description}</p>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-muted)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]">
            <X size={16} />
          </button>
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>}
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t p-4" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel = "Confirm", danger, loading }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; body: string;
  confirmLabel?: string; danger?: boolean; loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" danger={danger}
      footer={
        <>
          <Btn variant="quiet" onClick={onClose}>Cancel</Btn>
          <Btn variant={danger ? "danger" : "primary"} loading={loading} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Btn>
        </>
      }
    >
      <p className="text-[13.5px] leading-relaxed text-[var(--st-text-2)]">{body}</p>
    </Modal>
  );
}

export function Sheet({ open, onClose, title, children, footer, side = "right" }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; side?: "right" | "left";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close panel" className="fade-in absolute inset-0 bg-black/45" onClick={onClose} />
      <div className="anim-pop absolute inset-y-0 flex w-full max-w-md flex-col bg-[var(--st-surface)] shadow-[var(--st-shadow-md)]" style={{ [side]: 0 } as React.CSSProperties}>
        <div className="flex items-center justify-between border-b p-4" style={{ borderColor: "var(--st-border)" }}>
          <h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-muted)] hover:bg-[var(--st-surface-2)]"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t p-4" style={{ borderColor: "var(--st-border)" }}>{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- menu (dropdown) ---------------- */

/**
 * Portal-based dropdown menu.
 * Renders its panel in document.body with `position: fixed`, so it can never be
 * clipped by ancestor `overflow-hidden` / `overflow-x-auto` containers (subheaders,
 * sticky table heads, cards). Positions by measuring the trigger rect directly on
 * the DOM (no state round-trip), repositions on scroll/resize, and flips up when
 * the viewport bottom would clip it.
 */
export function Menu({ trigger, children, align = "end", width = 220, panelClassName }: { trigger: React.ReactNode; children: (close: () => void) => React.ReactNode; align?: "start" | "end"; width?: number; panelClassName?: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const wrap = wrapRef.current;
    if (!open || !panel || !wrap) return;
    const place = () => {
      const r = wrap.getBoundingClientRect();
      let left = align === "start" ? r.left : r.right - width;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      let top = r.bottom + 6;
      const h = panel.offsetHeight;
      if (h > 0 && top + h > window.innerHeight - 8) {
        const flipped = r.top - h - 6;
        top = flipped > 8 ? flipped : Math.max(8, window.innerHeight - h - 8);
      }
      panel.style.top = `${top}px`;
      panel.style.left = `${left}px`;
      panel.style.visibility = "visible";
    };
    place();
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrap.contains(t) || panel.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, align, width]);

  return (
    <div className="relative shrink-0" ref={wrapRef}>
      <div aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="contents">{trigger}</div>
      {open && createPortal(
        <div ref={panelRef} role="menu"
          className={cx("anim-pop fixed z-[300] max-h-[min(720px,calc(100dvh-16px))] overflow-x-hidden overflow-y-auto overscroll-contain rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] py-1.5 shadow-[var(--st-shadow-md)]", panelClassName)}
          style={{ borderColor: "var(--st-border)", minWidth: width, top: 0, left: 0, visibility: "hidden" }}>
          {children(() => setOpen(false))}
        </div>, document.body)}
    </div>
  );
}

export function MenuItem({ children, onClick, icon, danger, disabled, badge, chevron }: { children: React.ReactNode; onClick?: () => void; icon?: React.ReactNode; danger?: boolean; disabled?: boolean; badge?: string; chevron?: "up" | "down" }) {
  return (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick}
      className={cx("t-anim flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-[var(--st-surface-2)]", danger ? "text-[var(--st-danger)]" : "text-[var(--st-text)]")}>
      {icon && <span aria-hidden className="shrink-0 text-[var(--st-text-2)]">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {badge && <span aria-hidden className="grid min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[10px] font-bold leading-[16px] text-white" style={{ background: "var(--st-danger)", fontVariantNumeric: "tabular-nums" }}>{badge}</span>}
      {chevron && <span aria-hidden className="shrink-0 text-[var(--st-muted)]">{chevron === "up" ? "▴" : "▾"}</span>}
    </button>
  );
}

/* ---------------- tooltip ---------------- */

export function Tooltip({ label, children, side = "top" }: { label: string; children: React.ReactNode; side?: "top" | "bottom" }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative inline-flex" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)} onFocus={() => setShow(true)} onBlur={() => setShow(false)}>
      {children}
      {show && (
        <span role="tooltip" className="anim-pop pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-md px-2 py-1 text-[11.5px] font-medium text-white shadow-md"
          style={{ background: "#0f172a", [side === "top" ? "bottom" : "top"]: "calc(100% + 6px)" } as React.CSSProperties}>
          {label}
        </span>
      )}
    </span>
  );
}

export function IconButton({ label, children, onClick, className, active }: { label: string; children: React.ReactNode; onClick?: () => void; className?: string; active?: boolean }) {
  return (
    <Tooltip label={label}>
      <button type="button" aria-label={label} onClick={onClick}
        className={cx("t-anim grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]", active && "bg-[var(--st-accent-subtle)] text-[var(--st-accent-strong)]", className)}>
        {children}
      </button>
    </Tooltip>
  );
}

/* ---------------- misc ---------------- */

export function Rating({ value, count, onChange, size = 14 }: { value: number; count?: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1" role={onChange ? "radiogroup" : "img"} aria-label={`${value} out of 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <button key={i} type="button" disabled={!onChange} aria-label={`${i + 1} star${i ? "s" : ""}`} onClick={() => onChange?.(i + 1)}
          className={cx(onChange && "cursor-pointer hover:scale-110 transition-transform", !onChange && "cursor-default")}>
          <Star size={size} aria-hidden className={i < Math.round(value) ? "fill-[#f59e0b] text-[#f59e0b]" : "text-[var(--st-border-strong)]"} />
        </button>
      ))}
      {count !== undefined && <span className="ml-0.5 text-[12px] font-semibold text-[var(--st-text-2)]">{count > 0 ? `${count} rating${count > 1 ? "s" : ""}` : "—"}</span>}
    </span>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cx("border-0 border-t", className)} style={{ borderColor: "var(--st-border)" }} />;
}

/** Accordion row — the rule for "many settings": sections render as collapsible
 *  rows (one open at a time by convention), never a long scroll of cards. */
export function Accordion({ title, hint, icon: Icon, open, onToggle, meta, children }: {
  title: string;
  hint?: string;
  icon?: React.ElementType;
  open: boolean;
  onToggle: () => void;
  meta?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)]" style={{ borderColor: open ? "var(--st-accent)" : "var(--st-border)" }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="t-anim flex min-h-11 w-full items-center gap-3 rounded-[var(--st-radius-card)] px-4 py-3 text-left hover:bg-[var(--st-surface-2)]">
        {Icon && (
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]"
            style={{ background: open ? "var(--st-accent)" : "var(--st-surface-2)", color: open ? "#fff" : "var(--st-accent-strong)" }}>
            <Icon size={15} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{title}</span>
          {hint && <span className="mt-0.5 block truncate text-[12px]" style={{ color: "var(--st-text-2)" }}>{hint}</span>}
        </span>
        {meta && <span className="shrink-0">{meta}</span>}
        <ChevronDown size={15} aria-hidden className={cx("t-anim shrink-0 text-[var(--st-muted)]", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t px-4 py-4" style={{ borderColor: "var(--st-border)" }}>
          {children}
        </div>
      )}
    </div>
  );
}

export function MetaLabel({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return <span className={cx("text-[11.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]", mono && "font-mono-technical")}>{children}</span>;
}

export function KeyValue({ items, columns = 2, className }: { items: { k: string; v: React.ReactNode; mono?: boolean }[]; columns?: number; className?: string }) {
  return (
    <dl className={cx("grid gap-x-8 gap-y-3.5", columns === 3 ? "sm:grid-cols-3" : columns === 1 ? "" : "sm:grid-cols-2", className)}>
      {items.map((it) => (
        <div key={it.k} className="min-w-0">
          <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{it.k}</dt>
          <dd className={cx("mt-0.5 break-words text-[13.5px] font-medium text-[var(--st-text)]", it.mono && "font-mono-technical")}>{it.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Progress({ value, max = 100, tone = "accent" }: { value: number; max?: number; tone?: "accent" | "success" | "warning" | "danger" }) {
  const pct = Math.min(100, (value / max) * 100);
  const color = { accent: "var(--st-accent)", success: "var(--st-success-dot)", warning: "var(--st-warning-dot)", danger: "var(--st-danger)" }[tone];
  return (
    <div role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--st-surface-2)]">
      <div className="t-anim h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function MapPinBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-[12px] text-[var(--st-text-2)]">
      <MapPin size={12} aria-hidden className="text-[var(--st-muted)]" />
      {children}
    </span>
  );
}

export function money(amount: number, currency = "BDT"): string {
  return `${currency} ${amount.toLocaleString("en-US")}`;
}

/* breadcrumb */
export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  const { navigate } = useApp();
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
      {items.map((it, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span aria-hidden className="text-[var(--st-muted)]">/</span>}
          {it.to ? (
            <button type="button" onClick={() => navigate(it.to!)} className="font-medium text-[var(--st-text-2)] hover:text-[var(--st-accent)] hover:underline">{it.label}</button>
          ) : (
            <span className="font-semibold text-[var(--st-text)]" aria-current="page">{it.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

/* page header for public screens */
export function PageHead({ title, description, action, tabs }: { title: string; description?: string; action?: React.ReactNode; tabs?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b pb-4" style={{ borderColor: "var(--st-border)" }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-[13.5px] text-[var(--st-text-2)]">{description}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {tabs}
    </div>
  );
}

/* ---------------- QR code (decorative, deterministic) ---------------- */

export function QrCode({ seed, size = 132, className, quiet = true }: { seed: string; size?: number; className?: string; quiet?: boolean }) {
  const modules = 25;
  const pad = quiet ? 2 : 0;
  // lazy import avoided: inline deterministic pattern (same algorithm as social.qrPath)
  const path = qrPathLocal(seed);
  return (
    <svg viewBox={`0 0 ${modules + pad * 2} ${modules + pad * 2}`} width={size} height={size} className={className} role="img" aria-label="QR code" shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="var(--st-surface)" rx="1.5" />
      <g transform={`translate(${pad} ${pad})`} fill="currentColor" style={{ color: "var(--st-text)" }}>
        <path d={path} />
      </g>
    </svg>
  );
}

function qrPathLocal(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let x = h >>> 0;
  const rand = () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 0xffffffff;
  };
  const modules = 25;
  const cells: string[] = [];
  const isFinder = (r: number, c: number) => {
    const inBox = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    return inBox(0, 0) || inBox(0, modules - 7) || inBox(modules - 7, 0);
  };
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (isFinder(r, c)) continue;
      if (r === 6 || c === modules - 8) continue;
      if (rand() > 0.52) cells.push(`M${c} ${r}h1v1h-1z`);
    }
  }
  const finder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (edge || core) cells.push(`M${c0 + c} ${r0 + r}h1v1h-1z`);
      }
    }
  };
  finder(0, 0);
  finder(0, modules - 7);
  finder(modules - 7, 0);
  for (let c = 8; c < modules - 8; c += 2) cells.push(`M${c} 6h1v1h-1z`);
  for (let r = 8; r < modules - 8; r += 2) cells.push(`M${modules - 8} ${r}h1v1h-1z`);
  return cells.join("");
}

/* ---------------- Sticky right rail ---------------- */

export function Rail({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <aside className={cx("hidden w-[300px] shrink-0 lg:block", className)} aria-label="Sidebar">
      <div className="sticky top-[calc(var(--st-header-h)+64px)] max-h-[calc(100dvh-var(--st-header-h)-88px)] overflow-y-auto no-scrollbar flex flex-col gap-4 pb-2">
        {children}
      </div>
    </aside>
  );
}

/* ---------------- Connection degree badge ---------------- */

export function DegreeBadge({ degree, className }: { degree: 1 | 2 | 3; className?: string }) {
  const text = degree === 1 ? "1st" : degree === 2 ? "2nd" : "3rd";
  return (
    <span className={cx("inline-flex items-center gap-1 text-[11.5px] font-semibold", className)} style={{ color: degree === 1 ? "var(--st-accent-strong)" : "var(--st-muted)" }}>
      <span aria-hidden className="grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold"
        style={{ background: degree === 1 ? "var(--st-accent-subtle)" : "var(--st-surface-2)", color: degree === 1 ? "var(--st-accent-strong)" : "var(--st-muted)" }}>{degree}</span>
      <span>{text}-degree</span>
    </span>
  );
}

/* ---------------- Stat tile ---------------- */

export function StatTile({ value, label, hint, tone = "neutral", className }: { value: string | number; label: string; hint?: string; tone?: "neutral" | "accent" | "success" | "warning"; className?: string }) {
  const color = tone === "accent" ? "var(--st-accent-strong)" : tone === "success" ? "var(--st-success)" : tone === "warning" ? "var(--st-warning)" : "var(--st-text)";
  return (
    <div className={cx("flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[var(--st-radius-card)] border p-3.5", className)} style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <p className="font-mono-technical text-[19px] font-bold leading-normal" style={{ color }}>{value}</p>
      <p className="min-w-0 flex-1 truncate text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{label}{hint && <span className="font-normal text-[11px] text-[var(--st-muted)]"> · {hint}</span>}</p>
    </div>
  );
}

/* ---------------- Upload image control ---------------- */

export function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

export function UploadDropzone({ onFile, hint, compact }: { onFile: (file: File) => void; hint?: string; compact?: boolean }) {
  const inputId = React.useId();
  const [drag, setDrag] = React.useState(false);
  return (
    <label
      htmlFor={inputId}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault(); setDrag(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className={cx("t-anim flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--st-radius-card)] border-2 border-dashed text-center transition-colors", compact ? "min-h-[96px] p-4" : "min-h-[160px] p-6")}
      style={{ borderColor: drag ? "var(--st-accent)" : "var(--st-border-strong)", background: drag ? "var(--st-accent-subtle)" : "var(--st-surface)" }}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden style={{ color: "var(--st-accent)" }}>
        <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      </svg>
      <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Drag a photo here, or click to browse</span>
      <span className="text-[11.5px]" style={{ color: "var(--st-muted)" }}>{hint ?? "PNG or JPG · up to 5 MB"}</span>
      <input id={inputId} type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.currentTarget.value = ""; }} />
    </label>
  );
}

/* ---------------- Section header (screen-internal) ---------------- */

export function SectionHead({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{title}</h2>
        {hint && <p className="mt-0.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{hint}</p>}
      </div>
      {action}
    </div>
  );
}
