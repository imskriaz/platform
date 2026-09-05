"use client";

import React, { useMemo, useState } from "react";
import {
  Archive, ArrowLeft, Inbox, Paperclip, PenSquare, Reply, Search, Send, Star,
  Trash2, Mail, MailOpen,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import {
  Avatar, Banner, Btn, Card, EmptyState, Field, Modal, PageHead, Pill, SectionHead,
  SegTabs, Textarea, TextInput, cx,
} from "./ui";
import type { WebmailMessage, WebmailAddress } from "./types";

const FOLDERS = [
  { key: "inbox", label: "Inbox", icon: Inbox },
  { key: "sent", label: "Sent", icon: Send },
  { key: "archive", label: "Archive", icon: Archive },
  { key: "trash", label: "Trash", icon: Trash2 },
] as const;

export function WebmailScreen() {
  const { webmailList, sendWebmail, webmailReply, markWebmailRead, toggleWebmailStar, moveWebmail, navigate, signedIn, currentMember, memberList, toast } = useApp();
  const [folder, setFolder] = useState<"inbox" | "sent" | "archive" | "trash">("inbox");
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [compose, setCompose] = useState({ to: "", subject: "", body: "", toName: "" });

  const folderList = useMemo(() => webmailList
    .filter((m) => m.folder === folder)
    .filter((m) => !q.trim() || `${m.subject} ${m.from.name} ${m.body}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.date < b.date ? 1 : -1)), [webmailList, folder, q]);

  const open = openId ? webmailList.find((m) => m.id === openId) ?? null : null;
  const unread = webmailList.filter((m) => m.folder === "inbox" && !m.read).length;

  if (!signedIn) {
    return (
      <SiteShell wide>
        <Banner tone="info" title="Members only" action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}>
          The webmail inbox carries official notices, invoices and committee correspondence.
        </Banner>
      </SiteShell>
    );
  }

  const openMessage = (m: WebmailMessage) => {
    setOpenId(m.id);
    if (!m.read) markWebmailRead(m.id);
    setReplyText("");
  };

  return (
    <SiteShell wide>
      <PageHead
        title="Webmail"
        description="sofia@ruaa.example — official association mail in a real inbox."
        action={<Btn variant="primary" icon={<PenSquare size={14} aria-hidden />} onClick={() => setComposeOpen(true)}>Compose</Btn>} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[190px_minmax(0,340px)_minmax(0,1fr)]">
        {/* folders */}
        <aside>
          <Card className="!p-1.5" padding="0">
            <nav aria-label="Mail folders" className="flex flex-col">
              {FOLDERS.map((f) => (
                <button key={f.key} type="button" onClick={() => { setFolder(f.key); setOpenId(null); }} aria-current={folder === f.key ? "true" : undefined}
                  className={cx("t-anim flex min-h-10 items-center gap-2.5 rounded-[var(--st-radius-ctl)] px-2.5 text-[13px] font-semibold")}
                  style={folder === f.key ? { background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { color: "var(--st-text-2)" }}>
                  <f.icon size={14} aria-hidden />
                  {f.label}
                  {f.key === "inbox" && unread > 0 && <span className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10.5px] font-bold text-white" style={{ background: "var(--st-danger)" }}>{unread}</span>}
                </button>
              ))}
            </nav>
          </Card>
          <Card className="mt-4">
            <SectionHead title="Storage" />
            <p className="text-[12px] text-[var(--st-text-2)]">1.2 GB of 15 GB used</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
              <div className="h-full rounded-full" style={{ width: "8%", background: "var(--st-accent)" }} />
            </div>
          </Card>
        </aside>

        {/* list */}
        <Card className="flex max-h-[70dvh] min-h-[420px] flex-col overflow-hidden !p-0" padding="0">
          <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: "var(--st-border)" }}>
            <Search size={13} aria-hidden className="pointer-events-none text-[var(--st-muted)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search mail…" aria-label="Search mail"
              className="h-8 min-w-0 flex-1 bg-transparent text-[12.5px] text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:outline-none" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {folderList.map((m) => {
              const selected = openId === m.id;
              return (
                <button key={m.id} type="button" onClick={() => openMessage(m)} aria-current={selected ? "true" : undefined}
                  className={cx("t-anim flex w-full flex-col gap-1 border-b px-3.5 py-3 text-left", !m.read && "font-semibold")}
                  style={{ borderColor: "var(--st-border)", background: selected ? "var(--st-accent-subtle)" : undefined }}>
                  <span className="flex items-center gap-2">
                    {m.starred && <Star size={12} fill="currentColor" aria-hidden className="shrink-0" style={{ color: "var(--st-warning)" }} />}
                    <span className="min-w-0 flex-1 truncate text-[12.5px]" style={{ color: "var(--st-text)" }}>
                      {folder === "sent" ? `To ${m.to.map((t) => t.name).join(", ")}` : m.from.name}
                    </span>
                    <span className="shrink-0 text-[10.5px] font-normal text-[var(--st-muted)]">{m.date.split(",")[0]}</span>
                  </span>
                  <span className="truncate text-[13px]" style={{ color: "var(--st-text)" }}>{m.subject}</span>
                  <span className="line-clamp-1 text-[11.5px] font-normal text-[var(--st-text-2)]">{m.body.replace(/\n/g, " ")}</span>
                  {m.attachments && m.attachments.length > 0 && (
                    <span className="flex items-center gap-1 text-[10.5px] text-[var(--st-muted)]"><Paperclip size={10} aria-hidden /> {m.attachments.length} attachment{m.attachments.length > 1 ? "s" : ""}</span>
                  )}
                </button>
              );
            })}
            {folderList.length === 0 && (
              <div className="p-6">
                <EmptyState icon={<Mail size={20} aria-hidden />} title={`No mail in ${folder}`} body="Try another folder or clear the search." />
              </div>
            )}
          </div>
        </Card>

        {/* reading pane */}
        <div className="min-w-0">
          {!open ? (
            <Card className="grid min-h-[420px] place-items-center">
              <div className="text-center">
                <span aria-hidden className="mx-auto grid h-12 w-12 place-items-center rounded-full" style={{ background: "var(--st-surface-2)", color: "var(--st-accent)" }}>
                  <MailOpen size={20} />
                </span>
                <p className="mt-3 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Select a message</p>
                <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">Official notices, invoices and committee mail live here.</p>
              </div>
            </Card>
          ) : (
            <Card className="!p-0" padding="0">
              <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <button type="button" aria-label="Back to list" onClick={() => setOpenId(null)} className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] lg:hidden">
                  <ArrowLeft size={15} />
                </button>
                <p className="min-w-0 flex-1 truncate text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{open.subject}</p>
                <button type="button" aria-label={open.starred ? "Unstar" : "Star"} onClick={() => toggleWebmailStar(open.id)}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--st-surface-2)]"
                  style={{ color: open.starred ? "var(--st-warning)" : "var(--st-muted)" }}>
                  <Star size={14} fill={open.starred ? "currentColor" : "none"} aria-hidden />
                </button>
                <button type="button" aria-label="Archive" onClick={() => { moveWebmail(open.id, "archive"); setOpenId(null); }}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-muted)] hover:bg-[var(--st-surface-2)]"><Archive size={14} aria-hidden /></button>
                <button type="button" aria-label="Delete" onClick={() => { moveWebmail(open.id, "trash"); setOpenId(null); }}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-muted)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-danger)]"><Trash2 size={14} aria-hidden /></button>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <Avatar name={open.from.name} hue={210} size={38} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{open.from.name}</p>
                  <p className="truncate text-[11.5px] text-[var(--st-muted)]">{open.from.email} → {open.to.map((t) => t.email).join(", ")}</p>
                </div>
                <span className="text-[11px] text-[var(--st-muted)]">{open.date}</span>
              </div>
              <div className="px-4 py-4">
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{open.body}</p>
                {open.attachments && open.attachments.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {open.attachments.map((a) => (
                      <button key={a.name} type="button" onClick={() => toast("success", `${a.name} download started`)}
                        className="t-anim flex items-center gap-2 rounded-[var(--st-radius-ctl)] border px-3 py-2 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                        <Paperclip size={13} aria-hidden style={{ color: "var(--st-accent)" }} />
                        <span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{a.name}</span>
                        <span className="text-[10.5px] text-[var(--st-muted)]">{a.size}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {open.folder !== "trash" && open.folder !== "sent" && (
                <div className="border-t px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
                  <div className="flex gap-3">
                    <Avatar name={currentMember?.name ?? "Me"} hue={currentMember?.hue ?? 52} size={34} />
                    <div className="flex-1">
                      <Textarea rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder={`Reply to ${open.from.name.split(" ")[0]}…`} />
                      <div className="mt-2 flex justify-end">
                        <Btn variant="primary" size="sm" icon={<Reply size={13} aria-hidden />} disabled={!replyText.trim()}
                          onClick={() => { webmailReply(open.threadId, replyText.trim()); setReplyText(""); }}>Send reply</Btn>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      {/* compose modal */}
      <Modal open={composeOpen} onClose={() => setComposeOpen(false)} title="Compose" description="Official association mail — recipients are members or committees.">
        <div className="flex flex-col gap-3.5">
          <Field label="To" required>
            <div className="relative">
              <input value={compose.to} onChange={(e) => setCompose({ ...compose, to: e.target.value })} placeholder="Search members or type an address…"
                className="t-anim h-10 w-full rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] px-3 text-[13px] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
              {compose.to.length > 1 && (
                <div className="anim-pop absolute z-10 mt-1 max-h-44 w-full overflow-y-auto rounded-[var(--st-radius-ctl)] border shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
                  {memberList.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(compose.to.toLowerCase())).slice(0, 5).map((m) => (
                    <button key={m.id} type="button" onClick={() => setCompose({ ...compose, to: m.email, toName: m.name })}
                      className="t-anim flex w-full items-center gap-2 p-2 text-left hover:bg-[var(--st-surface-2)]">
                      <Avatar name={m.name} hue={m.hue} size={26} />
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                        <span className="block truncate text-[11px] text-[var(--st-muted)]">{m.email}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Field>
          <Field label="Subject" required><TextInput value={compose.subject} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} /></Field>
          <Field label="Message"><Textarea rows={5} value={compose.body} onChange={(e) => setCompose({ ...compose, body: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex items-center justify-between">
          <Btn variant="quiet" size="sm" icon={<Paperclip size={13} aria-hidden />} onClick={() => toast("info", "Attachment picker opens")}>Attach</Btn>
          <div className="flex gap-2">
            <Btn variant="quiet" onClick={() => setComposeOpen(false)}>Discard</Btn>
            <Btn variant="primary" icon={<Send size={13} aria-hidden />} disabled={!compose.to.trim() || !compose.subject.trim()}
              onClick={() => {
                const to: WebmailAddress[] = compose.toName
                  ? [{ name: compose.toName, email: compose.to }]
                  : [{ name: compose.to.split("@")[0], email: compose.to }];
                sendWebmail({ to, subject: compose.subject, body: compose.body });
                setCompose({ to: "", subject: "", body: "", toName: "" });
                setComposeOpen(false);
                setFolder("sent");
              }}>Send</Btn>
          </div>
        </div>
      </Modal>
    </SiteShell>
  );
}
