"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft, Banknote, Calendar, CalendarCheck, CheckCircle2, ChevronRight, Clock, Download, FileText, FolderOpen,
  Globe, Heart, Landmark, ListTree, MapPin, MessageSquare, Plus, Share2, Users, Video,
} from "lucide-react";
import { MeetingLinkControls } from "./meeting-controls";
import { normalizeMeetingUrl } from "./meeting-contract";
import { useApp } from "./store";
import { SiteShell, frameShadow } from "./site-shell";
import { MapPanel } from "./map";
import {
  Avatar, Banner, Btn, Card, Checkbox, Crumbs, DegreeBadge, EmptyState, Field, KeyValue, Modal, PageHead, Pill,
  Progress, SectionHead, SegTabs, StatusPill, Textarea, TextInput, money,
} from "./ui";
import { ConnectButton } from "./screens-hub";
import { ShareWithMemberButton } from "./chat";
import { budgets, ledger, motions, proposals } from "./data";
import { ObjectSettingsGear } from "./object-settings";
import { ConditionPills, conditionBlockCopy, evalConditions } from "./conditions";

/* =================== EVENT DETAIL =================== */

export function EventDetailScreen({ id, forceFundraising = false }: { id: string; forceFundraising?: boolean }) {
  const { eventList, meetingList, memberList, navigate, signedIn, toast, setEventRsvp, openChatWith, myConnectionIds, buyTicket, donateToEvent, eventPaymentsFor, query, patchEvent, addEventQuestion, upvoteEventQuestion, answerEventQuestion, currentMember, persona } = useApp();
  /* deep links (from the fundraising page) open straight on the campaign tab */
  type EventTab = "overview" | "agenda" | "attendees" | "fundraising" | "discussion";
  const [comment, setComment] = useState("");
  const [donateOpen, setDonateOpen] = useState(false);
  const [donationAmount, setDonationAmount] = useState(5000);
  const [donationAnon, setDonationAnon] = useState(false);
  const [donationMsg, setDonationMsg] = useState("");
  const [targetOpen, setTargetOpen] = useState(false);
  const [targetVal, setTargetVal] = useState("");
  const [question, setQuestion] = useState("");
  const [answerFor, setAnswerFor] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [comments, setComments] = useState<{ author: string; hue: number; text: string; when: string }[]>([
    { author: "Amara Osei", hue: 168, text: "Attending with two juniors from the team — looking forward to the format vote.", when: "1 d ago" },
    { author: "Bilal Haque", hue: 150, text: "Is the Dhaka hall watch party carrying the same stream? Last time the audio lagged.", when: "22 h ago" },
  ]);
  const event = eventList.find((e) => e.id === id);
  const availableTabs: EventTab[] = ["overview", ...(event?.agenda?.length ? ["agenda" as const] : []), ...((event?.attendees?.length ?? 0) > 0 ? ["attendees" as const] : []), ...(event?.fundraising ? ["fundraising" as const] : []), "discussion"];
  const requestedTab = forceFundraising && !query.tab ? "fundraising" : query.tab;
  const tab: EventTab = availableTabs.includes(requestedTab as EventTab) ? requestedTab as EventTab : "overview";
  const basePath = forceFundraising ? "/fundraising/campaign" : "/events";
  const setTab = (next: EventTab) => navigate(`${basePath}/${id}?tab=${next}`);

  if (!event) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-md py-16">
          <EmptyState icon={<Calendar size={22} aria-hidden />} title="Event not found" body="This event may have been removed."
            action={<Btn variant="primary" onClick={() => navigate(forceFundraising ? "/fundraising" : "/events")}>Back to list</Btn>} />
        </div>
      </SiteShell>
    );
  }

  const organizer = event.organizerId ? memberList.find((m) => m.id === event.organizerId) : undefined;
  const attendees = (event.attendees ?? []).map((mid) => memberList.find((m) => m.id === mid)).filter(Boolean);
  const memberCtx = { member: signedIn ? currentMember : null };
  const linkedMeeting = meetingList.find((meeting) => meeting.eventId === event.id);
  const canManageEvent = signedIn && (event.organizerId === currentMember?.id || persona.endsWith("-admin"));
  let roomUrl: string | undefined;
  try { roomUrl = normalizeMeetingUrl(event.meetingUrl ?? ""); } catch { roomUrl = undefined; }

  const rsvp = (v: "yes" | "no" | "maybe") => {
    if (!signedIn) { navigate("/login"); return; }
    try { setEventRsvp(event.id, v); } catch (error) { toast("info", error instanceof Error ? error.message : "Could not update RSVP"); return; }
    toast("success", v === "yes" ? "You're going — it's on your events and calendar invite" : v === "maybe" ? "Marked as maybe — we'll remind you 24 h before" : "RSVP removed");
  };

  return (
    <SiteShell wide>
      <div className="mb-3"><Crumbs items={[{ label: forceFundraising ? "Fundraising" : "Events", to: forceFundraising ? "/fundraising" : "/events" }, { label: event.title }]} /></div>

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white"
            style={{ background: `linear-gradient(135deg, hsl(25 60% 42%), hsl(12 55% 38%))` }}>
            <Calendar size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {event.category && <Pill tone="accent">{event.category}</Pill>}
              <Pill tone={event.status === "upcoming" ? "success" : event.status === "live" ? "danger" : "muted"} dot>{event.status}</Pill>
              {event.online && <Pill tone="muted">Online</Pill>}
            </div>
            <h1 className="mt-2 text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{event.title}</h1>
            <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">{event.organizer}</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1.5"><CalendarCheck size={13} aria-hidden /> {event.date}</span>
              <span className="flex items-center gap-1.5"><Clock size={13} aria-hidden /> {event.time}</span>
              <span className="flex items-center gap-1.5"><MapPin size={13} aria-hidden /> {event.location}</span>
              <span className="flex items-center gap-1.5"><Users size={13} aria-hidden /> {event.attendance} going</span>
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            {event.status === "upcoming" && (
              <div className="flex gap-2">
                <Btn variant={event.rsvp === "yes" ? "primary" : "secondary"} size="sm"
                  onClick={() => rsvp(event.rsvp === "yes" ? "maybe" : "yes")}>
                  {event.rsvp === "yes" ? "Going ✓" : event.rsvp === "maybe" ? "Maybe" : "Attend"}
                </Btn>
                {event.fundraising && (
                  <Btn variant="primary" size="sm" className="shadow-[var(--st-shadow-md)]" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}
                    onClick={() => (signedIn ? setDonateOpen(true) : navigate("/login"))}>
                    Donate now
                  </Btn>
                )}
                <Btn variant="quiet" size="sm" onClick={() => { void navigator.clipboard?.writeText(`${event.title} — ${event.date}, ${event.location}`).catch(() => undefined); toast("success", "Event link copied"); }}
                  icon={<Share2 size={13} aria-hidden />} aria-label="Share event" />
                <ShareWithMemberButton kind="event" id={event.id} size="sm" label="Send" contextLabel={`Event share · ${event.title}`} />
                <Btn variant="quiet" size="sm" onClick={() => toast("success", "Added to your calendar (.ics)")}
                  icon={<Calendar size={13} aria-hidden />} aria-label="Add to calendar" />
              </div>
            )}
            {event.status !== "upcoming" && <Pill tone="muted">This event has {event.status}</Pill>}
            <ObjectSettingsGear kind="event" entity={event}
              canManage={!!currentMember && (event.organizerId === currentMember.id || (persona !== "visitor" && persona !== "member" && persona !== "hr"))}
              onPatch={(patch) => patchEvent(event.id, patch)} label={`${event.title} settings`} />
          </div>
        </div>
      </Card>

      <div className="mt-5">
        <SegTabs ariaLabel="Event sections" value={tab} onChange={setTab}
          tabs={[
            { key: "overview", label: "Overview" },
            ...(event.agenda?.length ? [{ key: "agenda" as const, label: "Agenda" }] : []),
            ...(attendees.length ? [{ key: "attendees" as const, label: `Attendees (${attendees.length})` }] : []),
            ...(event.fundraising ? [{ key: "fundraising" as const, label: "Fundraising" }] : []),
            { key: "discussion", label: "Discussion" },
          ]} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {tab === "overview" && (
            <div className="flex flex-col gap-5">
              <Card>
                <SectionHead title="About this event" />
                <p className="text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>{event.description}</p>
                {event.whatToBring && event.whatToBring.length > 0 && (
                  <>
                    <p className="mt-4 text-[13px] font-bold" style={{ color: "var(--st-text)" }}>What to bring</p>
                    <ul className="mt-1.5 flex flex-col gap-1.5">
                      {event.whatToBring.map((w) => (
                        <li key={w} className="flex items-start gap-2 text-[13px] text-[var(--st-text-2)]">
                          <CheckCircle2 size={13} aria-hidden className="mt-1 shrink-0" style={{ color: "var(--st-success)" }} /> {w}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>

              {event.tickets.length > 0 && (
                <Card>
                  <SectionHead title="Tickets" hint={event.globalPayment ? "Global payment gateway enabled — card, bKash and bank transfer." : "No payment needed for this event."} />
                  <div className="flex flex-col gap-2.5">
                    {event.tickets.map((t) => {
                      const result = evalConditions(t.conditions, { ...memberCtx, seatsLeft: t.left });
                      return (
                        <div key={t.type} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)", opacity: result.ok ? 1 : 0.78 }}>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{t.type}</p>
                            <p className="text-[11.5px] text-[var(--st-muted)]">{t.left} left{t.description ? ` · ${t.description}` : ""}</p>
                            <div className="mt-1"><ConditionPills rules={t.conditions} ctx={{ ...memberCtx, seatsLeft: t.left }} compact /></div>
                            {!result.ok && <p className="mt-1 text-[11.5px]" style={{ color: "var(--st-warning)" }}>{conditionBlockCopy(result.failed)}</p>}
                          </div>
                          <p className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent)" }}>{t.fee === 0 ? "Free" : money(t.fee)}</p>
                          <Btn variant="primary" size="sm" disabled={!result.ok} onClick={() => (signedIn ? buyTicket(event.id, t.type, 1) : navigate("/login"))}>
                            {t.fee === 0 ? "Register" : "Add to cart"}
                          </Btn>
                        </div>
                      );
                    })}
                  </div>
                  {event.paymentOptions.filter((p) => p !== "—").length > 0 && (
                    <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Payment options: {event.paymentOptions.filter((p) => p !== "—").join(" · ")} — invoices appear in Payments & transactions.</p>
                  )}
                </Card>
              )}

              <Card>
                <SectionHead title="Location" hint={undefined} />
                {event.online ? (
                  <div className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border border-dashed p-4" style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent)" }}><Globe size={17} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{event.location}</p>
                      <p className="text-[11.5px] text-[var(--st-muted)]">The host provides the online room link</p>
                    </div>
                    {linkedMeeting ? <div className="flex flex-col gap-2"><MeetingLinkControls meetingId={linkedMeeting.id} /><Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/meeting/${linkedMeeting.id}`)}>Meeting details</Btn></div> : roomUrl && signedIn ? <a href={roomUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--st-link)]">Open meeting</a> : <span className="text-sm text-[var(--st-muted)]">{signedIn ? "Room link not added yet" : "Sign in to join"}</span>}

                  </div>
                ) : (
                  <MapPanel pins={[{ id: event.id, x: event.map.x, y: event.map.y, lat: event.lat, lng: event.lng, label: event.title, sub: event.location, hue: 25, kind: "event" as const }]} title="Venue" defaultOpen height={220} ariaLabel="Event venue map" />
                )}
              </Card>

              {event.category === "Town hall" && (
                <Card>
                  <SectionHead title="Town hall questions" hint="Members can ask questions before and during the session." />
                  {signedIn ? (
                    <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); if (!question.trim()) return; addEventQuestion(event.id, question); setQuestion(""); toast("success", "Question added to the town hall queue"); }}>
                      <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} placeholder="Ask the organising committee…" aria-label="Town hall question" />
                      <div className="flex justify-end"><Btn type="submit" variant="primary" size="sm" disabled={!question.trim()}>Ask question</Btn></div>
                    </form>
                  ) : <Banner tone="info">Sign in to ask a question and follow the live discussion.</Banner>}
                  <div className="mt-3 flex flex-col gap-2.5">
                    {(event.questions ?? []).map((q) => {
                      const author = memberList.find((m) => m.id === q.memberId);
                      const canAnswer = currentMember?.id === event.organizerId || (persona !== "visitor" && persona !== "member" && persona !== "hr");
                      return <div key={q.id} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                        <div className="flex items-start gap-2.5"><Avatar name={author?.name ?? "Member"} hue={author?.hue ?? 140} size={28} /><div className="min-w-0 flex-1"><p className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{author?.name ?? "Member"}</p><p className="mt-1 text-[13px]" style={{ color: "var(--st-text)" }}>{q.text}</p><p className="mt-1 text-[11px] text-[var(--st-muted)]">{q.at} · {q.status === "answered" ? "Answered" : "Awaiting answer"}</p></div><Btn variant="quiet" size="sm" onClick={() => upvoteEventQuestion(event.id, q.id)} aria-label={`Upvote question: ${q.text}`}>▲ {q.upvotes}</Btn></div>
                        {q.answer && <div className="mt-2 rounded-[var(--st-radius-ctl)] p-2.5" style={{ background: "var(--st-surface-2)" }}><p className="text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Organiser answer</p><p className="mt-1 text-[12.5px]" style={{ color: "var(--st-text)" }}>{q.answer}</p></div>}
                        {canAnswer && q.status !== "answered" && (answerFor === q.id ? <div className="mt-2 flex flex-col gap-2"><Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={2} placeholder="Write an answer…" aria-label={`Answer question: ${q.text}`} /><div className="flex justify-end gap-2"><Btn variant="quiet" size="sm" onClick={() => { setAnswerFor(null); setAnswer(""); }}>Cancel</Btn><Btn variant="secondary" size="sm" disabled={!answer.trim()} onClick={() => { answerEventQuestion(event.id, q.id, answer); setAnswerFor(null); setAnswer(""); toast("success", "Answer published"); }}>Publish answer</Btn></div></div> : <div className="mt-2 flex justify-end"><Btn variant="quiet" size="sm" onClick={() => setAnswerFor(q.id)}>Answer</Btn></div>)}
                      </div>;
                    })}
                    {(event.questions ?? []).length === 0 && <EmptyState icon={<MessageSquare size={18} aria-hidden />} title="No questions yet" body="Be the first member to ask the organising committee." />}
                  </div>
                </Card>
              )}
            </div>
          )}

          {tab === "agenda" && (
            <Card>
              <SectionHead title="Agenda" hint={event.agenda ? "Times are local (Dhaka, UTC+6)." : "The agenda will be published shortly."} />
              {event.agenda ? (
                <ol className="relative flex flex-col gap-0">
                  {event.agenda.map((a, i) => (
                    <li key={i} className="relative flex gap-4 pb-6 last:pb-0">
                      <span aria-hidden className="relative flex flex-col items-center">
                        <span className="z-10 grid h-7 w-7 place-items-center rounded-full border-2 text-[10.5px] font-bold"
                          style={{ borderColor: "var(--st-accent)", background: "var(--st-surface)", color: "var(--st-accent-strong)" }}>
                          {i + 1}
                        </span>
                        {i < (event.agenda?.length ?? 0) - 1 && <span className="absolute top-7 h-full w-px" style={{ background: "var(--st-border)" }} />}
                      </span>
                      <span className="min-w-0 flex-1 pb-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{a.time}</span>
                          <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{a.title}</span>
                        </span>
                        {a.note && <span className="mt-1 block text-[12.5px] leading-relaxed text-[var(--st-text-2)]">{a.note}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState icon={<ListTree size={20} aria-hidden />} title="Agenda coming soon" body="The organising committee publishes the running order one week before the event." />
              )}
            </Card>
          )}

          {tab === "attendees" && (
            <Card>
              <SectionHead title={`Attendees · ${event.attendance} registered`} hint="Degree badges show how you're connected." />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {attendees.map((m) => m && (
                  <div key={m.id} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="rounded-full" style={frameShadow(m.highlight)}>
                      <Avatar name={m.name} hue={m.hue} size={42} src={m.avatarUrl} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="block truncate text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</button>
                      <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.headline}</span>
                      {signedIn && m.id !== "m-009" && <DegreeBadge degree={myConnectionIds.includes(m.id) ? 1 : 2} />}
                    </div>
                    {signedIn && <Btn variant="secondary" size="sm" icon={<MessageSquare size={12} aria-hidden />} aria-label={`Message ${m.name}`}
                      onClick={() => openChatWith(m.id, { label: `From ${event.title.split("—")[0].trim()} event`, to: `/events/${event.id}` })} />}
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Showing connected alumni first — the full attendee list is available to organisers.</p>
            </Card>
          )}

          {tab === "fundraising" && event.fundraising && (() => {
            const fr = event.fundraising;
            const payments = eventPaymentsFor(event.id);
            const pct = Math.min(100, Math.round((fr.raised / fr.goal) * 100));
            return (
              <div className="flex flex-col gap-5">
                <Card>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Raised so far</p>
                      <p className="font-mono-technical text-[28px] font-bold leading-none" style={{ color: "var(--st-accent-strong)" }}>{money(fr.raised)}</p>
                      <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">of {money(fr.goal)} · {fr.donorCount} donors · ends {fr.ends}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">{canManageEvent && <Btn variant="secondary" onClick={() => { setTargetVal(String(fr.goal)); setTargetOpen(true); }}>Set target</Btn>}<Btn variant="primary" onClick={() => setDonateOpen(true)}>Donate to {fr.recipient}</Btn></div>
                  </div>
                  <div className="mt-4 h-3 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "linear-gradient(90deg, var(--st-accent), var(--st-accent-strong))" }} />
                  </div>
                  <p className="mt-1.5 text-[12px] text-[var(--st-text-2)]">{pct}% of the goal · every donation is logged in the association ledger and payment history. Anonymous giving is {fr.allowAnonymous ? "supported" : "not enabled for this campaign"}.</p>
                </Card>

                {fr.tiers && fr.tiers.length > 0 && (
                  <Card>
                    <SectionHead title="Giving tiers" hint="Perks and eligibility use the same conditions as tickets, plans and forms." />
                    <div className="flex flex-col gap-2.5">
                      {fr.tiers.map((tier) => {
                        const heldCount = fr.donations.filter((donation) => donation.memberId === currentMember?.id).length;
                        const result = evalConditions(tier.conditions, { ...memberCtx, heldCount });
                        return (
                          <div key={tier.label} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)", opacity: result.ok ? 1 : 0.78 }}>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{tier.label}</p>
                                <ConditionPills rules={tier.conditions} ctx={{ ...memberCtx, heldCount }} compact />
                              </div>
                              <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{tier.perks.join(" · ")}</p>
                              {!result.ok && <p className="mt-1 text-[11.5px]" style={{ color: "var(--st-warning)" }}>{conditionBlockCopy(result.failed)}</p>}
                            </div>
                            <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(tier.amount)}</span>
                            <Btn variant="secondary" size="sm" disabled={!result.ok} onClick={() => { if (!signedIn) { navigate("/login"); return; } setDonationAmount(tier.amount); setDonateOpen(true); }}>Select</Btn>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}

                <Card>
                  <SectionHead title="Donor wall" hint="Most recent first — anonymous donors show without a name." />
                  <div className="flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
                    {fr.donations.map((d) => (
                      <div key={d.id} className="flex items-center gap-3 py-2.5" style={{ borderColor: "var(--st-border)" }}>
                        {d.anonymous ? (
                          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>?</span>
                        ) : (
                          <Avatar name={d.name} hue={200} size={36} />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{d.name}</p>
                          {d.message && <p className="truncate text-[12px] italic text-[var(--st-text-2)]">“{d.message}”</p>}
                          <p className="text-[11px] text-[var(--st-muted)]">{d.date}</p>
                        </div>
                        <p className="font-mono-technical shrink-0 text-[13.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(d.amount)}</p>
                      </div>
                    ))}
                  </div>
                </Card>

                {payments.length > 0 && (
                  <Card>
                    <SectionHead title="Payments ledger" hint="Every transaction linked to this event — tickets and donations." />
                    <div className="flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
                      {payments.map((p) => (
                        <div key={p.id} className="flex items-center gap-3 py-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-white" style={{ background: p.kind === "fundraiser" ? "var(--st-accent)" : "var(--st-success)" }}>
                            <Banknote size={14} aria-hidden />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{p.purpose}</p>
                            <p className="text-[11.5px] text-[var(--st-muted)]">{p.date} · {p.method} · {p.invoice}</p>
                          </div>
                          <Pill tone={p.status === "paid" ? "success" : "muted"}>{p.status}</Pill>
                          <p className="font-mono-technical shrink-0 text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{money(p.amount)}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[11.5px] text-[var(--st-muted)]">Admins can manage these in Site admin → Payments, with refunds and exports.</p>
                  </Card>
                )}
              </div>
            );
          })()}

          {tab === "discussion" && (
            <Card>
              <SectionHead title="Discussion" hint="Pre-event questions — visible to all registered alumni." />
              {signedIn ? (
                <div className="flex gap-3">
                  <Avatar name="You" hue={52} size={36} />
                  <div className="flex-1">
                    <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ask the organisers something…" />
                    <div className="mt-2 flex justify-end">
                      <Btn variant="primary" size="sm" disabled={!comment.trim()} onClick={() => {
                        setComments((cs) => [{ author: "You", hue: 52, text: comment.trim(), when: "just now" }, ...cs]);
                        setComment("");
                        toast("success", "Question posted — organisers usually reply within a day (+2 pts)");
                      }}>Post</Btn>
                    </div>
                  </div>
                </div>
              ) : (
                <Banner tone="info" title="Sign in to join the discussion" action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}>
                  Questions and answers are visible to everyone, posting is members-only.
                </Banner>
              )}
              <div className="mt-4 flex flex-col gap-3.5">
                {comments.map((c, i) => (
                  <div key={i} className="flex gap-3">
                    <Avatar name={c.author} hue={c.hue} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{c.author} <span className="ml-1 text-[11px] font-normal text-[var(--st-muted)]">{c.when}</span></p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--st-text-2)]">{c.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* right rail */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
          {organizer && (
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Organiser</p>
              <div className="mt-2.5 flex items-center gap-3">
                <button type="button" className="rounded-full" style={frameShadow(organizer.highlight)} onClick={() => navigate(`/member/${organizer.id}`)}>
                  <Avatar name={organizer.name} hue={organizer.hue} size={46} src={organizer.avatarUrl} />
                </button>
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => navigate(`/member/${organizer.id}`)} className="block truncate text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{organizer.name}</button>
                  <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{event.organizer}</p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} className="flex-1"
                  onClick={() => openChatWith(organizer.id, { label: `About ${event.title.split("—")[0].trim()}`, to: `/events/${event.id}` })}>Message</Btn>
                {signedIn && <ConnectButton memberId={organizer.id} />}
              </div>
            </Card>
          )}
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Your status</p>
            <div className="mt-2">
              <KeyValue items={[
                { k: "RSVP", v: event.rsvp ? <Pill tone={event.rsvp === "yes" ? "success" : "warning"} dot>{event.rsvp === "yes" ? "Going" : event.rsvp}</Pill> : <Pill tone="muted">Not responded</Pill> },
                { k: "Registered", v: `${event.attendance} alumni` },
                { k: "Attending points", v: "+15 on check-in" },
              ]} />
            </div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">More events</p>
            <div className="mt-2.5 flex flex-col gap-2.5">
              {eventList.filter((e) => e.id !== event.id && e.status === "upcoming").slice(0, 2).map((e) => (
                <button key={e.id} type="button" onClick={() => navigate(`/events/${e.id}`)} className="t-anim flex items-start gap-2.5 rounded-[var(--st-radius-ctl)] p-1.5 text-left hover:bg-[var(--st-surface-2)]">
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border-strong)" }}>
                    <Calendar size={13} style={{ color: "var(--st-accent)" }} />
                  </span>
                  <span className="flex min-w-0 flex-1 items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{e.title}</span>
                    <span className="shrink-0 text-[11px] text-[var(--st-muted)]">{e.date}</span>
                  </span>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      {/* donate modal */}
      <Modal open={donateOpen} onClose={() => setDonateOpen(false)} title="Donate to the campaign" description={event.fundraising ? `${event.fundraising.recipient} · ends ${event.fundraising.ends}` : ""} size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setDonateOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={donationAmount < 100}
            onClick={() => {
              if (!event.fundraising) return;
              donateToEvent(event.id, donationAmount, donationAnon, donationMsg.trim() || undefined);
              setDonateOpen(false);
              setDonationMsg("");
            }}>Donate {money(donationAmount)}</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <div>
            <p className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Amount (BDT)</p>
            <div className="flex flex-wrap gap-1.5">
              {[1000, 2500, 5000, 10000, 25000].map((a) => (
                <button key={a} type="button" onClick={() => setDonationAmount(a)}
                  className="t-anim rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold"
                  style={{ borderColor: donationAmount === a ? "transparent" : "var(--st-border-strong)", background: donationAmount === a ? "var(--st-accent)" : "var(--st-surface)", color: donationAmount === a ? "#fff" : "var(--st-text)" }}>
                  ৳{a.toLocaleString()}
                </button>
              ))}
            </div>
            <div className="mt-2.5">
              <TextInput value={donationAmount ? donationAmount.toString() : ""} onChange={(e) => setDonationAmount(Math.max(0, Number(e.target.value.replace(/[^0-9]/g, "")) || 0))} aria-label="Custom amount" placeholder="Custom amount" />
            </div>
          </div>
          {event.fundraising?.allowAnonymous && (
            <Checkbox checked={donationAnon} onChange={(e) => setDonationAnon(e.target.checked)} label="Give anonymously — your name is hidden on the donor wall" />
          )}
          <Field label="Message (optional)" hint="Shown on the donor wall next to your name">
            <Textarea value={donationMsg} onChange={(e) => setDonationMsg(e.target.value)} rows={2} placeholder="A line about why you support the fund…" />
          </Field>
          <Banner tone="info" title="Instant confirmation">Donations are processed via bKash and logged straight into the event ledger — you'll earn +10 points and a receipt.</Banner>
        </div>
      </Modal>
      <Modal open={targetOpen && canManageEvent} onClose={() => setTargetOpen(false)} title="Set campaign target" description={event.fundraising ? event.fundraising.recipient : ""} size="sm"
        footer={<><Btn variant="quiet" onClick={() => setTargetOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { const value = Number(targetVal.replace(/[^\d]/g, "")); if (canManageEvent && event.fundraising && Number.isSafeInteger(value) && value > 0) { patchEvent(event.id, { fundraising: { ...event.fundraising, goal: value } }); toast("success", "Target set to " + money(value)); setTargetOpen(false); } else toast("info", "Enter a target amount first"); }}>Save target</Btn></>}>
        <Field label="Target amount (BDT)" hint="This target drives this campaign's progress and donor goal."><TextInput value={targetVal} onChange={(e) => setTargetVal(e.target.value)} placeholder="e.g. 1,500,000" /></Field>
      </Modal>
    </SiteShell>
  );
}

/* =================== GROUP DETAIL =================== */

export function GroupDetailScreen({ id }: { id: string }) {
  const { groupList, memberList, navigate, signedIn, toast, toggleGroupJoin, openChatWith, eventList, myConnectionIds, openGroupChat, conversationList, patchGroup, currentMember, persona, query } = useApp();
  type GroupTab = "overview" | "discussions" | "members" | "events";
  const validTabs: GroupTab[] = ["overview", "discussions", "members", "events"];
  const tab: GroupTab = validTabs.includes(query.tab as GroupTab) ? query.tab as GroupTab : "overview";
  const setTab = (next: GroupTab) => navigate(`/network/groups/${id}?tab=${next}`);
  const [likedPosts, setLikedPosts] = useState<string[]>([]);
  const group = groupList.find((g) => g.id === id);
  const organizerId = group?.organizerId ?? "";
  const organizer = memberList.find((m) => m.id === organizerId);
  /* group surfaces only upcoming gatherings (same slice the events tab shows) */
  const groupEvents = eventList.filter((e) => e.status === "upcoming").slice(0, 3);
  const notableSeed = [1, 4, 8, 10, 13, 5, 2];
  const notableMembers = notableSeed
    .map((i) => memberList[i % memberList.length])
    .filter((m) => m.id !== organizerId)
    .slice(0, 6);
  const room = conversationList.find((c) => c.groupId === id);

  if (!group) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-md py-16">
          <EmptyState icon={<FolderOpen size={22} aria-hidden />} title="Group not found" body="It may have been archived by the organisers."
            action={<Btn variant="primary" onClick={() => navigate("/network/groups")}>All groups</Btn>} />
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell wide>
      <div className="mb-3"><Crumbs items={[{ label: "Groups", to: "/network/groups" }, { label: group.name }]} /></div>

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${group.hue} 42% 44%)` }}>
            {group.photoUrl ? <img src={group.photoUrl} alt="" className="h-full w-full object-cover" /> : <FolderOpen size={24} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="muted">{group.category}</Pill>
              <Pill tone="muted">{group.privacy}</Pill>
              {group.joined && <Pill tone="success" dot>Joined</Pill>}
              {group.status === "paused" && <Pill tone="warning" dot>Paused</Pill>}
            </div>
            <h1 className="mt-2 text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{group.name}</h1>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1.5"><Users size={13} aria-hidden /> {group.members.toLocaleString()} members</span>
              <span className="flex items-center gap-1.5"><MessageSquare size={13} aria-hidden /> {group.posts} posts this month</span>
              <span className="flex items-center gap-1.5"><Heart size={13} aria-hidden /> {group.activity}</span>
            </div>
          </div>
          {/* row rule: join · chat · share · send on one wrapping row (icon-only where better) */}
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {group.joined ? (
              <Btn variant="secondary" onClick={() => { toggleGroupJoin(group.id); toast("info", `Left ${group.name}`); }}>Leave group</Btn>
            ) : group.status === "paused" ? (
              <Btn variant="secondary" disabled>Paused</Btn>
            ) : (
              <Btn variant="primary" onClick={() => { if (!signedIn) { navigate("/login"); return; } toggleGroupJoin(group.id); toast("success", `Joined ${group.name} (+5 pts)`); }}>Join group</Btn>
            )}
            <Btn variant="ghost-accent" icon={<MessageSquare size={14} aria-hidden />} onClick={() => { if (!signedIn) { navigate("/login"); return; } openGroupChat(group.id); }}>
              Group chat{room && room.unread > 0 ? ` · ${room.unread}` : ""}
            </Btn>
            <button type="button" aria-label="Copy group link" title="Copy group link"
              onClick={() => { void navigator.clipboard?.writeText(`${group.name} — RUAA groups`).catch(() => undefined); toast("success", "Group link copied"); }}
              className="t-anim grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] border text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <Share2 size={14} aria-hidden />
            </button>
            <ShareWithMemberButton kind="group" id={group.id} size="sm" variant="ghost-accent" label="Send" contextLabel={`Group share · ${group.name}`} />
            <ObjectSettingsGear kind="group" entity={group}
              canManage={!!currentMember && (organizerId === currentMember.id || (persona !== "visitor" && persona !== "member" && persona !== "hr"))}
              onPatch={(patch) => patchGroup(group.id, patch)} label={`${group.name} settings`} />
          </div>
        </div>
      </Card>

      <div className="mt-5">
        <SegTabs ariaLabel="Group sections" value={tab} onChange={setTab}
          tabs={[
            { key: "overview", label: "Overview" },
            ...(group.posts > 0 ? [{ key: "discussions" as const, label: `Discussions (${group.posts})` }] : []),
            ...(group.members > 0 ? [{ key: "members" as const, label: `Members (${group.members.toLocaleString()})` }] : []),
            ...(groupEvents.length > 0 ? [{ key: "events" as const, label: `Events (${groupEvents.length})` }] : []),
          ]} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {tab === "overview" && (
            <div className="flex flex-col gap-5">
              <Card>
                <SectionHead title="About this group" />
                <p className="text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>{group.description}</p>
              </Card>
              {group.rules && group.rules.length > 0 && (
                <Card>
                  <SectionHead title="Group rules" hint="Set by the organisers — three strikes and you're out." />
                  <ol className="flex flex-col gap-2.5">
                    {group.rules.map((r, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--st-text-2)]">
                        <span aria-hidden className="font-mono-technical mt-0.5 text-[11px] font-bold" style={{ color: "var(--st-accent)" }}>{String(i + 1).padStart(2, "0")}</span> {r}
                      </li>
                    ))}
                  </ol>
                </Card>
              )}
            </div>
          )}

          {tab === "discussions" && (
            <Card>
              <SectionHead title="Recent discussions" hint={`${group.posts} posts this month · ${group.activity.toLowerCase()}`} />
              {/* live room CTA — the group also has a chat linked end-to-end */}
              <button type="button"
                onClick={() => { if (!signedIn) { navigate("/login"); return; } openGroupChat(group.id); }}
                className="t-anim mb-4 flex w-full items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]"
                style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }}>
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-accent)", color: "#fff" }}>
                  <MessageSquare size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{group.name} · live group chat</span>
                  <span className="block truncate text-[12px] text-[var(--st-text-2)]">
                    {room ? `${(room.memberIds?.length ?? 0) + 1} in the room · messages, photos & files in real time` : "Open the room — messages, photos & files in real time"}
                  </span>
                </span>
                {room && room.unread > 0 && (
                  <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1 text-[10.5px] font-bold text-white" style={{ background: "var(--st-danger)" }}>{room.unread}</span>
                )}
                <ChevronRight size={15} aria-hidden className="shrink-0 text-[var(--st-accent-strong)]" />
              </button>
              {group.recentPosts && group.recentPosts.length > 0 ? (
                <div className="flex flex-col gap-4">
                  {group.recentPosts.map((p) => {
                    const author = memberList.find((m) => m.id === p.authorId);
                    const liked = likedPosts.includes(p.id);
                    return (
                      <div key={p.id} className="flex gap-3">
                        {author && <Avatar name={author.name} hue={author.hue} size={38} src={author.avatarUrl} />}
                        <div className="min-w-0 flex-1 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                          <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>
                            {author?.name ?? "Member"} <span className="ml-1 text-[11px] font-normal text-[var(--st-muted)]">{p.date}</span>
                          </p>
                          <p className="mt-1 text-[13px] leading-relaxed text-[var(--st-text-2)]">{p.text}</p>
                          <div className="mt-2.5 flex gap-3 text-[12px]">
                            <button type="button" onClick={() => setLikedPosts((ls) => liked ? ls.filter((x) => x !== p.id) : [...ls, p.id])}
                              className="t-anim flex items-center gap-1 font-semibold" style={{ color: liked ? "var(--st-danger)" : "var(--st-muted)" }}>
                              <Heart size={12} fill={liked ? "currentColor" : "none"} /> {p.likes + (liked ? 1 : 0)}
                            </button>
                            <span className="flex items-center gap-1 text-[var(--st-muted)]"><MessageSquare size={12} /> {p.comments} replies</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState icon={<MessageSquare size={20} aria-hidden />} title="No recent posts" body="Join the group to start the first thread." />
              )}
              {!group.joined && signedIn && (
                <Banner tone="info" title="Join to post" className="mt-4">
                  Members only see the reply box — join to take part in discussions.
                </Banner>
              )}
            </Card>
          )}

          {tab === "members" && (
            <Card>
              <SectionHead title={`Notable members · ${group.members.toLocaleString()} total`} hint="Organiser first, then recent contributors." />
              {organizer && (
                <div className="mb-3 flex items-center gap-3 rounded-[var(--st-radius-ctl)] p-3" style={{ background: "var(--st-accent-subtle)" }}>
                  <button type="button" onClick={() => navigate(`/member/${organizer.id}`)}><Avatar name={organizer.name} hue={organizer.hue} size={42} src={organizer.avatarUrl} /></button>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => navigate(`/member/${organizer.id}`)} className="block truncate text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{organizer.name}</button>
                    <p className="text-[11.5px] text-[var(--st-text-2)]">Organiser · since the group started</p>
                  </div>
                  <Btn variant="secondary" size="sm" icon={<MessageSquare size={12} aria-hidden />} aria-label="Message organiser"
                    onClick={() => openChatWith(organizer.id, { label: `About ${group.name}`, to: `/network/groups/${group.id}` })} />
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {notableMembers.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <button type="button" onClick={() => navigate(`/member/${m.id}`)}><Avatar name={m.name} hue={m.hue} size={38} src={m.avatarUrl} /></button>
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="block truncate text-[13px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</button>
                      <span className="block truncate text-[11px] text-[var(--st-text-2)]">{m.headline}</span>
                      {signedIn && <DegreeBadge degree={myConnectionIds.includes(m.id) ? 1 : 2} />}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tab === "events" && (
            <Card>
              <SectionHead title="Group events" hint="Meetups and talks run by this group." />
              <div className="flex flex-col gap-3">
                {eventList.filter((e) => e.status === "upcoming").slice(0, 3).map((e) => (
                  <button key={e.id} type="button" onClick={() => navigate(`/events/${e.id}`)}
                    className="t-anim flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border-strong)" }}>
                      <Calendar size={15} style={{ color: "var(--st-accent)" }} />
                    </span>
                    <span className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{e.title}</span>
                      <span className="shrink-0 text-[11.5px] text-[var(--st-muted)]">{e.date} · {e.location}</span>
                    </span>
                    <ChevronRight size={14} className="text-[var(--st-muted)]" />
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* right rail */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Group health</p>
            <div className="mt-3 flex flex-col gap-3">
              <div>
                <div className="mb-1 flex justify-between text-[11.5px] font-semibold"><span style={{ color: "var(--st-text-2)" }}>Monthly activity</span><span className="font-mono-technical" style={{ color: "var(--st-text)" }}>{group.posts} posts</span></div>
                <Progress value={Math.min(100, (group.posts / 350) * 100)} tone={group.activity === "Very active" ? "success" : "accent"} />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11.5px] font-semibold"><span style={{ color: "var(--st-text-2)" }}>Privacy</span><span className="font-mono-technical" style={{ color: "var(--st-text)" }}>{group.privacy === "Public" ? "Open" : "Members"}</span></div>
                <Progress value={group.privacy === "Public" ? 100 : 60} tone="accent" />
              </div>
            </div>
          </Card>
          {organizer && (
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Organiser</p>
              <div className="mt-2.5 flex items-center gap-3">
                <Avatar name={organizer.name} hue={organizer.hue} size={42} src={organizer.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{organizer.name}</p>
                  <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{organizer.headline}</p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Btn variant="secondary" size="sm" className="flex-1" icon={<MessageSquare size={13} aria-hidden />}
                  onClick={() => openChatWith(organizer.id, { label: `About ${group.name}`, to: `/network/groups/${group.id}` })}>Message</Btn>
                {signedIn && <ConnectButton memberId={organizer.id} />}
              </div>
            </Card>
          )}
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Similar groups</p>
            <div className="mt-2.5 flex flex-col gap-2">
              {groupList.filter((g) => g.id !== group.id && g.category === group.category).slice(0, 2).map((g) => (
                <button key={g.id} type="button" onClick={() => navigate(`/network/groups/${g.id}`)} className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-1.5 text-left hover:bg-[var(--st-surface-2)]">
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${g.hue} 42% 44%)` }}>
                    <FolderOpen size={13} />
                  </span>
                  <span className="flex min-w-0 flex-1 items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{g.name}</span>
                    <span className="shrink-0 text-[11px] text-[var(--st-muted)]">{g.members.toLocaleString()}</span>
                  </span>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </SiteShell>
  );
}

/* =================== COMMITTEE DETAIL =================== */

export function CommitteeDetailScreen({ id }: { id: string }) {
  const { committeeList, memberList, meetingList, navigate, signedIn, toast, setRsvp, openChatWith, currentMember, query } = useApp();
  type CommitteeTab = "onboarding" | "members" | "meetings" | "attendance" | "reports" | "finance" | "documents";
  const validTabs: CommitteeTab[] = ["onboarding", "members", "meetings", "attendance", "reports", "finance", "documents"];
  const tab: CommitteeTab = validTabs.includes(query.tab as CommitteeTab) ? query.tab as CommitteeTab : "onboarding";
  const setTab = (next: CommitteeTab) => navigate(`/governance/committee/${id}?tab=${next}`);
  const committee = committeeList.find((c) => c.id === id);

  if (!committee) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-md py-16">
          <EmptyState icon={<Landmark size={22} aria-hidden />} title="Committee not found" body="It may have been concluded — see the governance archive."
            action={<Btn variant="primary" onClick={() => navigate("/governance")}>Governance home</Btn>} />
        </div>
      </SiteShell>
    );
  }

  const meetings = meetingList.filter((mt) => mt.committeeId === committee.id);
  const members = committee.members.map((cm) => ({ cm, m: memberList.find((m) => m.id === cm.memberId) }));

  return (
    <SiteShell wide>
      <div className="mb-3"><Crumbs items={[{ label: "Governance", to: "/governance" }, { label: committee.title }]} /></div>

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, hsl(215 40% 38%), hsl(230 35% 30%))" }}>
            <Landmark size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="muted">{committee.type}</Pill>
              <Pill tone="muted">{committee.category}</Pill>
              <Pill tone={committee.status === "active" ? "success" : "muted"} dot>{committee.status}</Pill>
            </div>
            <h1 className="mt-2 text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{committee.title}</h1>
            <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-[var(--st-text-2)]">{committee.context}</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1.5"><CalendarCheck size={13} aria-hidden /> Term {committee.starting} – {committee.ending}</span>
              <span className="flex items-center gap-1.5"><Users size={13} aria-hidden /> {committee.members.length} members</span>
              <span className="flex items-center gap-1.5"><MessageSquare size={13} aria-hidden /> {meetings.length} meetings</span>
              {committee.electionId && <span className="flex items-center gap-1.5"><Landmark size={13} aria-hidden /> Elected body</span>}
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            <Btn variant="secondary" onClick={() => navigate(`/governance/election/${committee.electionId ?? ""}`)} disabled={!committee.electionId}>Election record</Btn>
            <Btn variant="quiet" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Committee charter (PDF) download started")}>Charter</Btn>
            <ShareWithMemberButton kind="committee" id={committee.id} size="sm" variant="ghost-accent" label="Send in message" contextLabel={`Committee share · ${committee.title}`} />
          </div>
        </div>
      </Card>

      <div className="mt-5">
        <SegTabs ariaLabel="Committee sections" value={tab} onChange={setTab}
          tabs={[
            { key: "onboarding", label: "Onboarding & oath" },
            { key: "members", label: `Members (${committee.members.length})` },
            { key: "meetings", label: `Meetings (${meetings.length})` },
            { key: "attendance", label: "Attendance" },
            { key: "reports", label: "Reports" },
            { key: "finance", label: "Finance" },
            { key: "documents", label: "Documents" },
          ]} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {tab === "onboarding" && (
            <div className="flex flex-col gap-4">
              <Card>
                <SectionHead title="Committee onboarding" hint="Role acceptance, oath and operating mandate for this term." />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}><p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>1. Accept the member oath</p><p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">Serve the association, disclose conflicts, protect member data and act within the published mandate.</p><Pill tone="success" dot>Required for every seat</Pill></div>
                  <div className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}><p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>2. Review the charter</p><p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">Term, quorum, reporting line and decision boundaries remain attached to this committee record.</p><Btn variant="quiet" size="sm" onClick={() => toast("success", "Committee charter download started")}>Open charter</Btn></div>
                  <div className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}><p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>3. Declare conflicts</p><p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">Members record a conflict before discussion, voting or finance approval.</p><Pill tone="muted">No open declaration</Pill></div>
                  <div className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}><p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>4. Join the working record</p><p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">Meeting packs, attendance sheets, motions, reports and finance records are linked below.</p><Btn variant="secondary" size="sm" onClick={() => setTab("meetings")}>Open meetings</Btn></div>
                </div>
              </Card>
            </div>
          )}

          {tab === "members" && (
            <Card>
              <SectionHead title="Committee members" hint="Positions per the committee structure taxonomy." />
              <div className="flex flex-col gap-2.5">
                {members.map(({ cm, m }) => (
                  <div key={cm.memberId} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    {m && <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="rounded-full" style={frameShadow(m.highlight)}>
                      <Avatar name={m.name} hue={m.hue} size={42} src={m.avatarUrl} />
                    </button>}
                    <div className="min-w-0 flex-1">
                      {m ? (
                        <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="block truncate text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</button>
                      ) : <span className="text-[13.5px] font-bold text-[var(--st-muted)]">Vacant seat</span>}
                      <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{cm.position}{cm.active ? "" : " · inactive"} · since {cm.since}</p>
                    </div>
                    {m && <Btn variant="secondary" size="sm" icon={<MessageSquare size={12} aria-hidden />} aria-label={`Message ${m.name}`}
                      onClick={() => openChatWith(m.id, { label: `${committee.title} · committee`, to: `/governance/committee/${committee.id}` })} />}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tab === "meetings" && (
            <Card>
              <SectionHead title="Meetings" hint="Agenda, RSVP and minutes for this committee." />
              <div className="flex flex-col gap-3">
                {meetings.length === 0 && <EmptyState title="No meetings yet" body="Meetings appear here once scheduled by the secretariat." />}
                {meetings.map((mt) => {
                  const meAtt = mt.attendees.find((a) => a.memberId === currentMember?.id);
                  return (
                    <div key={mt.id} className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill tone={mt.status === "upcoming" ? "success" : mt.status === "concluded" ? "muted" : "danger"} dot>{mt.status}</Pill>
                        <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{mt.title}</p>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--st-text-2)]">
                        <span className="flex items-center gap-1"><Calendar size={11} aria-hidden /> {mt.date} · {mt.time}</span>
                        <span className="flex items-center gap-1"><MapPin size={11} aria-hidden /> {mt.location}</span>
                        <span className="flex items-center gap-1"><Users size={11} aria-hidden /> quorum {mt.quorum}</span>
                      </div>
                      {mt.status === "upcoming" && signedIn && meAtt && (
                        <div className="mt-2.5 flex gap-2">
                          {(["yes", "maybe", "no"] as const).map((v) => (
                            <Btn key={v} size="sm" variant={meAtt.rsvp === v ? "primary" : "secondary"}
                              onClick={() => { setRsvp(mt.id, meAtt.memberId, v); toast("success", `RSVP ${v === "yes" ? "confirmed" : v === "maybe" ? "set to maybe" : "declined"} for ${mt.title}`); }}>
                              {v === "yes" ? "Going" : v === "maybe" ? "Maybe" : "No"}
                            </Btn>
                          ))}
                        </div>
                      )}
                      {mt.status === "concluded" && (
                        <div className="mt-2.5 flex gap-2">
                          <Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/meeting/${mt.id}`)}>Open meeting</Btn>
                          <Btn variant="quiet" size="sm" icon={<Download size={12} aria-hidden />} onClick={() => toast("success", "Minutes PDF download started")}>Minutes</Btn>
                          <span className="flex items-center text-[11.5px] text-[var(--st-muted)]">{mt.attendees.filter((a) => a.presence === "present").length} present</span>
                        </div>
                      )}
                      {mt.status !== "concluded" && <div className="mt-2.5"><Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/meeting/${mt.id}`)}>Open meeting</Btn></div>}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {tab === "attendance" && (
            <Card>
              <SectionHead title="Committee attendance" hint="Every meeting keeps its own signed attendance sheet and quorum record." />
              <div className="flex flex-col gap-3">{meetings.map((mt) => <button key={mt.id} type="button" onClick={() => navigate(`/governance/meeting/${mt.id}?tab=attendance`)} className="rounded-[var(--st-radius-ctl)] border p-3.5 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{mt.title}</span><StatusPill status={mt.status} /></div><div className="mt-2 flex flex-wrap gap-3 text-[12px] text-[var(--st-text-2)]"><span>{mt.date}</span><span>{mt.attendees.filter((a) => a.presence === "present").length} present</span><span>{mt.attendees.filter((a) => a.presence === "late").length} late</span><span>quorum {mt.quorum}</span></div></button>)}{meetings.length === 0 && <EmptyState title="No attendance sheets" body="A sheet is created when the first committee meeting is scheduled." />}</div>
            </Card>
          )}

          {tab === "reports" && (
            <Card>
              <SectionHead title="Committee reports" hint="Minutes and decisions remain linked to the sitting that produced them." />
              <div className="flex flex-col gap-3">{meetings.filter((mt) => mt.status === "concluded").map((mt) => <div key={mt.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><FileText size={15} aria-hidden style={{ color: "var(--st-accent)" }} /><span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{mt.title}</span><span className="block text-[11.5px] text-[var(--st-muted)]">Approved minutes · {mt.date}</span></span><Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/meeting/${mt.id}?tab=reports`)}>Open report</Btn></div>)}{motions.filter((m) => m.committeeId === committee.id).map((m) => <div key={m.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><Landmark size={15} aria-hidden style={{ color: "var(--st-accent)" }} /><span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.code} · {m.title}</span><span className="block text-[11.5px] text-[var(--st-muted)]">Decision record · {m.stage}</span></span><Btn variant="quiet" size="sm" onClick={() => navigate(`/governance/motion/${m.id}`)}>Open</Btn></div>)}</div>
            </Card>
          )}

          {tab === "finance" && (
            <Card>
              <SectionHead title="Finance management" hint="Approved authority and finance records linked to this committee's remit." />
              {committee.type === "Executive" ? <div className="flex flex-col gap-4"><div className="grid gap-3 sm:grid-cols-3"><div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="text-[11px] text-[var(--st-muted)]">Proposals</p><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{proposals.length}</p></div><div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="text-[11px] text-[var(--st-muted)]">Allocated</p><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{money(budgets.reduce((sum, b) => sum + b.allocated, 0))}</p></div><div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}><p className="text-[11px] text-[var(--st-muted)]">Awaiting approval</p><p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-warning)" }}>{ledger.filter((l) => l.status === "pending-approval").length}</p></div></div><Banner tone="info" title="Finance authority">Detailed proposal, budget, ledger and account controls are available to authorised network officers in the finance workspace. This member view publishes the governance trail.</Banner></div> : <EmptyState title="No direct finance authority" body="Finance records appear here only when a typed budget or approval authority is attached to this committee." />}
            </Card>
          )}

          {tab === "documents" && (
            <Card>
              <SectionHead title="Committee documents" hint="Charters, minutes and policy papers — members only." />
              <div className="flex flex-col gap-2.5">
                {[
                  { name: "Committee charter v3 (2026).pdf", size: "412 KB" },
                  { name: "Standing orders & code of conduct.pdf", size: "198 KB" },
                  ...meetings.filter((mt) => mt.status === "concluded").map((mt) => ({ name: `Minutes — ${mt.title}.pdf`, size: "86 KB" })),
                ].map((d) => (
                  <div key={d.name} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-surface-2)", color: "var(--st-accent)" }}>
                      <Download size={14} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{d.name}</span>
                    <span className="text-[11px] text-[var(--st-muted)]">{d.size}</span>
                    <Btn variant="quiet" size="sm" onClick={() => signedIn ? toast("success", "Download started") : navigate("/login")}>Get</Btn>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Transparency</p>
            <div className="mt-2">
              <KeyValue items={[
                { k: "Scope", v: committee.scope },
                { k: "Elected", v: committee.electionId ? "Yes — by membership vote" : "Appointed" },
                { k: "Term", v: `${committee.starting} – ${committee.ending}` },
                { k: "Reporting", v: "To the Executive Committee" },
              ]} />
            </div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Open a matter</p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">Members can bring motions to this committee — they appear on the next agenda if seconded.</p>
            <Btn variant="primary" size="sm" className="mt-2.5" disabled={!signedIn}
              onClick={() => toast("success", "Motion draft started — the secretariat will confirm the agenda slot")}>Propose a motion</Btn>
          </Card>
        </aside>
      </div>
    </SiteShell>
  );
}
