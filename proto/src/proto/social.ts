import type {
  AchievementDef, Connection, ConnectionDegree, Invoice, Member, RewardLevel,
} from "./types";
import { rewardLevels } from "./data";

/* ---------------- Connection graph ---------------- */

export function directConnectionsOf(connections: Connection[], memberId: string): string[] {
  const out: string[] = [];
  for (const c of connections) {
    if (c.status !== "accepted") continue;
    if (c.aId === memberId && !out.includes(c.bId)) out.push(c.bId);
    else if (c.bId === memberId && !out.includes(c.aId)) out.push(c.aId);
  }
  return out;
}

/** LinkedIn-style degree: 1 = direct, 2 = shared connection, 3 = beyond. Self = 1. */
export function connectionDegree(connections: Connection[], aId: string, bId: string): ConnectionDegree {
  if (aId === bId) return 1;
  const direct = directConnectionsOf(connections, aId);
  if (direct.includes(bId)) return 1;
  for (const id of direct) {
    if (directConnectionsOf(connections, id).includes(bId)) return 2;
  }
  return 3;
}

export function mutualConnections(connections: Connection[], aId: string, bId: string): string[] {
  const a = directConnectionsOf(connections, aId);
  const b = directConnectionsOf(connections, bId);
  return a.filter((id) => b.includes(id));
}

export function degreeLabel(d: ConnectionDegree): string {
  return d === 1 ? "1st-degree connection" : d === 2 ? "2nd-degree · shared connection" : "3rd-degree · association member";
}

export function degreeShort(d: ConnectionDegree): string {
  return d === 1 ? "1st" : d === 2 ? "2nd" : "3rd";
}

/* ---------------- Profile completeness ---------------- */

export interface CompletenessResult {
  score: number;
  missing: { key: string; label: string }[];
}

export function profileCompleteness(m: Member | null | undefined): CompletenessResult {
  if (!m) return { score: 0, missing: [{ key: "all", label: "Sign in to build your profile" }] };
  const checks: { key: string; label: string; ok: boolean; weight: number }[] = [
    { key: "photo", label: "Profile photo", ok: Boolean(m.avatarUrl), weight: 15 },
    { key: "headline", label: "Headline", ok: Boolean(m.headline?.trim()) && m.headline !== "—", weight: 10 },
    { key: "bio", label: "About section", ok: Boolean(m.bio?.trim()), weight: 15 },
    { key: "skills", label: "3+ skills", ok: (m.skills?.length ?? 0) >= 3, weight: 15 },
    { key: "work", label: "Current role", ok: Boolean(m.roleTitle && m.roleTitle !== "—" && m.company && m.company !== "—"), weight: 10 },
    { key: "city", label: "Location", ok: Boolean(m.city?.trim()), weight: 5 },
    { key: "pronouns", label: "Pronouns", ok: Boolean(m.pronouns), weight: 5 },
    { key: "phone", label: "Phone number", ok: Boolean(m.phone?.trim()), weight: 5 },
    { key: "blood", label: "Blood group (for the donor circle)", ok: Boolean(m.bloodGroup), weight: 5 },
    { key: "donor", label: "Donor availability choice", ok: m.bloodDonor !== undefined, weight: 5 },
    { key: "mentor", label: "Mentorship preference", ok: m.willingToMentor !== undefined, weight: 5 },
    { key: "interests", label: "Interests & groups", ok: (m.onboarded?.interests ?? false) || (m.skills?.length ?? 0) > 3, weight: 5 },
  ];
  const score = checks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0);
  const missing = checks.filter((c) => !c.ok).map((c) => ({ key: c.key, label: c.label }));
  return { score: Math.min(100, score), missing };
}

/* ---------------- Reward levels ---------------- */

export function levelFor(points: number): RewardLevel {
  let out = rewardLevels[0];
  for (const l of rewardLevels) if (points >= l.min) out = l;
  return out;
}

export function nextLevelFor(points: number): RewardLevel | null {
  return rewardLevels.find((l) => l.min > points) ?? null;
}

/* ---------------- Achievements ---------------- */

export interface AchievementState {
  connections: number;
  invitesAccepted: number;
  posts: number;
  eventsAttended: number;
  bloodDonations: number;
  donations: number;
  mentorshipSessions: number;
  applications: number;
  points: number;
  profileComplete: number;
  hasPhoto: boolean;
}

export function achievementProgress(def: AchievementDef, s: AchievementState): number {
  switch (def.rule) {
    case "profile.photo": return s.hasPhoto ? 1 : 0;
    case "profile.complete": return s.profileComplete;
    case "network.connections": return Math.min(s.connections, def.goal);
    case "network.invites": return Math.min(s.invitesAccepted, def.goal);
    case "community.posts": return Math.min(s.posts, def.goal);
    case "community.events": return Math.min(s.eventsAttended, def.goal);
    case "contribution.blood": return Math.min(s.bloodDonations, def.goal);
    case "contribution.donation": return Math.min(s.donations, def.goal);
    case "contribution.mentorship": return Math.min(s.mentorshipSessions, def.goal);
    case "career.applications": return Math.min(s.applications, def.goal);
    case "contribution.points": return Math.min(s.points, def.goal);
    default: return 0;
  }
}

/* ---------------- Invoices ---------------- */

export function invoiceTotals(inv: Invoice): { subtotal: number; tax: number; total: number } {
  const subtotal = inv.lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const tax = Math.round(subtotal * (inv.taxRate / 100));
  return { subtotal, tax, total: subtotal + tax };
}

export function invoiceStatusTone(status: Invoice["status"]): "success" | "warning" | "danger" | "muted" {
  switch (status) {
    case "paid": return "success";
    case "sent": return "warning";
    case "overdue": return "danger";
    case "void": return "muted";
    default: return "muted";
  }
}

/* ---------------- Pseudo-QR (deterministic, decorative) ---------------- */

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic QR-like SVG. Decorative only — encodes the share URL visually,
 * clicking it opens the real link. 25×25 modules with finder patterns.
 */
export function qrPath(seed: string, modules = 25): string {
  const h = hashSeed(seed);
  let x = h;
  const rand = () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 0xffffffff;
  };
  const cells: string[] = [];
  const isFinder = (r: number, c: number) => {
    const inBox = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    if (inBox(0, 0) || inBox(0, modules - 7) || inBox(modules - 7, 0)) return true;
    return false;
  };
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (isFinder(r, c)) continue;
      if (r === 6 || c === modules - 8) continue; // timing rows
      if (rand() > 0.52) cells.push(`M${c} ${r}h1v1h-1z`);
    }
  }
  /* finder patterns: outer 7x7 ring + inner 3x3 */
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
  /* timing lines */
  for (let c = 8; c < modules - 8; c += 2) cells.push(`M${c} 6h1v1h-1z`);
  for (let r = 8; r < modules - 8; r += 2) cells.push(`M${modules - 8} ${r}h1v1h-1z`);
  return cells.join("");
}

export function membershipShareUrl(memberId: string): string {
  return `${typeof window !== "undefined" ? window.location.origin + window.location.pathname : "/"}#/card/${memberId}`;
}
