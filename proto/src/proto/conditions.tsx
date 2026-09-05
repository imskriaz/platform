"use client";

/* ============================================================
 * SHARED CONDITIONAL PROCESSOR
 * One rule model for commerce eligibility and form visibility.
 * Domain rules read the member/inventory context; any other field
 * key reads from `values`, which is how the form runtime uses it.
 * ============================================================ */

import React from "react";
import { CircleCheck, Lock } from "lucide-react";
import { Pill } from "./ui";

export type DomainConditionField =
  | "audience"
  | "batch"
  | "chapter"
  | "plan"
  | "memberType"
  | "date"
  | "seatsLeft"
  | "perMember";

/** Domain field or a form field id such as `vf-10`. */
export type ConditionField = DomainConditionField | (string & {});

export type ConditionOp =
  | "is"
  | "isNot"
  | "gte"
  | "lte"
  | "before"
  | "after"
  | "max"
  | "min"
  | "equals"
  | "not-equals"
  | "contains"
  | "filled"
  | "empty";

export interface ConditionRule {
  field: ConditionField;
  op: ConditionOp;
  value?: string | number;
  note?: string;
}

export interface ConditionGroup {
  logic: "and" | "or";
  rules: ConditionRule[];
}

export type ConditionSet = ConditionRule[] | ConditionGroup;

export interface ConditionContext {
  member?: { batch?: string | number; chapter?: string; plan?: string; memberType?: string } | null;
  now?: Date;
  seatsLeft?: number;
  /** Number already held; callers can include the pending quantity. */
  heldCount?: number;
  /** Form answers, keyed by field id. */
  values?: Record<string, string>;
}

export const CONDITION_FIELDS: {
  key: DomainConditionField;
  label: string;
  ops: ConditionOp[];
  valueKind: "none" | "text" | "number" | "date" | "select";
  options?: string[];
}[] = [
  { key: "audience", label: "Audience", ops: ["is", "isNot"], valueKind: "select", options: ["members", "visitors", "anyone"] },
  { key: "batch", label: "Graduation batch", ops: ["gte", "lte", "is", "isNot"], valueKind: "number" },
  { key: "chapter", label: "Chapter", ops: ["is", "isNot"], valueKind: "text" },
  { key: "plan", label: "Membership plan", ops: ["is", "isNot"], valueKind: "text" },
  { key: "memberType", label: "Member type", ops: ["is", "isNot"], valueKind: "text" },
  { key: "date", label: "Cut-off date", ops: ["before", "after"], valueKind: "date" },
  { key: "seatsLeft", label: "Seats remaining", ops: ["lte", "gte"], valueKind: "number" },
  { key: "perMember", label: "Per-member limit", ops: ["max", "min"], valueKind: "number" },
];

export const CONDITION_OPS: Record<ConditionOp, string> = {
  is: "is",
  isNot: "is not",
  gte: "is at least",
  lte: "is at most",
  before: "until",
  after: "from",
  max: "max",
  min: "min",
  equals: "is equal to",
  "not-equals": "is not equal to",
  contains: "includes",
  filled: "is filled in",
  empty: "is empty",
};

export const FORM_CONDITION_OPS: { key: ConditionOp; label: string; needsValue: boolean }[] = [
  { key: "equals", label: CONDITION_OPS.equals, needsValue: true },
  { key: "not-equals", label: CONDITION_OPS["not-equals"], needsValue: true },
  { key: "contains", label: CONDITION_OPS.contains, needsValue: true },
  { key: "filled", label: CONDITION_OPS.filled, needsValue: false },
  { key: "empty", label: CONDITION_OPS.empty, needsValue: false },
];

const DOMAIN_FIELDS = new Set<DomainConditionField>(CONDITION_FIELDS.map((f) => f.key));

/** Human sentence for a single domain rule. Form rules use their editor labels. */
export function conditionHint(rule: ConditionRule): string {
  const v = rule.value;
  switch (rule.field) {
    case "audience": return v === "members" ? "Members only" : v === "visitors" ? "Guests only" : "Open to everyone";
    case "batch": return rule.op === "gte" ? `Batch ${v} or later` : rule.op === "lte" ? `Batch ${v} or earlier` : `Batch ${rule.op === "is" ? "is" : "isn't"} ${v}`;
    case "chapter": return rule.op === "is" ? `${v} chapter` : `Outside ${v}`;
    case "plan": return rule.op === "is" ? `${v} plan` : `Not on ${v}`;
    case "memberType": return rule.op === "is" ? `${v} only` : `Not ${v}`;
    case "date": return rule.op === "before" ? `Until ${formatDate(String(v))}` : `From ${formatDate(String(v))}`;
    case "seatsLeft": return rule.op === "lte" ? `While ${v}+ seats remain` : `Only while over ${v} seats`;
    case "perMember": return rule.op === "max" ? `Limit ${v} per member` : `Minimum ${v}`;
    default: return rule.note ?? `${rule.field} ${CONDITION_OPS[rule.op]}${v == null ? "" : ` ${v}`}`;
  }
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function evalRule(rule: ConditionRule, ctx: ConditionContext, now: Date): boolean {
  const v = rule.value;
  if (!DOMAIN_FIELDS.has(rule.field as DomainConditionField)) {
    const answer = (ctx.values?.[rule.field] ?? "").trim();
    const expected = String(v ?? "");
    switch (rule.op) {
      case "equals": case "is": return answer === expected;
      case "not-equals": case "isNot": return answer !== expected;
      case "contains": return answer.split(",").map((s) => s.trim()).includes(expected) || answer.toLowerCase().includes(expected.toLowerCase());
      case "filled": return answer !== "";
      case "empty": return answer === "";
      case "gte": case "min": return Number(answer) >= Number(v);
      case "lte": case "max": return Number(answer) <= Number(v);
      default: return true;
    }
  }

  const m = ctx.member ?? null;
  switch (rule.field) {
    case "audience": return v === "members" ? !!m : v === "visitors" ? !m : true;
    case "batch": {
      const batch = m?.batch;
      if (batch == null) return false;
      return rule.op === "gte" ? Number(batch) >= Number(v) : rule.op === "lte" ? Number(batch) <= Number(v) : rule.op === "is" || rule.op === "equals" ? Number(batch) === Number(v) : Number(batch) !== Number(v);
    }
    case "chapter": return rule.op === "is" || rule.op === "equals" ? m?.chapter === v : m?.chapter !== v;
    case "plan": return rule.op === "is" || rule.op === "equals" ? m?.plan === v : m?.plan !== v;
    case "memberType": return rule.op === "is" || rule.op === "equals" ? m?.memberType === v : m?.memberType !== v;
    case "date": {
      const cut = new Date(String(v));
      return Number.isNaN(cut.getTime()) || (rule.op === "before" ? now <= cut : now >= cut);
    }
    case "seatsLeft": return rule.op === "lte" ? (ctx.seatsLeft ?? 0) > 0 : (ctx.seatsLeft ?? 0) >= Number(v);
    case "perMember": return rule.op === "max" ? (ctx.heldCount ?? 0) < Number(v) : (ctx.heldCount ?? 0) >= Number(v);
    default: return true;
  }
}

export interface ConditionResult { ok: boolean; failed: ConditionRule[] }

/** Evaluate a rule list or and/or group. Empty / missing sets are available. */
export function evalConditions(set: ConditionSet | undefined, ctx: ConditionContext = {}): ConditionResult {
  if (!set) return { ok: true, failed: [] };
  const rules = Array.isArray(set) ? set : set.rules;
  if (rules.length === 0) return { ok: true, failed: [] };
  const logic = Array.isArray(set) ? "and" : set.logic;
  const now = ctx.now ?? new Date();
  const results = rules.map((rule) => ({ rule, pass: evalRule(rule, ctx, now) }));
  const ok = logic === "and" ? results.every((result) => result.pass) : results.some((result) => result.pass);
  return { ok, failed: ok ? [] : results.filter((result) => !result.pass).map((result) => result.rule) };
}

export function conditionMatches(set: ConditionSet | undefined, ctx: ConditionContext = {}): boolean {
  return evalConditions(set, ctx).ok;
}

export function ConditionPills({ rules, ctx, compact }: { rules?: ConditionRule[]; ctx: ConditionContext; compact?: boolean }) {
  if (!rules || rules.length === 0) return compact ? null : <Pill tone="success">Open to all</Pill>;
  const { ok, failed } = evalConditions(rules, ctx);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {(compact ? rules.slice(0, 1) : rules).map((rule, i) => <Pill key={`${rule.field}-${i}`} tone="muted">{conditionHint(rule)}</Pill>)}
      {!compact && rules.length > 1 && <Pill tone="muted">+{rules.length - 1}</Pill>}
      {ok
        ? <Pill tone="success"><span className="flex items-center gap-1"><CircleCheck size={10} aria-hidden /> You qualify</span></Pill>
        : <Pill tone="warning"><span className="flex items-center gap-1"><Lock size={10} aria-hidden /> {conditionHint(failed[0])}</span></Pill>}
    </span>
  );
}

export function conditionBlockCopy(failed: ConditionRule[]): string {
  if (!failed.length) return "";
  const rule = failed[0];
  switch (rule.field) {
    case "audience": return "Sign in with your member account to select this option.";
    case "batch": return `This option is reserved for batch ${rule.op === "gte" ? `${rule.value} and later` : `${rule.value} and earlier`}.`;
    case "chapter": return `Currently reserved for the ${rule.value} chapter.`;
    case "plan": return `Available on the ${rule.value} plan.`;
    case "memberType": return `Reserved for ${rule.value}s.`;
    case "date": return rule.op === "before" ? "This window has closed." : "Not open yet — check the start date.";
    case "seatsLeft": return "This tier just sold out.";
    case "perMember": return `Limit of ${rule.value} per member — you've reached it.`;
    default: return rule.note ?? "This option is not available for the current answers.";
  }
}
