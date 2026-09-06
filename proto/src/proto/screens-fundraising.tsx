"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarClock, CircleDollarSign, HandCoins, Heart, Link2, Plus, Share2,
  Target, TrendingUp, Users, Download,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { openCreate } from "./create-flows";
import {
  Avatar, Btn, Card, EmptyState, Field, Modal, PageHead, Pill, Progress,
  SegTabs, SectionHead, StatTile, Tabs, TextInput, money,
} from "./ui";
import type { EventItem } from "./types";

/* =================== FUNDRAISING (its own concern — split from Events) =================== */

/** Campaigns, donors and targets live here. Events stay about gatherings;
 *  a fundraiser-kind event still links back to its campaign (and vice versa). */

const CAMPAIGN_TABS = [
  { key: "campaigns", label: "Campaigns" },
  { key: "donors", label: "Donor wall" },
  { key: "mine", label: "My giving" },
];

export function FundraisingScreen() {
  const { eventList, memberList, currentMember, signedIn, navigate, query, txnList, toast, patchEvent } = useApp();
  const tab = (query.tab || "campaigns") as "campaigns" | "donors" | "mine";
  const setTab = (k: string) => navigate(k === "campaigns" ? "/fundraising" : `/fundraising?tab=${k}`);
  const [targetOpen, setTargetOpen] = useState<EventItem | null>(null);
  const [targetVal, setTargetVal] = useState("");

  const campaigns = useMemo(() => eventList.filter((e) => e.fundraising), [eventList]);
  const live = campaigns.filter((c) => c.status === "upcoming" || c.status === "live");
  const totalRaised = campaigns.reduce((s, c) => s + (c.fundraising?.raised ?? 0), 0);
  const totalGoal = campaigns.reduce((s, c) => s + (c.fundraising?.goal ?? 0), 0);
  const totalDonors = campaigns.reduce((s, c) => s + (c.fundraising?.donorCount ?? 0), 0);

  const donors = useMemo(() => campaigns
    .flatMap((c) => (c.fundraising?.donations ?? []).map((d) => ({ ...d, campaign: c })))
    .sort((a, b) => b.amount - a.amount), [campaigns]);

  const myDonations = useMemo(() => {
    const me = currentMember?.id;
    if (!me) return [];
    return txnList.filter((t) => t.memberId === me && (t.kind === "donation" || t.kind === "fundraiser") && t.status === "paid");
  }, [txnList, currentMember]);

  const myDonated = myDonations.reduce((s, d) => s + d.amount, 0);

  const donorName = (memberId: string | undefined, name: string, anonymous: boolean) => {
    if (anonymous) return "Anonymous donor";
    const m = memberId ? memberList.find((x) => x.id === memberId) : memberList.find((x) => x.name === name);
    return m?.name ?? name;
  };

  return (
    <SiteShell wide>
      <PageHead title="Fundraising" description="Campaigns with targets, donor walls and giving history — separated from the events calendar." />

      {/* stat band */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile value={live.length} label="Active campaigns" hint={`of ${campaigns.length} total`} tone="accent" />
        <StatTile value={money(totalRaised)} label="Raised to date" hint={`of ${money(totalGoal)} targeted`} />
        <StatTile value={totalDonors.toLocaleString()} label="Donors" hint="across all causes" />
        <StatTile value={myDonated ? money(myDonated) : "—"} label="My giving" hint={myDonations.length ? `${myDonations.length} receipts` : "not yet giving"} tone="warning" />
      </div>

      {/* fundraiser toolkit — campaign-specific tools (targets, donors, sharing) */}
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <HandCoins size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Fundraiser toolkit</p>
            <p className="text-[12px] text-[var(--st-text-2)]">Targets, donor tracking and sharing — the tools a campaign runner needs.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" size="sm" icon={<Target size={13} aria-hidden />} onClick={() => { if (!signedIn) { navigate("/login"); return; } const first = live[0] ?? campaigns[0]; if (first) { setTargetOpen(first); setTargetVal(String(first.fundraising?.goal ?? 0)); } else toast("info", "Start a campaign first, then set its target"); }}>Set a target</Btn>
            <Btn variant="secondary" size="sm" icon={<Users size={13} aria-hidden />} onClick={() => setTab("donors")}>Donor wall</Btn>
            <Btn variant="secondary" size="sm" icon={<Share2 size={13} aria-hidden />} onClick={() => toast("success", "Campaign link copied — share it anywhere")}>Share</Btn>
            <Btn variant="secondary" size="sm" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Donor list exported — CSV downloads (name, amount, date)")}>Export donors</Btn>
            <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("event")}>Start a fundraiser</Btn>
          </div>
        </div>
      </Card>

      <Tabs ariaLabel="Fundraising sections" value={tab} onChange={setTab} tabs={CAMPAIGN_TABS} />

      {tab === "campaigns" && (
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {campaigns.map((c) => {
            const fr = c.fundraising!;
            const pct = Math.min(100, Math.round((fr.raised / fr.goal) * 100));
            return (
              <Card key={c.id} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{fr.recipient}</h2>
                      <Pill tone="accent" dot>{c.category ?? "Fundraiser"}</Pill>
                    </div>
                    <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">
                      <button type="button" className="font-semibold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => navigate(`/fundraising/campaign/${c.id}`)}>{c.title}</button>
                      <span className="text-[var(--st-muted)]"> · by {c.organizer}</span>
                    </p>
                  </div>
                  <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                    <CircleDollarSign size={19} />
                  </span>
                </div>

                {/* target + progress — the campaign's core telemetry */}
                <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono-technical text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{money(fr.raised)}</span>
                    <span className="text-[11.5px] font-semibold text-[var(--st-text-2)]">target {money(fr.goal)}</span>
                  </div>
                  <div className="mt-1.5"><Progress value={pct} tone="accent" /></div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--st-text-2)]">
                    <span className="flex items-center gap-1"><Target size={11} aria-hidden /> {pct}% of target</span>
                    <span className="flex items-center gap-1"><Users size={11} aria-hidden /> {fr.donorCount} donors</span>
                    <span className="flex items-center gap-1"><CalendarClock size={11} aria-hidden /> ends {fr.ends}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
                  <Btn variant="primary" size="sm" onClick={() => navigate(`/fundraising/campaign/${c.id}`)}>Donate</Btn>
                  <Btn variant="secondary" size="sm" onClick={() => setTab("donors")}>See donors</Btn>
                  <Btn variant="ghost-accent" size="sm" className="ml-auto" onClick={() => navigate(`/fundraising/campaign/${c.id}`)}>Campaign page →</Btn>
                </div>
              </Card>
            );
          })}
          {campaigns.length === 0 && (
            <div className="lg:col-span-2">
              <EmptyState title="No campaigns yet" body="Fundraisers you start appear here with targets, progress and donor walls."
                action={signedIn ? <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("event")}>Start a fundraiser</Btn> : undefined} />
            </div>
          )}
        </div>
      )}

      {tab === "donors" && (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <SectionHead title="Donor wall" hint={`${donors.length} gifts across every campaign — newest causes first.`} />
            <Card className="!p-0" padding="0">
              {donors.map((d, i) => (
                <div key={`${d.id}-${i}`} className="flex items-center gap-3 border-b p-3.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  {d.anonymous ? (
                    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold" style={{ background: "var(--st-surface-2)", color: "var(--st-muted)" }}>?</span>
                  ) : (
                    <Avatar name={donorName(d.memberId, d.name, d.anonymous)} hue={(i * 47) % 360} size={36} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{donorName(d.memberId, d.name, d.anonymous)}</p>
                    <p className="truncate text-[11.5px] text-[var(--st-text-2)]">
                      {d.campaign.fundraising?.recipient} · {d.date}{d.message ? ` · “${d.message}”` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(d.amount)}</span>
                </div>
              ))}
              {donors.length === 0 && <p className="p-6 text-center text-[13px] text-[var(--st-text-2)]">No donations recorded yet.</p>}
            </Card>
          </div>
          <div>
            <SectionHead title="Top causes" hint="Where the community gives." />
            <Card>
              <div className="flex flex-col gap-3">
                {campaigns.map((c) => {
                  const fr = c.fundraising!;
                  return (
                    <button key={c.id} type="button" onClick={() => navigate(`/fundraising/campaign/${c.id}`)} className="t-anim text-left">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{fr.recipient}</span>
                        <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent)" }}>{money(fr.raised)}</span>
                      </div>
                      <div className="mt-1"><Progress value={Math.min(100, (fr.raised / fr.goal) * 100)} /></div>
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-[var(--st-muted)]"><TrendingUp size={10} aria-hidden /> {fr.donorCount} donors · ends {fr.ends}</p>
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "mine" && (
        <div className="mt-5 max-w-[640px]">
          <SectionHead title="My giving" hint="Every donation and gala pledge, with receipts in Payments." />
          <Card className="!p-0" padding="0">
            {myDonations.map((d) => (
              <div key={d.id} className="flex items-center gap-3 border-b p-3.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Heart size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{d.purpose}</p>
                  <p className="text-[11.5px] text-[var(--st-muted)]">{d.date} · {d.method} · {d.invoice}</p>
                </div>
                <span className="shrink-0 font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(d.amount)}</span>
              </div>
            ))}
            {myDonations.length === 0 && (
              <div className="p-6">
                <EmptyState title="No giving yet" body="Donations to campaigns and causes land here with their receipts."
                  action={<Btn variant="primary" size="sm" onClick={() => setTab("campaigns")}>Browse campaigns</Btn>} />
              </div>
            )}
          </Card>
          {myDonations.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Pill tone="accent" dot>Total {money(myDonated)}</Pill>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/me?tab=membership&view=payments")}>Payment history →</Btn>
              <Btn variant="quiet" size="sm" icon={<Link2 size={12} aria-hidden />} onClick={() => toast("success", "Tax receipt emailed — see Documents for the PDF")}>Tax receipt</Btn>
            </div>
          )}
        </div>
      )}

      {/* set-target modal (fundraiser tool) */}
      <Modal open={!!targetOpen} onClose={() => setTargetOpen(null)} title="Set the campaign target" size="sm"
        description={targetOpen?.fundraising?.recipient ?? ""}
        footer={<><Btn variant="quiet" onClick={() => setTargetOpen(null)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => { const v = Number(targetVal.replace(/[^\d]/g, "")); if (targetOpen?.fundraising && v > 0) { patchEvent(targetOpen.id, { fundraising: { ...targetOpen.fundraising, goal: v } }); toast("success", `Target set to ${money(v)} — progress recalculates for everyone`); setTargetOpen(null); } else toast("info", "Enter a target amount first"); }}>Save target</Btn></>}>
        <div className="flex flex-col gap-3">
          <Field label="Target amount (BDT)">
            <TextInput value={targetVal} onChange={(e) => setTargetVal(e.target.value)} placeholder="e.g. 1,500,000" />
          </Field>
          <p className="text-[11.5px] leading-relaxed text-[var(--st-muted)]">
            Targets drive the progress bar, the “% of target” readout and donor-wall momentum. Round numbers convert best — BDT 50k steps are a good rule of thumb.
          </p>
        </div>
      </Modal>
    </SiteShell>
  );
}

void SegTabs;
