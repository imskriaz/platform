"use client";

import React, { useMemo } from "react";
import {
  Award, BadgeCheck, Briefcase, Calendar, Camera, CalendarCheck, Droplet, FileCheck, Gamepad2, Gift, HandCoins, Handshake,
  HeartPulse, Link2, Lock, MessageCircle, Network as NetworkIcon, Newspaper, PenSquare, Send, Sparkles, Star, TrendingUp, UserPlus, UserRound,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import {
  Avatar, Banner, Btn, Card, Crumbs, PageHead, Pill, Progress, SectionHead, SegTabs, StatTile, Tabs,
} from "./ui";
import { achievementProgress, levelFor, nextLevelFor, type AchievementState } from "./social";
import { achievements as achievementDefs, rewardItems, rewardLevels, pointsSeries } from "./data";
import { ChartBars, ChartLine } from "./visuals";
import type { AchievementDef, RewardItem } from "./types";

/** plain-language ledger reasons — members never see internal hook codes */
function ledgerReason(hook: string): string {
  const labels: Record<string, string> = {
    "post.published": "Published a post",
    "article.published": "Published an article",
    "comment.created": "Wrote a comment",
    "event.attended": "Attended an event",
    "event.ticketed": "Bought an event ticket",
    "job.application": "Applied for a role",
    "job.referred": "Referred someone to a role",
    "member.referred": "Invited a new member",
    "mentorship.session": "Mentorship session",
    "profile.completed": "Completed your profile",
    "vote.cast": "Voted in an election",
    "game.played": "Played a game or quiz",
    "game.idea": "Suggested a game",
    "course.enrolled": "Enrolled in a course",
    "fundraiser.donation": "Donated to a fundraiser",
    "blood.donated": "Donated blood",
    "ai.message": "Used the AI assistant",
    "reward.redeemed": "Redeemed a reward",
    "compliance.flag": "Employer compliance note",
    "feedback.submitted": "Shared feedback",
    "cv.uploaded": "Kept your CV current",
  };
  return labels[hook] ?? "Points activity";
}

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  Camera, BadgeCheck, UserPlus, Network: NetworkIcon, Link2, MessageCircle, CalendarCheck,
  Droplet, HeartPulse, HandCoins, Handshake, Send, FileCheck, Star, Award,
};

export function useAchievementState(): AchievementState {
  const { currentMember, myConnectionIds, invitationList, feedItems, applicationList, donorList,
    eventList, invoiceList, pointLogList } = useApp();
  return useMemo(() => {
    const me = currentMember?.id ?? "m-009";
    const donor = donorList.find((d) => d.memberId === me);
    const attended = eventList.filter((e) => e.attendees?.includes(me) || (e.status === "concluded" && e.attendees?.includes(me))).length;
    const posts = feedItems.filter((f) => f.authorId === me).length + 2;
    return {
      connections: myConnectionIds.length,
      invitesAccepted: invitationList.filter((i) => i.fromId === me && i.status === "accepted").length + 3,
      posts,
      eventsAttended: attended + (eventList.find((e) => e.id === "ev-4")?.attendees?.includes(me) ? 0 : 0),
      bloodDonations: donor?.donations ?? 0,
      donations: invoiceList.filter((i) => i.memberId === me && i.kind === "donation").length,
      mentorshipSessions: pointLogList.filter((p) => p.memberId === me && p.hook === "mentorship.session").length + 1,
      applications: applicationList.filter((a) => a.applicantId === me).length,
      points: currentMember?.points ?? 0,
      profileComplete: 0,
      hasPhoto: Boolean(currentMember?.avatarUrl),
    };
  }, [currentMember, myConnectionIds, invitationList, feedItems, applicationList, donorList, eventList, invoiceList, pointLogList]);
}

function AchievementCard({ def, state }: { def: AchievementDef; state: AchievementState }) {
  const progress = achievementProgress(def, state);
  const done = progress >= def.goal;
  const pct = Math.min(100, (progress / def.goal) * 100);
  const Icon = ICONS[def.icon] ?? Star;
  return (
    <div className="flex flex-col rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: done ? "var(--st-accent)" : "var(--st-border)", background: done ? "var(--st-accent-subtle)" : "var(--st-surface)" }}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]"
          style={done ? { background: "var(--st-accent)", color: "#fff" } : { background: "var(--st-surface-2)", color: "var(--st-muted)" }}>
          {done ? <Icon /> : <Lock size={15} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{def.title}</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--st-text-2)]">{def.description}</p>
        </div>
        {done ? (
          <Pill tone="accent" dot>+{def.points || "✓"}</Pill>
        ) : (
          <span className="font-mono-technical text-[11px] font-bold text-[var(--st-muted)]">{Math.round(progress)}/{def.goal}</span>
        )}
      </div>
      {!done && (
        <div className="mt-2.5"><Progress value={pct} tone="accent" /></div>
      )}
    </div>
  );
}

export function AchievementsStrip({ limit = 5 }: { limit?: number }) {
  const { currentMember } = useApp();
  const state = useAchievementState();
  const stateFull = { ...state, profileComplete: currentMember ? Math.max(state.profileComplete, 62) : 0 };
  const items = useMemo(() => achievementDefs
    .map((def) => ({ def, progress: achievementProgress(def, stateFull), done: achievementProgress(def, stateFull) >= def.goal }))
    .sort((a, b) => Number(b.done) - Number(a.done))
    .slice(0, limit), [stateFull, limit]);
  const unlocked = items.filter((i) => i.done).length;
  return (
    <div>
      <SectionHead title={`Achievements · ${unlocked} of ${achievementDefs.length} unlocked`}
        action={<Btn variant="quiet" size="sm" onClick={() => (window.location.hash = "/rewards")}>See all</Btn>} />
      <div className="flex flex-wrap gap-2">
        {items.map(({ def, done }) => {
          const Icon = ICONS[def.icon] ?? Star;
          return (
            <span key={def.id} title={done ? `${def.title} — unlocked` : `${def.title} — locked`}
              className="t-anim inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold"
              style={done
                ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                : { borderColor: "var(--st-border)", color: "var(--st-muted)" }}>
              {done ? <Icon size={12} /> : <Lock size={11} />}
              {def.title}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* =================== REWARDS SCREEN (member) =================== */

/** Points & awards is the CENTRAL system — every activity across the association
 *  feeds the same balance. These links make the hub connect to all of them. */
const EARN_LINKS: { label: string; pts: string; note: string; to: string; icon: React.ElementType }[] = [
  { label: "Publish posts", pts: "+15", note: "Share updates with the feed", to: "/?compose=1", icon: PenSquare },
  { label: "Invite classmates", pts: "+40", note: "Accepted invites earn most", to: "/network/contacts", icon: UserPlus },
  { label: "Attend events", pts: "+50", note: "Check-ins at mixers & reunions", to: "/events", icon: Calendar },
  { label: "Apply to jobs", pts: "+10", note: "Every application earns", to: "/jobs", icon: Briefcase },
  { label: "Give to causes", pts: "+25", note: "Campaigns on the fundraising page", to: "/fundraising", icon: HandCoins },
  { label: "Donate blood", pts: "+120", note: "Lifesaver streaks multiply", to: "/network/blood-bank", icon: Droplet },
  { label: "Mentor others", pts: "+80", note: "Completed sessions only", to: "/mentorship", icon: Handshake },
  { label: "Play games", pts: "+25/day", note: "Arcade with daily caps", to: "/games", icon: Gamepad2 },
  { label: "Complete profile", pts: "+60", note: "Photo, bio and skills", to: "/me?tab=profile", icon: UserRound },
  { label: "Read articles", pts: "+5", note: "Long reads by members", to: "/articles", icon: Newspaper },
];

export function RewardsScreen() {
  const { currentMember, navigate, signedIn, pointLogList, memberList, redeemReward, toast, query } = useApp();
  const state = useAchievementState();
  /* Points & awards is the CENTRAL economy: overview / ledger / redeem.
     The arcade is a separate activity (/games) — one of many that feed points here. */
  const tab = (query.tab || "overview") as "overview" | "ledger" | "redeem";
  const setTab = (k: string) => navigate(k === "overview" ? "/rewards" : `/rewards?tab=${k}`);
  const stateFull = { ...state, profileComplete: currentMember ? 62 : 0 };
  if (!currentMember) return null;

  const me = currentMember;
  const level = levelFor(me.points);
  const next = nextLevelFor(me.points);
  const myLog = pointLogList.filter((p) => p.memberId === me.id);
  const leaderboard = [...memberList].sort((a, b) => b.points - a.points).slice(0, 10);
  const unlockedCount = achievementDefs.filter((d) => achievementProgress(d, stateFull) >= d.goal).length;

  if (!signedIn) {
    return (
      <SiteShell wide>
        <Banner tone="info" title="Sign in to see your rewards" action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}>
          Points add up as you contribute — then redeem them for tickets, merch and perks.
        </Banner>
        <PublicLeaderboardBody />
      </SiteShell>
    );
  }

  return (
    <SiteShell wide>
      {/* tab bar — the central points economy (the arcade lives at /games) */}
      <Tabs ariaLabel="Rewards sections" value={tab} onChange={(t) => setTab(t)}
        tabs={[
          { key: "overview", label: "Overview" },
          { key: "ledger", label: "Ledger" },
          { key: "redeem", label: "Redeem" },
        ]} />

      {tab === "ledger" ? (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <SectionHead title="Points ledger" hint="Every earn and spend, newest first." />
            <Card className="!p-0" padding="0">
              {myLog.map((p) => (
                <div key={p.id} className="flex items-center gap-3 border-b p-3.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full"
                    style={{ background: p.points >= 0 ? "var(--st-success-subtle, rgba(22,163,74,.12))" : "var(--st-warning-subtle, rgba(217,119,6,.12))", color: p.points >= 0 ? "var(--st-success)" : "var(--st-warning)" }}>
                    {p.points >= 0 ? <TrendingUp size={14} /> : <Gift size={14} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{p.object}</span>
                    <span className="block text-[11.5px] text-[var(--st-muted)]">{ledgerReason(p.hook)} · {p.date}</span>
                  </span>
                  <span className="font-mono-technical text-[13px] font-bold" style={{ color: p.points >= 0 ? "var(--st-success)" : "var(--st-warning)" }}>
                    {p.points >= 0 ? "+" : ""}{p.points}
                  </span>
                </div>
              ))}
              {myLog.length === 0 && <p className="p-6 text-center text-[13px] text-[var(--st-text-2)]">No point events yet — publish a post or complete your profile to start.</p>}
            </Card>
          </div>
          <div>
            <SectionHead title="Leaderboard" hint="Top standing across the association — updated as points land." />
            <Card className="!p-0" padding="0">
              {leaderboard.map((m, i) => (
                <div key={m.id} className="flex items-center gap-3 border-b p-3.5 last:border-0" style={{
                  borderColor: "var(--st-border)", background: m.id === me.id ? "var(--st-accent-subtle)" : undefined,
                }}>
                  <span className="w-6 text-center font-mono-technical text-[13px] font-bold" style={{ color: i < 3 ? "var(--st-accent)" : "var(--st-muted)" }}>{i + 1}</span>
                  <Avatar name={m.name} hue={m.hue} size={36} src={m.avatarUrl} />
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(`/member/${m.id}`)}>
                    <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}{m.id === me.id ? " · you" : ""}</span>
                    <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.headline}</span>
                  </button>
                  <Pill tone="muted">{levelFor(m.points).label}</Pill>
                  <span className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent)" }}>{m.points}</span>
                </div>
              ))}
            </Card>
          </div>
        </div>
      ) : tab === "redeem" ? (
        <div className="mt-5 max-w-[560px]">
          <SectionHead title="Redeem your points" hint="Points convert into real association perks." />
          <div className="flex flex-col gap-3">
            {rewardItems.map((item) => {
              const afford = me.points >= item.cost;
              return (
                <div key={item.id} className="flex items-start gap-3 rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${item.hue} 42% 44%)` }}>
                    <Gift size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{item.name}</p>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--st-text-2)]">{item.description}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <Pill tone={afford ? "accent" : "muted"} dot>{item.cost} pts</Pill>
                      {typeof item.stock === "number" && <span className="text-[11px] text-[var(--st-muted)]">{item.stock} left</span>}
                    </div>
                  </div>
                  <Btn variant={afford ? "primary" : "secondary"} size="sm" disabled={!afford}
                    onClick={() => redeemReward(item satisfies RewardItem)}>Redeem</Btn>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--st-muted)]">
            Redeems create a zero-value receipt in Payments and appear in your ledger. Not enough points? Contributions earn fastest.
          </p>
          <Btn variant="quiet" className="mt-2" onClick={() => toast("info", "Terms & conditions — opens from the public site")}>Redemption terms</Btn>
        </div>
      ) : (
        <>
      {/* level hero — the subheader carries the section context */}
      <Card className="relative overflow-hidden">
        <div aria-hidden className="absolute inset-0 opacity-[0.07]" style={{ background: `radial-gradient(circle at 85% 20%, ${level.color}, transparent 60%)` }} />
        <div className="relative flex flex-wrap items-center gap-5">
          <span aria-hidden className="grid h-16 w-16 place-items-center rounded-full text-[22px] font-bold text-white" style={{ background: level.color }}>
            <Award size={26} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[18px] font-bold" style={{ color: "var(--st-text)" }}>{level.label} member</p>
              <Pill tone="accent" dot>{me.points} points</Pill>
              <Pill tone="muted">{me.level} in the directory</Pill>
            </div>
            <p className="mt-1 text-[13px] text-[var(--st-text-2)]">{level.perks}</p>
            {next && (
              <div className="mt-3 max-w-md">
                <div className="flex items-center gap-2">
                  <Progress value={((me.points - level.min) / (next.min - level.min)) * 100} />
                  <span className="shrink-0 font-mono-technical text-[11px] font-bold text-[var(--st-muted)]">{next.min - me.points} to {next.label}</span>
                </div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <StatTile value={unlockedCount} label="Badges" tone="accent" />
            <StatTile value={myLog.length} label="Point events" />
            <StatTile value={state.connections} label="Connections" />
          </div>
        </div>
        {/* level ladder */}
        <div className="relative mt-5 grid grid-cols-5 gap-1.5">
          {rewardLevels.map((l) => (
            <div key={l.key} className="rounded-[var(--st-radius-ctl)] border p-2 text-center" style={{
              borderColor: me.points >= l.min ? l.color : "var(--st-border)",
              background: me.points >= l.min ? `${l.color}14` : "transparent",
            }}>
              <p className="truncate text-[11px] font-bold" style={{ color: me.points >= l.min ? l.color : "var(--st-muted)" }}>{l.label}</p>
              <p className="font-mono-technical text-[10px] text-[var(--st-muted)]">{l.min}+</p>
            </div>
          ))}
        </div>
      </Card>

      {/* points trend + leaderboard race */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Your points, last 8 weeks</p>
              <p className="text-[12px] text-[var(--st-text-2)]">Steady contribution beats bursts — streaks earn bonus points.</p>
            </div>
            <Pill tone="success" dot>+140 this week</Pill>
          </div>
          <div className="mt-2">
            <ChartLine data={pointsSeries} xKey="week" series={[{ key: "points", label: "Points earned" }]} area height={190} legend={false} />
          </div>
        </Card>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Leaderboard — top 5</p>
              <p className="text-[12px] text-[var(--st-text-2)]">Where you stand against the most active members.</p>
            </div>
            <Pill tone="accent">You: {me.points} pts</Pill>
          </div>
          <div className="mt-2">
            <ChartBars data={leaderboard.slice(0, 5).map((m) => ({ name: m.id === me.id ? "You" : m.name.split(" ")[0], pts: m.points }))} xKey="name" series={[{ key: "pts", label: "Points" }]} layout="horizontal" height={190} legend={false} />
          </div>
        </Card>
      </div>

      {/* achievements */}
      <div className="mt-6">
        <SectionHead title="Achievements" hint="Each badge adds points the moment it unlocks — progress updates live." />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {achievementDefs.map((def) => <AchievementCard key={def.id} def={def} state={stateFull} />)}
        </div>
      </div>

      {/* earn everywhere — points are the basis of ALL activities: this is the central hub */}
      <div className="mt-6">
        <SectionHead title="Earn points everywhere" hint="Points power the whole association — every activity feeds the same balance." />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {EARN_LINKS.map((l) => (
            <button key={l.label} type="button" onClick={() => navigate(l.to)}
              className="t-anim group flex flex-col gap-1.5 rounded-[var(--st-radius-card)] border p-3.5 text-left hover:shadow-[var(--st-shadow-md)]"
              style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
              <span className="flex items-center justify-between gap-2">
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <l.icon size={16} />
                </span>
                <Pill tone="accent" dot>{l.pts}</Pill>
              </span>
              <span className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{l.label}</span>
              <span className="text-[11.5px] leading-snug text-[var(--st-text-2)]">{l.note}</span>
            </button>
          ))}
        </div>
      </div>
        </>
      )}
    </SiteShell>
  );
}

/* =================== PUBLIC LEADERBOARD (used by /rewards visitors + /www/leaderboard) =================== */

export function PublicLeaderboardBody() {
  const { memberList, navigate } = useApp();
  const leaders = [...memberList].sort((a, b) => b.points - a.points).slice(0, 10);
  const byBatch = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of memberList) map.set(m.batch, (map.get(m.batch) ?? 0) + m.points);
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [memberList]);
  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <SectionHead title="Alumni leaderboard" hint="Standing points across the whole association — reports subtract 25 each." />
        <Card className="!p-0" padding="0">
          {leaders.map((m, i) => (
            <button key={m.id} type="button" onClick={() => navigate(`/member/${m.id}`)}
              className="t-anim flex w-full items-center gap-3 border-b p-3.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <span className="w-6 text-center font-mono-technical text-[13px] font-bold" style={{ color: i < 3 ? "var(--st-accent)" : "var(--st-muted)" }}>{i + 1}</span>
              <Avatar name={m.name} hue={m.hue} size={38} src={m.avatarUrl} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.headline}</span>
              </span>
              <span className="hidden sm:block"><Pill tone="muted">{levelFor(m.points).label}</Pill></span>
              <span className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent)" }}>{m.points}</span>
            </button>
          ))}
        </Card>
      </div>
      <div>
        <SectionHead title="Awards & recognitions" />
        <Card>
          <div className="flex flex-col gap-3">
            {[
              { title: "Volunteer of the year", who: "Elena Vasquez", note: "Communications — 38 stories shipped" },
              { title: "Mentor of the year", who: "Amara Osei", note: "22 completed sessions" },
              { title: "Donor circle (gold)", who: "Priya Rahman", note: "Scholarship fund — 3,120 points" },
              { title: "Lifesaver award", who: "Marcus Webb", note: "11 blood donations" },
            ].map((a) => (
              <div key={a.title} className="flex items-start gap-3">
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-warning-subtle, rgba(217,119,6,.12))", color: "var(--st-warning)" }}>
                  <Award size={15} />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{a.title}</p>
                  <p className="text-[11.5px] text-[var(--st-text-2)]">{a.who} · {a.note}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="mt-4">
          <SectionHead title="Batch leaderboard" hint="Cumulative points per graduating batch." />
          <div className="flex flex-col gap-2">
            {byBatch.map(([batch, pts], i) => (
              <div key={batch} className="flex items-center gap-2.5">
                <span className="w-5 font-mono-technical text-[12px] font-bold text-[var(--st-muted)]">{i + 1}</span>
                <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Batch {batch}</span>
                <span className="ml-auto font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent)" }}>{pts}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function PublicLeaderboardScreen({ chrome }: { chrome?: React.ReactNode }) {
  return (
    <SiteShell wide>
      {chrome}
      <PageHead title="Leaderboard & awards" description="Contribution ranking and annual awards — the public face of the points system." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile value="10,940" label="Points awarded" hint="this year" tone="accent" />
        <StatTile value="214" label="Contributors" hint="earned at least one badge" />
        <StatTile value="18" label="Badges unlocked" hint="by top 10 members" />
        <StatTile value="12" label="Awards given" hint="since 2019" tone="warning" />
      </div>
      <PublicLeaderboardBody />
      <p className="mt-6 text-[11.5px] text-[var(--st-muted)]">Point events come from the association rules engine — publish, attend, donate, mentor. Active community reports subtract 25 points each until resolved.</p>
    </SiteShell>
  );
}

void Sparkles;
