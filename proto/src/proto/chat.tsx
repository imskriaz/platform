"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, BadgeCheck, Bell, BellOff, Briefcase, Building2, Calendar, Check, CheckCheck, ChevronDown, Clock, Copy, CornerUpLeft,
  Droplet, FileText, Forward, Gift, Handshake, Hash, Headphones, Landmark, Lock, LogOut, Megaphone, Mic, MicOff, Minimize2,
  MoreVertical, Newspaper, Paperclip, Pencil, Pause, Phone, PhoneIncoming, PhoneOff, Pin, Play, Search, Send, Share2,
  Smile, Star, Trash2, Users, Video, VideoOff, Volume2, X, Maximize2, PenSquare, Image as ImageIcon, Download, XCircle,
} from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, Field, Menu, MenuItem, Modal, Pill, SegTabs, TextInput, Textarea, cx, money, readImageFile, useClickAway } from "./ui";
import { causes, committees, companies, companyById, documents, events, jobById, jobs, memberById, members, products } from "./data";
import { frameShadow } from "./site-shell";
import { PhotoLightbox } from "./media";
import type { ChatMessage, ChatOffer, Conversation, Member, SharedKind, SharedRef } from "./types";

/* ================= share ANY object into chat ================= */

export const SHARED_KIND_META: Record<SharedKind, { label: string; icon: React.ElementType; to: (id: string) => string }> = {
  member: { label: "Profile", icon: Users, to: (id) => `/member/${id}` },
  job: { label: "Job", icon: Briefcase, to: (id) => `/jobs/${id}` },
  event: { label: "Event", icon: Calendar, to: (id) => `/events/${id}` },
  group: { label: "Group", icon: Users, to: (id) => `/network/groups/${id}` },
  company: { label: "Company", icon: Building2, to: (id) => `/companies/${id}` },
  article: { label: "Article", icon: Newspaper, to: (id) => `/articles/${id}` },
  committee: { label: "Committee", icon: Landmark, to: (id) => `/governance/committee/${id}` },
  document: { label: "Document", icon: FileText, to: () => `/documents` },
  form: { label: "Form", icon: FileText, to: (id) => `/form/${id}` },
  product: { label: "Shop item", icon: Gift, to: () => `/shop` },
  cause: { label: "Cause", icon: Droplet, to: () => `/www#causes` },
  channel: { label: "Channel", icon: Hash, to: (id) => `/messaging?c=${id}` },
};

/** resolve a SharedRef into display data — uses live store lists where they exist */
export function useSharedDisplay(shared: SharedRef): { title: string; meta: string; hue?: number; name?: string; note?: string } {
  const { memberList, articleList, groupList, eventList, formList, conversationList } = useApp();
  const k = shared.kind;
  const id = shared.id;
  if (k === "member") {
    const m = memberList.find((x) => x.id === id) ?? memberById(id);
    return { title: m?.name ?? "Member", meta: m?.headline ?? "", hue: m?.hue, name: m?.name };
  }
  if (k === "job") {
    const j = jobById(id);
    return { title: j?.subject ?? "Job", meta: j ? `${j.designation} · ${j.location}` : "" };
  }
  if (k === "event") {
    const e = eventList.find((x) => x.id === id);
    return { title: e?.title ?? "Event", meta: e ? `${e.date} · ${e.location}` : "", hue: 25 };
  }
  if (k === "group") {
    const g = groupList.find((x) => x.id === id);
    return { title: g?.name ?? "Group", meta: g ? `${g.category} · ${g.members} members` : "", hue: g?.hue };
  }
  if (k === "company") {
    const c = companyById(id);
    return { title: c?.name ?? "Company", meta: c ? `${c.categories[0] ?? c.kind} · ${c.city}` : "", hue: c?.hue };
  }
  if (k === "article") {
    const a = articleList.find((x) => x.id === id);
    const author = a ? memberById(a.authorId) : undefined;
    return { title: a?.title ?? "Article", meta: a ? `${author?.name ?? ""} · ${a.readMinutes} min read` : "", hue: 42 };
  }
  if (k === "committee") {
    const c = committees.find((x) => x.id === id);
    return { title: c?.title ?? "Committee", meta: c ? `${c.type} · ${c.status}` : "", hue: 12 };
  }
  if (k === "document") {
    const d = documents.find((x) => x.id === id) ?? documents[0];
    return { title: d?.name ?? "Document", meta: d ? `${d.kind} · ${d.size} · ${d.access}` : "", hue: d?.hue };
  }
  if (k === "form") {
    const f = formList.find((x) => x.id === id);
    return { title: f?.title ?? "Form", meta: f ? `${f.responses} responses · ${f.status}` : "", hue: 285 };
  }
  if (k === "product") {
    const p = products.find((x) => x.id === id);
    return { title: p?.name ?? "Shop item", meta: p ? money(p.price) : "", hue: p?.hue };
  }
  if (k === "channel") {
    const ch = conversationList.find((c) => c.id === id);
    return { title: ch?.title ? `#${ch.title}` : "Channel", meta: ch ? `${ch.category} · ${(ch.memberIds ?? []).length + (ch.joined ? 1 : 0)} members` : "", hue: ch?.hue };
  }
  const ca = causes.find((x) => x.id === id);
  return { title: ca?.title ?? "Cause", meta: ca ? `${ca.raised.toLocaleString()} of ${ca.goal.toLocaleString()} BDT raised` : "", hue: ca?.hue };
}

/** the card rendered inside a chat message (and reusable anywhere) */
export function SharedCard({ shared, compact }: { shared: SharedRef; compact?: boolean }) {
  const { navigate } = useApp();
  const meta = useSharedDisplay(shared);
  const kindMeta = SHARED_KIND_META[shared.kind];
  return (
    <button type="button" onClick={() => navigate(kindMeta.to(shared.id))}
      className={cx("t-anim w-full overflow-hidden rounded-[16px] border text-left shadow-[var(--st-shadow)] transition-colors hover:bg-[var(--st-surface-2)]", compact ? "max-w-[240px]" : "max-w-[280px]")}
      style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <div className="flex items-center gap-2 border-b px-3 py-1.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
        <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
          <kindMeta.icon size={12} />
        </span>
        <span className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{kindMeta.label}</span>
        <Share2 size={11} aria-hidden className="ml-auto text-[var(--st-muted)]" />
      </div>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        {shared.kind === "member" && meta.name
          ? <Avatar name={meta.name} hue={meta.hue ?? 140} size={34} />
          : (
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
              <kindMeta.icon size={15} />
            </span>
          )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{meta.title}</span>
          {meta.meta && <span className="mt-0.5 block truncate text-[11.5px] text-[var(--st-text-2)]">{meta.meta}</span>}
        </span>
      </div>
      {shared.note && <p className="border-t px-3 py-2 text-[12px] leading-snug" style={{ borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>{shared.note}</p>}
    </button>
  );
}

/** universal "share an object" picker — lists every object type on the platform */
export function ShareObjectModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (shared: SharedRef) => void }) {
  const { memberList, articleList, groupList, eventList, formList, conversationList } = useApp();
  const [kind, setKind] = useState<SharedKind>("member");
  const [q, setQ] = useState("");

  type Row = { id: string; title: string; meta: string; icon: React.ElementType; hue?: number; shared: SharedRef };

  /* row builders per kind — every object on the platform is shareable */
  const buildRows = (): Row[] => {
    const needle = q.trim().toLowerCase();
    const match = (s: string) => !needle || s.toLowerCase().includes(needle);
    const list: Row[] = [];
    const push = (id: string, title: string, meta: string, icon: React.ElementType, hue?: number) =>
      list.push({ id, title, meta, icon, hue, shared: { kind, id } });
    if (kind === "member") memberList.filter((m) => match(`${m.name} ${m.headline}`)).forEach((m) => push(m.id, m.name, m.headline, Users, m.hue));
    if (kind === "job") jobs.filter((j) => match(`${j.subject} ${companyById(j.companyId)?.name ?? ""}`)).forEach((j) => push(j.id, j.subject, `${j.designation} · ${companyById(j.companyId)?.name ?? ""}`, Briefcase));
    if (kind === "event") eventList.filter((e) => match(`${e.title} ${e.location}`)).forEach((e) => push(e.id, e.title, `${e.date} · ${e.location}`, Calendar));
    if (kind === "group") groupList.filter((g) => match(g.name)).forEach((g) => push(g.id, g.name, `${g.category} · ${g.members} members`, Users, g.hue));
    if (kind === "company") companies.filter((c) => match(`${c.name} ${c.categories.join(" ")}`)).forEach((c) => push(c.id, c.name, `${c.categories[0] ?? c.kind} · ${c.city}`, Building2, c.hue));
    if (kind === "article") articleList.filter((a) => match(a.title)).forEach((a) => push(a.id, a.title, `${memberById(a.authorId)?.name ?? ""} · ${a.readMinutes} min read`, Newspaper));
    if (kind === "committee") committees.filter((c) => match(c.title)).forEach((c) => push(c.id, c.title, `${c.type} · ${c.status}`, Landmark));
    if (kind === "document") documents.filter((d) => match(d.name)).forEach((d) => push(d.id, d.name, `${d.kind} · ${d.size}`, FileText, d.hue));
    if (kind === "form") formList.filter((f) => match(f.title)).forEach((f) => push(f.id, f.title, `${f.responses} responses · ${f.status}`, FileText));
    if (kind === "product") products.filter((p) => match(p.name)).forEach((p) => push(p.id, p.name, money(p.price), Gift, p.hue));
    if (kind === "cause") causes.filter((c) => match(c.title)).forEach((c) => push(c.id, c.title, `${c.raised.toLocaleString()} raised · ${c.category}`, Droplet, c.hue));
    if (kind === "channel") conversationList.filter((c) => c.type === "channel").filter((c) => match(c.title ?? "")).forEach((c) => push(c.id, `#${c.title}`, `${c.category} · ${(c.memberIds ?? []).length + (c.joined ? 1 : 0)} members`, Hash, c.hue));
    return list.slice(0, 14);
  };

  const finalRows = buildRows();

  return (
    <Modal open={open} onClose={onClose} size="sm" title="Share an object"
      description="Attach any platform object to this conversation — the recipient can open it in place.">
      <div className="flex flex-col gap-3">
        <div>
          <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search objects…" aria-label="Search objects to share" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(SHARED_KIND_META) as SharedKind[]).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
              className={cx("t-anim flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold")}
              style={{
                borderColor: kind === k ? "var(--st-accent)" : "var(--st-border)",
                background: kind === k ? "var(--st-accent-subtle)" : "var(--st-surface)",
                color: kind === k ? "var(--st-accent-strong)" : "var(--st-text-2)",
              }}>
              {(() => { const I = SHARED_KIND_META[k].icon; return <I size={11} aria-hidden />; })()}
              {SHARED_KIND_META[k].label}
            </button>
          ))}
        </div>
        <div className="max-h-[300px] overflow-y-auto rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
          {finalRows.length === 0 && (
            <p className="px-3 py-6 text-center text-[12.5px] text-[var(--st-muted)]">Nothing matches “{q}”.</p>
          )}
          {finalRows.map((r) => (
            <button key={r.id} type="button" onClick={() => { onPick(r.shared); setQ(""); onClose(); }}
              className="t-anim flex w-full items-center gap-2.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                <r.icon size={14} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span>
                <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{r.meta}</span>
              </span>
              <Share2 size={13} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ================= conversation helpers (dm · group · channel) ================= */

export function isDmConvo(c: Conversation): boolean {
  return (c.type ?? "dm") === "dm";
}

export function convoMemberOf(c: Conversation): Member | undefined {
  return c.memberId ? memberById(c.memberId) : undefined;
}

/** display title for any conversation kind */
export function convoTitle(c: Conversation): string {
  if (c.type === "channel") return `#${c.title}`;
  if (c.type === "group") return c.title ?? "Group chat";
  return convoMemberOf(c)?.name ?? "Direct message";
}

/** the avatar for any conversation kind — member photo, group glyph or # glyph */
export function ConvoAvatar({ convo, size = 44, className }: { convo: Conversation; size?: number; className?: string }) {
  const member = convoMemberOf(convo);
  if (isDmConvo(convo)) {
    return <Avatar name={member?.name ?? "?"} hue={member?.hue ?? 210} size={size} className={className} src={member?.avatarUrl} />;
  }
  const hue = convo.hue ?? 200;
  const Icon = convo.type === "channel" ? Hash : Users;
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center rounded-full", className)}
      style={{
        width: size, height: size,
        background: `color-mix(in srgb, hsl(${hue} 80% 50%) 16%, var(--st-surface))`,
        color: `color-mix(in srgb, hsl(${hue} 80% 38%) 78%, var(--st-text))`,
      }}>
      <Icon size={Math.round(size * 0.46)} />
    </span>
  );
}

/** resolve the member record for a message sender ("me" resolves to the persona) */
export function senderMemberOf(fromId: string): Member | undefined {
  return fromId === "me" ? undefined : memberById(fromId);
}

/** true when the message @-mentions the signed-in persona */
export function mentionsMe(msg: ChatMessage, myId?: string): boolean {
  return !!myId && !!msg.mentions?.includes(myId);
}

/* ================= lightweight message formatting =================
   WhatsApp / Slack style inline markup:
   *bold*  _italic_  ~strike~  `code`  @Name (mention chip) */

const EMOJI_ONLY_RE = /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\s){1,8}$/u;
const isEmojiOnly = (t: string) => t.length <= 8 && EMOJI_ONLY_RE.test(t.trim());

function Highlighted({ text, term }: { text: string; term?: string }) {
  if (!term || term.length < 2) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-[3px] bg-[var(--st-warning-subtle, #ffe58f)] px-0.5 text-[var(--st-text)]">{text.slice(idx, idx + term.length)}</mark>
      {text.slice(idx + term.length)}
    </>
  );
}

export function RichText({ text, highlight, mentionOf }: { text: string; highlight?: string; mentionOf?: Member | null }) {
  const big = isEmojiOnly(text);
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`|@[A-Za-z\u00C0-\u024F][\w'’.-]*(?:\s[A-Za-z\u00C0-\u024F][\w'’.-]*)?)/g);
  return (
    <span className={cx("leading-relaxed", big && "text-[28px] leading-[1.2]")}>
      {parts.map((p, i) => {
        if (!p) return null;
        if (p.length > 2 && p.startsWith("*") && p.endsWith("*")) return <b key={i}>{<Highlighted text={p.slice(1, -1)} term={highlight} />}</b>;
        if (p.length > 2 && p.startsWith("_") && p.endsWith("_")) return <i key={i}>{<Highlighted text={p.slice(1, -1)} term={highlight} />}</i>;
        if (p.length > 2 && p.startsWith("~") && p.endsWith("~")) return <s key={i} className="opacity-70">{p.slice(1, -1)}</s>;
        if (p.length > 2 && p.startsWith("`") && p.endsWith("`")) return (
          <code key={i} className="rounded-[4px] bg-black/10 px-1 py-[1px] font-mono-technical text-[12.5px] dark:bg-white/15">{p.slice(1, -1)}</code>
        );
        if (p.startsWith("@") && p.length > 2) {
          const name = p.slice(1).toLowerCase();
          const target = mentionOf && mentionOf.name.toLowerCase().startsWith(name.split(" ")[0])
            ? mentionOf
            : members.find((m) => m.name.toLowerCase().startsWith(name.split(" ")[0]));
          const isMe = target && mentionOf && target.id === mentionOf.id;
          if (target) {
            return (
              <span key={i} className="rounded-[4px] px-[3px] py-[1px] font-semibold"
                style={isMe
                  ? { background: "var(--st-accent)", color: "#fff" }
                  : { background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                {p}
              </span>
            );
          }
        }
        return <Highlighted key={i} text={p} term={highlight} />;
      })}
    </span>
  );
}

/* ================= shared bits ================= */

export function lastMessagePreview(c: Conversation): string {
  const m = c.messages[c.messages.length - 1];
  if (!m) return "No messages yet";
  const senderPrefix = !isDmConvo(c) && !m.system && m.fromId !== "me"
    ? `${memberById(m.fromId)?.name.split(" ")[0] ?? "Member"}: `
    : "";
  if (m.deleted) return `${senderPrefix}Message deleted`;
  if (m.system) return m.text;
  if (m.kind === "voice") return `${senderPrefix}🎤 Voice message`;
  if (m.kind === "file") return `${senderPrefix}📎 ${m.file?.name ?? "Attachment"}`;
  if (m.kind === "image") return `${senderPrefix}📷 Photo`;
  if (m.kind === "job-card") return `${senderPrefix}💼 Shared a job`;
  if (m.kind === "shared") return `${senderPrefix}↗ Shared ${m.shared ? SHARED_KIND_META[m.shared.kind].label.toLowerCase() : "an item"}`;
  if (m.kind === "offer") return `${senderPrefix}🤝 Offer · ${m.offer?.status === "accepted" ? "accepted" : m.offer?.status === "declined" ? "declined" : money(m.offer?.amount ?? 0)}`;
  if (m.kind === "call-note") return m.call?.missed ? "📞 Missed call" : m.text.startsWith("Huddle") ? `🎧 ${m.text}` : `📞 ${m.call?.kind === "video" ? "Video" : "Voice"} call · ${m.call?.duration}`;
  return `${senderPrefix}${(m.threadReplies?.length ?? 0) > 0 ? `🧵 ${m.text}` : m.text}`;
}

function Ticks({ read }: { read?: boolean }) {
  return read
    ? <CheckCheck size={13} aria-hidden className="shrink-0" />
    : <Check size={13} aria-hidden className="shrink-0" />;
}

function Waveform({ playing, bars = 18, hue }: { playing?: boolean; bars?: number; hue?: number }) {
  return (
    <span aria-hidden className="flex h-5 items-center gap-[2.5px]">
      {Array.from({ length: bars }).map((_, i) => (
        <span key={i}
          className={cx("w-[2.5px] rounded-full", playing && "anim-wave")}
          style={{
            height: `${[6, 10, 14, 9, 16, 11, 7, 13, 17, 8, 12, 15, 9, 6, 11, 14, 8, 10][i % 18]}px`,
            background: hue ? `hsl(${hue} 45% 55%)` : "currentColor",
            animationDelay: playing ? `${(i % 6) * 0.12}s` : undefined,
          }} />
      ))}
    </span>
  );
}

/* ================= reactions (Slack / WhatsApp) ================= */

const QUICK_REACTIONS = ["👍", "❤️", "😂", "🙏"];

function reactionTooltip(reaction: { emoji: string; memberIds: string[] }): string {
  const names = reaction.memberIds.map((id) => (id === "me" ? "You" : memberById(id)?.name.split(" ")[0] ?? "Member"));
  return `${reaction.emoji} ${names.slice(0, 6).join(", ")}${names.length > 6 ? ` +${names.length - 6}` : ""}`;
}

function ReactionRow({ msg, convoId }: { msg: ChatMessage; convoId: string }) {
  const { toggleReaction } = useApp();
  const [pickerOpen, setPickerOpen] = useState(false);
  if (!msg.reactions?.length && !pickerOpen) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {msg.reactions?.map((r) => {
        const mine = r.memberIds.includes("me");
        return (
          <button key={r.emoji} type="button" title={reactionTooltip(r)}
            aria-label={`${r.emoji} ${r.memberIds.length} — ${mine ? "remove your reaction" : "react too"}`}
            onClick={() => toggleReaction(convoId, msg.id, r.emoji)}
            className={cx("t-anim flex items-center gap-1 rounded-full border px-1.5 py-[3px] text-[12px] font-semibold")}
            style={{
              borderColor: mine ? "var(--st-accent)" : "var(--st-border)",
              background: mine ? "var(--st-accent-subtle)" : "var(--st-surface)",
              color: mine ? "var(--st-accent-strong)" : "var(--st-text-2)",
            }}>
            <span aria-hidden>{r.emoji}</span>
            <span className="font-mono-technical text-[10.5px]">{r.memberIds.length}</span>
          </button>
        );
      })}
      {pickerOpen && EMOJIS.map((e) => (
        <button key={e} type="button" className="t-anim grid h-7 w-7 place-items-center rounded-full text-[15px] hover:bg-[var(--st-surface-2)]"
          aria-label={`React ${e}`}
          onClick={() => { toggleReaction(convoId, msg.id, e); setPickerOpen(false); }}>
          {e}
        </button>
      ))}
      <button type="button" onClick={() => setPickerOpen((o) => !o)} aria-expanded={pickerOpen}
        aria-label="Add reaction" title="Add reaction"
        className="t-anim grid h-6 w-6 place-items-center rounded-full border text-[12px] font-bold text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]"
        style={{ borderColor: "var(--st-border)" }}>
        <Smile size={12} aria-hidden />
      </button>
    </div>
  );
}

/* ================= message hover actions ================= */

function MessageActions({ msg, convo, onOpenThread, onForward, onEdit, mine, canModerate }: {
  msg: ChatMessage; convo: Conversation; onOpenThread?: () => void; onForward?: () => void; onEdit?: () => void;
  mine: boolean; canModerate: boolean;
}) {
  const { toggleReaction, togglePinMessage, toggleStarMessage, deleteMessage, toast } = useApp();
  const [quickOpen, setQuickOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyText = () => {
    try { void navigator.clipboard?.writeText(msg.text); } catch { /* prototype */ }
    setCopied(true);
    toast("success", "Message copied to clipboard");
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
      {QUICK_REACTIONS.slice(0, quickOpen ? 4 : 2).map((e) => (
        <button key={e} type="button" aria-label={`React ${e}`} title={`React ${e}`}
          onClick={() => toggleReaction(convo.id, msg.id, e)}
          className="t-anim grid h-6 w-6 place-items-center rounded-full text-[13px] hover:bg-[var(--st-surface-2)]">
          {e}
        </button>
      ))}
      <button type="button" aria-label="More reactions" title="More reactions"
        onClick={() => setQuickOpen((o) => !o)}
        className="t-anim grid h-6 w-6 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
        <Smile size={12} aria-hidden />
      </button>
      {onOpenThread && (
        <button type="button" aria-label="Reply in thread" title="Reply in thread"
          onClick={onOpenThread}
          className="t-anim grid h-6 w-6 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
          <CornerUpLeft size={12} aria-hidden />
        </button>
      )}
      <Menu width={216} trigger={
        <button type="button" aria-label="Message options" title="More actions"
          className="t-anim grid h-6 w-6 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
          <MoreVertical size={12} aria-hidden />
        </button>
      }>
        {(close) => (<>
          <MenuItem icon={<Pin size={14} />} onClick={() => { togglePinMessage(convo.id, msg.id); close(); }}>
            {msg.pinned ? "Unpin message" : "Pin to conversation"}
          </MenuItem>
          <MenuItem icon={<Star size={14} />} onClick={() => { toggleStarMessage(convo.id, msg.id); close(); }}>
            {msg.starred ? "Remove from saved" : "Save for later"}
          </MenuItem>
          {onForward && <MenuItem icon={<Forward size={14} />} onClick={() => { onForward(); close(); }}>Forward</MenuItem>}
          <MenuItem icon={copied ? <Check size={14} /> : <Copy size={14} />} onClick={() => { copyText(); close(); }}>Copy text</MenuItem>
          {mine && (msg.kind === "text" || !msg.kind) && onEdit && <MenuItem icon={<Pencil size={14} />} onClick={() => { onEdit(); close(); }}>Edit message</MenuItem>}
          {(mine || canModerate) && (
            <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { deleteMessage(convo.id, msg.id); close(); }}>Delete message</MenuItem>
          )}
        </>)}
      </Menu>
    </div>
  );
}

/* ================= thread indicator on parent messages ================= */

function ThreadBadge({ msg, onOpen, convo }: { msg: ChatMessage; onOpen: () => void; convo: Conversation }) {
  const count = msg.threadReplies?.length ?? 0;
  const participants = msg.threadParticipants ?? [];
  const last = msg.threadReplies?.[count - 1];
  if (count === 0) return null;
  return (
    <button type="button" onClick={onOpen}
      className="t-anim mt-1 flex max-w-full items-center gap-2 rounded-[12px] border px-2.5 py-1.5 text-left hover:bg-[var(--st-surface-2)]"
      style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <span className="flex -space-x-1.5">
        {participants.slice(0, 3).map((id) => {
          const m = id === "me" ? undefined : memberById(id);
          return <Avatar key={id} name={m?.name ?? "You"} hue={m?.hue ?? 52} size={18} src={m?.avatarUrl} />;
        })}
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>
          {count} repl{count === 1 ? "y" : "ies"}
          {last ? <span className="font-normal text-[var(--st-text-2)]"> · last {last.day === "Today" ? last.at : last.day.toLowerCase()}</span> : null}
        </span>
        <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">
          {isDmConvo(convo) ? "" : `${memberById(last?.fromId ?? "")?.name.split(" ")[0] ?? (last?.fromId === "me" ? "You" : "")}: `}
          {last?.text}
        </span>
      </span>
      <CornerUpLeft size={12} aria-hidden className="ml-auto shrink-0 text-[var(--st-muted)]" />
    </button>
  );
}

/* ================= single message row ================= */

export function MessageRow({ msg, convo, showDay, showSender, onOpenThread, onForward, highlight }: {
  msg: ChatMessage;
  convo: Conversation;
  showDay?: string | null;
  showSender?: boolean;
  onOpenThread?: (msgId: string) => void;
  onForward?: (msgId: string) => void;
  highlight?: string;
}) {
  const { navigate, respondOffer, currentMember, toggleStarMessage, editMessage: doEditMessage } = useApp();
  const mine = msg.fromId === "me";
  const dayLabel = showDay;
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(msg.text);
  const [photoOpen, setPhotoOpen] = useState(false);

  const member = convoMemberOf(convo);
  const sender = senderMemberOf(msg.fromId);
  const dm = isDmConvo(convo);
  const amAdmin = !!convo.adminIds?.includes("me");
  const mentionedMe = mentionsMe(msg, currentMember?.id);
  const forwardedFrom = msg.forwardedFrom;

  /* system / event line — centered pill */
  if (msg.system) {
    return (
      <>
        {dayLabel && <DayLabel label={dayLabel} />}
        <div className="my-1 flex justify-center">
          <span className="flex max-w-[86%] items-center gap-1.5 rounded-full border px-3 py-1 text-center text-[11.5px] font-medium"
            style={{ borderColor: "var(--st-border)", color: "var(--st-text-2)", background: "var(--st-surface-2)" }}>
            <Megaphone size={11} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
            <span className="truncate">{msg.text}</span>
          </span>
        </div>
      </>
    );
  }

  /* deleted tombstone — WhatsApp style */
  if (msg.deleted) {
    return (
      <>
        {dayLabel && <DayLabel label={dayLabel} />}
        <div className={cx("flex w-full gap-2", mine ? "justify-end" : "justify-start")}>
          <div className={cx("flex max-w-[70%] flex-col", mine ? "items-end" : "items-start")}>
            <div className="rounded-[16px] border border-dashed px-3.5 py-2 text-[13px] italic"
              style={{ borderColor: "var(--st-border)", color: "var(--st-muted)", background: "var(--st-surface)" }}>
              <Trash2 size={11} aria-hidden className="mr-1 inline -mt-0.5" />
              This message was deleted
            </div>
            {msg.starred && <button type="button" aria-label="Saved message" onClick={() => toggleStarMessage(convo.id, msg.id)} className="mt-0.5 px-1 text-[10.5px] text-[var(--st-muted)]">saved</button>}
          </div>
        </div>
      </>
    );
  }

  /* call summary — centered chip (voice / video / group huddle) */
  if (msg.kind === "call-note") {
    const isHuddle = msg.text.startsWith("Huddle");
    return (
      <>
        {dayLabel && <DayLabel label={dayLabel} />}
        <div className="my-1 flex justify-center">
          <span className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold"
            style={{
              borderColor: msg.call?.missed ? "var(--st-danger)" : "var(--st-border)",
              color: msg.call?.missed ? "var(--st-danger)" : "var(--st-text-2)",
              background: "var(--st-surface)",
            }}>
            {isHuddle
              ? <Headphones size={12} aria-hidden />
              : msg.call?.kind === "video" ? <Video size={12} aria-hidden /> : <Phone size={12} aria-hidden />}
            {isHuddle
              ? `${msg.text} · ${msg.at}`
              : msg.call?.missed ? `Missed ${msg.call.kind} call · ${msg.at}` : `${msg.call?.kind === "video" ? "Video" : "Voice"} call · ${msg.call?.duration} · ${msg.at}`}
          </span>
        </div>
      </>
    );
  }

  const senderName = sender?.name.split(" ")[0] ?? "";

  const bubbleStyle = (opts?: { accentBar?: boolean }) => ({
    background: mine ? "var(--st-accent)" : "var(--st-surface-2)",
    color: mine ? "var(--st-accent-contrast, #fff)" : "var(--st-text)",
    ...(opts?.accentBar && !mine ? { boxShadow: "inset 3px 0 0 var(--st-accent)" } : {}),
    ...(mentionedMe && !mine ? { borderColor: "var(--st-accent)", borderLeftWidth: 3 } : {}),
  });

  const headerRow = !mine && (showSender ?? true) && !dm && (
    <span className="mb-0.5 flex items-baseline gap-2">
      <button type="button" onClick={() => sender && navigate(`/member/${sender.id}`)}
        className="t-anim text-[12.5px] font-bold hover:underline" style={{ color: `hsl(${sender?.hue ?? 210} 55% 42%)` }}>
        {sender?.name ?? "Member"}
      </button>
      {convo.adminIds?.includes(msg.fromId) && (
        <span className="rounded-full px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wide"
          style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>admin</span>
      )}
      <span className="font-mono-technical text-[10.5px] text-[var(--st-muted)]">{msg.at}</span>
    </span>
  );

  const actionRow = (extra?: { onEdit?: () => void }) => !editing && (
    <MessageActions msg={msg} convo={convo} mine={mine} canModerate={amAdmin}
      onOpenThread={onOpenThread ? () => onOpenThread(msg.id) : undefined}
      onForward={onForward ? () => onForward(msg.id) : undefined}
      onEdit={extra?.onEdit} />
  );

  /* ---- service offer ---- */
  if (msg.kind === "offer" && msg.offer) {
    const offer = msg.offer;
    const pending = offer.status === "pending";
    return (
      <>
        {dayLabel && <DayLabel label={dayLabel} />}
        <div className={cx("group flex w-full gap-2", mine ? "justify-end" : "justify-start")}>
          {!mine && <Avatar name={sender?.name ?? member?.name ?? "?"} hue={sender?.hue ?? member?.hue ?? 210} size={26} className="mt-auto hidden sm:mb-1 sm:block" />}
          <div className={cx("flex max-w-[86%] flex-col", mine ? "items-end" : "items-start")}>
            {headerRow}
            <div className="t-anim w-[264px] overflow-hidden rounded-[16px] border shadow-[var(--st-shadow)]"
              style={{ borderColor: offer.status === "accepted" ? "var(--st-success)" : offer.status === "declined" ? "var(--st-danger)" : "var(--st-border)", background: "var(--st-surface)" }}>
              <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Handshake size={13} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Service offer</span>
                <span className="ml-auto">
                  <Pill tone={offer.status === "accepted" ? "success" : offer.status === "declined" ? "danger" : "warning"} dot>{offer.status}</Pill>
                </span>
              </div>
              <div className="px-3 py-2.5">
                <p className="text-[13.5px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{offer.title}</p>
                {offer.description && <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-[var(--st-text-2)]">{offer.description}</p>}
                <div className="mt-2.5 flex items-center gap-3">
                  <span className="font-mono-technical text-[15px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(offer.amount, offer.currency)}</span>
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-[var(--st-muted)]"><Clock size={11} aria-hidden /> {offer.days} day{offer.days > 1 ? "s" : ""} delivery</span>
                </div>
                {pending && !mine && (
                  <div className="mt-3 flex gap-2">
                    <Btn variant="primary" size="sm" className="flex-1" onClick={() => respondOffer(convo.id, msg.id, "accepted")}>Accept offer</Btn>
                    <Btn variant="secondary" size="sm" icon={<XCircle size={13} aria-hidden />} onClick={() => respondOffer(convo.id, msg.id, "declined")}>Decline</Btn>
                  </div>
                )}
                {pending && mine && (
                  <p className="mt-2.5 text-[11px] text-[var(--st-muted)]">Awaiting their response — you'll be notified when they accept.</p>
                )}
                {offer.status === "accepted" && (
                  <p className="mt-2.5 flex items-center gap-1 text-[11.5px] font-semibold" style={{ color: "var(--st-success)" }}>
                    <BadgeCheck size={12} aria-hidden /> Offer accepted — payment & delivery tracked in this thread
                  </p>
                )}
              </div>
            </div>
            {forwardedFrom && <p className="mt-0.5 px-1 text-[10.5px] text-[var(--st-muted)]">↪ forwarded from {forwardedFrom}</p>}
            <div className="mt-0.5 flex items-center gap-1">
              <ReactionRow msg={msg} convoId={convo.id} />
              {actionRow()}
            </div>
            <ThreadBadge msg={msg} convo={convo} onOpen={() => onOpenThread?.(msg.id)} />
          </div>
        </div>
      </>
    );
  }

  /* ---- shared job card ---- */
  if (msg.kind === "job-card" && msg.jobId) {
    const job = jobById(msg.jobId);
    return (
      <>
        {dayLabel && <DayLabel label={dayLabel} />}
        <div className={cx("group flex w-full gap-2", mine ? "justify-end" : "justify-start")}>
          {!mine && <Avatar name={sender?.name ?? member?.name ?? "?"} hue={sender?.hue ?? member?.hue ?? 210} size={26} className="mt-auto hidden sm:mb-1 sm:block" />}
          <div className={cx("flex max-w-[86%] flex-col", mine ? "items-end" : "items-start")}>
            {headerRow}
            <button type="button" onClick={() => navigate(`/jobs/${msg.jobId}`)}
              className="t-anim w-[264px] overflow-hidden rounded-[16px] border text-left shadow-[var(--st-shadow)] hover:bg-[var(--st-surface-2)]"
              style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
              <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <Briefcase size={13} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Job share</span>
              </div>
              <div className="px-3 py-2.5">
                <p className="line-clamp-2 text-[13.5px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{job?.subject ?? "Shared job"}</p>
                <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{job ? `${job.designation} · ${job.location}` : ""}</p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>
                    {job ? `${money(job.salaryMin)} – ${money(job.salaryMax)}` : ""}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--st-muted)]">{job?.deadline}</span>
                </div>
              </div>
            </button>
            {forwardedFrom && <p className="mt-0.5 px-1 text-[10.5px] text-[var(--st-muted)]">↪ forwarded from {forwardedFrom}</p>}
            <div className="mt-0.5 flex items-center gap-1">
              <ReactionRow msg={msg} convoId={convo.id} />
              {actionRow()}
            </div>
            <ThreadBadge msg={msg} convo={convo} onOpen={() => onOpenThread?.(msg.id)} />
          </div>
        </div>
      </>
    );
  }

  /* ---- any shared platform object ---- */
  if (msg.kind === "shared" && msg.shared) {
    return (
      <>
        {dayLabel && <DayLabel label={dayLabel} />}
        <div className={cx("group flex w-full gap-2", mine ? "justify-end" : "justify-start")}>
          {!mine && <Avatar name={sender?.name ?? member?.name ?? "?"} hue={sender?.hue ?? member?.hue ?? 210} size={26} className="mt-auto hidden sm:mb-1 sm:block" />}
          <div className={cx("flex max-w-[86%] flex-col", mine ? "items-end" : "items-start")}>
            {headerRow}
            {msg.text && !["Shared an item"].includes(msg.text) && (
              <p className="mb-1 max-w-[280px] text-[13px] leading-snug" style={{ color: "var(--st-text)" }}>
                <RichText text={msg.text} mentionOf={currentMember} highlight={highlight} />
              </p>
            )}
            <SharedCard shared={msg.shared} />
            {forwardedFrom && <p className="mt-0.5 px-1 text-[10.5px] text-[var(--st-muted)]">↪ forwarded from {forwardedFrom}</p>}
            <div className="mt-0.5 flex items-center gap-1">
              <ReactionRow msg={msg} convoId={convo.id} />
              {actionRow()}
            </div>
            <ThreadBadge msg={msg} convo={convo} onOpen={() => onOpenThread?.(msg.id)} />
          </div>
        </div>
      </>
    );
  }

  /* ---- text · voice · file · image (bubbles) ---- */
  return (
    <>
      {dayLabel && <DayLabel label={dayLabel} />}
      <div className={cx("group flex w-full gap-2", mine ? "justify-end" : "justify-start")}>
        {!mine && dm && <Avatar name={sender?.name ?? member?.name ?? "?"} hue={sender?.hue ?? member?.hue ?? 210} size={26} className="mt-auto hidden sm:mb-1 sm:block" />}
        {!mine && !dm && (
          showSender
            ? <Avatar name={sender?.name ?? "?"} hue={sender?.hue ?? 210} size={26} className="mt-0.5 shrink-0" src={sender?.avatarUrl} />
            : <span className="hidden w-[26px] shrink-0 sm:block" />
        )}
        <div className={cx("flex max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
          {headerRow}
          {editing ? (
            <div className="w-[min(420px,100%)] rounded-[16px] border p-2" style={{ borderColor: "var(--st-accent)", background: "var(--st-surface)" }}>
              <Textarea autoFocus rows={2} value={editDraft} onChange={(e) => setEditDraft(e.target.value)} aria-label="Edit message" />
              <div className="mt-1.5 flex justify-end gap-2">
                <Btn variant="quiet" size="sm" onClick={() => { setEditing(false); setEditDraft(msg.text); }}>Cancel</Btn>
                <Btn variant="primary" size="sm" disabled={!editDraft.trim()}
                  onClick={() => { doEditMessage(convo.id, msg.id, editDraft.trim()); setEditing(false); }}>Save</Btn>
              </div>
            </div>
          ) : msg.kind === "image" && msg.image ? (
            <>
              <button type="button" aria-label={`Open photo: ${msg.image.caption ?? "shared photo"}`} className="t-anim overflow-hidden rounded-[16px] border" style={{ borderColor: "var(--st-border)" }}
                onClick={() => setPhotoOpen(true)}>
                <img src={msg.image.url} alt={msg.image.caption ?? "Shared photo"} className="max-h-[220px] w-[240px] object-cover" />
                {msg.image.caption && <span className="block bg-[var(--st-surface-2)] px-2.5 py-1.5 text-[12px]" style={{ color: "var(--st-text)" }}>{msg.image.caption}</span>}
              </button>
              <PhotoLightbox open={photoOpen} onClose={() => setPhotoOpen(false)} url={msg.image.url}
                caption={msg.image.caption} meta={`Shared by ${mine ? "you" : sender?.name ?? "member"} · ${msg.day} · ${msg.at}`} />
            </>
          ) : (
            <div
              className={cx("t-anim relative rounded-[16px] px-3.5 py-2 text-[13.5px]", msg.kind === "voice" ? "flex items-center gap-2.5" : "")}
              style={{ ...bubbleStyle({ accentBar: true }), borderBottomRightRadius: mine ? 5 : undefined, borderBottomLeftRadius: mine ? undefined : 5, border: mentionedMe && !mine ? "1px solid var(--st-accent)" : undefined }}>
              {msg.kind === "voice" ? (
                <>
                  <button type="button" aria-label={playing ? "Pause voice message" : "Play voice message"} aria-pressed={playing}
                    onClick={() => { setPlaying((p) => !p); if (!playing) setTimeout(() => setPlaying(false), Math.min((msg.seconds ?? 5) * 1000, 8000)); }}
                    className="t-anim grid h-8 w-8 shrink-0 place-items-center rounded-full"
                    style={{ background: mine ? "rgba(255,255,255,0.22)" : "var(--st-accent)", color: mine ? "#fff" : "#fff" }}>
                    {playing ? <Pause size={12} aria-hidden /> : <Play size={13} aria-hidden className="ml-0.5" />}
                  </button>
                  <Waveform playing={playing} hue={mine ? undefined : sender?.hue ?? member?.hue} />
                  <span className="font-mono-technical shrink-0 text-[11px] font-bold opacity-90">0:{String(msg.seconds ?? 0).padStart(2, "0")}</span>
                </>
              ) : msg.kind === "file" ? (
                <span className="flex items-center gap-2.5">
                  <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]"
                    style={{ background: mine ? "rgba(255,255,255,0.22)" : "var(--st-accent-subtle)", color: mine ? "#fff" : "var(--st-accent-strong)" }}>
                    <FileText size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block max-w-[180px] truncate text-[13px] font-semibold">{msg.file?.name}</span>
                    <span className="block text-[11px] opacity-80">{msg.file?.size} · PDF</span>
                  </span>
                  <Download size={14} aria-hidden className="shrink-0 opacity-70" />
                </span>
              ) : (
                <>
                  <RichText text={msg.text} mentionOf={currentMember} highlight={highlight} />
                  {msg.edited && <span className="ml-1.5 align-baseline text-[10.5px] opacity-70">(edited)</span>}
                </>
              )}
              {msg.pinned && <Pin size={11} aria-hidden className={cx("absolute opacity-60", mine ? "left-[-16px] top-1.5" : "right-[-16px] top-1.5")} />}
              {msg.starred && <Star size={11} aria-hidden className={cx("absolute fill-current opacity-60", mine ? "left-[-16px] top-6" : "right-[-16px] top-6")} />}
            </div>
          )}
          {forwardedFrom && <p className="mt-0.5 px-1 text-[10.5px] text-[var(--st-muted)]">↪ forwarded from {forwardedFrom}</p>}
          {!editing && (
            <div className="flex items-center gap-1">
              <span className="flex items-center gap-1 px-1 text-[10.5px] text-[var(--st-muted)]">
                {msg.at}
                {mine && <span style={{ color: msg.read ? "var(--st-accent)" : "var(--st-muted)" }}><Ticks read={msg.read} /></span>}
              </span>
              <ReactionRow msg={msg} convoId={convo.id} />
              {actionRow({ onEdit: () => setEditing(true) })}
            </div>
          )}
          <ThreadBadge msg={msg} convo={convo} onOpen={() => onOpenThread?.(msg.id)} />
        </div>
      </div>
    </>
  );
}

/* ================= emoji palette (reactions + composer) ================= */

const EMOJIS = ["👍", "🙏", "🎉", "😀", "😂", "❤️", "🔥", "👏", "🤝", "✨", "😢", "🤔", "☕", "🎓", "💼", "🩸"];

function DayLabel({ label }: { label: string }) {
  return (
    <div className="my-2.5 flex items-center justify-center">
      <span className="rounded-full bg-[var(--st-surface-2)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{label}</span>
    </div>
  );
}

export function TypingDots() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1.5 rounded-[16px] rounded-bl-[5px] bg-[var(--st-surface-2)] px-3.5 py-3">
        <span className="anim-dot h-1.5 w-1.5 rounded-full" style={{ background: "var(--st-text-2)" }} />
        <span className="anim-dot h-1.5 w-1.5 rounded-full" style={{ background: "var(--st-text-2)" }} />
        <span className="anim-dot h-1.5 w-1.5 rounded-full" style={{ background: "var(--st-text-2)" }} />
      </span>
    </div>
  );
}

/** WhatsApp-style encryption note at the top of every thread */
function EncryptionNote({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-2">
      <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-medium text-[var(--st-muted)]" style={{ background: "var(--st-surface-2)" }}>
        <Lock size={10} aria-hidden />
        {label}
      </span>
    </div>
  );
}

/** Slack-style unread divider */
function UnreadDivider({ count }: { count: number }) {
  return (
    <div className="relative my-3 flex items-center" role="separator" aria-label={`${count} new messages`}>
      <span className="h-px flex-1" style={{ background: "var(--st-danger)" }} />
      <span className="rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide" style={{ background: "var(--st-danger)", color: "#fff" }}>
        New · {count}
      </span>
      <span className="h-px flex-1" style={{ background: "var(--st-danger)" }} />
    </div>
  );
}

/* ================= message list ================= */

type ScrollRow = { day: string | null; msg: ChatMessage; showSender: boolean; unreadStart: boolean };

/** precompute day separators + sender grouping + unread marker outside render */
function buildRows(convo: Conversation, filter?: string): ScrollRow[] {
  const out: ScrollRow[] = [];
  let lastDay: string | null = null;
  let lastFrom: string | null = null;
  const needle = filter?.trim().toLowerCase();
  const messages = needle
    ? convo.messages.filter((m) => m.text.toLowerCase().includes(needle))
    : convo.messages;
  const firstUnreadIdx = !needle && convo.unread > 0
    ? Math.max(0, convo.messages.length - convo.unread)
    : -1;
  let idx = 0;
  for (const m of messages) {
    const realIdx = needle ? convo.messages.indexOf(m) : idx;
    out.push({
      day: m.day !== lastDay ? m.day : null,
      msg: m,
      showSender: m.fromId !== lastFrom || m.day !== lastDay,
      unreadStart: !needle && realIdx === firstUnreadIdx,
    });
    lastDay = m.day;
    lastFrom = m.fromId;
    idx += 1;
  }
  return out;
}

export function MessageScroll({ convo, className, onOpenThread, onForward, filter, clearFilter }: {
  convo: Conversation;
  className?: string;
  onOpenThread?: (msgId: string) => void;
  onForward?: (msgId: string) => void;
  /** in-thread search — when set only matches render, highlighted */
  filter?: string;
  clearFilter?: () => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const member = convoMemberOf(convo);
  const dm = isDmConvo(convo);
  const rows = useMemo(() => buildRows(convo, filter), [convo, filter]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [convo.messages.length, convo.typing, rows.length]);

  const typingWho = convo.typingWho ? memberById(convo.typingWho) : undefined;

  return (
    <div className={cx("flex flex-col gap-1.5 overflow-y-auto px-3.5 py-3", className)} role="log" aria-label="Conversation messages">
      {convo.messages.length === 0 && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
          <ConvoAvatar convo={convo} size={64} />
          <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>
            {dm ? "This is the beginning of your conversation"
              : convo.type === "channel" ? `This is the very beginning of #${convo.title}`
                : `Welcome to “${convo.title}”`}
          </p>
          <p className="max-w-[280px] text-[12.5px] text-[var(--st-text-2)]">
            {dm
              ? `Say hello to ${member?.name.split(" ")[0] ?? "them"} — messages stay inside the alumni community.`
              : convo.type === "channel"
                ? "Channels are the alumni commons — join the conversation by posting below."
                : "Group chats keep crews coordinated — everyone here gets your messages."}
          </p>
          {dm && member?.locale === "bn" && <span className="text-[13px] text-[var(--st-text-2)]">নমস্কার! কেমন আছেন?</span>}
        </div>
      )}

      {filter !== undefined && (
        <div className="sticky top-0 z-10 mb-1 flex items-center justify-between gap-2 rounded-full border px-3 py-1.5 backdrop-blur"
          style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 88%, transparent)" }}>
          <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--st-text-2)]">
            <Search size={11} aria-hidden />
            {rows.length} of {convo.messages.length} messages match “{filter}”
          </span>
          <button type="button" onClick={clearFilter} aria-label="Clear search"
            className="t-anim grid h-6 w-6 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <X size={12} aria-hidden />
          </button>
        </div>
      )}

      {!filter && <EncryptionNote label={dm ? "Messages are end-to-end encrypted" : "This conversation is end-to-end encrypted"} />}

      {rows.map(({ day, msg, showSender, unreadStart }) => (
        <React.Fragment key={msg.id}>
          {unreadStart && <UnreadDivider count={convo.unread} />}
          <MessageRow msg={msg} convo={convo} showDay={day} showSender={showSender}
            onOpenThread={onOpenThread} onForward={onForward} highlight={filter} />
        </React.Fragment>
      ))}

      {rows.length === 0 && filter !== undefined && filter.trim() && (
        <p className="px-4 py-10 text-center text-[13px] text-[var(--st-text-2)]">No messages match “{filter}”.</p>
      )}

      {convo.typing && (
        <div className="flex items-center gap-2 pl-0 sm:pl-8">
          {typingWho && (
            <span className="text-[11.5px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>
              {typingWho.name.split(" ")[0]} is typing…
            </span>
          )}
          <TypingDots />
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

/* ================= composer ================= */

/** Slack-lite slash commands */
const SLASH_COMMANDS: { cmd: string; args: string; hint: string }[] = [
  { cmd: "/topic", args: "text", hint: "Set the conversation topic line" },
  { cmd: "/me", args: "action", hint: "Send an italic action message" },
  { cmd: "/shrug", args: "", hint: "Appends ¯\\_(ツ)_/¯ to your message" },
  { cmd: "/mute", args: "", hint: "Mute / unmute this conversation" },
];

export function Composer({ convo, onSend, onVoice, onOffer, onImage, onShare, placeholder = "Write a message…", autoFocus, locked }: {
  /** when provided the composer gains @mention autocomplete + slash commands */
  convo?: Conversation;
  onSend: (text: string) => void;
  onVoice?: (seconds: number) => void;
  onOffer?: (offer: Omit<ChatOffer, "status">) => void;
  onImage?: (url: string) => void;
  onShare?: (shared: SharedRef) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** locked state — announcement groups (non-admins) & unjoined channels */
  locked?: { note: string; icon?: React.ReactNode };
}) {
  const { setChannelTopic, setConvoMuted, toast } = useApp();
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [offerOpen, setOfferOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [offerForm, setOfferForm] = useState({ title: "", description: "", amount: "", days: "3" });
  const [mentionPick, setMentionPick] = useState(0);
  const emojiRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (emojiRef.current && !emojiRef.current.contains(e.target as Node)) setEmojiOpen(false);
      if (popRef.current && !popRef.current.contains(e.target as Node)) setMentionPick((n) => (n === -1 ? n : -1));
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  /* mention autocomplete — @word at the caret */
  const mentionQuery = (() => {
    if (!convo) return null;
    const m = /(^|\s)@([A-Za-z]*)$/.exec(text);
    return m ? m[2].toLowerCase() : null;
  })();
  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null || !convo) return [];
    const ids = (convo.memberIds ?? []).concat(convo.memberId ? [convo.memberId] : []);
    return ids
      .map((id) => memberById(id))
      .filter((m): m is Member => !!m && m.name.toLowerCase().includes(mentionQuery))
      .slice(0, 6);
  }, [mentionQuery, convo]);
  /* reset the highlighted suggestion whenever the @query changes (render-time adjust) */
  const [lastMentionQuery, setLastMentionQuery] = useState<string | null>(null);
  if (lastMentionQuery !== mentionQuery) {
    setLastMentionQuery(mentionQuery);
    setMentionPick(0);
  }

  /* slash command hint — "/" as the first token */
  const slashHint = convo && text.startsWith("/") && !text.includes(" ")
    ? SLASH_COMMANDS.filter((c) => c.cmd.startsWith(text.toLowerCase()))
    : [];
  const showSlash = slashHint.length > 0 && mentionQuery === null;

  const pickMention = (name: string) => {
    setText((t) => t.replace(/@([A-Za-z]*)$/, `@${name} `));
    inputRef.current?.focus();
    setMentionPick(0);
  };

  const applyMention = () => {
    const pick = mentionCandidates[mentionPick] ?? mentionCandidates[0];
    if (pick) pickMention(pick.name);
  };

  const runSlash = (cmd: string) => {
    if (!convo) return;
    if (cmd === "/mute") {
      setConvoMuted(convo.id, !convo.muted);
      setText("");
      return;
    }
    setText(`${cmd} `);
    inputRef.current?.focus();
  };

  const send = () => {
    const t = text.trim();
    if (!t) return;
    /* slash command execution */
    if (convo && t.startsWith("/")) {
      const space = t.indexOf(" ");
      const cmd = space === -1 ? t.toLowerCase() : t.slice(0, space).toLowerCase();
      const arg = space === -1 ? "" : t.slice(space + 1).trim();
      if (cmd === "/shrug" || (cmd === "/me" && arg)) {
        const body = cmd === "/shrug" ? `${arg} ¯\\_(ツ)_/¯`.trim() : `_${arg}_`;
        onSend(body);
        setText("");
        setEmojiOpen(false);
        return;
      }
      if (cmd === "/topic" && arg) {
        setChannelTopic(convo.id, arg);
        setText("");
        return;
      }
      if (cmd === "/mute") {
        setConvoMuted(convo.id, !convo.muted);
        setText("");
        return;
      }
    }
    onSend(t);
    setText("");
    setEmojiOpen(false);
  };

  if (locked) {
    return (
      <div className="flex items-center justify-center gap-2 border-t px-4 py-4" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <span className="grid h-8 w-8 place-items-center rounded-full" style={{ background: "var(--st-surface-2)", color: "var(--st-muted)" }}>
          {locked.icon ?? <Megaphone size={14} aria-hidden />}
        </span>
        <p className="text-[12.5px] font-semibold text-[var(--st-text-2)]">{locked.note}</p>
      </div>
    );
  }

  if (recording) {
    return (
      <div className="flex items-center gap-3 border-t px-3.5 py-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <button type="button" aria-label="Cancel recording" onClick={() => setRecording(false)}
          className="t-anim grid h-10 w-10 place-items-center rounded-full text-[var(--st-danger)] hover:bg-[var(--st-surface-2)]">
          <Trash2 size={17} aria-hidden />
        </button>
        <span className="flex items-center gap-2.5">
          <span className="h-3 w-3 shrink-0 animate-pulse rounded-full" style={{ background: "var(--st-danger)" }} />
          <span className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-text)" }}>
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
          <Waveform playing />
        </span>
        <span className="ml-1 text-[11.5px] text-[var(--st-muted)]">Recording voice note</span>
        <button type="button" aria-label="Send voice note"
          onClick={() => { setRecording(false); onVoice?.(Math.max(1, seconds)); }}
          className="t-anim ml-auto grid h-10 w-10 place-items-center rounded-full text-white"
          style={{ background: "var(--st-accent)" }}>
          <Send size={16} aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div className="border-t px-3 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <div ref={emojiRef} className="relative flex items-end gap-1.5">
        <div className="relative">
          <button type="button" aria-label="Insert emoji" aria-expanded={emojiOpen}
            onClick={() => setEmojiOpen((o) => !o)}
            className="t-anim grid h-9 w-9 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <Smile size={17} aria-hidden />
          </button>
          {emojiOpen && (
            <div className="anim-pop absolute bottom-11 left-0 z-30 grid w-[228px] grid-cols-8 gap-0.5 rounded-[var(--st-radius-ctl)] border p-2 shadow-[var(--st-shadow-md)]"
              style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
              {EMOJIS.map((e) => (
                <button key={e} type="button" className="t-anim grid h-7 w-7 place-items-center rounded-md text-[15px] hover:bg-[var(--st-surface-2)]"
                  onClick={() => { setText((t) => t + e); inputRef.current?.focus(); }}>
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
        <Menu width={220} trigger={
          <button type="button" aria-label="Attach — photo, file, offer or share" className="t-anim grid h-9 w-9 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <Paperclip size={17} aria-hidden />
          </button>
        }>
          {(close) => (<>
            {onImage && <MenuItem icon={<ImageIcon size={14} />} onClick={() => { close(); photoInputRef.current?.click(); }}>Send a photo</MenuItem>}
            {onOffer && <MenuItem icon={<Handshake size={14} />} onClick={() => { setOfferOpen(true); close(); }}>Send a service offer</MenuItem>}
            {onShare && <MenuItem icon={<Share2 size={14} />} onClick={() => { setShareOpen(true); close(); }}>Share an object…</MenuItem>}
            <MenuItem icon={<FileText size={14} />} onClick={() => { onSend("📎 minutes-august-2026.pdf · 88 KB"); close(); }}>Send a document</MenuItem>
          </>)}
        </Menu>
        {onImage && (
          <input ref={photoInputRef} type="file" accept="image/*" className="sr-only" aria-label="Choose a photo to send" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.currentTarget.value = "";
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) { toast("danger", "Image is over 5 MB"); return; }
            const url = await readImageFile(f);
            onImage(url);
          }} />
        )}

        <div className="relative min-w-0 flex-1">
          <textarea
            ref={inputRef} autoFocus={autoFocus}
            value={text}
            rows={1}
            onChange={(e) => {
              setText(e.target.value);
              /* auto-grow up to 5 lines */
              const el = e.target as HTMLTextAreaElement;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (mentionCandidates.length > 0 && mentionQuery !== null) {
                if (e.key === "ArrowDown") { e.preventDefault(); setMentionPick((p) => (p + 1) % mentionCandidates.length); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); setMentionPick((p) => (p - 1 + mentionCandidates.length) % mentionCandidates.length); return; }
                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); applyMention(); return; }
                if (e.key === "Escape") { setMentionPick(-1); return; }
              }
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
            }}
            placeholder={placeholder}
            aria-label="Message input"
            className="t-anim block w-full resize-none rounded-[18px] border bg-[var(--st-surface-2)] px-4 py-2.5 text-[13.5px] leading-normal text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]"
            style={{ borderColor: "var(--st-border)", minHeight: 40, maxHeight: 120 }}
          />

          {/* @mention autocomplete */}
          {mentionCandidates.length > 0 && mentionQuery !== null && (
            <div ref={popRef} role="listbox" aria-label="Mention suggestions"
              className="anim-pop absolute bottom-[calc(100%+6px)] left-0 z-40 flex w-[min(320px,100%)] flex-col gap-0.5 overflow-hidden rounded-[var(--st-radius-ctl)] border p-1 shadow-[var(--st-shadow-md)]"
              style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
              <p className="px-2 pb-1 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Mention member</p>
              {mentionCandidates.map((m, i) => (
                <button key={m.id} type="button" role="option" aria-selected={i === mentionPick}
                  onMouseEnter={() => setMentionPick(i)}
                  onClick={() => pickMention(m.name)}
                  className={cx("t-anim flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-left")}
                  style={i === mentionPick ? { background: "var(--st-accent-subtle)" } : undefined}>
                  <Avatar name={m.name} hue={m.hue} size={26} src={m.avatarUrl} />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                    <span className="block truncate text-[10.5px] text-[var(--st-muted)]">{m.headline}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* slash command hints */}
          {showSlash && (
            <div ref={popRef} role="listbox" aria-label="Slash commands"
              className="anim-pop absolute bottom-[calc(100%+6px)] left-0 z-40 flex w-[min(320px,100%)] flex-col gap-0.5 overflow-hidden rounded-[var(--st-radius-ctl)] border p-1 shadow-[var(--st-shadow-md)]"
              style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
              <p className="px-2 pb-1 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Commands</p>
              {slashHint.map((c) => (
                <button key={c.cmd} type="button" role="option" aria-selected={false} onClick={() => runSlash(c.cmd)}
                  className="t-anim flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-left hover:bg-[var(--st-surface-2)]">
                  <span className="font-mono-technical text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{c.cmd}</span>
                  <span className="text-[11.5px] text-[var(--st-text-2)]">{c.hint}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {text.trim() ? (
          <button type="button" aria-label="Send message" onClick={send}
            className="t-anim grid h-10 w-10 shrink-0 place-items-center rounded-full text-white"
            style={{ background: "var(--st-accent)" }}>
            <Send size={16} aria-hidden />
          </button>
        ) : onVoice ? (
          <button type="button" aria-label="Record voice message" onClick={() => { setSeconds(0); setRecording(true); }}
            className="t-anim grid h-10 w-10 shrink-0 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <Mic size={17} aria-hidden />
          </button>
        ) : null}
      </div>

      {/* service offer composer */}
      <Modal open={offerOpen} onClose={() => setOfferOpen(false)} size="sm" title="Send a service offer"
        description="Fiverr-style: scope, price and delivery time. They can accept or decline right in the chat.">
        <div className="flex flex-col gap-3.5">
          <Field label="Offer title" required>
            <TextInput value={offerForm.title} onChange={(e) => setOfferForm({ ...offerForm, title: e.target.value })} placeholder="e.g. Portfolio review & rewrite" />
          </Field>
          <Field label="What's included">
            <Textarea rows={2} value={offerForm.description} onChange={(e) => setOfferForm({ ...offerForm, description: e.target.value })} placeholder="Scope, deliverables, revisions…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (BDT)" required>
              <TextInput value={offerForm.amount} onChange={(e) => setOfferForm({ ...offerForm, amount: e.target.value })} inputMode="numeric" placeholder="8000" />
            </Field>
            <Field label="Delivery (days)">
              <TextInput value={offerForm.days} onChange={(e) => setOfferForm({ ...offerForm, days: e.target.value })} inputMode="numeric" />
            </Field>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => setOfferOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!offerForm.title.trim() || !offerForm.amount.trim()}
            onClick={() => {
              onOffer?.({
                title: offerForm.title.trim(),
                description: offerForm.description.trim(),
                amount: parseInt(offerForm.amount.replace(/[^0-9]/g, "") || "0", 10),
                currency: "BDT",
                days: parseInt(offerForm.days || "3", 10),
              });
              setOfferForm({ title: "", description: "", amount: "", days: "3" });
              setOfferOpen(false);
            }}>Send offer</Btn>
        </div>
      </Modal>

      {/* universal object share picker — any platform object */}
      {onShare && (
        <ShareObjectModal open={shareOpen} onClose={() => setShareOpen(false)} onPick={(shared) => onShare(shared)} />
      )}
    </div>
  );
}

/** one-click "Send in message" for any object detail page — picks a member, shares the object card */
export function ShareWithMemberButton({ kind, id, label = "Send in message", size = "md", variant = "secondary", disabled, contextLabel }: {
  kind: SharedKind; id: string; label?: string; size?: "sm" | "md"; variant?: "primary" | "secondary" | "ghost-accent"; disabled?: boolean; contextLabel?: string;
}) {
  const { shareObject, memberList, signedIn } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const results = memberList
    .filter((m) => !needle || `${m.name} ${m.headline}`.toLowerCase().includes(needle))
    .slice(0, 10);
  return (
    <>
      <Btn variant={variant} size={size} icon={<Share2 size={size === "sm" ? 13 : 14} aria-hidden />}
        disabled={disabled ?? !signedIn} onClick={() => setOpen(true)}>{label}</Btn>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title="Send in a message"
        description={`The ${SHARED_KIND_META[kind].label.toLowerCase()} card lands in the chat — they can open it in one tap.`}>
        <div className="flex flex-col gap-3">
          <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members…" aria-label="Search members to share with" />
          <div className="max-h-[300px] overflow-y-auto rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
            {results.map((m) => (
              <button key={m.id} type="button"
                onClick={() => {
                  shareObject(m.id, { kind, id, note: "Sharing this with you — take a look" },
                    { label: contextLabel ?? `${SHARED_KIND_META[kind].label} share`, to: SHARED_KIND_META[kind].to(id) });
                  setOpen(false); setQ("");
                }}
                className="t-anim flex w-full items-center gap-2.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                <Avatar name={m.name} hue={m.hue} size={32} src={m.avatarUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                  <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.headline}</span>
                </span>
                <Send size={13} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
              </button>
            ))}
            {results.length === 0 && <p className="px-3 py-6 text-center text-[12.5px] text-[var(--st-muted)]">No members match “{q}”.</p>}
          </div>
        </div>
      </Modal>
    </>
  );
}

/* ================= conversation list row (dm · group · channel) ================= */

export function ConvoRow({ convo, active, onOpen, compact }: {
  convo: Conversation; active?: boolean; onOpen: () => void; compact?: boolean;
}) {
  const { currentMember } = useApp();
  const member = convoMemberOf(convo);
  const last = convo.messages[convo.messages.length - 1];
  const dm = isDmConvo(convo);
  const mentionCount = convo.messages.filter((m) => !m.read && m.mentions?.includes(currentMember?.id ?? "__none__")).length;
  const typingWho = convo.typingWho ? memberById(convo.typingWho) : undefined;
  return (
    <button type="button" onClick={onOpen} aria-current={active ? "true" : undefined}
      className={cx("t-anim flex w-full items-start gap-2.5 border-b px-3.5 py-3 text-left transition-colors", active ? "" : "hover:bg-[var(--st-surface-2)]")}
      style={{
        borderColor: "var(--st-border)",
        background: active ? "var(--st-accent-subtle)" : undefined,
      }}>
      <span className="relative shrink-0">
        <ConvoAvatar convo={convo} size={compact ? 38 : 44} />
        {dm && member?.lastActive.includes("min") && member?.lastActive.includes("ago") && (
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2" style={{ background: "var(--st-success-dot)", borderColor: "var(--st-surface)" }} />
        )}
        {convo.announcement && (
          <span aria-hidden title="Announcement group — only admins post"
            className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full border-2 text-white"
            style={{ background: "var(--st-accent-strong)", borderColor: "var(--st-surface)" }}>
            <Megaphone size={8} />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          {convo.pinned && <Pin size={10} aria-hidden className="mt-1 shrink-0" style={{ color: "var(--st-accent)" }} />}
          <span className={cx("truncate text-[13.5px]", convo.unread > 0 ? "font-bold" : "font-semibold")} style={{ color: "var(--st-text)" }}>
            {dm ? member?.name : convoTitle(convo)}
          </span>
          {convo.muted && <BellOff size={11} aria-hidden className="mt-1 shrink-0 text-[var(--st-muted)]" />}
          <span className="ml-auto shrink-0 text-[11px] text-[var(--st-muted)]">{last?.day === "Today" ? last.at : last?.day === "Yesterday" ? "Yesterday" : last?.day ?? ""}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5">
          {convo.typing ? (
            <span className="truncate text-[12.5px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>
              {typingWho ? `${typingWho.name.split(" ")[0]} is typing…` : "typing…"}
            </span>
          ) : (
            <span className={cx("truncate text-[12.5px]", convo.unread > 0 ? "font-semibold" : "")} style={{ color: "var(--st-text-2)" }}>{lastMessagePreview(convo)}</span>
          )}
          {mentionCount > 0 && (
            <span title="You were mentioned"
              className="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[10px] font-bold text-white"
              style={{ background: "var(--st-danger)" }}>
              @
            </span>
          )}
          {convo.unread > 0 && !convo.muted && (
            <span className="ml-auto grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[10.5px] font-bold text-white" style={{ background: "var(--st-accent-strong)" }}>
              {convo.unread}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/* ================= pinned messages popover ================= */

export function PinnedPopover({ convo, onJump }: { convo: Conversation; onJump?: (msgId: string) => void }) {
  const { togglePinMessage } = useApp();
  const [open, setOpen] = useState(false);
  const pinned = convo.messages.filter((m) => m.pinned && !m.deleted);
  /* click-away + Escape: closes when the user clicks anywhere else */
  const awayRef = useClickAway<HTMLDivElement>(() => setOpen(false), open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (pinned.length === 0) return null;
  return (
    <div className="relative" ref={awayRef}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${pinned.length} pinned messages`}
        className="t-anim flex min-h-8 w-full items-center gap-2 border-b bg-[var(--st-surface-2)] px-4 py-1.5 text-left"
        style={{ borderColor: "var(--st-border)" }}>
        <Pin size={11} aria-hidden style={{ color: "var(--st-accent-strong)" }} />
        <span className="truncate text-[11.5px] font-semibold" style={{ color: "var(--st-text-2)" }}>
          {pinned.length} pinned — {pinned[pinned.length - 1].text.slice(0, 64)}…
        </span>
        <span className="ml-auto text-[11px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{open ? "hide" : "show"}</span>
      </button>
      {open && (
        <div className="anim-pop absolute left-2 right-2 top-[calc(100%+4px)] z-30 flex max-h-[260px] flex-col gap-1 overflow-y-auto rounded-[var(--st-radius-card)] border p-1.5 shadow-[var(--st-shadow-md)]"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          <p className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Pinned messages</p>
          {pinned.map((m) => {
            const sender = senderMemberOf(m.fromId);
            return (
              <div key={m.id} className="rounded-[10px] border p-2" style={{ borderColor: "var(--st-border)" }}>
                <div className="flex items-center gap-1.5">
                  <Avatar name={sender?.name ?? "You"} hue={sender?.hue ?? 52} size={18} />
                  <span className="text-[11.5px] font-bold" style={{ color: "var(--st-text)" }}>{sender?.name ?? "You"}</span>
                  <span className="text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
                  <button type="button" onClick={() => togglePinMessage(convo.id, m.id)} aria-label="Unpin message"
                    className="t-anim ml-auto grid h-6 w-6 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                    <X size={11} aria-hidden />
                  </button>
                  {onJump && (
                    <button type="button" onClick={() => onJump(m.id)} aria-label="Jump to message"
                      className="t-anim grid h-6 w-6 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                      <CornerUpLeft size={11} aria-hidden />
                    </button>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] text-[var(--st-text-2)]">{m.text}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ================= in-thread search bar ================= */

export function InThreadSearch({ value, onChange, onClear, count, total }: {
  value: string; onChange: (v: string) => void; onClear: () => void; count: number; total: number;
}) {
  return (
    <div className="flex items-center gap-2 border-b bg-[var(--st-surface)] px-3.5 py-2" style={{ borderColor: "var(--st-border)" }}>
      <div className="relative min-w-0 flex-1">
        <Search size={13} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
        <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} placeholder="Search this conversation…" aria-label="Search in conversation"
          className="h-9 w-full rounded-full border bg-[var(--st-surface-2)] pl-8 pr-3 text-[12.5px] font-medium text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]"
          style={{ borderColor: "var(--st-border)" }} />
      </div>
      <span className="shrink-0 font-mono-technical text-[11px] font-bold text-[var(--st-text-2)]">{count}/{total}</span>
      <button type="button" onClick={onClear} aria-label="Close search"
        className="t-anim grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}

/* ================= thread header (dm · group · channel) ================= */

export function ThreadHeader({ convo, onBack, onExpand, compact, onInfo, searchOpen, onToggleSearch, onClose }: {
  convo: Conversation; onBack?: () => void; onExpand?: () => void; compact?: boolean;
  onInfo?: () => void; searchOpen?: boolean; onToggleSearch?: () => void; onClose?: () => void;
}) {
  const { navigate, startCall, simulateIncoming, startHuddle, joinChannel, setConvoMuted, markConvoUnread, setConvoArchived, leaveGroupChat, leaveChannel, toast, activeCall } = useApp();
  const member = convoMemberOf(convo);
  const dm = isDmConvo(convo);
  const typingWho = convo.typingWho ? memberById(convo.typingWho) : undefined;
  const online = member?.lastActive.includes("min");
  const huddleLive = activeCall?.convoId === convo.id;
  const memberCount = (convo.memberIds?.length ?? 0) + 1;

  const statusLine = convo.typing
    ? (typingWho ? `${typingWho.name.split(" ")[0]} is typing…` : "typing…")
    : dm
      ? (online ? "Active now" : `Active ${member?.lastActive ?? ""}`)
      : convo.type === "channel"
        ? (convo.topic || convo.description || `${memberCount} members`)
        : `${memberCount} members${convo.announcement ? " · announcement group" : convo.topic ? ` · ${convo.topic}` : ""}`;

  return (
    <div className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        {onBack && (
          <button type="button" aria-label="Back to conversations" onClick={onBack}
            className="t-anim grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] md:hidden">
            <ArrowLeft size={17} aria-hidden />
          </button>
        )}
        <button type="button" onClick={dm ? () => navigate(`/member/${member?.id}`) : onInfo}
          className="t-anim flex min-w-0 flex-1 items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-1 text-left hover:bg-[var(--st-surface-2)]">
          {dm ? (
            <span className="rounded-full" style={frameShadow(member?.highlight)}>
              <Avatar name={member?.name ?? "?"} hue={member?.hue ?? 210} size={compact ? 34 : 38} src={member?.avatarUrl} />
            </span>
          ) : (
            <ConvoAvatar convo={convo} size={compact ? 34 : 38} />
          )}
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
                {dm ? member?.name : convoTitle(convo)}
              </span>
              {!dm && convo.announcement && <Megaphone size={11} aria-hidden style={{ color: "var(--st-accent-strong)" }} />}
            </span>
            <span className={cx("block truncate text-[11.5px]", convo.typing ? "font-semibold" : "")} style={{ color: convo.typing ? "var(--st-accent-strong)" : online ? "var(--st-success)" : "var(--st-muted)" }}>
              {statusLine}
            </span>
          </span>
        </button>

        {/* unjoined public channel — join CTA */}
        {convo.type === "channel" && !convo.joined && (
          <button type="button" onClick={() => joinChannel(convo.id)}
            className="t-anim rounded-full px-3 py-1.5 text-[12px] font-bold text-white" style={{ background: "var(--st-accent)" }}>
            + Join
          </button>
        )}
        {convo.type === "channel" && convo.joined && (
          <span className="hidden rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide sm:inline-block"
            style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
            {convo.category}
          </span>
        )}

        {dm && (
          <>
            <button type="button" aria-label={`Start voice call with ${member?.name}`} title="Voice call"
              onClick={() => member && startCall(member.id, "voice")}
              className="t-anim grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--st-surface-2)]"
              style={{ color: "var(--st-accent-strong)" }}>
              <Phone size={16} aria-hidden />
            </button>
            <button type="button" aria-label={`Start video call with ${member?.name}`} title="Video call"
              onClick={() => member && startCall(member.id, "video")}
              className="t-anim grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--st-surface-2)]"
              style={{ color: "var(--st-accent-strong)" }}>
              <Video size={16} aria-hidden />
            </button>
          </>
        )}
        {!dm && (
          <button type="button" aria-label={huddleLive ? "Huddle live" : "Start a huddle"} title={huddleLive ? "Huddle live — return" : "Start a huddle"}
            onClick={() => (huddleLive ? toast("info", "Huddle already live — it's on your screen") : startHuddle(convo.id))}
            className={cx("t-anim relative grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--st-surface-2)]")}
            style={{ color: huddleLive ? "var(--st-success)" : "var(--st-accent-strong)" }}>
            <Headphones size={16} aria-hidden />
            {huddleLive && <span aria-hidden className="anim-ring absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 2px var(--st-success)" }} />}
          </button>
        )}
        {onToggleSearch && (
          <button type="button" aria-label={searchOpen ? "Close search" : "Search in conversation"} aria-pressed={searchOpen} title="Search"
            onClick={onToggleSearch}
            className={cx("t-anim grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--st-surface-2)]", searchOpen && "bg-[var(--st-accent-subtle)]")}
            style={{ color: searchOpen ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
            <Search size={15} aria-hidden />
          </button>
        )}
        {onExpand && (
          <button type="button" aria-label="Open full messaging view" title="Open in Messaging"
            onClick={onExpand} className="t-anim hidden h-9 w-9 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] sm:grid">
            <Maximize2 size={15} aria-hidden />
          </button>
        )}
        {onClose && (
          <button type="button" aria-label="Close chat rail" title="Close (Esc)" onClick={onClose}
            className="t-anim grid h-9 w-9 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <X size={15} aria-hidden />
          </button>
        )}
        <Menu width={240} trigger={
          <button type="button" aria-label="Conversation options" className="t-anim grid h-9 w-9 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <MoreVertical size={16} aria-hidden />
          </button>
        }>
          {(close) => (<>
            {dm && <MenuItem onClick={() => { navigate(`/member/${member?.id}`); close(); }}>View profile</MenuItem>}
            {!dm && onInfo && <MenuItem icon={<Users size={14} />} onClick={() => { onInfo(); close(); }}>
              {convo.type === "channel" ? "About channel" : "Group info"}
            </MenuItem>}
            {dm && <MenuItem icon={<PhoneIncoming size={14} />} onClick={() => { simulateIncoming(); close(); }}>Simulate incoming call</MenuItem>}
            <MenuItem icon={<Check size={14} />} onClick={() => { markConvoUnread(convo.id); close(); }}>Mark as unread</MenuItem>
            <MenuItem icon={<BellOff size={14} />} onClick={() => { setConvoMuted(convo.id, !convo.muted); close(); }}>
              {convo.muted ? "Unmute notifications" : "Mute notifications"}
            </MenuItem>
            <MenuItem icon={<Trash2 size={14} />} onClick={() => { setConvoArchived(convo.id, !convo.archived); close(); }}>
              {convo.archived ? "Restore conversation" : "Archive conversation"}
            </MenuItem>
            {convo.type === "group" && (
              <MenuItem danger icon={<LogOut size={14} />} onClick={() => { leaveGroupChat(convo.id); close(); }}>Leave group</MenuItem>
            )}
            {convo.type === "channel" && convo.joined && (
              <MenuItem danger icon={<LogOut size={14} />} onClick={() => { leaveChannel(convo.id); close(); }}>Leave channel</MenuItem>
            )}
          </>)}
        </Menu>
      </div>
    </div>
  );
}

/* ================= floating chat widget ================= */

function MessageSquareGlyph({ active }: { active?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
    </svg>
  );
}

export function FloatingChat() {
  const { signedIn, path, conversationList, chatOpen, chatTarget, setChatOpen, openChatWith, sendMessage, sendVoiceNote, sendOffer, sendImage, markConvoRead, unreadMessages, currentMember, pushSharedMessage, navigate, mentionUnread, noticeList, markNoticeRead, markAllNoticesRead, pointLogList } = useApp();
  const [filter, setFilter] = useState<"all" | "unread" | "groups">("all");
  const [query, setQuery] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [newTarget, setNewTarget] = useState("");
  /* the rail's own sidebar tabs: chats · notifications · activity (one surface, three concerns) */
  const [railTab, setRailTab] = useState<"chats" | "notifications" | "activity">("chats");

  /* docked rail — never floats over content, so no click-away: Escape + explicit close,
     and a scrim on mobile where the rail opens as a full-height sheet */
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setChatOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [chatOpen, setChatOpen]);

  /* hidden for visitors and on the full messaging page; nothing renders when closed
   * (the header Messaging button and the avatar menu are the triggers) */
  if (!signedIn || path.split("?")[0] === "/messaging" || !chatOpen) return null;

  const target = conversationList.find((c) => c.id === chatTarget) ?? null;
  const list = conversationList
    .filter((c) => !c.archived)
    .filter((c) => {
      if (filter === "unread") return c.unread > 0;
      if (filter === "groups") return !isDmConvo(c);
      return true;
    })
    .filter((c) => {
      if (!query.trim()) return true;
      return `${convoTitle(c)} ${lastMessagePreview(c)}`.toLowerCase().includes(query.trim().toLowerCase());
    })
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

  const openConvo = (id: string) => {
    setChatOpen(true, id);
    markConvoRead(id);
  };

  const canPost = (c: Conversation) => {
    if (c.type === "channel") return c.joined;
    if (c.announcement) return c.adminIds?.includes("me") || !!c.adminIds?.includes(currentMember?.id ?? "");
    return true;
  };

  return (
    <>
      {/* mobile scrim — tapping the page closes the sheet */}
      <div className="fixed inset-0 z-[94] bg-black/30 md:hidden" onClick={() => setChatOpen(false)} aria-hidden />

      {/* DOCKED chat rail — desktop takes layout space (SiteShell shifts with md:pr-[400px],
          so nothing ever floats over page content); mobile opens as a full-height sheet.
          Triggers: the header Messaging button + the avatar menu "Open chat rail". */}
      <aside
        className="anim-pop fixed inset-0 z-[95] flex flex-col border-l bg-[var(--st-surface)] md:inset-y-0 md:left-auto md:right-0 md:z-[85] md:w-[400px]"
        role="dialog" aria-label={`Messaging${unreadMessages ? ` — ${unreadMessages} unread` : ""}${mentionUnread ? `, ${mentionUnread} mentions` : ""}`}
        style={{ borderColor: "var(--st-border)" }}>
          {!target ? (
            <>
              <div className="flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: "var(--st-border)" }}>
                <p className="flex-1 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Messaging</p>
                {unreadMessages > 0 && (
                  <span className="grid h-[20px] min-w-[20px] place-items-center rounded-full px-1 text-[10.5px] font-bold text-white"
                    style={{ background: "var(--st-danger)" }}>
                    {unreadMessages}
                  </span>
                )}
                {mentionUnread > 0 && (
                  <span title="Mentions" className="grid h-[20px] min-w-[20px] place-items-center rounded-full px-1 text-[10.5px] font-bold text-white"
                    style={{ background: "var(--st-accent-strong)" }}>
                    @
                  </span>
                )}
                <button type="button" aria-label="New message" title="New message" onClick={() => setNewOpen(true)}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-accent-strong)] hover:bg-[var(--st-surface-2)]">
                  <PenSquare size={15} aria-hidden />
                </button>
                <button type="button" aria-label="Browse topic channels" title="Browse topics" onClick={() => navigate("/topics")}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                  <Hash size={15} aria-hidden />
                </button>
                <button type="button" aria-label="Open full messaging page" onClick={() => navigate("/messaging")}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                  <Maximize2 size={14} aria-hidden />
                </button>
                <button type="button" aria-label="Close chat rail" title="Close (Esc)" onClick={() => setChatOpen(false)}
                  className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                  <X size={15} aria-hidden />
                </button>
              </div>
              {/* rail tabs — chats · notifications · activity live in the SAME rail (no page detour) */}
              <div className="border-b px-2.5 py-2" style={{ borderColor: "var(--st-border)" }}>
                <SegTabs ariaLabel="Rail panels" value={railTab} onChange={setRailTab}
                  tabs={[
                    { key: "chats", label: "Chats" },
                    { key: "notifications", label: `Notifications${noticeList.filter((n) => !n.read).length ? ` (${noticeList.filter((n) => !n.read).length})` : ""}` },
                    { key: "activity", label: "Activity" },
                  ]} />
              </div>
              {railTab === "chats" && (<>
              {/* search + filter share ONE compact row (layer rule) */}
              <div className="flex items-center gap-1.5 border-b px-2.5 py-2" style={{ borderColor: "var(--st-border)" }}>
                <div className="relative min-w-0 flex-1">
                  <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats, groups & topics" aria-label="Search conversations"
                    className="h-8 w-full rounded-full border bg-[var(--st-surface-2)] pl-7 pr-2 text-[12px] text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]" />
                </div>
                <Menu width={170} trigger={
                  <button type="button" aria-label="Filter conversations" title="Filter conversations"
                    className="t-anim flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[11.5px] font-bold"
                    style={{ background: filter === "all" ? "var(--st-surface-2)" : "var(--st-accent-subtle)", color: filter === "all" ? "var(--st-text-2)" : "var(--st-accent-strong)" }}>
                    {filter === "all" ? "All" : filter === "groups" ? "Groups" : "Unread"}
                    {filter === "unread" && unreadMessages > 0 && <span className="font-mono-technical text-[10.5px]">{unreadMessages}</span>}
                    <ChevronDown size={11} aria-hidden />
                  </button>
                }>
                  {(close) => (<>
                    <MenuItem icon={<MessageSquareGlyph active />} onClick={() => { setFilter("all"); close(); }}>All conversations</MenuItem>
                    <MenuItem icon={<Users size={14} />} onClick={() => { setFilter("groups"); close(); }}>Groups & topics</MenuItem>
                    <MenuItem icon={<Bell size={14} />} onClick={() => { setFilter("unread"); close(); }}>Unread{unreadMessages > 0 ? ` (${unreadMessages})` : ""}</MenuItem>
                  </>)}
                </Menu>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {list.map((c) => <ConvoRow key={c.id} convo={c} compact onOpen={() => openConvo(c.id)} />)}
                {list.length === 0 && (
                  <p className="px-4 py-8 text-center text-[13px] text-[var(--st-text-2)]">No conversations here yet.</p>
                )}
              </div>
              <button type="button" onClick={() => navigate("/messaging")}
                className="t-anim border-t py-2 text-center text-[12px] font-bold text-[var(--st-accent-strong)] hover:bg-[var(--st-surface-2)]"
                style={{ borderColor: "var(--st-border)" }}>
                See all in Messaging →
              </button>
              </>)}

              {railTab === "notifications" && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex items-center justify-between border-b px-3 py-2" style={{ borderColor: "var(--st-border)" }}>
                    <p className="text-[12px] font-semibold text-[var(--st-text-2)]">Unread and recent</p>
                    <Btn variant="quiet" size="sm" onClick={markAllNoticesRead}>Mark all read</Btn>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {noticeList.slice(0, 12).map((n) => (
                      <button key={n.id} type="button" onClick={() => markNoticeRead(n.id)}
                        className="t-anim flex w-full gap-2.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)", background: n.read ? undefined : "var(--st-accent-subtle)" }}>
                        <Avatar name={n.title.split(" ")[0]} hue={n.hue} size={30} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold" style={{ color: n.read ? "var(--st-text-2)" : "var(--st-text)" }}>{n.title}</span>
                          <span className="mt-0.5 line-clamp-2 block text-[11.5px] text-[var(--st-text-2)]">{n.body}</span>
                          <span className="mt-0.5 block text-[10.5px] text-[var(--st-muted)]">{n.date}</span>
                        </span>
                        {!n.read && <span aria-hidden className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />}
                      </button>
                    ))}
                    <button type="button" onClick={() => navigate("/notifications")}
                      className="t-anim py-2.5 text-center text-[12px] font-bold text-[var(--st-accent-strong)] hover:bg-[var(--st-surface-2)]">
                      All notifications →
                    </button>
                  </div>
                </div>
              )}

              {railTab === "activity" && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex items-center justify-between border-b px-3 py-2" style={{ borderColor: "var(--st-border)" }}>
                    <p className="text-[12px] font-semibold text-[var(--st-text-2)]">Your recent activity</p>
                    <Pill tone="accent">{currentMember?.points ?? 0} pts</Pill>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {pointLogList.filter((p) => p.memberId === (currentMember?.id ?? "")).slice(0, 14).map((p) => (
                      <div key={p.id} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full font-mono-technical text-[11.5px] font-bold"
                          style={{ background: p.points >= 0 ? "var(--st-accent-subtle)" : "var(--st-danger-subtle)", color: p.points >= 0 ? "var(--st-accent-strong)" : "var(--st-danger)" }}>
                          {p.points >= 0 ? "+" : ""}{p.points}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{p.object}</span>
                          <span className="block text-[11px] text-[var(--st-muted)]">{p.date} · points ledger</span>
                        </span>
                      </div>
                    ))}
                    {pointLogList.filter((p) => p.memberId === (currentMember?.id ?? "")).length === 0 && (
                      <p className="px-4 py-8 text-center text-[12.5px] text-[var(--st-text-2)]">Play a game, post an update or complete a course — points land here.</p>
                    )}
                    <button type="button" onClick={() => navigate("/rewards")}
                      className="t-anim py-2.5 text-center text-[12px] font-bold text-[var(--st-accent-strong)] hover:bg-[var(--st-surface-2)]">
                      Points & awards →
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <ThreadHeader convo={target} compact onBack={() => setChatOpen(true, null)} onClose={() => setChatOpen(false)} onExpand={() => { navigate(`/messaging?c=${target.id}`); setChatOpen(false); }} />
              <PinnedPopover convo={target} />
              <MessageScroll convo={target} className="min-h-0 flex-1"
                onOpenThread={(msgId) => { navigate(`/messaging?c=${target.id}&t=${msgId}`); setChatOpen(false); }} />
              {canPost(target) ? (
                <Composer autoFocus convo={target} onSend={(t) => sendMessage(target.id, t)} onVoice={(s) => sendVoiceNote(target.id, s)}
                  onOffer={(offer) => sendOffer(target.id, offer)}
                  onImage={(url) => sendImage(target.id, url, "Shared a photo")}
                  onShare={(shared) => pushSharedMessage(target.id, { ...shared, note: shared.note ?? "Shared for review" })} />
              ) : (
                <Composer locked={{ note: target.announcement ? "Only admins can post in this announcement group" : "Join the channel to post", icon: <Megaphone size={14} aria-hidden /> }} onSend={() => undefined} />
              )}
            </>
          )}
      </aside>

      {/* new message modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New message" description="Pick a member — the chat opens in the rail." size="sm">
        <div className="relative">
          <Search size={13} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
          <input autoFocus value={newTarget} onChange={(e) => setNewTarget(e.target.value)} placeholder="Search members…" aria-label="Search members"
            className="h-10 w-full rounded-[var(--st-radius-ctl)] border pl-8 pr-3 text-[13px] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
        </div>
        <div className="mt-2 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {membersForChat(newTarget, currentMember?.id).slice(0, 8).map((m) => (
            <button key={m.id} type="button"
              onClick={() => { openChatWith(m.id); setNewOpen(false); setNewTarget(""); }}
              className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]">
              <Avatar name={m.name} hue={m.hue} size={34} src={m.avatarUrl} />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{m.headline}</span>
              </span>
            </button>
          ))}
          {membersForChat(newTarget, currentMember?.id).length === 0 && <p className="py-4 text-center text-[12.5px] text-[var(--st-text-2)]">No members match.</p>}
        </div>
        <p className="border-t px-1 pt-3 text-[11px] text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>
          Tip: message anyone from their profile — or start a group from Messaging.
        </p>
      </Modal>
    </>
  );
}

function membersForChat(query: string, excludeId?: string) {
  const q = query.trim().toLowerCase();
  return members.filter((m) => m.id !== excludeId && m.status === "active" && (q === "" || `${m.name} ${m.headline}`.toLowerCase().includes(q)));
}

/* ================= call overlay (voice + video + group huddle) ================= */

function formatElapsed(startedAt?: number): string {
  if (!startedAt) return "0:00";
  const secs = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

export function CallOverlay() {
  const { activeCall, acceptCall, endCall, patchCall, navigate } = useApp();
  const [minimized, setMinimized] = useState(false);
  const [, setTick] = useState(0);
  const [speaker, setSpeaker] = useState(true);

  /* re-render every second while connected so the timer advances */
  useEffect(() => {
    if (!activeCall || activeCall.phase !== "active") return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [activeCall?.phase, activeCall?.connectedAt]);

  /* reset the minimized pill when the call phase changes (render-time sync) */
  const [phaseSeen, setPhaseSeen] = useState<string | null>(null);
  const phaseKey = activeCall ? `${activeCall.memberId}:${activeCall.convoId ?? ""}:${activeCall.phase}` : null;
  if (phaseSeen !== phaseKey) {
    setPhaseSeen(phaseKey);
    if (minimized) setMinimized(false);
  }
  const elapsed = formatElapsed(activeCall?.connectedAt);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeCall && activeCall.phase === "active") setMinimized((m) => !m);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeCall]);

  if (!activeCall) return null;

  /* ---------- group / channel huddle ---------- */
  if (activeCall.convoId) {
    const participants = activeCall.participantIds ?? [];
    const speaking = participants[Math.floor(Date.now() / 2000) % Math.max(1, participants.length)];
    if (minimized) {
      return (
        <button type="button" onClick={() => setMinimized(false)}
          className="anim-pop fixed bottom-[152px] right-4 z-[120] flex items-center gap-3 rounded-full border py-2 pl-2 pr-4 shadow-[var(--st-shadow-md)] md:bottom-6 md:right-6"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}
          aria-label="Return to huddle">
          <span className="grid h-9 w-9 place-items-center rounded-full text-white" style={{ background: "var(--st-success)" }}>
            <Headphones size={15} aria-hidden />
          </span>
          <span className="text-left">
            <span className="block text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{activeCall.title}</span>
            <span className="font-mono-technical block text-[11px] font-bold" style={{ color: "var(--st-success)" }}>{elapsed} · {participants.length + 1} in huddle · tap to return</span>
          </span>
        </button>
      );
    }
    return (
      <div className="fixed inset-0 z-[110] flex flex-col" role="dialog" aria-modal="true" aria-label={`Huddle in ${activeCall.title}`}
        style={{ background: `linear-gradient(165deg, hsl(${activeCall.hue ?? 200} 34% 15%), #0a0f1e 68%)` }}>
        <div className="relative z-10 flex items-center justify-between px-4 pt-4">
          <span className="flex items-center gap-2 rounded-full bg-black/30 px-3 py-1.5 text-[11.5px] font-semibold text-white/90 backdrop-blur">
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: "var(--st-success)" }} />
            Huddle · <span className="font-mono-technical font-bold">{elapsed}</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="hidden items-center gap-1 rounded-full bg-black/30 px-3 py-1.5 text-[11px] font-semibold text-white/80 backdrop-blur sm:flex">
              <Users size={11} aria-hidden /> {participants.length + 1} of {activeCall.potentialCount ?? participants.length + 1}
            </span>
            <button type="button" aria-label="Minimize huddle" onClick={() => setMinimized(true)}
              className="t-anim grid h-9 w-9 place-items-center rounded-full bg-black/30 text-white/90 backdrop-blur hover:bg-black/45">
              <Minimize2 size={15} aria-hidden />
            </button>
          </span>
        </div>

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-6 px-6 pb-10">
          <div className="flex flex-wrap items-end justify-center gap-4">
            <span className="flex flex-col items-center gap-2">
              <span className="rounded-full" style={frameShadow(undefined)}>
                <span className="grid h-[76px] w-[76px] place-items-center rounded-full text-[15px] font-bold text-white" style={{ background: "var(--st-accent)" }}>You</span>
              </span>
              <span className="text-[11.5px] font-bold text-white/90">{speaker ? "speaking" : "muted"}</span>
            </span>
            {participants.map((id) => {
              const m = memberById(id);
              const isSpeaking = id === speaking && !activeCall.muted;
              return (
                <span key={id} className="flex flex-col items-center gap-2">
                  <span className="relative rounded-full" style={frameShadow(m?.highlight)}>
                    {isSpeaking && <span aria-hidden className="anim-ring absolute inset-0 rounded-full" style={{ boxShadow: `0 0 0 3px hsl(${m?.hue ?? 200} 70% 55%)` }} />}
                    <Avatar name={m?.name ?? "?"} hue={m?.hue ?? 200} size={64} src={m?.avatarUrl} />
                  </span>
                  <span className="text-[11.5px] font-semibold text-white/80">
                    {m?.name.split(" ")[0] ?? "Member"}{isSpeaking ? " · speaking" : ""}
                  </span>
                </span>
              );
            })}
          </div>
          <div className="text-center">
            <p className="flex items-center justify-center gap-2 text-[20px] font-bold text-white">
              <Headphones size={18} aria-hidden /> {activeCall.title}
            </p>
            <p className="mt-1 text-[13px] text-white/70">Drop-in audio — members in this conversation can join anytime. {activeCall.potentialCount && activeCall.potentialCount - participants.length - 1 > 0 ? `${activeCall.potentialCount - participants.length - 1} more could join.` : ""}</p>
            {participants.length < 2 && <p className="mt-2 text-[12.5px] font-semibold text-white/60">Waiting for others to drop in…</p>}
          </div>
          <div className="flex items-center gap-4">
            <button type="button" aria-label={activeCall.muted ? "Unmute" : "Mute"} aria-pressed={activeCall.muted}
              onClick={() => patchCall({ muted: !activeCall.muted })}
              className={cx("t-anim grid h-14 w-14 place-items-center rounded-full text-white", !activeCall.muted && "bg-white/15 hover:bg-white/25")}
              style={activeCall.muted ? { background: "#fff", color: "#111827" } : undefined}>
              {activeCall.muted ? <MicOff size={22} aria-hidden /> : <Mic size={22} aria-hidden />}
            </button>
            <button type="button" aria-label={speaker ? "Switch to earpiece" : "Switch to speaker"} aria-pressed={speaker}
              onClick={() => setSpeaker((s) => !s)}
              className={cx("t-anim grid h-14 w-14 place-items-center rounded-full text-white", speaker && "bg-white/15 hover:bg-white/25")}
              style={speaker ? undefined : { background: "#fff", color: "#111827" }}>
              <Volume2 size={22} aria-hidden />
            </button>
            <button type="button" aria-label="Leave huddle" onClick={endCall}
              className="t-anim grid h-14 w-14 place-items-center rounded-full text-white shadow-lg hover:scale-105"
              style={{ background: "var(--st-danger)" }}>
              <PhoneOff size={22} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- 1:1 voice / video call ---------- */
  const member = memberById(activeCall.memberId);
  if (!member) return null;
  const isVideo = activeCall.kind === "video";
  const phase = activeCall.phase;

  if (minimized && phase === "active") {
    return (
      <button type="button" onClick={() => setMinimized(false)}
        className="anim-pop fixed bottom-[152px] right-4 z-[120] flex items-center gap-3 rounded-full border py-2 pl-2 pr-4 shadow-[var(--st-shadow-md)] md:bottom-6 md:right-6"
        style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}
        aria-label="Return to call">
        <span className="relative grid h-9 w-9 place-items-center rounded-full text-white" style={{ background: "var(--st-success)" }}>
          {isVideo ? <Video size={15} aria-hidden /> : <Phone size={15} aria-hidden />}
          <span aria-hidden className="anim-ring absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 2px var(--st-success)" }} />
        </span>
        <span className="text-left">
          <span className="block text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{member.name}</span>
          <span className="font-mono-technical block text-[11px] font-bold" style={{ color: "var(--st-success)" }}>{elapsed} · tap to return</span>
        </span>
      </button>
    );
  }

  const phaseLabel = phase === "outgoing" ? "Ringing…" : phase === "incoming" ? `Incoming ${isVideo ? "video" : "voice"} call` : "Connected";
  const statusColor = phase === "active" ? "var(--st-success)" : "var(--st-text-2)";

  return (
    <div className="fixed inset-0 z-[110] flex flex-col" role="dialog" aria-modal="true" aria-label={`${phaseLabel} with ${member.name}`}
      style={{
        background: isVideo
          ? `linear-gradient(160deg, hsl(${member.hue} 38% 16%), #0a0f1e 65%)`
          : `linear-gradient(160deg, hsl(${member.hue} 30% 22%), color-mix(in srgb, var(--st-surface) 60%, #10141d))`,
      }}>
      {isVideo && phase === "active" && (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-25"
            style={{ background: "radial-gradient(60% 40% at 30% 20%, rgba(255,255,255,0.18), transparent 70%)" }} />
          <div className="absolute bottom-24 right-4 z-10 h-36 w-24 overflow-hidden rounded-[14px] border-2 border-white/20 sm:h-44 sm:w-32"
            style={{ background: "linear-gradient(140deg, hsl(210 30% 24%), hsl(210 40% 14%))" }}>
            <div className="grid h-full place-items-center">
              <span className="rounded-full" style={frameShadow(undefined)}>
                <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full text-[14px] font-bold text-white" style={{ background: `hsl(${member.hue + 150} 35% 40%)` }}>You</span>
              </span>
            </div>
            <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-black/50 px-1.5 py-0.5 text-[9px] font-bold text-white">
              {activeCall.cameraOff ? <VideoOff size={9} aria-hidden /> : <Video size={9} aria-hidden />} You
            </span>
          </div>
        </>
      )}

      <div className="relative z-10 flex items-center justify-between px-4 pt-4">
        <span className="flex items-center gap-2 rounded-full bg-black/30 px-3 py-1.5 text-[11.5px] font-semibold text-white/90 backdrop-blur">
          <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: phase === "active" ? "var(--st-success)" : "var(--st-warning-dot)" }} />
          {phaseLabel}{phase === "active" && <span className="font-mono-technical font-bold">· {elapsed}</span>}
        </span>
        <span className="flex items-center gap-2">
          {phase === "active" && (
            <>
              <span className="hidden items-center gap-1 rounded-full bg-black/30 px-3 py-1.5 text-[11px] font-semibold text-white/80 backdrop-blur sm:flex">
                <Volume2 size={11} aria-hidden /> {speaker ? "Speaker on" : "Earpiece"}
              </span>
              <button type="button" aria-label="Minimize call" onClick={() => setMinimized(true)}
                className="t-anim grid h-9 w-9 place-items-center rounded-full bg-black/30 text-white/90 backdrop-blur hover:bg-black/45">
                <Minimize2 size={15} aria-hidden />
              </button>
            </>
          )}
          <button type="button" aria-label="End call" onClick={endCall}
            className="t-anim grid h-9 w-9 place-items-center rounded-full bg-black/30 text-white/90 backdrop-blur hover:bg-black/45"
            style={{ background: phase === "incoming" ? undefined : "var(--st-danger)" }}>
            <PhoneOff size={15} aria-hidden />
          </button>
        </span>
      </div>

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-8">
        <div className="relative">
          <span className="anim-ring absolute inset-0 rounded-full" style={{ boxShadow: `0 0 0 3px ${phase === "incoming" || phase === "outgoing" ? "rgba(255,255,255,0.5)" : "transparent"}` }} />
          {phase === "incoming" && <span className="anim-ring absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 3px rgba(255,255,255,0.35)", animationDelay: "0.8s" }} />}
          <span className="rounded-full" style={frameShadow(member.highlight)}>
            <Avatar name={member.name} hue={member.hue} size={132} src={member.avatarUrl} />
          </span>
        </div>
        <div className="text-center">
          <p className="text-[22px] font-bold text-white">{member.name}</p>
          <p className="mt-1 text-[13.5px] text-white/70">{member.headline}</p>
          <p className="mt-2.5 text-[13px] font-semibold" style={{ color: statusColor }}>
            {phase === "outgoing" ? `Ringing — ${member.name.split(" ")[0]} will pick up in a moment…`
              : phase === "incoming" ? `${member.name.split(" ")[0]} is calling you`
                : isVideo ? "HD video · end-to-end encrypted" : "Voice · end-to-end encrypted"}
          </p>
        </div>

        {phase === "incoming" ? (
          <div className="flex items-center gap-6">
            <button type="button" aria-label="Decline call" onClick={endCall}
              className="t-anim grid h-16 w-16 place-items-center rounded-full text-white shadow-lg hover:scale-105"
              style={{ background: "var(--st-danger)" }}>
              <PhoneOff size={24} aria-hidden />
            </button>
            <button type="button" aria-label="Accept call" onClick={acceptCall}
              className="t-anim grid h-16 w-16 place-items-center rounded-full text-white shadow-lg hover:scale-105"
              style={{ background: "var(--st-success)" }}>
              {isVideo ? <Video size={24} aria-hidden /> : <Phone size={24} aria-hidden />}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" aria-label={activeCall.muted ? "Unmute" : "Mute"} aria-pressed={activeCall.muted}
              onClick={() => patchCall({ muted: !activeCall.muted })}
              className={cx("t-anim grid h-12 w-12 place-items-center rounded-full text-white", !activeCall.muted && "bg-white/15 hover:bg-white/25")}
              style={activeCall.muted ? { background: "#fff", color: "#111827" } : undefined}>
              {activeCall.muted ? <MicOff size={19} aria-hidden /> : <Mic size={19} aria-hidden />}
            </button>
            {isVideo && (
              <button type="button" aria-label={activeCall.cameraOff ? "Turn camera on" : "Turn camera off"} aria-pressed={activeCall.cameraOff}
                onClick={() => patchCall({ cameraOff: !activeCall.cameraOff })}
                className={cx("t-anim grid h-12 w-12 place-items-center rounded-full text-white", !activeCall.cameraOff && "bg-white/15 hover:bg-white/25")}
                style={activeCall.cameraOff ? { background: "#fff", color: "#111827" } : undefined}>
                {activeCall.cameraOff ? <VideoOff size={19} aria-hidden /> : <Video size={19} aria-hidden />}
              </button>
            )}
            <button type="button" aria-label={speaker ? "Switch to earpiece" : "Switch to speaker"} aria-pressed={speaker}
              onClick={() => setSpeaker((s) => !s)}
              className={cx("t-anim grid h-12 w-12 place-items-center rounded-full text-white", speaker && "bg-white/15 hover:bg-white/25")}
              style={speaker ? undefined : { background: "#fff", color: "#111827" }}>
              <Volume2 size={19} aria-hidden />
            </button>
            {isVideo && phase === "active" && (
              <button type="button" aria-label="Share screen" onClick={() => patchCall({})}
                className="t-anim grid h-12 w-12 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25">
                <Share2 size={19} aria-hidden />
              </button>
            )}
            <button type="button" aria-label="Open profile" onClick={() => navigate(`/member/${member.id}`)}
              className="t-anim grid h-12 w-12 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25">
              <span className="text-[11px] font-bold">{member.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
            </button>
            <button type="button" aria-label="End call" onClick={endCall}
              className="t-anim grid h-14 w-14 place-items-center rounded-full text-white shadow-lg hover:scale-105"
              style={{ background: "var(--st-danger)" }}>
              <PhoneOff size={22} aria-hidden />
            </button>
          </div>
        )}

        {phase === "outgoing" && (
          <button type="button" onClick={endCall} className="text-[12.5px] font-semibold text-white/60 underline underline-offset-2 hover:text-white/90">
            Cancel call
          </button>
        )}
      </div>
    </div>
  );
}
