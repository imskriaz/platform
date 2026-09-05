"use client";

/* Profile specials — themes, birthdays & in-memoriam, info-age reminders,
 * doodle-like event auto-banners (with community templates) and nearby people.
 * One home for the "make profiles feel alive" family of features. */

import React, { useMemo, useState } from "react";
import { Calendar, Cake, Clock, MapPin, MessageSquare, Palette, PartyPopper, PenSquare, Sparkles, Users, Wand2 } from "lucide-react";
import { useApp } from "./store";
import { Avatar, Banner, Btn, Card, EmptyState, Field, Menu, MenuItem, Modal, Pill, SegTabs, Select, TextInput, cx } from "./ui";
import { events } from "./data";
import type { BannerTemplate, Member } from "./types";

/* =================== profile themes (special profile theme control) =================== */

export const PROFILE_THEMES: { key: string; label: string; hint: string; gradient: string }[] = [
  { key: "default", label: "Riverside", hint: "Your hue into the brand accent", gradient: "" },
  { key: "aurora", label: "Aurora", hint: "Teal drifting into violet", gradient: "linear-gradient(120deg, #0f766e 0%, #4c1d95 100%)" },
  { key: "sunset", label: "Sunset", hint: "Warm coral to rose", gradient: "linear-gradient(120deg, #c2410c 0%, #9d174d 100%)" },
  { key: "forest", label: "Forest", hint: "Deep green to teal", gradient: "linear-gradient(120deg, #14532d 0%, #0f766e 100%)" },
  { key: "midnight", label: "Midnight", hint: "Navy to indigo, quiet", gradient: "linear-gradient(120deg, #1e3a8a 0%, #312e81 100%)" },
  { key: "rose", label: "Rose", hint: "Rose to plum, warm", gradient: "linear-gradient(120deg, #be123c 0%, #701a75 100%)" },
];

/** cover style for a member: their picked theme, else the hue-based default */
export function profileCoverStyle(member: Member): React.CSSProperties {
  if (member.deceased) return { background: "linear-gradient(120deg, hsl(220 12% 30%), hsl(220 10% 20%))" };
  const theme = PROFILE_THEMES.find((t) => t.key === member.profileTheme);
  if (theme?.gradient) return { background: theme.gradient };
  return { background: `linear-gradient(120deg, hsl(${member.hue} 38% 34%), var(--st-accent-strong))` };
}

/** self-service theme picker — sits in the profile actions row (own profile only) */
export function ProfileThemeMenu({ member }: { member: Member }) {
  const { patchMember, toast } = useApp();
  const active = member.profileTheme ?? "default";
  return (
    <Menu width={252} trigger={
      <button type="button" aria-label="Profile theme" title="Profile theme"
        className="t-anim inline-flex h-[var(--st-ctl-h)] items-center gap-2 rounded-[var(--st-radius-ctl)] border border-[var(--st-border-strong)] bg-[var(--st-surface)] px-4 text-[13.5px] font-semibold text-[var(--st-text)] hover:bg-[var(--st-surface-2)]">
        <Palette size={14} aria-hidden style={{ color: "var(--st-accent)" }} /> Theme
      </button>
    }>
      {(close) => (
        <div className="flex flex-col">
          <p className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Profile cover theme</p>
          {PROFILE_THEMES.map((t) => (
            <MenuItem key={t.key} onClick={() => {
              patchMember(member.id, { profileTheme: t.key === "default" ? undefined : t.key });
              toast("success", `${t.label} theme applied to your profile`);
              close();
            }} icon={
              <span aria-hidden className="h-5 w-8 shrink-0 rounded-[5px]" style={{ background: t.gradient || `linear-gradient(120deg, hsl(${member.hue} 38% 40%), var(--st-accent))` }} />
            }>
              {t.label}
              {active === t.key && <span aria-hidden className="ml-auto" style={{ color: "var(--st-accent)" }}>●</span>}
            </MenuItem>
          ))}
          <p className="px-3.5 pb-2 pt-1.5 text-[11px] leading-snug text-[var(--st-muted)]">The theme colours your cover — your photo, frame and content stay the same.</p>
        </div>
      )}
    </Menu>
  );
}

/* =================== special dates: birthday + in-memoriam =================== */

/** days until a birthday like "Sep 8" (0 = today, negative = passed) */
export function daysUntilBirthday(birthday?: string): number | null {
  if (!birthday) return null;
  const now = new Date("2026-09-03T00:00:00"); // prototype clock
  const [mmm, d] = birthday.split(" ");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mi = months.findIndex((m) => mmm.startsWith(m));
  if (mi < 0) return null;
  const b = new Date(2026, mi, Number(d));
  return Math.round((b.getTime() - now.getTime()) / 86400000);
}

/** birthday pill for profiles — a cake when it's within the week, quiet otherwise */
export function BirthdayPill({ member }: { member: Member }) {
  if (!member.birthday || member.deceased) return null;
  const days = daysUntilBirthday(member.birthday) ?? 99;
  if (days < -20) return null; // long past this year — keep it quiet
  const soon = days >= 0 && days <= 7;
  if (!soon && days < 0) return null;
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold")}
      style={soon
        ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
        : { borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>
      <Cake size={12} aria-hidden />
      {days === 0 ? "Birthday today" : days === 1 ? "Birthday tomorrow" : soon ? `Birthday in ${days} days` : member.birthday}
    </span>
  );
}

/** dignified in-memoriam band for late members (never actionable) */
export function InMemoriamBand({ member }: { member: Member }) {
  if (!member.deceased) return null;
  return (
    <Banner tone="info" title="In loving memory">
      {member.name} passed away on {member.deceased.date}. {member.deceased.note}
      {" "}The profile stays online so batchmates can find their story and contributions.
    </Banner>
  );
}

/* =================== info freshness (absolute info in profile) =================== */

const MONTHS_SINCE = (label?: string): number | null => {
  if (!label) return null;
  const m = label.match(/(\d{1,2}) (\w{3}) (\d{4})/);
  if (!m) return null;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mi = months.findIndex((x) => m[2].startsWith(x));
  if (mi < 0) return null;
  const then = new Date(Number(m[3]), mi, Number(m[1]));
  return Math.max(0, Math.round((new Date("2026-09-03").getTime() - then.getTime()) / (86400000 * 30)));
};

/** "Info updated X" — a quiet line on other profiles */
export function InfoFreshness({ member, isSelf }: { member: Member; isSelf: boolean }) {
  const months = MONTHS_SINCE(member.profileUpdatedAt);
  if (months == null) return null;
  if (isSelf) return null; // self sees the actionable prompt instead
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--st-muted)]">
      <Clock size={11} aria-hidden /> Info updated {member.profileUpdatedAt}
      {months >= 6 && <Pill tone="muted">{months} months old</Pill>}
    </span>
  );
}

/** actionable freshness prompt for the profile owner — the "special modal" nudging an update */
export function InfoAgePrompt({ member }: { member: Member }) {
  const { navigate, patchMember, toast, signedIn } = useApp();
  const [open, setOpen] = useState(false);
  const months = MONTHS_SINCE(member.profileUpdatedAt);
  if (!signedIn || months == null || months < 6) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="t-anim flex w-full max-w-md items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]"
        style={{ borderColor: "var(--st-warning)", background: "var(--st-warning-subtle)" }}>
        <Clock size={16} aria-hidden className="shrink-0" style={{ color: "var(--st-warning)" }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>Your info is {months} months old</span>
          <span className="block text-[11.5px] text-[var(--st-text-2)]">Old details send stale job alerts and mentor matches — a 2-minute refresh fixes it.</span>
        </span>
        <Pill tone="warning">Refresh</Pill>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Refresh your info" description="Confirm the basics are current — or jump into the full builder."
        footer={<>
          <Btn variant="quiet" onClick={() => setOpen(false)}>Not now</Btn>
          <Btn variant="secondary" onClick={() => { patchMember(member.id, { profileUpdatedAt: "3 Sep 2026" }); toast("success", "Marked as current — thanks!"); setOpen(false); }}>All current</Btn>
          <Btn variant="primary" onClick={() => { setOpen(false); navigate("/me?tab=profile"); }}>Open profile builder</Btn>
        </>}>
        <p className="text-[13px] leading-relaxed text-[var(--st-text-2)]">
          Last confirmed {member.profileUpdatedAt}. Members with fresh info rank higher in search and get better mentorship matches — the association also uses it to plan reunions near where you actually live.
        </p>
      </Modal>
    </>
  );
}

/* =================== event auto-banners (doodle-like) =================== */

const BANNER_STYLES: Record<BannerTemplate["style"], { label: string; dots: string }> = {
  confetti: { label: "Confetti", dots: "● ◦ ✦ ● ○ ✚ ● ◦ ✦" },
  ribbon: { label: "Ribbon", dots: "⌒ ⌒ ⌒ ⌒ ⌒ ⌒ ⌒ ⌒" },
  "bold-type": { label: "Bold type", dots: "" },
  minimal: { label: "Minimal", dots: "· · ·" },
};

/** days between the prototype "today" (3 Sep 2026) and an event date like "18 Sep 2026" */
function daysUntil(date: string): number {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = date.match(/(\d{1,2}) (\w{3}) (\d{4})/);
  if (!m) return 999;
  const mi = months.findIndex((x) => m[2].startsWith(x));
  return Math.round((new Date(Number(m[3]), mi < 0 ? 0 : mi, Number(m[1])).getTime() - new Date("2026-09-03").getTime()) / 86400000);
}

/** Auto banner for the next special event — Google-doodle energy, generated from event data.
 *  Members can customise the look (approved community templates + accent) and submit their own template. */
export function EventAutoBanner() {
  const { navigate, eventList, bannerTemplateList, submitBannerTemplate, signedIn, toast } = useApp();
  const [customOpen, setCustomOpen] = useState(false);
  const [style, setStyle] = useState<BannerTemplate["style"]>("confetti");
  const [accent, setAccent] = useState("#7c5cd6");
  const [tplName, setTplName] = useState("");
  const [tab, setTab] = useState<"customise" | "submit">("customise");

  /* the banner event: nearest upcoming event with a date within 45 days (live ones win) */
  const bannerEvent = useMemo(() => {
    const candidates = (eventList.length ? eventList : events)
      .filter((e) => e.status === "upcoming" || e.status === "live")
      .map((e) => ({ e, d: daysUntil(e.date) }))
      .filter(({ d }) => d >= 0 && d <= 45)
      .sort((a, b) => a.d - b.d);
    return candidates[0];
  }, [eventList]);

  if (!bannerEvent) return null;
  const { e, d } = bannerEvent;
  const approved = bannerTemplateList.filter((b) => b.status === "approved");
  const dots = BANNER_STYLES[style].dots;

  return (
    <>
      <div className="relative overflow-hidden rounded-[var(--st-radius-card)] border" style={{ borderColor: "var(--st-border)" }}>
        {/* doodle body — gradient + confetti dots, auto-generated from the event */}
        <div className="relative px-5 py-4 sm:px-6" style={{ background: `linear-gradient(110deg, ${accent}d9, var(--st-accent-strong))` }}>
          {dots && (
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-4 flex select-none items-center text-[18px] tracking-[0.6em] text-white/35">{dots}</span>
          )}
          <div className="relative flex flex-wrap items-center gap-3">
            <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] bg-white/20 text-white">
              {e.kind === "fundraiser" ? <Sparkles size={19} /> : <PartyPopper size={19} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-white">
                {e.title}
                {e.status === "live" ? <Pill tone="success" dot>Live now</Pill> : null}
              </p>
              <p className="mt-0.5 text-[12.5px] text-white/85">
                {e.date} · {e.time} · {e.online ? "Online" : e.location}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden rounded-full bg-white/20 px-3 py-1.5 text-[12px] font-bold text-white sm:inline-flex">
                {d === 0 ? "Today" : d === 1 ? "Tomorrow" : `${d} days away`}
              </span>
              <Btn variant="primary" size="sm" onClick={() => navigate(`/events/${e.id}`)}>See the event</Btn>
              {signedIn && (
                <button type="button" onClick={() => setCustomOpen(true)} aria-label="Customise this banner" title="Customise this banner"
                  className="t-anim grid h-8 w-8 place-items-center rounded-full border border-white/40 text-white hover:bg-white/20">
                  <Wand2 size={14} aria-hidden />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* customiser: pick an approved community look + accent, or submit your own template */}
      <Modal open={customOpen} onClose={() => setCustomOpen(false)} title="Event banner customiser" description={`${e.title} — ${e.date}`}
        footer={tab === "customise"
          ? <Btn variant="primary" onClick={() => { setCustomOpen(false); toast("success", "Banner look saved for this event"); }}>Save look</Btn>
          : <Btn variant="primary" disabled={tplName.trim().length < 3} onClick={() => {
              submitBannerTemplate({ name: tplName.trim(), style, accent });
              setTplName(""); setCustomOpen(false);
            }}>Submit template</Btn>}>
        <div className="flex flex-col gap-4">
          <SegTabs ariaLabel="Banner customiser" value={tab} onChange={setTab}
            tabs={[{ key: "customise", label: "Customise look" }, { key: "submit", label: "Submit a template" }]} />
          {tab === "customise" ? (
            <>
              <Field label="Template" hint={`${approved.length} community templates approved — member designs, reviewed by the secretariat.`}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(approved.length ? approved : bannerTemplateList.slice(0, 2)).map((b) => (
                    <button key={b.id} type="button" onClick={() => { setStyle(b.style); setAccent(b.accent); }}
                      className={cx("t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5 text-left", style === b.style && accent === b.accent ? "" : "hover:bg-[var(--st-surface-2)]")}
                      style={style === b.style && accent === b.accent
                        ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }
                        : { borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[15px] text-white" style={{ background: b.accent }}>
                        <PartyPopper size={15} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{b.name}</span>
                        <span className="block text-[11px] text-[var(--st-text-2)]">{BANNER_STYLES[b.style].label} · community design</span>
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Accent colour">
                <div className="flex flex-wrap gap-2">
                  {["#7c5cd6", "#1d6fd2", "#2e7d32", "#c2410c", "#be123c", "#0f766e"].map((c) => (
                    <button key={c} type="button" aria-label={`Accent ${c}`} onClick={() => setAccent(c)}
                      className="t-anim h-8 w-8 rounded-full border-2"
                      style={{ background: c, borderColor: accent === c ? "var(--st-text)" : "transparent" }} />
                  ))}
                </div>
              </Field>
              {/* live preview — same rendering path as the real banner */}
              <div className="overflow-hidden rounded-[var(--st-radius-ctl)]">
                <div className="px-4 py-3" style={{ background: `linear-gradient(110deg, ${accent}d9, var(--st-accent-strong))` }}>
                  <p className="flex items-center gap-2 text-[13.5px] font-bold text-white">
                    <PartyPopper size={15} /> {e.title}
                    <span className="ml-auto rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">{d} days</span>
                  </p>
                  {dots && <p aria-hidden className="mt-1 text-[15px] tracking-[0.5em] text-white/35">{dots}</p>}
                </div>
              </div>
            </>
          ) : (
            <>
              <Banner tone="info" title="From the community, for the community">Approved templates decorate event banners across the whole site — with your name on the design. +5 points either way.</Banner>
              <Field label="Template name" required htmlFor="bt-name">
                <TextInput id="bt-name" value={tplName} onChange={(e2) => setTplName(e2.target.value)} placeholder="e.g. Monsoon stripes" />
              </Field>
              <Field label="Style">
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(BANNER_STYLES) as BannerTemplate["style"][]).map((k) => (
                    <button key={k} type="button" onClick={() => setStyle(k)}
                      className={cx("t-anim rounded-[var(--st-radius-ctl)] border p-2.5 text-[12.5px] font-semibold", style === k ? "" : "hover:bg-[var(--st-surface-2)]")}
                      style={style === k ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>
                      {BANNER_STYLES[k].label}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Accent colour">
                <div className="flex flex-wrap gap-2">
                  {["#7c5cd6", "#1d6fd2", "#2e7d32", "#c2410c", "#be123c", "#0f766e"].map((c) => (
                    <button key={c} type="button" aria-label={`Accent ${c}`} onClick={() => setAccent(c)}
                      className="t-anim h-8 w-8 rounded-full border-2"
                      style={{ background: c, borderColor: accent === c ? "var(--st-text)" : "transparent" }} />
                  ))}
                </div>
              </Field>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}

/* =================== nearby people =================== */

/** rough km between two members by lat/lng (haversine-lite, prototype precision) */
function kmBetween(a: { lat?: number; lng?: number }, b: { lat?: number; lng?: number }): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const dLat = (b.lat - a.lat) * 111;
  const dLng = (b.lng - a.lng) * 111 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.round(Math.sqrt(dLat * dLat + dLng * dLng));
}

/** "Alumni near you" rail for the directory — same-city first, then km distance */
export function NearbyPeopleRail() {
  const { currentMember, memberList, navigate, openChatWith, signedIn } = useApp();
  const me = currentMember;
  if (!me || !signedIn) return null;

  const near = memberList
    .filter((m) => m.id !== me.id && m.status !== "pending" && !m.deceased)
    .map((m) => {
      const km = kmBetween(me, m);
      return { m, km: km ?? (m.city === me.city ? 2 : null) };
    })
    .filter((x): x is { m: Member; km: number } => x.km != null)
    .sort((a, b) => a.km - b.km)
    .slice(0, 5);

  if (near.length === 0) return null;

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-[var(--st-muted)]">
          <MapPin size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> Alumni near you
        </p>
        <Pill tone="muted">{me.city} area</Pill>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {near.map(({ m, km }) => (
          <div key={m.id} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
            <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="shrink-0 rounded-full" style={frameShadowOf(m)}>
              <Avatar name={m.name} hue={m.hue} size={38} src={m.avatarUrl} />
            </button>
            <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[13px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</span>
              <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.headline}</span>
            </button>
            <span className="shrink-0 font-mono-technical text-[11.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{km} km</span>
            <Btn variant="quiet" size="sm" aria-label={`Message ${m.name}`} title="Say hi" icon={<MessageSquare size={13} aria-hidden />}
              onClick={() => openChatWith(m.id, { label: `Nearby in ${me.city} — saying hi`, to: `/member/${m.id}` })} />
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-[11px] text-[var(--st-muted)]">Distance is approximate (city-level) — exact location is never shared, only that you're both in the area.</p>
    </Card>
  );
}

function frameShadowOf(m: Member): React.CSSProperties {
  if (!m.highlight || m.highlight === "none") return {};
  const colors: Record<string, string> = { "open-to-work": "#2e7d32", hiring: "#1d6fd2", "new-position": "#7c5cd6", celebration: "#c99414" };
  const c = colors[m.highlight];
  return c ? { boxShadow: `0 0 0 2.5px var(--st-surface), 0 0 0 5px ${c}` } : {};
}
