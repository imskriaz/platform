"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen, ChevronDown, Clock, Inbox, LifeBuoy, Lightbulb, MessageSquare, Plus, Send, Star, ThumbsUp, TrendingUp, Wrench,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, EmptyState, Field, Menu, MenuItem, Modal, PageHead, Pill, Progress, SegTabs, SectionHead,
  Select, StatusPill, TextInput, Textarea, cx, inputBase,
} from "./ui";
import { faqs as seedFaqs, memberById } from "./data";
import type { FeedbackEntry, SupportTicket, TicketStatus } from "./types";

/* =================== shared bits =================== */

const KIND_META: Record<FeedbackEntry["kind"], { label: string; icon: React.ElementType; tone: "accent" | "warning" | "success" }> = {
  idea: { label: "Idea", icon: Lightbulb, tone: "accent" },
  issue: { label: "Issue", icon: Wrench, tone: "warning" },
  praise: { label: "Praise", icon: Star, tone: "success" },
};

const STATUS_TONE: Record<FeedbackEntry["status"], "muted" | "info" | "warning" | "success" | "danger"> = {
  received: "muted",
  "in-review": "info",
  planned: "warning",
  shipped: "success",
  declined: "danger",
};

const TICKET_TONE: Record<TicketStatus, "warning" | "info" | "success" | "muted"> = {
  open: "warning",
  pending: "info",
  resolved: "success",
  closed: "muted",
};

function TicketThreadModal({ ticket, onClose, staff }: { ticket: SupportTicket; onClose: () => void; staff?: boolean }) {
  const { replyTicket } = useApp();
  const [reply, setReply] = useState("");
  const member = memberById(ticket.memberId);
  return (
    <Modal open onClose={onClose} size="lg" title={`${ticket.ref} — ${ticket.subject}`}
      description={`${ticket.category} · ${ticket.priority} priority · opened ${ticket.openedAt}`}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
          <Avatar name={member?.name ?? "?"} hue={member?.hue ?? 140} size={34} src={member?.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{member?.name}</p>
            <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{member?.headline}</p>
          </div>
          <Pill tone={TICKET_TONE[ticket.status]} dot>{ticket.status}</Pill>
        </div>

        <div className="flex max-h-[340px] flex-col gap-3 overflow-y-auto">
          {ticket.messages.map((m) => {
            const author = m.staff ? undefined : memberById(m.fromId);
            return (
              <div key={m.id} className={cx("flex gap-2.5", m.staff && "justify-end")}>
                {!m.staff && <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 140} size={30} src={author?.avatarUrl} />}
                <div className={cx("max-w-[80%] rounded-[16px] px-3.5 py-2.5", m.staff ? "text-white" : "")} style={m.staff
                  ? { background: "var(--st-accent)", borderBottomRightRadius: 5 }
                  : { background: "var(--st-surface-2)", borderBottomLeftRadius: 5 }}>
                  <p className="text-[10.5px] font-bold uppercase tracking-wide opacity-70">{m.staff ? "Support desk" : author?.name}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed" style={{ color: m.staff ? "#fff" : "var(--st-text)" }}>{m.text}</p>
                  <p className="mt-1 text-[10.5px] opacity-70">{m.at}</p>
                </div>
                {m.staff && <span aria-hidden className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-white" style={{ background: "var(--st-accent)" }}>RU</span>}
              </div>
            );
          })}
        </div>

        <div className="flex gap-2">
          <TextInput value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" aria-label="Ticket reply" />
          <Btn variant="primary" icon={<Send size={13} aria-hidden />} disabled={!reply.trim()}
            onClick={() => { replyTicket(ticket.id, reply.trim(), staff); setReply(""); }}>Reply</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* =================== /support — member surface =================== */

export function SupportScreen() {
  const { ticketList, feedbackList, createTicket, submitFeedback, voteFeedback, currentMember, navigate, signedIn, toast, query } = useApp();
  const tab = query.new === "feedback" ? "feedback" : query.tab === "tickets" ? "tickets" : query.tab === "feedback" ? "feedback" : "help";
  const setTab = (next: string) => navigate(`/support?tab=${next}`);
  const [faqQ, setFaqQ] = useState("");
  const [faqCat, setFaqCat] = useState("");
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [newTicketOpen, setNewTicketOpen] = useState(query.new === "ticket");
  const [threadTicket, setThreadTicket] = useState<SupportTicket | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(query.new === "feedback");
  const [ticketForm, setTicketForm] = useState({ subject: "", category: "Technical", priority: "normal", text: "" });
  const [fbForm, setFbForm] = useState<{ kind: FeedbackEntry["kind"]; title: string; body: string; rating: number }>({ kind: "idea", title: "", body: "", rating: 5 });

  const needle = faqQ.trim().toLowerCase();
  const filteredFaqs = seedFaqs.filter((f) => (!faqCat || f.category === faqCat) && (!needle || `${f.q} ${f.a}`.toLowerCase().includes(needle)));
  const myTickets = ticketList.filter((t) => currentMember && t.memberId === currentMember.id);
  const cats = [...new Set(seedFaqs.map((f) => f.category))];

  return (
    <SiteShell wide>
      <SegTabs ariaLabel="Support sections" value={tab} onChange={setTab} tabs={[
        { key: "help", label: "Help centre" },
        { key: "tickets", label: `My tickets (${myTickets.length})` },
        { key: "feedback", label: "Feedback board" },
      ]} />

      {/* ---------- help centre ---------- */}
      {tab === "help" && (
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <Card>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <input type="search" value={faqQ} onChange={(e) => setFaqQ(e.target.value)} placeholder="Search help articles — try “masked”, “refund”, “QR”…"
                    aria-label="Search help articles" className={cx(inputBase, "h-11 pl-9")}
                    style={{ background: "var(--st-surface-2)", color: "var(--st-text)" }} />
                  <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]">🔍</span>
                </div>
                <select aria-label="Filter by category" value={faqCat} onChange={(e) => setFaqCat(e.target.value)}
                  className="t-anim h-11 cursor-pointer rounded-[var(--st-radius-ctl)] border px-3 text-[13px] font-semibold text-[var(--st-text-2)]"
                  style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)" }}>
                  <option value="">All categories</option>
                  {cats.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>

              <div className="mt-4 flex flex-col">
                {filteredFaqs.map((f) => {
                  const open = openFaq === f.id;
                  return (
                    <div key={f.id} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                      <button type="button" aria-expanded={open} onClick={() => setOpenFaq(open ? null : f.id)}
                        className="t-anim flex w-full items-center gap-3 py-3.5 text-left">
                        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                          <BookOpen size={14} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold" style={{ color: "var(--st-text)" }}>{f.q}</span>
                          <span className="text-[11px] text-[var(--st-muted)]">{f.category}</span>
                        </span>
                        <ChevronDown size={15} aria-hidden className={cx("t-anim shrink-0 text-[var(--st-muted)]", open && "rotate-180")} />
                      </button>
                      {open && (
                        <div className="anim-pop pb-4 pl-[44px] pr-4">
                          <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{f.a}</p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-3">
                            {f.link && (
                              <Btn variant="ghost-accent" size="sm" onClick={() => navigate(f.link!.to)}>{f.link.label} →</Btn>
                            )}
                            <span className="flex items-center gap-1.5 text-[11.5px] text-[var(--st-muted)]">
                              <ThumbsUp size={11} aria-hidden /> {f.helpful} found this helpful
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {filteredFaqs.length === 0 && (
                  <div className="py-8">
                    <EmptyState title="Nothing matches" body={`No article answers “${faqQ}” — open a ticket and a human will.`}
                      action={<Btn variant="primary" size="sm" onClick={() => setTab("tickets")}>Go to tickets</Btn>} />
                  </div>
                )}
              </div>
            </Card>
          </div>

          <aside className="flex flex-col gap-4">
            <Card>
              <SectionHead title="Response times" hint="Support desk, Dhaka time" />
              <div className="mt-2.5 flex flex-col gap-2.5 text-[12.5px]">
                {[["Urgent tickets", "under 1 hour"], ["Normal tickets", "under 4 hours"], ["Feedback triage", "weekly, Fridays"]].map(([k, v]) => (
                  <p key={k} className="flex items-center justify-between">
                    <span className="text-[var(--st-text-2)]">{k}</span>
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{v}</span>
                  </p>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <div className="min-w-0 flex-1"><Progress value={96} tone="success" /></div>
                <span className="shrink-0 text-[11px] text-[var(--st-muted)]">96% in-sla</span>
              </div>
            </Card>
            <Card>
              <SectionHead title="Other ways in" hint="Prefer a human?" />
              <div className="mt-2 flex flex-col gap-2">
                <Btn variant="secondary" size="sm" block icon={<Inbox size={13} aria-hidden />} onClick={() => navigate("/webmail")}>Email the desk via webmail</Btn>
                <Btn variant="secondary" size="sm" block icon={<MessageSquare size={13} aria-hidden />} onClick={() => { toast("info", "Chatting with the support member — opening the messaging dock"); navigate("/messaging"); }}>Chat with the desk</Btn>
                <Btn variant="secondary" size="sm" block icon={<BookOpen size={13} aria-hidden />} onClick={() => navigate("/documents")}>Browse guides in documents</Btn>
              </div>
            </Card>
          </aside>
        </div>
      )}

      {/* ---------- my tickets ---------- */}
      {tab === "tickets" && (
        <Card className="mt-4">
          <SectionHead title="Your tickets" hint="Full thread history — replies land in notifications too" />
          <div className="mt-3 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
            {myTickets.map((t) => (
              <button key={t.id} type="button" onClick={() => setThreadTicket(t)}
                className="t-anim flex flex-wrap items-center gap-3 py-3 text-left hover:bg-[var(--st-surface-2)]">
                <span className="font-mono-technical w-[70px] shrink-0 text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{t.ref}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{t.subject}</span>
                  <span className="block text-[11.5px] text-[var(--st-muted)]">{t.category} · {t.messages.length} messages · updated {t.updatedAt}</span>
                </span>
                <Pill tone={TICKET_TONE[t.status]} dot>{t.status}</Pill>
                <Pill tone={t.priority === "urgent" ? "danger" : t.priority === "high" ? "warning" : "muted"}>{t.priority}</Pill>
              </button>
            ))}
            {myTickets.length === 0 && (
              <div className="py-10">
                <EmptyState icon={<LifeBuoy size={22} aria-hidden />} title="No tickets yet" body="When something breaks, open a ticket — threads, statuses and receipts all live here."
                  action={<Btn variant="primary" size="sm" onClick={() => setNewTicketOpen(true)}>Open your first ticket</Btn>} />
              </div>
            )}
          </div>
        </Card>
      )}

      {/* ---------- feedback board ---------- */}
      {tab === "feedback" && (
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card>
            <SectionHead title="Feedback board" hint="Publicly visible ideas and issues — vote to prioritise" />
            <div className="mt-3 flex flex-col gap-3">
              {feedbackList.map((f) => {
                const author = memberById(f.memberId);
                const meta = KIND_META[f.kind];
                return (
                  <div key={f.id} className="rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                    <div className="flex items-start gap-3">
                      <button type="button" aria-pressed={f.voted} aria-label={`Upvote: ${f.title}`}
                        onClick={() => { if (!signedIn) { navigate("/login"); return; } voteFeedback(f.id); }}
                        className="t-anim flex w-11 shrink-0 flex-col items-center gap-0.5 rounded-[var(--st-radius-ctl)] border py-1.5"
                        style={{ borderColor: f.voted ? "var(--st-accent)" : "var(--st-border)", background: f.voted ? "var(--st-accent-subtle)" : "var(--st-surface-2)" }}>
                        <ThumbsUp size={13} aria-hidden style={{ color: f.voted ? "var(--st-accent-strong)" : "var(--st-text-2)" }} />
                        <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: f.voted ? "var(--st-accent-strong)" : "var(--st-text)" }}>{f.votes}</span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Pill tone={meta.tone}>{meta.label}</Pill>
                          <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{f.title}</p>
                        </div>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">{f.body}</p>
                        <p className="mt-1.5 text-[11.5px] text-[var(--st-muted)]">{author?.name} · {f.date}</p>
                        {f.staffNote && (
                          <p className="mt-2 rounded-[var(--st-radius-ctl)] border-l-[3px] pl-2.5 text-[12px]" style={{ borderColor: "var(--st-accent)", color: "var(--st-text-2)", background: "var(--st-surface-2)" }}>
                            <span className="font-bold" style={{ color: "var(--st-accent-strong)" }}>Desk note:</span> {f.staffNote}
                          </p>
                        )}
                      </div>
                      <Pill tone={STATUS_TONE[f.status]}>{f.status}</Pill>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          <aside className="flex flex-col gap-4">
            <Card>
              <SectionHead title="Board pulse" hint="What the desk is shipping" />
              <div className="mt-2 flex flex-col gap-2.5">
                {(["shipped", "planned", "in-review", "received"] as const).map((st) => {
                  const count = feedbackList.filter((f) => f.status === st).length;
                  return (
                    <p key={st} className="flex items-center justify-between text-[12.5px]">
                      <Pill tone={STATUS_TONE[st]}>{st}</Pill>
                      <span className="font-mono-technical font-bold" style={{ color: "var(--st-text)" }}>{count}</span>
                    </p>
                  );
                })}
              </div>
              <div className="mt-3">
                <Progress value={Math.round((feedbackList.filter((f) => f.status === "shipped").length / Math.max(1, feedbackList.length)) * 100)} tone="success" />
                <p className="mt-1.5 text-[11px] text-[var(--st-muted)]">Shipped share of all feedback</p>
              </div>
            </Card>
            <Card>
              <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Every vote counts</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">Votes weigh Friday triage. Ideas with 20+ votes go straight to the planned column; issues jump the queue on severity.</p>
            </Card>
          </aside>
        </div>
      )}

      {/* ---------- new ticket modal ---------- */}
      <Modal open={newTicketOpen} onClose={() => setNewTicketOpen(false)} size="md" title="Open a support ticket"
        description="You get a reference number instantly — replies land in notifications and webmail.">
        <div className="flex flex-col gap-3.5">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Category" required>
              <Select value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })} aria-label="Ticket category">
                {["Account", "Payments", "Membership", "Technical", "Abuse", "Other"].map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Priority" hint="Urgent pages the on-call admin">
              <Select value={ticketForm.priority} onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })} aria-label="Ticket priority">
                {["low", "normal", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Subject" required>
            <TextInput value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} placeholder="Short summary of the problem" />
          </Field>
          <Field label="What happened?" required hint="Steps, what you expected, what you saw. Screenshots help.">
            <Textarea rows={4} value={ticketForm.text} onChange={(e) => setTicketForm({ ...ticketForm, text: e.target.value })} placeholder="Describe the issue in your own words…" />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => setNewTicketOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!ticketForm.subject.trim() || !ticketForm.text.trim()}
            onClick={() => {
              createTicket({ subject: ticketForm.subject.trim(), category: ticketForm.category as SupportTicket["category"], priority: ticketForm.priority as SupportTicket["priority"], text: ticketForm.text.trim() });
              setTicketForm({ subject: "", category: "Technical", priority: "normal", text: "" });
              setNewTicketOpen(false);
              setTab("tickets");
            }}>Submit ticket</Btn>
        </div>
      </Modal>

      {/* ---------- feedback modal ---------- */}
      <Modal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} size="md" title="Share feedback"
        description="Ideas, issues and praise all count — +5 points for every submission.">
        <div className="flex flex-col gap-3.5">
          <SegTabs ariaLabel="Feedback type" value={fbForm.kind}
            tabs={[{ key: "idea", label: "Idea" }, { key: "issue", label: "Issue" }, { key: "praise", label: "Praise" }]}
            onChange={(k) => setFbForm({ ...fbForm, kind: k as FeedbackEntry["kind"] })} />
          <Field label="Title" required>
            <TextInput value={fbForm.title} onChange={(e) => setFbForm({ ...fbForm, title: e.target.value })} placeholder="One line the desk can act on" />
          </Field>
          <Field label="Details" required>
            <Textarea rows={4} value={fbForm.body} onChange={(e) => setFbForm({ ...fbForm, body: e.target.value })} placeholder="What should change, and why it matters…" />
          </Field>
          {fbForm.kind !== "idea" && (
            <Field label={`How happy are you overall? (${fbForm.rating}/5)`}>
              <input type="range" min={1} max={5} value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: parseInt(e.target.value, 10) })}
                aria-label="Overall rating" className="w-full accent-[var(--st-accent)]" />
            </Field>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => setFeedbackOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!fbForm.title.trim() || !fbForm.body.trim()}
            onClick={() => {
              submitFeedback({ kind: fbForm.kind, title: fbForm.title.trim(), body: fbForm.body.trim(), rating: fbForm.kind === "idea" ? undefined : fbForm.rating });
              setFbForm({ kind: "idea", title: "", body: "", rating: 5 });
              setFeedbackOpen(false);
              setTab("feedback");
            }}>Submit feedback</Btn>
        </div>
      </Modal>

      {threadTicket && <TicketThreadModal ticket={threadTicket} onClose={() => setThreadTicket(null)} />}
    </SiteShell>
  );
}

/* =================== /admin/support — the desk =================== */

export function SupportAdminScreen() {
  const { ticketList, feedbackList, setTicketStatus, assignTicket, replyTicket, setFeedbackStatus, toast } = useApp();
  const [tab, setTab] = useState("queue");
  const [filter, setFilter] = useState("");
  const [threadTicket, setThreadTicket] = useState<SupportTicket | null>(null);
  const [canned, setCanned] = useState("");

  const queue = ticketList.filter((t) => !filter || t.status === filter);
  const openCount = ticketList.filter((t) => t.status === "open").length;

  const ticketCols: Column<SupportTicket>[] = [
    { key: "ref", label: "Ref", mono: true, render: (t) => <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{t.ref}</span> },
    { key: "member", label: "Member", render: (t) => {
      const m = memberById(t.memberId);
      return (
        <span className="flex items-center gap-2">
          <Avatar name={m?.name ?? "?"} hue={m?.hue ?? 140} size={26} src={m?.avatarUrl} />
          <span className="min-w-0"><span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m?.name}</span></span>
        </span>
      );
    } },
    { key: "subject", label: "Subject", render: (t) => (
      <button type="button" className="t-anim max-w-[260px] truncate text-left text-[13px] font-semibold hover:underline" style={{ color: "var(--st-st-link, var(--st-accent))" }} onClick={() => setThreadTicket(t)}>
        {t.subject}
      </button>
    ) },
    { key: "category", label: "Category", render: (t) => <Pill tone="muted">{t.category}</Pill> },
    { key: "priority", label: "Priority", render: (t) => <Pill tone={t.priority === "urgent" ? "danger" : t.priority === "high" ? "warning" : "muted"}>{t.priority}</Pill> },
    { key: "status", label: "Status", render: (t) => <Pill tone={TICKET_TONE[t.status]} dot>{t.status}</Pill> },
    { key: "assigned", label: "Assignee", render: (t) => t.assignedTo ? <span className="text-[12.5px] text-[var(--st-text-2)]">{memberById(t.assignedTo)?.name.split(" ")[0]}</span> : <span className="text-[12.5px] text-[var(--st-muted)]">—</span> },
    { key: "updated", label: "Updated", mono: true, render: (t) => <span className="text-[12px] text-[var(--st-muted)]">{t.updatedAt}</span> },
    { key: "actions", label: "", align: "right", render: (t) => (
      <Menu width={230} align="end" trigger={<Btn variant="quiet" size="sm" aria-label={`Actions for ${t.ref}`}>Actions</Btn>}>
        {(close) => (<>
          <MenuItem icon={<MessageSquare size={14} />} onClick={() => { setThreadTicket(t); close(); }}>Open thread</MenuItem>
          <MenuItem icon={<Clock size={14} />} onClick={() => { assignTicket(t.id, "m-003"); close(); }}>Assign to Lena</MenuItem>
          {t.status !== "resolved" && <MenuItem icon={<TrendingUp size={14} />} onClick={() => { setTicketStatus(t.id, "resolved"); close(); }}>Mark resolved</MenuItem>}
          {t.status !== "closed" && <MenuItem icon={<Inbox size={14} />} onClick={() => { setTicketStatus(t.id, "closed"); close(); }}>Close ticket</MenuItem>}
        </>)}
      </Menu>
    ) },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title="Support desk" description={`${openCount} open · ${ticketList.length} total this month · SLA 96% in-sla`}
        breadcrumb={[{ label: "Support", to: "/admin/support" }, { label: "Desk" }]}>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Open", value: openCount, tone: "warning" as const },
            { label: "Pending", value: ticketList.filter((t) => t.status === "pending").length, tone: "info" as const },
            { label: "Resolved", value: ticketList.filter((t) => t.status === "resolved").length, tone: "success" as const },
            { label: "Feedback votes", value: feedbackList.reduce((s, f) => s + f.votes, 0), tone: "accent" as const },
          ].map((s) => (
            <Card key={s.label} padding="0" className="!p-3.5">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{s.label}</p>
              <p className="mt-1 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{s.value}</p>
              <Pill tone={s.tone} className="mt-1">{s.label.toLowerCase()}</Pill>
            </Card>
          ))}
        </div>

        <SegTabs ariaLabel="Desk sections" value={tab} onChange={setTab} tabs={[
          { key: "queue", label: `Ticket queue (${queue.length})` },
          { key: "feedback", label: `Feedback triage (${feedbackList.length})` },
        ]} />

        {tab === "queue" && (
          <Card className="mt-4">
            <div className="flex flex-wrap items-center gap-2 pb-3">
              <div className="mr-auto flex gap-1.5">
                {["", "open", "pending", "resolved", "closed"].map((f) => (
                  <button key={f || "all"} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                    className="t-anim rounded-full border px-2.5 py-1 text-[11.5px] font-semibold"
                    style={{ borderColor: filter === f ? "var(--st-accent)" : "var(--st-border)", background: filter === f ? "var(--st-accent-subtle)" : "var(--st-surface)", color: filter === f ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
                    {f ? f : "all"}
                  </button>
                ))}
              </div>
              <Btn variant="secondary" size="sm" icon={<Send size={13} aria-hidden />} disabled={!canned}
                onClick={() => { toast("success", "Canned reply queued to every open ticket"); setCanned(""); }}>Send canned reply</Btn>
            </div>
            <div className="pb-3">
              <TextInput value={canned} onChange={(e) => setCanned(e.target.value)} placeholder="Canned reply — e.g. “Fix ships in build 1.2 tonight 22:00 DST”" aria-label="Canned reply" />
            </div>
            <DataTable columns={ticketCols} rows={queue} getRowId={(t) => t.id} ariaLabel="Support ticket queue" emptyTitle="Queue clear" emptyBody="No tickets match this filter." />
          </Card>
        )}

        {tab === "feedback" && (
          <Card className="mt-4">
            <SectionHead title="Feedback triage" hint="Set status — members see it on the board" />
            <div className="mt-3 flex flex-col gap-3">
              {feedbackList.map((f) => {
                const author = memberById(f.memberId);
                const meta = KIND_META[f.kind];
                return (
                  <div key={f.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 140} size={30} src={author?.avatarUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill tone={meta.tone}>{meta.label}</Pill>
                        <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{f.title}</p>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-[var(--st-text-2)]">{f.body}</p>
                    </div>
                    <span className="flex items-center gap-1 text-[12px] font-semibold text-[var(--st-text-2)]"><ThumbsUp size={11} aria-hidden /> {f.votes}</span>
                    <Menu width={210} align="end" trigger={<Btn variant="quiet" size="sm" aria-label="Triage actions">Triage</Btn>}>
                      {(close) => (<>
                        {(["received", "in-review", "planned", "shipped", "declined"] as const).map((st) => (
                          <MenuItem key={st} onClick={() => { setFeedbackStatus(f.id, st); close(); }}>
                            Mark {st}{f.status === st ? " ●" : ""}
                          </MenuItem>
                        ))}
                      </>)}
                    </Menu>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </AdminPage>

      {threadTicket && <TicketThreadModal ticket={threadTicket} onClose={() => setThreadTicket(null)} staff />}
    </AdminShell>
  );
}
