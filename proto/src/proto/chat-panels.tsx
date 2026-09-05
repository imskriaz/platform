"use client";

/* Chat side panels & modals — Slack-style threads + WhatsApp-style group management.
   Kept in a separate module so chat.tsx stays import-light for the floating widget. */

import React, { useMemo, useState } from "react";
import {
  Bell, BellOff, Check, ChevronDown, Copy, ExternalLink, FileText, Hash, ImageIcon, Link2, LogOut, Megaphone, MessageSquare,
  Pencil, Pin, Search, Send, Star, UserPlus, Users, X, CornerUpLeft,
} from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, EmptyState, Field, Menu, MenuItem, Modal, Pill, TextInput, Textarea, cx } from "./ui";
import { memberById, members } from "./data";
import { ConvoAvatar, convoTitle, isDmConvo, MessageRow, senderMemberOf } from "./chat";
import { PhotoLightbox } from "./media";
import type { ChannelCategory, Conversation, Member } from "./types";

/* ================= Slack-style thread panel ================= */

export function ThreadPanel({ convo, msgId, onClose }: { convo: Conversation; msgId: string; onClose: () => void }) {
  const { sendThreadReply, currentMember } = useApp();
  const [text, setText] = useState("");
  const msg = convo.messages.find((m) => m.id === msgId);
  if (!msg) return null;
  const replies = msg.threadReplies ?? [];
  const participants = msg.threadParticipants ?? [];

  const send = () => {
    const t = text.trim();
    if (!t) return;
    sendThreadReply(convo.id, msg.id, t);
    setText("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col" role="complementary" aria-label="Thread">
      <div className="flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <CornerUpLeft size={15} aria-hidden style={{ color: "var(--st-accent-strong)" }} />
        <p className="flex-1 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Thread</p>
        {replies.length > 0 && (
          <span className="font-mono-technical text-[11px] font-bold text-[var(--st-text-2)]">{replies.length} replies</span>
        )}
        <button type="button" onClick={onClose} aria-label="Close thread"
          className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
          <X size={15} aria-hidden />
        </button>
      </div>

      <div className="flex items-center gap-2 border-b bg-[var(--st-surface-2)] px-3 py-2" style={{ borderColor: "var(--st-border)" }}>
        <span className="flex -space-x-1.5">
          {participants.slice(0, 5).map((id) => {
            const m = id === "me" ? undefined : memberById(id);
            return <Avatar key={id} name={m?.name ?? currentMember?.name ?? "You"} hue={m?.hue ?? 52} size={20} src={m?.avatarUrl} />;
          })}
        </span>
        <span className="text-[11.5px] font-semibold text-[var(--st-text-2)]">
          {participants.length} participant{participants.length === 1 ? "" : "s"} — replies stay out of the main channel
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3.5 py-3">
        <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Original message</p>
        <MessageRow msg={msg} convo={convo} />
        {replies.length > 0 && <p className="mt-2 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{replies.length} replies</p>}
        {replies.map((r) => (
          <MessageRow key={r.id} msg={r} convo={convo} showSender />
        ))}
      </div>

      <div className="border-t px-3 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <div className="flex items-end gap-1.5">
          <div className="relative min-w-0 flex-1">
            <textarea value={text} rows={1} onChange={(e) => {
              setText(e.target.value);
              const el = e.target as HTMLTextAreaElement;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
            }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Reply in thread…" aria-label="Thread reply input"
              className="t-anim block w-full resize-none rounded-[18px] border bg-[var(--st-surface-2)] px-4 py-2.5 text-[13.5px] leading-normal text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]"
              style={{ borderColor: "var(--st-border)", minHeight: 40, maxHeight: 110 }} />
          </div>
          <button type="button" aria-label="Send thread reply" onClick={send} disabled={!text.trim()}
            className={cx("t-anim grid h-10 w-10 shrink-0 place-items-center rounded-full text-white", !text.trim() && "opacity-40")}
            style={{ background: "var(--st-accent)" }}>
            <Send size={16} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================= forward message modal ================= */

export function ForwardModal({ open, onClose, convo, msgId }: { open: boolean; onClose: () => void; convo?: Conversation; msgId?: string }) {
  const { conversationList, forwardMessage } = useApp();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const msg = convo?.messages.find((m) => m.id === msgId);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matches = (c: Conversation) => convoTitle(c).toLowerCase().includes(needle) || lastText(c).toLowerCase().includes(needle);
    const eligible = conversationList.filter((c) => c.id !== convo?.id && !c.archived).filter(matches);
    return {
      dms: eligible.filter((c) => isDmConvo(c)),
      groupsChats: eligible.filter((c) => c.type === "group"),
      chans: eligible.filter((c) => c.type === "channel"),
    };
  }, [conversationList, q, convo]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const row = (c: Conversation) => (
    <button key={c.id} type="button" onClick={() => toggle(c.id)} aria-pressed={picked.includes(c.id)}
      className={cx("t-anim flex w-full items-center gap-2.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]")}
      style={{ borderColor: "var(--st-border)", background: picked.includes(c.id) ? "var(--st-accent-subtle)" : undefined }}>
      <ConvoAvatar convo={c} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{convoTitle(c)}</span>
        <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{lastText(c)}</span>
      </span>
      <span className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-full border")}
        style={{
          borderColor: picked.includes(c.id) ? "var(--st-accent)" : "var(--st-border)",
          background: picked.includes(c.id) ? "var(--st-accent)" : "transparent",
          color: "#fff",
        }}>
        {picked.includes(c.id) && <Check size={11} aria-hidden />}
      </span>
    </button>
  );

  return (
    <Modal open={open} onClose={() => { onClose(); setPicked([]); setQ(""); }} size="sm" title="Forward message"
      description={msg ? `Forward “${msg.text.slice(0, 48)}${msg.text.length > 48 ? "…" : ""}” to any chat, group or channel.` : "Pick a destination."}>
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations…" aria-label="Search conversations to forward to"
            className="h-10 w-full rounded-[var(--st-radius-ctl)] border pl-9 pr-3 text-[13px] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
        </div>
        <div className="max-h-[300px] overflow-y-auto rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
          {groups.dms.length > 0 && <SectionLabel>Direct messages</SectionLabel>}
          {groups.dms.map(row)}
          {groups.groupsChats.length > 0 && <SectionLabel>Groups</SectionLabel>}
          {groups.groupsChats.map(row)}
          {groups.chans.length > 0 && <SectionLabel>Channels</SectionLabel>}
          {groups.chans.map(row)}
          {groups.dms.length + groups.groupsChats.length + groups.chans.length === 0 && (
            <p className="px-3 py-6 text-center text-[12.5px] text-[var(--st-muted)]">Nothing matches “{q}”.</p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => { onClose(); setPicked([]); setQ(""); }}>Cancel</Btn>
          <Btn variant="primary" icon={<Send size={13} aria-hidden />} disabled={picked.length === 0 || !convo || !msgId}
            onClick={() => { if (convo && msgId) forwardMessage(convo.id, msgId, picked); setPicked([]); setQ(""); onClose(); }}>
            Forward{picked.length > 1 ? ` (${picked.length})` : ""}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

function lastText(c: Conversation): string {
  const m = c.messages[c.messages.length - 1];
  return m ? m.text.slice(0, 46) : "No messages yet";
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="sticky top-0 z-10 bg-[var(--st-surface-2)] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{children}</p>;
}

/* ================= member picker (multi-select) ================= */

export function MemberPicker({ excludeIds = [], picked, onToggle, placeholder = "Search members…" }: {
  excludeIds?: string[]; picked: string[]; onToggle: (id: string) => void; placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const list = members
    .filter((m) => !excludeIds.includes(m.id) && m.status === "active")
    .filter((m) => !needle || `${m.name} ${m.headline}`.toLowerCase().includes(needle))
    .slice(0, 12);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative">
        <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Search members"
          className="h-10 w-full rounded-[var(--st-radius-ctl)] border pl-9 pr-3 text-[13px] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
      </div>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((id) => {
            const m = memberById(id);
            return (
              <button key={id} type="button" onClick={() => onToggle(id)}
                className="t-anim flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11.5px] font-semibold"
                style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                <Avatar name={m?.name ?? "?"} hue={m?.hue ?? 200} size={16} />
                {m?.name.split(" ")[0] ?? "Member"}
                <X size={10} aria-hidden />
              </button>
            );
          })}
        </div>
      )}
      <div className="flex max-h-[240px] flex-col gap-0.5 overflow-y-auto rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
        {list.map((m) => (
          <button key={m.id} type="button" onClick={() => onToggle(m.id)} aria-pressed={picked.includes(m.id)}
            className="t-anim flex w-full items-center gap-2.5 border-b px-3 py-2 text-left last:border-0 hover:bg-[var(--st-surface-2)]"
            style={{ borderColor: "var(--st-border)" }}>
            <Avatar name={m.name} hue={m.hue} size={30} src={m.avatarUrl} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
              <span className="block truncate text-[11px] text-[var(--st-text-2)]">{m.headline}</span>
            </span>
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border"
              style={{
                borderColor: picked.includes(m.id) ? "var(--st-accent)" : "var(--st-border)",
                background: picked.includes(m.id) ? "var(--st-accent)" : "transparent",
                color: "#fff",
              }}>
              {picked.includes(m.id) && <Check size={11} aria-hidden />}
            </span>
          </button>
        ))}
        {list.length === 0 && <p className="px-3 py-5 text-center text-[12.5px] text-[var(--st-muted)]">No members match “{q}”.</p>}
      </div>
    </div>
  );
}

/* ================= create group modal (WhatsApp-style) ================= */

const GROUP_HUES = [25, 120, 175, 205, 260, 305, 335, 55];

export function CreateGroupModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (convoId: string) => void }) {
  const { createGroupChat, currentMember } = useApp();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hue, setHue] = useState(GROUP_HUES[0]);
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const close = () => {
    setTitle(""); setDescription(""); setPicked([]); setHue(GROUP_HUES[0]);
    onClose();
  };

  return (
    <Modal open={open} onClose={close} size="md" title="Create a group"
      description="WhatsApp-style group chat — everyone sees every message, admins manage the room.">
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full"
            style={{ background: `color-mix(in srgb, hsl(${hue} 80% 50%) 18%, var(--st-surface))`, color: `color-mix(in srgb, hsl(${hue} 80% 38%) 78%, var(--st-text))` }}>
            <Users size={20} aria-hidden />
          </span>
          <div className="flex flex-1 flex-wrap gap-1">
            {GROUP_HUES.map((h) => (
              <button key={h} type="button" onClick={() => setHue(h)} aria-label={`Colour ${h}`} aria-pressed={hue === h}
                className="t-anim h-6 w-6 rounded-full border-2"
                style={{ background: `hsl(${h} 70% 55%)`, borderColor: hue === h ? "var(--st-text)" : "transparent" }} />
            ))}
          </div>
        </div>
        <Field label="Group name" required>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Gala Volunteer Crew" />
        </Field>
        <Field label="Description">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this group for?" />
        </Field>
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold" style={{ color: "var(--st-text)" }}>
            <Users size={13} aria-hidden /> Add members ({picked.length})
          </p>
          <MemberPicker excludeIds={[currentMember?.id ?? ""]} picked={picked} onToggle={toggle} placeholder="Search members to add…" />
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="quiet" onClick={close}>Cancel</Btn>
        <Btn variant="primary" icon={<Users size={13} aria-hidden />} disabled={!title.trim()}
          onClick={() => {
            const id = createGroupChat(title.trim(), picked, { hue, description: description.trim() });
            close();
            onCreated?.(id);
          }}>
          Create group · {picked.length + 1} members
        </Btn>
      </div>
    </Modal>
  );
}

/* ================= create channel modal (Slack-style) ================= */

const CHANNEL_CATEGORIES: ChannelCategory[] = ["Official", "Community", "Careers", "Events", "Class years", "Causes", "Interests", "Marketplace", "Chapters", "Mentorship"];

export function CreateChannelModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (convoId: string) => void }) {
  const { createChannel } = useApp();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ChannelCategory>("Community");
  const [visibility, setVisibility] = useState<"public" | "private">("public");

  const clean = name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  const close = () => { setName(""); setDescription(""); onClose(); };

  return (
    <Modal open={open} onClose={close} size="md" title="Create a topic channel"
      description="Slack-style channel — open conversations alumni can discover in the topics directory.">
      <div className="flex flex-col gap-3.5">
        <Field label="Channel name" required>
          <div className="relative">
            <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>#</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. startup-founders" aria-label="Channel name"
              className="h-11 w-full rounded-[var(--st-radius-ctl)] border pl-8 pr-3 text-[13.5px] focus:border-[var(--st-accent)]"
              style={{ borderColor: "var(--st-border-strong)" }} />
          </div>
          {clean && <p className="mt-1 text-[11.5px] text-[var(--st-muted)]">Your channel will be <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>#{clean}</span></p>}
        </Field>
        <Field label="What is it about?">
          <TextInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One line shown in the topics directory" />
        </Field>
        <div>
          <p className="mb-1.5 text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Category</p>
          <div className="flex flex-wrap gap-1.5">
            {CHANNEL_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c}
                className="t-anim rounded-full border px-2.5 py-1 text-[11.5px] font-semibold"
                style={{
                  borderColor: category === c ? "var(--st-accent)" : "var(--st-border)",
                  background: category === c ? "var(--st-accent-subtle)" : "var(--st-surface)",
                  color: category === c ? "var(--st-accent-strong)" : "var(--st-text-2)",
                }}>
                {c}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Visibility</p>
          <div className="flex gap-2">
            {([["public", "Public — listed in the topics directory, anyone joins"], ["private", "Private — invite-only, hidden from the directory"]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setVisibility(v)} aria-pressed={visibility === v}
                className="t-anim flex flex-1 items-start gap-2 rounded-[var(--st-radius-ctl)] border p-2.5 text-left"
                style={{
                  borderColor: visibility === v ? "var(--st-accent)" : "var(--st-border)",
                  background: visibility === v ? "var(--st-accent-subtle)" : "var(--st-surface)",
                }}>
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border"
                  style={{ borderColor: visibility === v ? "var(--st-accent)" : "var(--st-border)", background: visibility === v ? "var(--st-accent)" : "transparent", color: "#fff" }}>
                  {visibility === v && <Check size={11} aria-hidden />}
                </span>
                <span className="text-[11.5px] font-semibold leading-snug" style={{ color: "var(--st-text-2)" }}>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="quiet" onClick={close}>Cancel</Btn>
        <Btn variant="primary" icon={<Hash size={13} aria-hidden />} disabled={!clean}
          onClick={() => {
            const id = createChannel(clean, { description: description.trim(), category, visibility });
            close();
            onCreated?.(id);
          }}>
          Create channel
        </Btn>
      </div>
    </Modal>
  );
}

/* ================= add members modal (group) ================= */

export function AddMembersModal({ open, onClose, convo }: { open: boolean; onClose: () => void; convo?: Conversation }) {
  const { addGroupMembers, currentMember } = useApp();
  const [picked, setPicked] = useState<string[]>([]);
  if (!convo) return null;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <Modal open={open} onClose={() => { onClose(); setPicked([]); }} size="sm" title="Add members"
      description={`New members get the group history and a “you were added” note.`}>
      <MemberPicker excludeIds={[...(convo.memberIds ?? []), currentMember?.id ?? ""]} picked={picked} onToggle={toggle} placeholder="Search members to add…" />
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="quiet" onClick={() => { onClose(); setPicked([]); }}>Cancel</Btn>
        <Btn variant="primary" icon={<UserPlus size={13} aria-hidden />} disabled={picked.length === 0}
          onClick={() => { addGroupMembers(convo.id, picked); setPicked([]); onClose(); }}>
          Add{picked.length > 1 ? ` ${picked.length} members` : ""}
        </Btn>
      </div>
    </Modal>
  );
}

/* ================= WhatsApp-style group info rail ================= */

export function GroupInfoRail({ convo, onClose }: { convo: Conversation; onClose?: () => void }) {
  const { navigate, setConvoMuted, leaveGroupChat, updateGroupChat, removeGroupMember, toggleGroupAdmin, toggleStarMessage, togglePinMessage, toast, currentMember, groupList } = useApp();
  const [addOpen, setAddOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(convo.title ?? "");
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState(convo.description ?? "");
  const [lightbox, setLightbox] = useState<{ url: string; caption?: string } | null>(null);

  const isAdmin = convo.adminIds?.includes("me") || convo.adminIds?.includes(currentMember?.id ?? "");
  const memberIds = convo.memberIds ?? [];
  const images = convo.messages.filter((m) => m.kind === "image" && !m.deleted);
  const files = convo.messages.filter((m) => m.kind === "file" && !m.deleted);
  const starred = convo.messages.filter((m) => m.starred && !m.deleted);
  const pinned = convo.messages.filter((m) => m.pinned && !m.deleted);
  const linkedGroup = convo.groupId ? groupList.find((g) => g.id === convo.groupId) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto" role="complementary" aria-label="Group info">
      <div className="flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <p className="flex-1 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Group info</p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close group info"
            className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <X size={15} aria-hidden />
          </button>
        )}
      </div>

      {/* identity card */}
      <div className="flex flex-col items-center gap-2 border-b px-4 py-5 text-center" style={{ borderColor: "var(--st-border)" }}>
        <ConvoAvatar convo={convo} size={72} />
        {editingName ? (
          <div className="flex w-full items-center gap-1.5">
            <TextInput autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} aria-label="Group name" />
            <Btn variant="primary" size="sm" icon={<Check size={13} aria-hidden />} aria-label="Save name"
              onClick={() => { updateGroupChat(convo.id, { title: nameDraft.trim() || convo.title }); setEditingName(false); toast("success", "Group name updated"); }} />
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-[16px] font-bold" style={{ color: "var(--st-text)" }}>
            {convo.title}
            {isAdmin && (
              <button type="button" aria-label="Edit group name" onClick={() => { setNameDraft(convo.title ?? ""); setEditingName(true); }}
                className="t-anim grid h-7 w-7 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                <Pencil size={12} aria-hidden />
              </button>
            )}
          </p>
        )}
        {editingDesc ? (
          <div className="flex w-full items-start gap-1.5">
            <Textarea autoFocus rows={2} value={descDraft} onChange={(e) => setDescDraft(e.target.value)} aria-label="Group description" />
            <Btn variant="primary" size="sm" icon={<Check size={13} aria-hidden />} aria-label="Save description"
              onClick={() => { updateGroupChat(convo.id, { description: descDraft.trim() }); setEditingDesc(false); toast("success", "Description updated"); }} />
          </div>
        ) : (
          <button type="button" onClick={() => isAdmin && setEditingDesc(true)}
            className="max-w-[260px] text-[12.5px] leading-snug text-[var(--st-text-2)]">
            {convo.description || (isAdmin ? "Add a description…" : "No description")}
          </button>
        )}
        {/* row rule: members · created-by and topic share one wrapped row */}
        <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-[11.5px] text-[var(--st-muted)]">
          <span>{memberIds.length + 1} members</span>
          <span aria-hidden>·</span>
          <span>created {convo.createdAt} by {memberById(convo.createdById ?? "")?.name.split(" ")[0] ?? "—"}</span>
          {convo.topic && <Pill tone="accent" dot>{convo.topic}</Pill>}
        </p>
      </div>

      {/* linked website group — this chat IS the group's room */}
      {linkedGroup && (
        <RailAction icon={<ExternalLink size={14} aria-hidden />} label={`Website group · ${linkedGroup.name}`}
          trailing={<ChevronDown size={13} aria-hidden className="-rotate-90 text-[var(--st-muted)]" />}
          onClick={() => navigate(`/network/groups/${linkedGroup.id}`)} />
      )}

      {/* invite link */}
      <RailAction icon={<Link2 size={14} aria-hidden />} label="Invite via link"
        trailing={<span className="font-mono-technical text-[10.5px] text-[var(--st-muted)]">ruaa.chat/{convo.inviteCode ?? convo.id}</span>}
        onClick={() => { try { void navigator.clipboard?.writeText(`https://ruaa.chat/${convo.inviteCode ?? convo.id}`); } catch { /* prototype */ } toast("success", "Invite link copied — anyone with alumni email can join"); }} />

      {/* members */}
      <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
        <p className="flex items-center gap-2 px-4 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
          <Users size={11} aria-hidden /> {memberIds.length + 1} members
        </p>
        <div className="flex max-h-[220px] flex-col gap-0.5 overflow-y-auto px-2 pb-2">
          {/* me first */}
          <div className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5">
            <Avatar name={currentMember?.name ?? "You"} hue={currentMember?.hue ?? 52} size={32} src={currentMember?.avatarUrl} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>You</span>
              <span className="block truncate text-[11px] text-[var(--st-muted)]">{currentMember?.headline}</span>
            </span>
            {isAdmin && <Pill tone="accent">admin</Pill>}
          </div>
          {memberIds.map((id) => {
            const m = memberById(id);
            if (!m) return null;
            const memberIsAdmin = convo.adminIds?.includes(id);
            return (
              <div key={id} className="group flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 hover:bg-[var(--st-surface-2)]">
                <button type="button" onClick={() => navigate(`/member/${id}`)} className="t-anim flex min-w-0 flex-1 items-center gap-2.5 text-left">
                  <Avatar name={m.name} hue={m.hue} size={32} src={m.avatarUrl} />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                    <span className="block truncate text-[11px] text-[var(--st-muted)]">{m.headline}</span>
                  </span>
                </button>
                {memberIsAdmin && <Pill tone="accent">admin</Pill>}
                {isAdmin && (
                  <Menu width={190} trigger={
                    <button type="button" aria-label={`Options for ${m.name}`} className="t-anim grid h-7 w-7 place-items-center rounded-full text-[var(--st-text-2)] opacity-0 hover:bg-[var(--st-surface-2)] group-hover:opacity-100 max-md:opacity-100">
                      <X size={12} aria-hidden />
                    </button>
                  }>
                    {(close) => (<>
                      <MenuItem icon={<Users size={14} />} onClick={() => { toggleGroupAdmin(convo.id, id); close(); }}>
                        {memberIsAdmin ? "Dismiss as admin" : "Make admin"}
                      </MenuItem>
                      <MenuItem danger icon={<X size={14} />} onClick={() => { removeGroupMember(convo.id, id); close(); }}>Remove from group</MenuItem>
                    </>)}
                  </Menu>
                )}
              </div>
            );
          })}
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setAddOpen(true)}
            className="t-anim flex items-center gap-2.5 px-4 py-2.5 text-[12.5px] font-bold"
            style={{ color: "var(--st-accent-strong)" }}>
            <UserPlus size={14} aria-hidden /> Add members
          </button>
        )}
      </div>

      {/* media · files · pinned · saved — layered disclosures (layer rule) */}
      <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
        <RailDisclosure icon={<ImageIcon size={14} aria-hidden />} label="Media" value={`${images.length} photos`} emptyNote="No photos shared yet — drop one in the composer.">
          <div className="grid grid-cols-3 gap-1 p-1">
            {images.map((m) => (
              <img key={m.id} src={m.image?.url} alt={m.image?.caption ?? "Shared photo"} title={`${m.image?.caption ?? "Photo"} · ${m.day} ${m.at}`}
                className="h-[72px] w-full cursor-zoom-in rounded-[8px] object-cover" style={{ borderColor: "var(--st-border)" }}
                onClick={() => setLightbox({ url: m.image?.url ?? "", caption: m.image?.caption })} />
            ))}
          </div>
        </RailDisclosure>
        <RailDisclosure icon={<FileText size={14} aria-hidden />} label="Files" value={`${files.length} shared`} emptyNote="No files yet — attach one from the composer.">
          {files.map((m) => (
            <button key={m.id} type="button" onClick={() => navigate(`/messaging?c=${convo.id}`)}
              className="t-anim flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left hover:bg-[var(--st-surface-2)]">
              <FileText size={15} aria-hidden className="shrink-0 text-[var(--st-accent-strong)]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{m.file?.name ?? "Document"}</span>
                <span className="block text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
              </span>
            </button>
          ))}
        </RailDisclosure>
        <RailDisclosure icon={<Pin size={14} aria-hidden />} label="Pinned" value={`${pinned.length} messages`} hideWhenEmpty emptyNote="Nothing pinned — pin a message from its hover actions.">
          {pinned.map((m) => {
            const s = senderMemberOf(m.fromId);
            return (
              <div key={m.id} className="flex items-start gap-2 rounded-[10px] border p-2" style={{ borderColor: "var(--st-border)" }}>
                <span className="mt-0.5 shrink-0"><Avatar name={s?.name ?? "You"} hue={s?.hue ?? 52} size={22} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[11.5px] font-bold" style={{ color: "var(--st-text)" }}>{s?.name ?? "You"}</span>
                    <span className="text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
                  </span>
                  <span className="mt-0.5 block line-clamp-2 text-[12px] leading-snug text-[var(--st-text-2)]">{m.text}</span>
                </span>
                <button type="button" onClick={() => togglePinMessage(convo.id, m.id)} aria-label="Unpin message"
                  className="t-anim grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--st-muted)] hover:bg-[var(--st-surface-2)]">
                  <X size={11} aria-hidden />
                </button>
              </div>
            );
          })}
        </RailDisclosure>
        <RailDisclosure icon={<Star size={14} aria-hidden />} label="Saved" value={`${starred.length}`} hideWhenEmpty emptyNote="Star messages to keep them for later.">
          {starred.map((m) => {
            const s = senderMemberOf(m.fromId);
            return (
              <div key={m.id} className="flex items-start gap-2 rounded-[10px] px-2 py-1.5 hover:bg-[var(--st-surface-2)]">
                <span className="mt-0.5 shrink-0"><Avatar name={s?.name ?? "You"} hue={s?.hue ?? 52} size={22} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block line-clamp-2 text-[12px] leading-snug text-[var(--st-text-2)]">{m.text}</span>
                  <span className="block text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
                </span>
                <button type="button" onClick={() => toggleStarMessage(convo.id, m.id)} aria-label="Remove from saved"
                  className="t-anim grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--st-muted)] hover:bg-[var(--st-surface-2)]">
                  <X size={11} aria-hidden />
                </button>
              </div>
            );
          })}
        </RailDisclosure>
      </div>

      {/* settings */}
      <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
        <button type="button" onClick={() => setConvoMuted(convo.id, !convo.muted)}
          className="t-anim flex w-full items-center gap-2.5 px-4 py-3 text-left hover:bg-[var(--st-surface-2)]">
          {convo.muted ? <BellOff size={15} aria-hidden className="text-[var(--st-text-2)]" /> : <Bell size={15} aria-hidden className="text-[var(--st-text-2)]" />}
          <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{convo.muted ? "Unmute notifications" : "Mute notifications"}</span>
          <span className="ml-auto text-[11.5px] text-[var(--st-muted)]">{convo.muted ? "muted" : "on"}</span>
        </button>
        {isAdmin && (
          <button type="button" onClick={() => { updateGroupChat(convo.id, { announcement: !convo.announcement }); toast("success", convo.announcement ? "Everyone can post now" : "Announcement mode on — only admins can post"); }}
            className="t-anim flex w-full items-center gap-2.5 px-4 py-3 text-left hover:bg-[var(--st-surface-2)]">
            <Megaphone size={15} aria-hidden className="text-[var(--st-text-2)]" />
            <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Announcement group</span>
            <span className="ml-auto">
              <span className="relative inline-block h-5 w-9 rounded-full transition-colors"
                style={{ background: convo.announcement ? "var(--st-accent)" : "var(--st-border-strong)" }}>
                <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all" style={{ left: convo.announcement ? 18 : 2 }} />
              </span>
            </span>
          </button>
        )}
      </div>

      {/* leave */}
      <button type="button" onClick={() => leaveGroupChat(convo.id)}
        className="t-anim flex items-center gap-2.5 px-4 py-3.5 text-left hover:bg-[var(--st-surface-2)]"
        style={{ color: "var(--st-danger)" }}>
        <LogOut size={15} aria-hidden /> Leave group
      </button>

      <AddMembersModal open={addOpen} onClose={() => setAddOpen(false)} convo={convo} />
      <PhotoLightbox open={!!lightbox} onClose={() => setLightbox(null)} url={lightbox?.url ?? ""}
        caption={lightbox?.caption} meta={`From ${convo.title ?? "this group"} · shared media`} />
    </div>
  );
}

/* ================= Slack-style channel about rail ================= */

export function ChannelAboutRail({ convo, onClose }: { convo: Conversation; onClose?: () => void }) {
  const { navigate, setConvoMuted, leaveChannel, joinChannel, setChannelTopic, toggleStarMessage, togglePinMessage, currentMember, toast } = useApp();
  const [editingTopic, setEditingTopic] = useState(false);
  const [topicDraft, setTopicDraft] = useState(convo.topic ?? "");
  const isFounder = convo.createdById === "me" || convo.createdById === currentMember?.id;
  const memberIds = convo.memberIds ?? [];
  const files = convo.messages.filter((m) => m.kind === "file" && !m.deleted);
  const starred = convo.messages.filter((m) => m.starred && !m.deleted);
  const pinned = convo.messages.filter((m) => m.pinned && !m.deleted);
  const shared = convo.messages.filter((m) => m.kind === "shared" && !m.deleted);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto" role="complementary" aria-label="Channel info">
      <div className="flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
        <p className="flex-1 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Channel details</p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close channel details"
            className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <X size={15} aria-hidden />
          </button>
        )}
      </div>

      <div className="flex flex-col items-center gap-2 border-b px-4 py-5 text-center" style={{ borderColor: "var(--st-border)" }}>
        <ConvoAvatar convo={convo} size={72} />
        <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>#{convo.title}</p>
        <p className="max-w-[260px] text-[12.5px] leading-snug text-[var(--st-text-2)]">{convo.description || "No description yet."}</p>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <Pill tone="accent">{convo.category}</Pill>
          <Pill tone="neutral">{convo.visibility === "private" ? "Private" : "Public"}</Pill>
          {convo.announcement && <Pill tone="warning" dot>Announcements</Pill>}
        </div>
        <p className="text-[11.5px] text-[var(--st-muted)]">
          {memberIds.length + (convo.joined ? 1 : 0)} members · created {convo.createdAt} by {memberById(convo.createdById ?? "")?.name.split(" ")[0] ?? "—"}
        </p>
      </div>

      {/* topic */}
      <div className="border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
        <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
          <MessageSquare size={11} aria-hidden /> Topic
        </p>
        {editingTopic ? (
          <div className="mt-1.5 flex items-center gap-1.5">
            <TextInput autoFocus value={topicDraft} onChange={(e) => setTopicDraft(e.target.value)} placeholder="Set a topic line…" aria-label="Channel topic" />
            <Btn variant="primary" size="sm" icon={<Check size={13} aria-hidden />} aria-label="Save topic"
              onClick={() => { setChannelTopic(convo.id, topicDraft.trim()); setEditingTopic(false); }} />
          </div>
        ) : (
          <button type="button" onClick={() => isFounder && setEditingTopic(true)}
            className="mt-1 flex w-full items-center gap-1.5 text-left">
            <span className="flex-1 text-[12.5px] font-semibold leading-snug" style={{ color: "var(--st-text)" }}>
              {convo.topic || (isFounder ? "Set a topic… (try /topic in the composer)" : "No topic set")}
            </span>
            {isFounder && <Pencil size={11} aria-hidden className="text-[var(--st-muted)]" />}
          </button>
        )}
      </div>

      {/* members */}
      <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
        <p className="flex items-center gap-2 px-4 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
          <Users size={11} aria-hidden /> {memberIds.length + (convo.joined ? 1 : 0)} members
        </p>
        <div className="flex max-h-[220px] flex-col gap-0.5 overflow-y-auto px-2 pb-2">
          {convo.joined && (
            <div className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5">
              <Avatar name={currentMember?.name ?? "You"} hue={currentMember?.hue ?? 52} size={30} src={currentMember?.avatarUrl} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>You</span>
                <span className="block truncate text-[11px] text-[var(--st-muted)]">joined</span>
              </span>
              {isFounder && <Pill tone="accent">founder</Pill>}
            </div>
          )}
          {memberIds.map((id) => {
            const m = memberById(id);
            if (!m) return null;
            return (
              <button key={id} type="button" onClick={() => navigate(`/member/${id}`)}
                className="t-anim flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left hover:bg-[var(--st-surface-2)]">
                <Avatar name={m.name} hue={m.hue} size={30} src={m.avatarUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                  <span className="block truncate text-[11px] text-[var(--st-muted)]">{m.headline}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* pinned — layered disclosure (layer rule) */}
      {pinned.length > 0 && (
        <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
          <RailDisclosure icon={<Pin size={14} aria-hidden />} label="Pinned" value={`${pinned.length} messages`}>
            {pinned.map((m) => {
              const s = senderMemberOf(m.fromId);
              return (
                <div key={m.id} className="flex items-start gap-2 rounded-[10px] border p-2" style={{ borderColor: "var(--st-border)" }}>
                  <span className="mt-0.5 shrink-0"><Avatar name={s?.name ?? "You"} hue={s?.hue ?? 52} size={22} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[11.5px] font-bold" style={{ color: "var(--st-text)" }}>{s?.name ?? "You"}</span>
                      <span className="text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
                    </span>
                    <span className="mt-0.5 block line-clamp-2 text-[12px] leading-snug text-[var(--st-text-2)]">{m.text}</span>
                  </span>
                  <button type="button" onClick={() => togglePinMessage(convo.id, m.id)} aria-label="Unpin"
                    className="t-anim grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                    <X size={11} aria-hidden />
                  </button>
                </div>
              );
            })}
          </RailDisclosure>
        </div>
      )}

      {/* files · shared objects · saved — layered disclosures (layer rule) */}
      <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
        <RailDisclosure icon={<FileText size={14} aria-hidden />} label="Files" value={`${files.length} shared`} emptyNote="No files yet — attach one from the composer.">
          {files.map((m) => (
            <button key={m.id} type="button" onClick={() => navigate(`/messaging?c=${convo.id}`)}
              className="t-anim flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left hover:bg-[var(--st-surface-2)]">
              <FileText size={15} aria-hidden className="shrink-0 text-[var(--st-accent-strong)]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{m.file?.name ?? "Document"}</span>
                <span className="block text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
              </span>
            </button>
          ))}
        </RailDisclosure>
        <RailDisclosure icon={<Link2 size={14} aria-hidden />} label="Shared objects" value={`${shared.length} cards`} hideWhenEmpty emptyNote="No shared objects yet — share a job, event or document.">
          {shared.map((m) => (
            <button key={m.id} type="button" onClick={() => navigate(`/messaging?c=${convo.id}`)}
              className="t-anim flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left hover:bg-[var(--st-surface-2)]">
              <Link2 size={15} aria-hidden className="shrink-0 text-[var(--st-accent-strong)]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{m.shared?.note ?? m.text}</span>
                <span className="block text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
              </span>
            </button>
          ))}
        </RailDisclosure>
        <RailDisclosure icon={<Star size={14} aria-hidden />} label="Saved messages" value={`${starred.length}`} hideWhenEmpty emptyNote="Star messages to keep them for later.">
          {starred.map((m) => (
            <button key={m.id} type="button" onClick={() => navigate(`/messaging?c=${convo.id}`)}
              className="t-anim flex w-full items-start gap-2.5 rounded-[10px] px-2 py-1.5 text-left hover:bg-[var(--st-surface-2)]">
              <span className="mt-0.5 shrink-0">{(() => { const s = senderMemberOf(m.fromId); return <Avatar name={s?.name ?? "You"} hue={s?.hue ?? 52} size={22} />; })()}</span>
              <span className="min-w-0 flex-1">
                <span className="block line-clamp-2 text-[12px] leading-snug text-[var(--st-text-2)]">{m.text}</span>
                <span className="block text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
              </span>
            </button>
          ))}
        </RailDisclosure>
      </div>

      {/* settings */}
      {convo.joined && (
        <div className="border-b" style={{ borderColor: "var(--st-border)" }}>
          <button type="button" onClick={() => setConvoMuted(convo.id, !convo.muted)}
            className="t-anim flex w-full items-center gap-2.5 px-4 py-3 text-left hover:bg-[var(--st-surface-2)]">
            {convo.muted ? <BellOff size={15} aria-hidden className="text-[var(--st-text-2)]" /> : <Bell size={15} aria-hidden className="text-[var(--st-text-2)]" />}
            <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{convo.muted ? "Unmute channel" : "Mute channel"}</span>
            <span className="ml-auto text-[11.5px] text-[var(--st-muted)]">{convo.muted ? "muted" : "on"}</span>
          </button>
          <button type="button" onClick={() => { leaveChannel(convo.id); toast("info", "You left the channel — find it again in the topics directory"); }}
            className="t-anim flex w-full items-center gap-2.5 px-4 py-3.5 text-left hover:bg-[var(--st-surface-2)]"
            style={{ color: "var(--st-danger)" }}>
            <LogOut size={15} aria-hidden /> Leave channel
          </button>
        </div>
      )}
      {!convo.joined && (
        <div className="px-4 py-4">
          <Btn variant="primary" className="w-full" icon={<Hash size={14} aria-hidden />} onClick={() => joinChannel(convo.id)}>
            Join #{convo.title}
          </Btn>
        </div>
      )}

      {starred.length > 0 && (
        <div className="flex flex-col gap-0.5 px-2 pb-3">
          <p className="flex items-center gap-2 px-2 pb-1 pt-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
            <Star size={11} aria-hidden /> Saved for later
          </p>
          {starred.slice(0, 4).map((m) => (
            <div key={m.id} className="flex items-start gap-2 rounded-[10px] px-2 py-1.5 hover:bg-[var(--st-surface-2)]">
              <span className="mt-0.5 shrink-0">{(() => { const s = senderMemberOf(m.fromId); return <Avatar name={s?.name ?? "You"} hue={s?.hue ?? 52} size={22} />; })()}</span>
              <span className="min-w-0 flex-1">
                <span className="block line-clamp-2 text-[12px] leading-snug" style={{ color: "var(--st-text-2)" }}>{m.text}</span>
                <span className="block text-[10.5px] text-[var(--st-muted)]">{m.day} · {m.at}</span>
              </span>
              <button type="button" onClick={() => toggleStarMessage(convo.id, m.id)} aria-label="Remove from saved"
                className="t-anim grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--st-muted)] hover:bg-[var(--st-surface-2)]">
                <X size={11} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= small shared rows ================= */

/** Layer rule: a rail row that expands its detail inline (progressive disclosure)
 *  instead of stacking every item in the rail. Click toggles; chevron rotates. */
function RailDisclosure({ icon, label, value, children, emptyNote, hideWhenEmpty }: {
  icon: React.ReactNode; label: string; value: string; children: React.ReactNode; emptyNote?: string; hideWhenEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const count = parseInt(value, 10) || 0;
  if (hideWhenEmpty && count === 0) return null;
  return (
    <div className="border-b last:border-b-0" style={{ borderColor: "var(--st-border)" }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="t-anim flex min-h-10 w-full items-center gap-2.5 px-4 py-1.5 text-left hover:bg-[var(--st-surface-2)]">
        <span aria-hidden className="shrink-0 text-[var(--st-text-2)]">{icon}</span>
        <span className="flex-1 text-[12.5px] font-semibold" style={{ color: "var(--st-text-2)" }}>{label}</span>
        <span className="text-[11.5px] text-[var(--st-muted)]">{value}</span>
        <ChevronDown size={12} aria-hidden className={cx("t-anim shrink-0 text-[var(--st-muted)]", open && "rotate-180")} />
      </button>
      {open && (
        <div className="anim-pop flex max-h-[240px] flex-col gap-0.5 overflow-y-auto px-2.5 pb-2.5">
          {count === 0 && emptyNote && <p className="px-2 py-3 text-center text-[11.5px] text-[var(--st-muted)]">{emptyNote}</p>}
          {count > 0 && children}
        </div>
      )}
    </div>
  );
}

function RailAction({ icon, label, trailing, onClick }: { icon: React.ReactNode; label: string; trailing?: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="t-anim flex w-full items-center gap-2.5 border-b px-4 py-3 text-left hover:bg-[var(--st-surface-2)]"
      style={{ borderColor: "var(--st-border)" }}>
      <span aria-hidden className="shrink-0 text-[var(--st-text-2)]">{icon}</span>
      <span className="min-w-0 flex-1 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{label}</span>
      {trailing}
      <Copy size={13} aria-hidden className="ml-1 shrink-0 text-[var(--st-muted)]" />
    </button>
  );
}
