"use client";

import React, { useState } from "react";
import { Calendar, CheckCircle2, ChevronRight, Clock, Download, FileText, Gavel, Landmark, ListChecks, Mail, MapPin, ShieldCheck, Users, Vote, X } from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { Avatar, Banner, Btn, Card, ConfirmDialog, Crumbs, Divider, EmptyState, KeyValue, Modal, PageHead, Pill, Progress, SegTabs, StatusPill, Tabs, cx } from "./ui";
import { memberById, committeePositions } from "./data";
import { BlocksView } from "./screens-admin";

/* =================== GOVERNANCE (member view) =================== */

export function GovernanceScreen() {
  const { navigate, committeeList, meetingList } = useApp();
  const [tab, setTab] = useState<"committees" | "meetings" | "elections">("committees");
  return (
    <SiteShell wide>
      {/* subheader (Association picker) owns the section context — start on the tabs; Gazette archive lives in the subheader icon action */}
      <Tabs ariaLabel="Governance sections" value={tab} onChange={setTab} tabs={[
        { key: "committees", label: `Committees (${committeeList.length})` },
        { key: "meetings", label: `Meetings (${meetingList.length})` },
        { key: "elections", label: "Elections & votes" },
      ]} />
      {tab === "committees" && <CommitteesView />}
      {tab === "meetings" && <MeetingsView />}
      {tab === "elections" && <ElectionsView />}
    </SiteShell>
  );
}

function CommitteesView() {
  const { navigate, committeeList } = useApp();
  const [selected, setSelected] = useState<string | null>(null);
  const cm = selected ? committeeList.find((c) => c.id === selected) : null;
  return (
    <>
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
              <Btn variant="secondary" size="sm" onClick={() => setSelected(c.id)}>View composition</Btn>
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

      <Modal open={!!cm} onClose={() => setSelected(null)} title={cm?.title ?? ""} description={cm ? `${cm.scope} · ${cm.starting} → ${cm.ending}` : ""} size="lg"
        footer={<Btn variant="quiet" onClick={() => setSelected(null)}>Close</Btn>}>
        {cm && (
          <div className="flex flex-col gap-4">
            <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{cm.context}</p>
            <div>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Members & positions</p>
              <div className="mt-2.5 flex flex-col gap-2">
                {cm.members.map((m) => {
                  const mem = memberById(m.memberId);
                  return (
                    <button key={m.memberId} type="button" onClick={() => { setSelected(null); navigate(`/member/${m.memberId}`); }} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                      <Avatar name={mem?.name ?? ""} hue={mem?.hue ?? 140} size={38} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{mem?.name}</span>
                        <span className="block truncate text-[12px] text-[var(--st-text-2)]">{mem?.headline}</span>
                      </span>
                      <span className="text-right">
                        <span className="block truncate text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{m.position} <span className="font-normal text-[11px] text-[var(--st-muted)]">· since {m.since}</span></span>
                      </span>
                    </button>
                  );
                })}
                {cm.members.length === 0 && <EmptyState title="Being formed" body="Positions for this committee are open — nominations are welcome." />}
              </div>
            </div>
            {cm.electionId && <Banner tone="info">This committee's members were seated by the 2026 election — see Elections & votes for results and the gazette.</Banner>}
          </div>
        )}
      </Modal>
    </>
  );
}

function MeetingsView() {
  const [selected, setSelected] = useState<string | null>(null);
  const { meetingList, currentMember, setRsvp, toast, committeeList } = useApp();
  const mt = selected ? meetingList.find((m) => m.id === selected) : null;
  const mine = currentMember ? meetingList.find((m) => m.attendees.some((a) => a.memberId === currentMember.id)) : undefined;

  return (
    <>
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
                <Btn variant="secondary" size="sm" onClick={() => setSelected(m.id)}>Agenda & minutes</Btn>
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

      <Modal open={!!mt} onClose={() => setSelected(null)} title={mt?.title ?? ""} description={mt ? `${mt.date} · ${mt.time} · ${mt.location}` : ""} size="lg"
        footer={<Btn variant="quiet" onClick={() => setSelected(null)}>Close</Btn>}>
        {mt && (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Agenda</p>
              <ol className="mt-2.5 flex flex-col gap-1.5">
                {mt.agenda.map((a, i) => (
                  <li key={i} className="flex gap-2.5 text-[13.5px]" style={{ color: "var(--st-text)" }}>
                    <span className="font-mono-technical shrink-0 font-bold" style={{ color: "var(--st-accent)" }}>{i + 1}.</span> {a}
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{mt.status === "upcoming" ? "Draft minutes policy" : "Minutes"}</p>
              <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{mt.minutes}</p>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Attendance</p>
                <Pill tone="info">Quorum {mt.quorum}</Pill>
              </div>
              <div className="mt-2.5 flex flex-col gap-1.5">
                {mt.attendees.map((a) => {
                  const mem = memberById(a.memberId);
                  return (
                    <div key={a.memberId} className="flex flex-wrap items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <Avatar name={mem?.name ?? ""} hue={mem?.hue ?? 140} size={30} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{mem?.name}</span>
                      <Pill tone={a.rsvp === "yes" ? "success" : a.rsvp === "no" ? "danger" : "muted"}>{a.rsvp}</Pill>
                      {a.presence !== "—" && <Pill tone={a.presence === "present" ? "success" : a.presence === "late" ? "warning" : "muted"}>{a.presence}</Pill>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* =================== ELECTIONS (member view) =================== */

function ElectionsView() {
  const { navigate, toast } = useApp();
  return (
    <div className="flex flex-col gap-4">
      <Banner tone="warning" title="Vote open — by-law amendment on 2027 membership fees">
        Ballot el-2 closes 24 Sep 2026, 23:59. Read the proposal, then cast one logged vote.
        <div className="mt-2.5"><Btn variant="primary" size="sm" onClick={() => navigate("/governance/election/el-2")}>Open ballot</Btn></div>
      </Banner>
      <div className="grid gap-4 lg:grid-cols-2">
        {[...electionViewList()].map((e) => (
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

import { elections as allElections } from "./data";
function electionViewList() { return allElections; }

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
