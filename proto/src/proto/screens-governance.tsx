"use client";

import React, { useState } from "react";
import { Banknote, Calendar, CheckCircle2, ChevronRight, Clock, Download, FileText, Gavel, Landmark, ListChecks, Mail, MapPin, ShieldCheck, Users, Vote, X } from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { Avatar, Banner, Btn, Card, ConfirmDialog, Crumbs, Divider, EmptyState, KeyValue, PageHead, Pill, Progress, SegTabs, StatusPill, Tabs, cx, money } from "./ui";
import { accounts, budgets, elections as allElections, memberById, committeePositions, motions, polls } from "./data";
import { BlocksView } from "./screens-admin";

/* =================== GOVERNANCE (member view) =================== */

export function GovernanceScreen() {
  const { navigate, committeeList, meetingList, eventList, currentMember, query } = useApp();
  type GovernanceTab = "mine" | "directory" | "records";
  type DirectoryView = "committees" | "meetings" | "townhalls" | "elections";
  type RecordsView = "motions" | "polls" | "reports" | "finance";
  const tab: GovernanceTab = (["mine", "directory", "records"] as GovernanceTab[]).includes(query.tab as GovernanceTab) ? query.tab as GovernanceTab : "mine";
  const directoryView: DirectoryView = (["committees", "meetings", "townhalls", "elections"] as DirectoryView[]).includes(query.view as DirectoryView) ? query.view as DirectoryView : "committees";
  const recordsView: RecordsView = (["motions", "polls", "reports", "finance"] as RecordsView[]).includes(query.view as RecordsView) ? query.view as RecordsView : "motions";
  const setTab = (next: GovernanceTab) => navigate(`/governance?tab=${next}`);
  const townhalls = eventList.filter((e) => e.category === "Town hall");
  const sideNav = (items: { key: string; label: string; count?: number }[], active: string, parent: GovernanceTab) => <Card className="h-fit min-w-0 lg:sticky lg:top-[calc(var(--st-header-h)+72px)]"><nav aria-label={`${parent} sections`} className="flex min-w-0 gap-1 overflow-x-auto lg:flex-col">{items.map((item) => <button key={item.key} type="button" aria-current={active === item.key ? "page" : undefined} onClick={() => navigate(`/governance?tab=${parent}&view=${item.key}`)} className={cx("flex shrink-0 items-center justify-between gap-3 rounded-[var(--st-radius-ctl)] px-3 py-2 text-left text-[13px] font-semibold", active === item.key ? "bg-[var(--st-accent-subtle)] text-[var(--st-accent-strong)]" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}><span>{item.label}</span>{item.count !== undefined && <span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{item.count}</span>}</button>)}</nav></Card>;
  return (
    <SiteShell wide>
      <Tabs ariaLabel="Governance sections" value={tab} onChange={setTab} tabs={[
        { key: "mine", label: "My activity" },
        { key: "directory", label: "Bodies & meetings" },
        { key: "records", label: "Decisions & finance" },
      ]} />
      {tab === "mine" && <MyGovernanceView memberId={currentMember?.id ?? null} />}
      {tab === "directory" && <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">{sideNav([{ key: "committees", label: "Committees", count: committeeList.length }, { key: "meetings", label: "Meetings", count: meetingList.length }, { key: "townhalls", label: "Town halls", count: townhalls.length }, { key: "elections", label: "Elections & votes", count: allElections.length }], directoryView, "directory")}<div className="min-w-0">{directoryView === "committees" && <CommitteesView />}{directoryView === "meetings" && <MeetingsView />}{directoryView === "townhalls" && <TownhallsView />}{directoryView === "elections" && <ElectionsView />}</div></div>}
      {tab === "records" && <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">{sideNav([{ key: "motions", label: "Motions", count: motions.length }, { key: "polls", label: "Polls", count: polls.length }, { key: "reports", label: "Reports" }, { key: "finance", label: "Finance" }], recordsView, "records")}<div className="min-w-0">{recordsView === "motions" && <MotionsView />}{recordsView === "polls" && <PollsView />}{recordsView === "reports" && <GovernanceReportsView />}{recordsView === "finance" && <GovernanceFinanceView />}</div></div>}
    </SiteShell>
  );
}

function MyGovernanceView({ memberId }: { memberId: string | null }) {
  const { committeeList, meetingList, eventList, navigate } = useApp();
  const memberships = memberId ? committeeList.filter((c) => c.members.some((m) => m.memberId === memberId)) : [];
  const attendance = memberId ? meetingList.filter((m) => m.attendees.some((a) => a.memberId === memberId)).slice(0, 6) : [];
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Member governance record</p><h1 className="mt-1 text-[20px] font-bold" style={{ color: "var(--st-text)" }}>Your oath, service and attendance</h1><p className="mt-1.5 max-w-2xl text-[13px] text-[var(--st-text-2)]">A single view of the governance responsibilities attached to your member account.</p></div>
          <Pill tone={memberId ? "success" : "muted"} dot>{memberId ? "Signed-in member" : "Sign in to view your record"}</Pill>
        </div>
      </Card>
      {!memberId ? <Banner tone="info" title="Sign in to open your governance record">Committee assignments, oath status and attendance sheets are scoped to your member account.</Banner> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Onboarding oath</p><p className="mt-2 text-[14px] font-semibold" style={{ color: "var(--st-text)" }}>Association member oath acknowledged</p><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Your governance access is tied to the member register. Review the code of conduct before accepting any elected or appointed role.</p><div className="mt-3 flex flex-wrap gap-2"><Pill tone="success" dot>Recorded</Pill><Btn variant="secondary" size="sm" onClick={() => navigate("/me?tab=profile")}>Review profile</Btn></div></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Committee service</p><p className="mt-2 text-[22px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{memberships.length}</p><p className="text-[12.5px] text-[var(--st-text-2)]">active or historical committee assignments</p><div className="mt-3 flex flex-col gap-2">{memberships.map((c) => <button key={c.id} type="button" onClick={() => navigate(`/governance/committee/${c.id}`)} className="flex items-center gap-2 text-left text-[13px] font-semibold hover:underline" style={{ color: "var(--st-link)" }}>{c.title}<ChevronRight size={13} aria-hidden /></button>)}{memberships.length === 0 && <p className="text-[12.5px] text-[var(--st-muted)]">No committee assignment is recorded.</p>}</div></Card>
          <Card className="lg:col-span-2"><div className="flex items-center justify-between"><div><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Place to meet</p><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Association meetings and town halls connected to the events calendar.</p></div><Btn variant="quiet" size="sm" onClick={() => navigate("/governance?tab=directory&view=meetings")}>All meetings</Btn></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{meetingList.filter((m) => m.status === "upcoming").slice(0, 4).map((m) => { const event = m.eventId ? eventList.find((e) => e.id === m.eventId) : undefined; return <button key={m.id} type="button" onClick={() => navigate(`/governance/meeting/${m.id}?tab=overview`)} className="rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}><p className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.title}</p><p className="mt-1 text-[11.5px] text-[var(--st-text-2)]">{m.date} · {m.location}</p>{event && <p className="mt-1 text-[11px] text-[var(--st-accent-strong)]">Event RSVP and live room available</p>}</button>; })}</div></Card>
          <Card className="lg:col-span-2"><div className="flex items-center justify-between"><div><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Your attendance sheets</p><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Each sitting keeps its own RSVP, presence and remarks record.</p></div><Btn variant="quiet" size="sm" onClick={() => navigate("/governance?tab=directory&view=meetings")}>All meetings</Btn></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{attendance.map((m) => <button key={m.id} type="button" onClick={() => navigate(`/governance/meeting/${m.id}?tab=attendance`)} className="rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}><p className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.title}</p><p className="mt-1 text-[11.5px] text-[var(--st-text-2)]">{m.date} · {m.attendees.find((a) => a.memberId === memberId)?.presence ?? "Not marked"} · {m.attendees.find((a) => a.memberId === memberId)?.rsvp ?? "No RSVP"}</p></button>)}{attendance.length === 0 && <EmptyState title="No attendance sheets yet" body="Your committee sittings will appear here." />}</div></Card>
        </div>
      )}
    </div>
  );
}

function CommitteesView() {
  const { navigate, committeeList } = useApp();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
        {committeeList.map((c) => (
          <Card key={c.id} className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[15.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{c.title}</h2>
                  <StatusPill status={c.status} />
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">{c.scope}</p>
              </div>
              <Pill tone="muted">{c.type}</Pill>
            </div>
            <p className="text-[13px] text-[var(--st-text-2)]">{c.context}</p>
            <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> {c.starting} → {c.ending}</span>
              <span className="flex items-center gap-1"><Users size={12} aria-hidden /> {c.members.length} members</span>
            </div>
            <div className="mt-auto flex items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
              <Btn variant="secondary" size="sm" onClick={() => navigate(`/governance/committee/${c.id}`)}>View committee</Btn>
              <span className="ml-auto flex -space-x-2">
                {c.members.slice(0, 4).map((m) => {
                  const mem = memberById(m.memberId);
                  return <Avatar key={m.memberId} name={mem?.name ?? "?"} hue={mem?.hue ?? 140} size={26} ring />;
                })}
              </span>
            </div>
          </Card>
        ))}
    </div>
  );
}

function MeetingsView() {
  const { meetingList, currentMember, setRsvp, toast, committeeList, navigate } = useApp();
  const mine = currentMember ? meetingList.find((m) => m.attendees.some((a) => a.memberId === currentMember.id)) : undefined;

  return (
    <div className="flex flex-col gap-4">
        {meetingList.map((m) => {
          const cm = committeeList.find((c) => c.id === m.committeeId);
          const myRsvp = currentMember ? m.attendees.find((a) => a.memberId === currentMember.id)?.rsvp : undefined;
          return (
            <Card key={m.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15.5px] font-bold" style={{ color: "var(--st-text)" }}>{m.title}</h2>
                    <StatusPill status={m.status} />
                  </div>
                  <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">{cm?.title}</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-[var(--st-text-2)]">
                    <span className="flex items-center gap-1"><Calendar size={12} aria-hidden /> {m.date}</span>
                    <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> {m.time}</span>
                    <span className="flex items-center gap-1"><MapPin size={12} aria-hidden /> {m.location}</span>
                  </div>
                </div>
                <Btn variant="secondary" size="sm" onClick={() => navigate(`/governance/meeting/${m.id}`)}>Open meeting</Btn>
              </div>
              {myRsvp && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
                  <span className="text-[12.5px] font-semibold text-[var(--st-text-2)]">Your RSVP:</span>
                  {(["yes", "maybe", "no"] as const).map((r) => (
                    <Btn key={r} variant={myRsvp === r ? "primary" : "secondary"} size="sm" onClick={() => { setRsvp(m.id, currentMember!.id, r); toast("info", `RSVP updated: ${r === "yes" ? "going" : r}`); }}>
                      {r === "yes" ? "Going" : r === "maybe" ? "Maybe" : "Can't make it"}
                    </Btn>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
        {mine === undefined && <Banner tone="info" title="Committee members see RSVP controls here">Sitting members receive the papers by email 48 hours before each sitting.</Banner>}
    </div>
  );
}

function TownhallsView() {
  const { eventList, meetingList, navigate } = useApp();
  const townhalls = eventList.filter((e) => e.category === "Town hall");
  return <div className="grid gap-4 lg:grid-cols-2">{townhalls.map((e) => { const meeting = e.meetingId ? meetingList.find((m) => m.id === e.meetingId) : undefined; return <Card key={e.id} className="flex flex-col gap-3"><div className="flex items-start justify-between gap-3"><div><Pill tone="accent">Town hall in Governance</Pill><h2 className="mt-2 text-[15.5px] font-bold" style={{ color: "var(--st-text)" }}>{meeting?.title ?? e.title}</h2><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">{e.organizer}</p></div><StatusPill status={meeting?.status ?? e.status} /></div><p className="text-[13px] text-[var(--st-text-2)]">{e.description}</p><div className="flex flex-wrap gap-3 text-[12.5px] text-[var(--st-text-2)]"><span className="flex items-center gap-1"><Calendar size={12} aria-hidden />{meeting?.date ?? e.date} · {meeting?.time ?? e.time}</span><span className="flex items-center gap-1"><MapPin size={12} aria-hidden />{meeting?.location ?? e.location}</span></div><div className="mt-auto flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>{meeting ? <Btn variant="secondary" size="sm" onClick={() => navigate(`/governance/meeting/${meeting.id}?tab=overview`)}>Open meeting</Btn> : <Btn variant="secondary" size="sm" onClick={() => navigate("/governance?tab=directory&view=townhalls")}>Governance hub</Btn>}{e.meetingUrl ? <Btn variant="primary" size="sm" onClick={() => navigate(e.meetingUrl!)}>Open meeting link</Btn> : <Btn variant="quiet" size="sm" onClick={() => navigate(`/events/${e.id}?tab=overview`)}>Create meeting link</Btn>}<Btn variant="quiet" size="sm" onClick={() => navigate(`/events/${e.id}?tab=overview`)}>Event view</Btn></div></Card>; })}{townhalls.length === 0 && <EmptyState title="No town halls scheduled" body="New town halls appear here when published by the secretariat." />}</div>;
}

function MotionsView() {
  const { navigate } = useApp();
  return <div className="grid gap-4 lg:grid-cols-2">{motions.map((m) => <Card key={m.id} className="flex flex-col gap-3"><div className="flex items-start justify-between gap-3"><div><p className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">{m.code}</p><h2 className="mt-1 text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{m.title}</h2></div><Pill tone={m.stage === "carried" ? "success" : m.stage === "lost" ? "danger" : "muted"}>{m.stage}</Pill></div><p className="text-[13px] leading-relaxed text-[var(--st-text-2)]">{m.summary}</p><div className="mt-auto flex items-center justify-between border-t pt-3" style={{ borderColor: "var(--st-border)" }}><span className="text-[11.5px] text-[var(--st-muted)]">{m.date}</span><Btn variant="secondary" size="sm" onClick={() => navigate(`/governance/motion/${m.id}`)}>Open motion</Btn></div></Card>)}</div>;
}

function PollsView() {
  const { navigate } = useApp();
  return <div className="grid gap-4 lg:grid-cols-2">{polls.map((p) => <Card key={p.id} className="flex flex-col gap-3"><div className="flex items-start justify-between gap-3"><div><Pill tone="accent">{p.kind}</Pill><h2 className="mt-2 text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{p.question}</h2></div><StatusPill status={p.status} /></div>{p.description && <p className="text-[13px] leading-relaxed text-[var(--st-text-2)]">{p.description}</p>}<div className="flex flex-wrap gap-3 text-[12px] text-[var(--st-muted)]"><span>{p.scope}</span><span>{p.voters.toLocaleString()} responses</span><span>closes {p.closes}</span></div><div className="mt-auto border-t pt-3" style={{ borderColor: "var(--st-border)" }}><Btn variant="secondary" size="sm" onClick={() => navigate(`/governance/poll/${p.id}`)}>Open poll</Btn></div></Card>)}</div>;
}

function GovernanceReportsView() {
  const { meetingList, navigate } = useApp();
  const concluded = meetingList.filter((m) => m.status === "concluded");
  return <div className="grid gap-4 lg:grid-cols-2"><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Governance reporting pack</p><h2 className="mt-1 text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Minutes, attendance and election audit</h2><p className="mt-2 text-[13px] leading-relaxed text-[var(--st-text-2)]">Published records stay linked to the object that produced them. Open a meeting for its attendance sheet and approved minutes, or open an election for the ballot audit trail.</p><div className="mt-3 flex flex-wrap gap-2">{concluded.map((m) => <Btn key={m.id} variant="secondary" size="sm" onClick={() => navigate(`/governance/meeting/${m.id}?tab=reports`)}>{m.title}</Btn>)}</div></Card><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Report status</p><div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{concluded.length}</p><p className="text-[11px] text-[var(--st-muted)]">minutes ready</p></div><div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{allElections.filter((e) => e.auditLog?.length).length}</p><p className="text-[11px] text-[var(--st-muted)]">audited ballots</p></div><div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{motions.filter((m) => m.vote).length}</p><p className="text-[11px] text-[var(--st-muted)]">voted motions</p></div></div></Card></div>;
}

function GovernanceFinanceView() {
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  return <div className="flex flex-col gap-4"><div className="grid gap-4 sm:grid-cols-3"><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Funds</p><p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(total)}</p><p className="mt-1 text-[12px] text-[var(--st-text-2)]">{accounts.length} active accounts</p></Card><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Budgets</p><p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{budgets.length}</p><p className="mt-1 text-[12px] text-[var(--st-text-2)]">{budgets.filter((b) => b.status === "active").length} active allocations</p></Card><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Transparency</p><p className="mt-1.5 text-[15px] font-bold" style={{ color: "var(--st-success)" }}>Published</p><p className="mt-1 text-[12px] text-[var(--st-text-2)]">Ledger trail available to authorised members</p></Card></div><Card><div className="flex items-center justify-between"><div><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Account register</p><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Balances and management authority from the finance register.</p></div><Banknote size={18} aria-hidden style={{ color: "var(--st-accent)" }} /></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{accounts.map((a) => <div key={a.id} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><div className="flex items-center justify-between"><p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{a.name}</p><StatusPill status={a.status} /></div><p className="mt-1 font-mono-technical text-[15px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(a.balance)}</p><p className="mt-1 text-[11.5px] text-[var(--st-muted)]">Manage: {a.manageAuthority} · approve: {a.approvalAuthority}</p></div>)}</div><p className="mt-3 text-[11.5px] text-[var(--st-muted)]">{budgets.filter((b) => b.status === "draft").length} budgets await approval; finance actions remain in the network finance workspace.</p></Card></div>;
}

export function MeetingDetailScreen({ id }: { id: string }) {
  const { meetingList, eventList, committeeList, memberList, navigate, currentMember, setRsvp, toast, query } = useApp();
  const meeting = meetingList.find((m) => m.id === id);
  const validTabs = ["overview", "attendance", "reports"] as const;
  const tab = validTabs.includes(query.tab as typeof validTabs[number]) ? query.tab as typeof validTabs[number] : "overview";
  const setTab = (next: typeof tab) => navigate(`/governance/meeting/${id}?tab=${next}`);
  if (!meeting) return <SiteShell><EmptyState icon={<Calendar size={20} aria-hidden />} title="Meeting not found" body="This sitting may have been removed or is not published." action={<Btn variant="primary" onClick={() => navigate("/governance?tab=directory&view=meetings")}>All meetings</Btn>} /></SiteShell>;
  const committee = committeeList.find((c) => c.id === meeting.committeeId);
  const linkedEvent = meeting.eventId ? eventList.find((e) => e.id === meeting.eventId) : undefined;
  const mine = currentMember ? meeting.attendees.find((a) => a.memberId === currentMember.id) : undefined;
  return <SiteShell wide><Crumbs items={[{ label: "Governance", to: "/governance?tab=directory&view=meetings" }, ...(committee ? [{ label: committee.title, to: `/governance/committee/${committee.id}` }] : []), { label: meeting.title }]} /><Card className="mt-3"><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-2"><StatusPill status={meeting.status} /><Pill tone="muted">{committee?.title ?? "Committee sitting"}</Pill></div><h1 className="mt-2 text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{meeting.title}</h1><div className="mt-2 flex flex-wrap gap-4 text-[13px] text-[var(--st-text-2)]"><span><Calendar size={13} className="mr-1 inline" aria-hidden />{meeting.date}</span><span><Clock size={13} className="mr-1 inline" aria-hidden />{meeting.time}</span><span><MapPin size={13} className="mr-1 inline" aria-hidden />{meeting.location}</span></div></div>{mine && meeting.status === "upcoming" && <div className="flex flex-wrap gap-2">{(["yes", "maybe", "no"] as const).map((v) => <Btn key={v} size="sm" variant={mine.rsvp === v ? "primary" : "secondary"} onClick={() => { setRsvp(meeting.id, mine.memberId, v); toast("success", `RSVP ${v === "yes" ? "confirmed" : v === "maybe" ? "set to maybe" : "declined"}`); }}>{v === "yes" ? "Going" : v === "maybe" ? "Maybe" : "Can't make it"}</Btn>)}</div>}</div></Card><div className="mt-5"><SegTabs ariaLabel="Meeting sections" value={tab} onChange={setTab} tabs={[{ key: "overview", label: "Agenda" }, { key: "attendance", label: `Attendance (${meeting.attendees.length})` }, { key: "reports", label: "Minutes & report" }]} /></div><div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div>{tab === "overview" && <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Agenda</p><ol className="mt-3 flex flex-col gap-2.5">{meeting.agenda.map((item, i) => <li key={item} className="flex gap-3 text-[13.5px]" style={{ color: "var(--st-text)" }}><span className="font-mono-technical font-bold" style={{ color: "var(--st-accent)" }}>{i + 1}.</span>{item}</li>)}</ol></Card>}{tab === "attendance" && <Card><div className="flex items-center justify-between"><div><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Attendance sheet</p><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Quorum {meeting.quorum} · {meeting.attendees.filter((a) => a.presence === "present").length} present</p></div><Btn variant="quiet" size="sm" onClick={() => toast("success", "Attendance sheet download started")} icon={<Download size={13} aria-hidden />}>Export</Btn></div><div className="mt-3 flex flex-col gap-2">{meeting.attendees.map((a) => { const m = memberList.find((member) => member.id === a.memberId); return <div key={a.memberId} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><Avatar name={m?.name ?? "Member"} hue={m?.hue ?? 140} size={32} /><span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m?.name ?? a.memberId}</span><span className="block text-[11.5px] text-[var(--st-muted)]">{a.remarks || "No remarks"}</span></span><Pill tone={a.presence === "present" ? "success" : a.presence === "absent" ? "danger" : "muted"}>{a.presence === "—" ? a.rsvp : a.presence}</Pill></div>; })}</div></Card>}{tab === "reports" && <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{meeting.status === "upcoming" ? "Minutes policy" : "Approved minutes"}</p><p className="mt-2 text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>{meeting.minutes}</p><div className="mt-4 flex flex-wrap gap-2"><Btn variant="secondary" size="sm" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Minutes PDF download started")}>Download minutes</Btn>{committee && <Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/committee/${committee.id}?tab=meetings`)}>Committee meetings</Btn>}</div></Card>}</div><aside className="flex flex-col gap-4"><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Related objects</p><div className="mt-2 flex flex-col gap-2">{committee && <Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/committee/${committee.id}`)}>Open committee</Btn>}{motions.filter((m) => m.meetingId === meeting.id).map((m) => <Btn key={m.id} variant="quiet" size="sm" onClick={() => navigate(`/governance/motion/${m.id}`)}>{m.code} · {m.title}</Btn>)}</div></Card>{linkedEvent && <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Event integration</p><p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">RSVP, attendee count and the live room remain on the public event.</p><Btn className="mt-2" variant="secondary" size="sm" onClick={() => navigate(`/events/${linkedEvent.id}?tab=overview`)}>Open event view</Btn>{linkedEvent.meetingUrl && <Btn className="mt-2" variant="primary" size="sm" onClick={() => navigate(linkedEvent.meetingUrl!)}>Open meeting link</Btn>}</Card>}</aside></div></SiteShell>;
}

export function MotionDetailScreen({ id }: { id: string }) {
  const { navigate, memberList } = useApp();
  const motion = motions.find((m) => m.id === id);
  if (!motion) return <SiteShell><EmptyState title="Motion not found" body="This motion is not in the published register." action={<Btn variant="primary" onClick={() => navigate("/governance?tab=records&view=motions")}>All motions</Btn>} /></SiteShell>;
  const raisedBy = memberList.find((m) => m.id === motion.raisedById);
  return <SiteShell wide><Crumbs items={[{ label: "Governance", to: "/governance?tab=records&view=motions" }, { label: motion.code }]} /><Card className="mt-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><Pill tone="muted">{motion.code}</Pill><h1 className="mt-2 text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{motion.title}</h1><p className="mt-1 text-[12.5px] text-[var(--st-muted)]">Raised by {raisedBy?.name ?? motion.raisedById} · {motion.date}</p></div><Pill tone={motion.stage === "carried" ? "success" : motion.stage === "lost" ? "danger" : "accent"}>{motion.stage}</Pill></div><p className="mt-4 text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>{motion.summary}</p></Card><div className="mt-4 grid gap-4 lg:grid-cols-2"><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Decision</p>{motion.vote ? <div className="mt-3 grid grid-cols-3 gap-2 text-center">{[["Yes", motion.vote.yes], ["No", motion.vote.no], ["Abstain", motion.vote.abstain]].map(([label, value]) => <div key={String(label)} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{value}</p><p className="text-[11px] text-[var(--st-muted)]">{label}</p></div>)}</div> : <EmptyState title="No vote recorded" body="The motion remains in committee discussion." />}</Card><Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Discussion</p><div className="mt-3 flex flex-col gap-2">{(motion.discussion ?? []).map((d) => <div key={d.id} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{memberList.find((m) => m.id === d.memberId)?.name ?? d.memberId} · {d.date}</p><p className="mt-1 text-[13px]" style={{ color: "var(--st-text-2)" }}>{d.text}</p></div>)}{!motion.discussion?.length && <p className="text-[13px] text-[var(--st-muted)]">No discussion has been published.</p>}</div></Card></div></SiteShell>;
}

export function PollDetailScreen({ id }: { id: string }) {
  const { navigate, memberList } = useApp();
  const poll = polls.find((p) => p.id === id);
  if (!poll) return <SiteShell><EmptyState title="Poll not found" body="This poll is not in the published register." action={<Btn variant="primary" onClick={() => navigate("/governance?tab=records&view=polls")}>All polls</Btn>} /></SiteShell>;
  return <SiteShell wide><Crumbs items={[{ label: "Governance", to: "/governance?tab=records&view=polls" }, { label: poll.question }]} /><Card className="mt-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><Pill tone="accent">{poll.kind} poll</Pill><h1 className="mt-2 text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{poll.question}</h1><p className="mt-1 text-[12.5px] text-[var(--st-muted)]">{poll.scope} · {poll.anonymity} · closes {poll.closes}</p></div><StatusPill status={poll.status} /></div>{poll.description && <p className="mt-4 text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>{poll.description}</p>}<div className="mt-4 flex flex-col gap-2.5">{poll.options.map((option, i) => { const total = poll.options.reduce((sum, o) => sum + o.votes, 0) || 1; return <div key={option.label} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><div className="flex items-center justify-between text-[13px]"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{option.label}</span><span className="font-mono-technical text-[12px] text-[var(--st-text-2)]">{option.votes.toLocaleString()}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}><div className="h-full" style={{ width: `${(option.votes / total) * 100}%`, background: "var(--st-accent)" }} /></div>{poll.myVote?.includes(i) && <Pill tone="success">Your response</Pill>}</div>; })}</div><p className="mt-3 text-[11.5px] text-[var(--st-muted)]">{poll.voters.toLocaleString()} responses · results visibility: {poll.resultsVisibility}</p></Card><Card className="mt-4"><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Discussion</p><div className="mt-3 flex flex-col gap-2">{(poll.discussion ?? []).map((d) => <div key={d.id} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{memberList.find((m) => m.id === d.memberId)?.name ?? d.memberId} · {d.date}</p><p className="mt-1 text-[13px]" style={{ color: "var(--st-text-2)" }}>{d.text}</p></div>)}{!poll.discussion?.length && <p className="text-[13px] text-[var(--st-muted)]">No discussion has been published.</p>}</div></Card></SiteShell>;
}

/* =================== ELECTIONS (member view) =================== */

function ElectionsView() {
  const { navigate, toast, electionList } = useApp();
  return (
    <div className="flex flex-col gap-4">
      <Banner tone="warning" title="Vote open — by-law amendment on 2027 membership fees">
        Ballot el-2 closes 24 Sep 2026, 23:59. Read the proposal, then cast one logged vote.
        <div className="mt-2.5"><Btn variant="primary" size="sm" onClick={() => navigate("/governance/election/el-2")}>Open ballot</Btn></div>
      </Banner>
      <div className="grid gap-4 lg:grid-cols-2">
        {[...electionList].map((e) => (
          <Card key={e.id} className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[15.5px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{e.title}</h2>
                  <StatusPill status={e.status === "open" ? "open" : e.status} />
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">{e.subject}</p>
              </div>
              <Pill tone="muted">{e.type}</Pill>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1"><Vote size={12} aria-hidden /> {e.mode}</span>
              <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> closes {e.deadline}</span>
              <span className="flex items-center gap-1"><Users size={12} aria-hidden /> {e.totalVoters.toLocaleString()} voters</span>
            </div>
            {e.status === "closed" && e.resultsPublished && (
              <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Result (turnout 65.6%)</p>
                <div className="mt-2 flex flex-col gap-2">
                  {e.candidates.slice(0, 3).map((c) => (
                    <div key={c.id}>
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span className="font-semibold" style={{ color: "var(--st-text)" }}>{c.name} <span className="font-normal text-[var(--st-muted)]">· {c.position}</span></span>
                        <span className="font-mono-technical font-bold" style={{ color: "var(--st-text)" }}>{c.votes?.toLocaleString()}</span>
                      </div>
                      <div className="mt-1"><Progress value={((c.votes ?? 0) / (e.candidates[0].votes || 1)) * 100} /></div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
              <Btn variant={e.status === "open" ? "primary" : "secondary"} size="sm" onClick={() => navigate(`/governance/election/${e.id}`)}>
                {e.status === "open" ? "Open & vote" : e.resultsPublished ? "Full results" : "View ballot"}
              </Btn>
              <Btn variant="quiet" size="sm" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Election rules PDF downloaded — 12 pages, updated Aug 2026")}>Rules</Btn>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* =================== ELECTION / VOTE FLOW =================== */

export function ElectionScreen({ id }: { id: string }) {
  const { electionList, castVote, navigate, toast, signedIn } = useApp();
  const e = electionList.find((x) => x.id === id);
  const [selectedC, setSelectedC] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [justVoted, setJustVoted] = useState(false);

  if (!e) return <SiteShell><EmptyState title="Ballot not found" body="This election or survey doesn't exist." action={<Btn size="sm" variant="primary" onClick={() => navigate("/governance")}>Back to governance</Btn>} /></SiteShell>;

  const voted = !!e.yourVote;
  const closed = e.status === "closed";

  const submitVote = () => {
    if (!selectedC) return;
    castVote(e.id, selectedC);
    setJustVoted(true);
    toast("success", "Vote recorded — receipt in your activity log");
  };

  return (
    <SiteShell wide>
      <Crumbs items={[{ label: "Governance", to: "/governance" }, { label: e.title }]} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[20px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{e.title}</h1>
                  <StatusPill status={e.status === "open" ? "open" : e.status} />
                </div>
                <p className="mt-1.5 text-[14px] text-[var(--st-text-2)]">{e.subject}</p>
              </div>
              <Pill tone="muted">{e.type}</Pill>
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{e.description}</p>
            {e.policy && <Banner tone="info" className="mt-3" title="Affected policy">{e.policy}</Banner>}
            <div className="mt-4"><KeyValue columns={3} items={[
              { k: "Mode", v: e.mode },
              { k: "Opens", v: e.opens },
              { k: "Closes", v: e.deadline },
              { k: "Eligibility", v: e.eligibility },
              { k: "Access", v: e.access },
              { k: "Voters", v: e.totalVoters.toLocaleString() },
            ]} /></div>
          </Card>

          {(voted || closed) ? (
            <Card>
              <div className="flex items-center justify-between">
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{e.resultsPublished || voted ? "Live results" : "Ballot closed"}</p>
                {voted && <Pill tone="success" dot>Your vote is recorded</Pill>}
              </div>
              {voted && justVoted && <div className="mt-3"><Banner tone="success" title="Vote counted" onDismiss={() => setJustVoted(false)}>
                {e.mode === "Online — secret" ? "Your ballot is sealed; only the tally is public." : "Your choice is written to the members' register and sealed for 90 days."} You earn 5 points for participating.
              </Banner></div>}
              <div className="mt-3 flex flex-col gap-3.5">
                {e.candidates.map((c) => {
                  const total = e.candidates.reduce((s, x) => s + (x.votes ?? 0), 0) || 1;
                  const pct = Math.round(((c.votes ?? 0) / total) * 100);
                  const isMine = e.yourVote === c.id;
                  return (
                    <div key={c.id}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>
                          {c.name} <span className="text-[12px] font-normal text-[var(--st-muted)]">· {c.position}</span>
                          {isMine && <Pill tone="accent">Your choice</Pill>}
                        </span>
                        <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text-2)" }}>{pct}% · {(c.votes ?? 0).toLocaleString()}</span>
                      </div>
                      <div className="mt-1.5"><Progress value={pct} tone={isMine ? "accent" : "neutral" as never} /></div>
                    </div>
                  );
                })}
              </div>
              {!e.resultsPublished && !closed && <p className="mt-3 text-[12px] text-[var(--st-muted)]">Live tally updates every 5 minutes; final results are gazetted after the deadline passes.</p>}
            </Card>
          ) : (
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Cast your vote</p>
              <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">One vote per member. {e.mode === "Online — secret" ? "Secret ballot — your choice is never linked to your name." : "Logged ballot — your choice is recorded in the register and sealed for 90 days."}</p>
              <div className="mt-4 flex flex-col gap-2.5">
                {e.candidates.map((c) => (
                  <button key={c.id} type="button" disabled={!signedIn} onClick={() => setSelectedC(c.id)}
                    className={cx("t-anim flex items-center gap-3.5 rounded-[var(--st-radius-ctl)] border p-3.5 text-left", selectedC === c.id ? "cursor-pointer" : "cursor-pointer hover:border-[var(--st-accent)]")}
                    style={{ borderColor: selectedC === c.id ? "var(--st-accent)" : "var(--st-border-strong)", background: selectedC === c.id ? "var(--st-accent-subtle)" : "var(--st-surface)" }}>
                    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2" style={{ borderColor: selectedC === c.id ? "var(--st-accent)" : "var(--st-border-strong)" }}>
                      {selectedC === c.id && <CheckCircle2 size={16} style={{ color: "var(--st-accent)" }} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{c.name}</span>
                      {c.position !== "Option" && <span className="text-[12.5px] text-[var(--st-text-2)]">{c.position}</span>}
                      <span className="mt-1 block text-[12.5px] italic text-[var(--st-text-2)]">“{c.statement}”</span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Btn variant="primary" disabled={!selectedC || !signedIn} onClick={() => setConfirming(true)}>Submit vote</Btn>
                {!signedIn && <span className="text-[12.5px] text-[var(--st-text-2)]">Sign in to vote.</span>}
                {selectedC && <span className="text-[12.5px] text-[var(--st-muted)]">Selected: {e.candidates.find((c) => c.id === selectedC)?.name}</span>}
              </div>
            </Card>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Documents</p>
            <div className="mt-2.5 flex flex-col gap-2">
              {e.documents.map((d) => (
                <div key={d} className="flex items-center gap-2.5 text-[12.5px] font-medium text-[var(--st-text-2)]">
                  <FileText size={14} aria-hidden style={{ color: "var(--st-accent)" }} /> {d}
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Integrity</p>
            <ul className="mt-2.5 flex flex-col gap-2 text-[12.5px] text-[var(--st-text-2)]">
              <li className="flex items-start gap-2"><ShieldCheck size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-success)" }} /> Each ballot carries a hash; tellers verify counts against the log before gazetting.</li>
              <li className="flex items-start gap-2"><Gavel size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-accent)" }} /> Disputes go to the Election Commission within 7 days of the gazette.</li>
              <li className="flex items-start gap-2"><ListChecks size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-warning)" }} /> Eligibility is checked against active membership on the opening date.</li>
            </ul>
          </Card>
          <Card>
            <p className="flex min-w-0 items-baseline justify-between gap-2">
              <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Turnout</span>
              <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">of 12,840 eligible</span>
            </p>
            <p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{e.totalVoters.toLocaleString()} ballots</p>
            <div className="mt-2"><Progress value={(e.totalVoters / 12840) * 100} /></div>
          </Card>
        </aside>
      </div>

      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={submitVote}
        title="Submit your vote" confirmLabel="Cast vote"
        body={`You are voting for “${e.candidates.find((c) => c.id === selectedC)?.name}”. ${e.mode === "Online — secret" ? "Secret ballots cannot be changed once cast." : "Logged ballots are sealed for 90 days and cannot be changed once cast."}`} />
    </SiteShell>
  );
}

/* =================== PUBLIC POST / PAGE VIEW =================== */

export function PostScreen({ id, kind }: { id: string; kind: "post" | "page" }) {
  const { content, navigate } = useApp();
  const item = content.find((c) => c.id === id || c.slug === id);
  if (!item || (kind === "post" ? item.type !== "post" : item.type !== "page") || item.status !== "published") {
    return <SiteShell><NotFoundScreen /></SiteShell>;
  }
  const author = memberById(item.authorId);
  const related = content.filter((c) => c.id !== item.id && c.type === item.type && c.status === "published" && c.categories.some((x) => item.categories.includes(x))).slice(0, 3);

  return (
    <SiteShell>
      <Crumbs items={[{ label: "Home", to: "/" }, ...(item.categories[0] ? [{ label: item.categories[0], to: `/archive/${item.categories[0].toLowerCase()}` }] : []), { label: item.title }]} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <article className="min-w-0">
          <Card className="!p-0" padding="0">
            <div className="border-b p-6" style={{ borderColor: "var(--st-border)" }}>
              <div className="flex flex-wrap gap-1.5">
                {item.categories.map((c) => <Pill key={c} tone="accent">{c}</Pill>)}
                {item.locale === "bn" && <Pill tone="info">বাংলা</Pill>}
              </div>
              <h1 className="mt-3 text-[26px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{item.title}</h1>
              <div className="mt-3.5 flex flex-wrap items-center gap-3">
                <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 140} size={40} />
                <div>
                  <button type="button" className="text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }} onClick={() => navigate(`/member/${item.authorId}`)}>{author?.name}</button>
                  <p className="text-[12px] text-[var(--st-text-2)]">{item.date} · {item.views.toLocaleString()} views · {item.wordCount} words</p>
                </div>
                {item.translations?.bn && item.locale === "en" && (
                  <Pill tone="muted">বাংলা অনুবাদ উপলব্ধ</Pill>
                )}
              </div>
            </div>
            <div className="p-6">
              <BlocksView blocks={item.blocks} />
              {item.blocks.length === 0 && <p className="text-[14.5px] leading-[1.7]" style={{ color: "var(--st-text)" }}>{item.excerpt}…</p>}
            </div>
          </Card>
        </article>
        <aside className="flex flex-col gap-4">
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Tags</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{item.tags.map((t) => <Pill key={t}>#{t}</Pill>)}{item.tags.length === 0 && <span className="text-[12.5px] text-[var(--st-muted)]">No tags</span>}</div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Related {kind === "post" ? "posts" : "pages"}</p>
            <div className="mt-2.5 flex flex-col gap-2.5">
              {related.map((r) => (
                <button key={r.id} type="button" onClick={() => navigate(`/${kind}/${r.id}`)} className="text-left">
                  <span className="block text-[13px] font-semibold leading-snug hover:underline" style={{ color: "var(--st-text)" }}>{r.title}</span>
                  <span className="mt-0.5 block text-[11.5px] text-[var(--st-muted)]">{r.date}</span>
                </button>
              ))}
              {related.length === 0 && <p className="text-[12.5px] text-[var(--st-muted)]">Nothing related yet.</p>}
            </div>
          </Card>
        </aside>
      </div>
    </SiteShell>
  );
}

/* =================== ARCHIVE / 404 =================== */

export function ArchiveScreen({ category }: { category: string }) {
  const { content, navigate } = useApp();
  const list = content.filter((c) => c.type === "post" && c.status === "published" && c.categories.some((x) => x.toLowerCase() === category.toLowerCase()));
  return (
    <SiteShell>
      <PageHead title={`${category} — archive`} description={`${list.length} published posts in ${category}.`} />
      <div className="flex flex-col gap-3">
        {list.map((c) => (
          <Card key={c.id} hoverable onClick={() => navigate(`/post/${c.id}`)}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{c.title}</h2>
              {c.translations?.bn?.state === "fallback" && <Pill tone="warning" dot>বাংলা fallback</Pill>}
            </div>
            <p className="mt-1.5 line-clamp-2 text-[13.5px] text-[var(--st-text-2)]">{c.excerpt}</p>
            <p className="mt-2 text-[11.5px] text-[var(--st-muted)]">{memberById(c.authorId)?.name} · {c.date} · {c.comments} comments</p>
          </Card>
        ))}
        {list.length === 0 && <EmptyState title={`No posts in ${category} yet`} body="When the team publishes here, posts appear in this archive." action={<Btn variant="primary" size="sm" onClick={() => navigate("/")}>Back to home</Btn>} />}
      </div>
    </SiteShell>
  );
}

export function NotFoundScreen() {
  const { navigate } = useApp();
  return (
    <SiteShell>
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="font-mono-technical text-[56px] font-bold" style={{ color: "var(--st-accent)" }}>404</p>
        <h1 className="text-[20px] font-bold" style={{ color: "var(--st-text)" }}>This page isn't published</h1>
        <p className="max-w-md text-[13.5px] text-[var(--st-text-2)]">The link may be old, or the content moved. Public pages only show published content — drafts stay in the editor.</p>
        <div className="flex gap-2">
          <Btn variant="primary" onClick={() => navigate("/")}>Go home</Btn>
          <Btn variant="secondary" onClick={() => navigate("/directory")}>Browse the directory</Btn>
        </div>
      </div>
    </SiteShell>
  );
}
