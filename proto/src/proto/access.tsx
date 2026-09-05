"use client";

import React from "react";
import { Crown, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "./store";
import { Btn, Pill } from "./ui";
import type { Member } from "./types";

/* ============================================================
   Feature access — every feature is LEVELLED and GATED.
   A gate can combine: member level, member type, membership
   status, persona and a custom predicate. One place decides,
   every surface asks the same question: `can(feature)`.
   ============================================================ */

/* ---------------- level ladder ---------------- */

export const LEVEL_TIERS = ["New", "Bronze", "Silver", "Gold", "Platinum"] as const;
export type LevelTier = (typeof LEVEL_TIERS)[number];

export const LEVEL_META: Record<LevelTier, { at: number; icon: React.ElementType; blurb: string }> = {
  New: { at: 0, icon: Sparkles, blurb: "Welcome — explore and complete your profile to climb" },
  Bronze: { at: 250, icon: ShieldCheck, blurb: "Regular participant — competitive games unlocked" },
  Silver: { at: 600, icon: ShieldCheck, blurb: "Trusted contributor — premium tools unlocked" },
  Gold: { at: 1500, icon: Crown, blurb: "Leader in the community — teaching unlocked" },
  Platinum: { at: 3000, icon: Crown, blurb: "Core pillar of the association" },
};

export function tierOf(member?: Member | null): LevelTier {
  const lv = member?.level as LevelTier | undefined;
  return LEVEL_TIERS.includes(lv as LevelTier) ? (lv as LevelTier) : "New";
}

export function nextTierOf(tier: LevelTier): LevelTier | null {
  const i = LEVEL_TIERS.indexOf(tier);
  return i < LEVEL_TIERS.length - 1 ? LEVEL_TIERS[i + 1] : null;
}

/* ---------------- member types ---------------- */

export type MemberTypeKind = "life" | "annual" | "organization" | "youth" | "hr" | "unknown";

export function memberTypeKind(type?: string): MemberTypeKind {
  switch (type) {
    case "Life member": return "life";
    case "Annual member": return "annual";
    case "Organization member": return "organization";
    case "Youth member": return "youth";
    case "HR / Employer": return "hr";
    default: return "unknown";
  }
}

/* HR / employer reps: organisation contacts or members whose role is explicitly HR
 * (roleTitle contains "HR") — they manage jobs, applicants and compliance flags. */
export function isHrRep(member?: Member | null): boolean {
  if (!member) return false;
  const k = memberTypeKind(member.memberType);
  if (k === "hr" || k === "organization") return true;
  return /\bhr\b|people (manager|partner|lead)|talent|recruit/i.test(member.roleTitle);
}

/* ---------------- feature gates ---------------- */

export interface FeatureGateDef {
  label: string;
  minLevel?: LevelTier;
  memberTypes?: MemberTypeKind[];
  activeMembership?: boolean;
  hrOnly?: boolean;
  founderOnly?: boolean;
  staffOnly?: boolean;
  hint: string;
  unlockTo?: string; // where to go to unlock
}

export const FEATURES: Record<string, FeatureGateDef> = {
  /* games */
  "games.play": { label: "Play games & quizzes", hint: "Open to every signed-in member — earn as you learn." },
  "games.duel": { label: "Competitive duels", minLevel: "Bronze", hint: "Ranked duels against other alumni or the practice computer open at Bronze level.", unlockTo: "/rewards" },
  /* points economy */
  "rewards.redeem": { label: "Redeem points", minLevel: "Bronze", hint: "Points can be exchanged for vouchers and tickets from Bronze level." },
  /* careers */
  "jobs.post": { label: "Post a job", memberTypes: ["life", "annual", "organization", "hr"], activeMembership: true, hint: "Employer members in good standing can post roles.", unlockTo: "/jobs" },
  "jobs.hr-desk": { label: "HR desk", hrOnly: true, hint: "For employer and HR representatives — applicants, pipelines and compliance notes.", unlockTo: "/jobs?tab=hr" },
  "courses.teach": { label: "Teach a course", minLevel: "Gold", memberTypes: ["life", "annual", "organization"], hint: "Courses are taught by Gold-level alumni and company members.", unlockTo: "/rewards" },
  "companies.showcase": { label: "Company showcase", founderOnly: true, hint: "Founders and company contacts list products on their company page.", unlockTo: "/companies" },
  "fundraising.start": { label: "Start a fundraiser", minLevel: "Bronze", hint: "Members at Bronze level and above can rally support for a cause.", unlockTo: "/rewards" },
  "mentorship.offer": { label: "Offer mentorship", minLevel: "Silver", hint: "Silver level and above can take on mentees.", unlockTo: "/rewards" },
  /* association services */
  "assistant.premium": { label: "Premium AI drafting", minLevel: "Silver", hint: "Longer AI drafts and summaries are available from Silver level." },
  "webmail.inbox": { label: "Webmail inbox", hint: "Every member gets an @ruaa inbox." },
  "governance.vote": { label: "Vote in elections", memberTypes: ["life", "annual"], activeMembership: true, hint: "Voting needs an active membership." },
  "resume.premium-templates": { label: "Premium resume templates", minLevel: "Silver", hint: "Modern and Compact resume designs open at Silver level." },
  "profile.frame": { label: "Profile frame", minLevel: "Bronze", hint: "Profile frames open at Bronze level." },
};

/* ---------------- the hook ---------------- */

export interface AccessInfo {
  member: Member | null;
  signedIn: boolean;
  isStaff: boolean;
  tier: LevelTier;
  tierIndex: number;
  type: MemberTypeKind;
  isHr: boolean;
  isFounder: boolean;
  membershipActive: boolean;
  can: (key: string) => boolean;
  blockers: (key: string) => string[];
  gate: (key: string) => FeatureGateDef | undefined;
}

export function useAccess(): AccessInfo {
  const { currentMember, signedIn, persona, companyList } = useApp();
  const tier = tierOf(currentMember);
  const type = memberTypeKind(currentMember?.memberType);
  const isStaff = persona === "site-admin" || persona === "network-admin" || persona === "platform-admin";
  const isFounder = !!currentMember && companyList.some((c) => c.founderId === currentMember.id);
  const membershipActive = !!currentMember && (currentMember.membershipStatus === "active" || currentMember.membershipStatus === "expiring");

  const blockers = (key: string): string[] => {
    const f = FEATURES[key];
    if (!f) return [];
    if (!signedIn) return ["Sign in first"];
    if (f.staffOnly && !isStaff) return ["Needs an admin role"];
    if (f.hrOnly && !isHrRep(currentMember)) return ["Only HR and employer representatives can use this"];
    if (f.founderOnly && !isFounder && type !== "organization") return ["For founders and company contacts — list your company first"];
    if (f.memberTypes && !f.memberTypes.includes(type)) return ["Your membership type doesn't include this yet"];
    if (f.activeMembership && !membershipActive) return ["Renew your membership to unlock this"];
    if (f.minLevel && LEVEL_TIERS.indexOf(tier) < LEVEL_TIERS.indexOf(f.minLevel)) {
      const gap = LEVEL_META[f.minLevel].at - (currentMember?.points ?? 0);
      return [`Reach ${f.minLevel} level — ${gap > 0 ? `${gap} points to go` : "level up now"}`];
    }
    return [];
  };

  return {
    member: currentMember ?? null,
    signedIn,
    isStaff,
    tier,
    tierIndex: LEVEL_TIERS.indexOf(tier),
    type,
    isHr: isHrRep(currentMember),
    isFounder,
    membershipActive,
    can: (key: string) => blockers(key).length === 0,
    blockers,
    gate: (key: string) => FEATURES[key],
  };
}

/* ---------------- lock UI ---------------- */

/** Inline lock chip — used on tabs, menu rows and buttons. */
export function LockChip({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold" style={{ background: "var(--st-surface-2)", color: "var(--st-muted)" }}>
      <Lock size={10} aria-hidden />
      {label ?? "Locked"}
    </span>
  );
}

/**
 * Locked panel — replaces gated content with a friendly explanation of
 * exactly how to unlock it (level, type, membership or a mix).
 */
export function FeatureLock({ feature, compact, onNavigate }: { feature: string; compact?: boolean; onNavigate?: (to: string) => void }) {
  const { navigate } = useApp();
  const access = useAccess();
  const f = FEATURES[feature];
  if (!f) return null;
  const why = access.blockers(feature);
  const go = onNavigate ?? navigate;
  const Icon = f.minLevel ? LEVEL_META[f.minLevel].icon : Lock;

  return (
    <div className="rounded-[var(--st-radius-card)] border p-5 text-center" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <span aria-hidden className="mx-auto grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
        <Icon size={18} />
      </span>
      <p className="mt-3 text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{f.label} isn't unlocked yet</p>
      <p className="mx-auto mt-1 max-w-sm text-[12.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{f.hint}</p>
      {!compact && why.length > 0 && (
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {why.map((w) => <Pill key={w} tone="warning">{w}</Pill>)}
        </div>
      )}
      <div className="mt-4 flex justify-center gap-2">
        {f.unlockTo && access.signedIn && <Btn variant="secondary" size="sm" onClick={() => go(f.unlockTo!)}>How to unlock</Btn>}
        {!access.signedIn && <Btn variant="primary" size="sm" onClick={() => go("/login")}>Sign in to unlock</Btn>}
      </div>
    </div>
  );
}

/** Renders children when allowed, otherwise the lock panel. */
export function FeatureGate({ feature, children, compact }: { feature: string; children: React.ReactNode; compact?: boolean }) {
  const access = useAccess();
  if (access.can(feature)) return <>{children}</>;
  return <FeatureLock feature={feature} compact={compact} />;
}

export const __accessUnused = { Crown };
