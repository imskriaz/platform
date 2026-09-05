"use client";

/* Topics directory — Slack "Browse channels" for the alumni network,
   plus a My-groups tab for the WhatsApp-style group chats. */

import React, { useMemo, useState } from "react";
import { BellOff, Check, Hash, Megaphone, MessageSquare, Plus, Search, Sparkles, Users, X, Pin, ArrowUpRight } from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, EmptyState, Pill, cx } from "./ui";
import { memberById } from "./data";
import { ConvoAvatar, lastMessagePreview } from "./chat";
import { CreateChannelModal, CreateGroupModal } from "./chat-panels";
import { SiteShell } from "./site-shell";
import type { ChannelCategory, Conversation } from "./types";

const ALL_CATEGORIES: (ChannelCategory | "All")[] = ["All", "Official", "Community", "Careers", "Events", "Class years", "Causes", "Interests", "Marketplace", "Chapters", "Mentorship"];

export function TopicsDirectoryScreen() {
  const { conversationList, navigate, joinChannel, leaveChannel, currentMember, unreadMessages, mentionUnread } = useApp();
  const [tab, setTab] = useState<"topics" | "groups">("topics");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<ChannelCategory | "All">("All");
  const [joinedOnly, setJoinedOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);

  const channels = conversationList.filter((c) => c.type === "channel");
  const groups = conversationList.filter((c) => c.type === "group");

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(() => channels
    .filter((c) => c.visibility !== "private" || c.joined)
    .filter((c) => (joinedOnly ? c.joined : true))
    .filter((c) => category === "All" || c.category === category)
    .filter((c) => !needle || `${c.title} ${c.description} ${c.topic}`.toLowerCase().includes(needle))
    .sort((a, b) => (b.joined ? 1 : 0) - (a.joined ? 1 : 0) || (b.messages.length) - (a.messages.length)), [channels, joinedOnly, category, needle]);

  const groupsFiltered = useMemo(() => groups
    .filter((c) => !needle || `${c.title} ${c.description}`.toLowerCase().includes(needle)), [groups, needle]);

  const totalMessages = conversationList.reduce((s, c) => s + c.messages.length, 0);
  const joinedCount = channels.filter((c) => c.joined).length;

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        {/* header */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>Topics directory</h1>
            <p className="mt-0.5 max-w-[560px] text-[13px] leading-relaxed text-[var(--st-text-2)]">
              The alumni commons — Slack-style channels for every interest, class year and chapter. Join a topic, browse the history, and only then commit to the pings.
            </p>
          </div>
          <div className="flex gap-2">
            <Btn variant="secondary" size="sm" icon={<Users size={13} aria-hidden />} onClick={() => setGroupOpen(true)}>New group</Btn>
            <Btn variant="primary" size="sm" icon={<Hash size={13} aria-hidden />} onClick={() => setCreateOpen(true)}>New channel</Btn>
          </div>
        </div>

        {/* stat band */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--st-radius-card)] border sm:grid-cols-4"
          style={{ borderColor: "var(--st-border)", background: "var(--st-border)" }}>
          {[
            { label: "Public channels", value: channels.filter((c) => c.visibility !== "private").length, icon: <Hash size={14} aria-hidden /> },
            { label: "You joined", value: joinedCount, icon: <Check size={14} aria-hidden /> },
            { label: "Group chats", value: groups.length, icon: <Users size={14} aria-hidden /> },
            { label: "Messages flowing", value: totalMessages.toLocaleString(), icon: <MessageSquare size={14} aria-hidden /> },
          ].map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-2.5 p-3.5" style={{ background: "var(--st-surface)" }}>
              <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{s.icon}{s.label}</span>
              <span className="font-mono-technical shrink-0 text-[18px] font-bold" style={{ color: "var(--st-text)" }}>{s.value}</span>
            </div>
          ))}
        </div>

        {/* tabs + toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex gap-1.5 rounded-full p-1" style={{ background: "var(--st-surface-2)" }}>
            {([["topics", "Topic channels", channels.length], ["groups", `My groups`, groups.length]] as const).map(([key, label, count]) => (
              <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key}
                className={cx("t-anim flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-bold")}
                style={tab === key
                  ? { background: "var(--st-surface)", color: "var(--st-accent-strong)", boxShadow: "var(--st-shadow)" }
                  : { color: "var(--st-text-2)" }}>
                {label}
                <span className="font-mono-technical text-[10.5px] opacity-70">{count}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "topics" ? "Search channels, topics, purposes…" : "Search groups…"} aria-label="Search directory"
              className="h-10 w-full rounded-full border bg-[var(--st-surface)] pl-9 pr-3 text-[13px] font-medium text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]"
              style={{ borderColor: "var(--st-border)" }} />
          </div>
          {tab === "topics" && (
            <button type="button" onClick={() => setJoinedOnly((v) => !v)} aria-pressed={joinedOnly}
              className={cx("t-anim flex items-center gap-1.5 rounded-full border px-3 py-2 text-[12px] font-bold")}
              style={{
                borderColor: joinedOnly ? "var(--st-accent)" : "var(--st-border)",
                background: joinedOnly ? "var(--st-accent-subtle)" : "var(--st-surface)",
                color: joinedOnly ? "var(--st-accent-strong)" : "var(--st-text-2)",
              }}>
              <Check size={12} aria-hidden /> Joined only
            </button>
          )}
          {(unreadMessages > 0 || mentionUnread > 0) && (
            <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => navigate("/messaging")}>
              Open messaging{unreadMessages > 0 ? ` · ${unreadMessages}` : ""}{mentionUnread > 0 ? ` · @${mentionUnread}` : ""}
            </Btn>
          )}
        </div>

        {/* category chips (topics tab) */}
        {tab === "topics" && (
          <div className="flex flex-wrap gap-1.5">
            {ALL_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c}
                className={cx("t-anim rounded-full border px-2.5 py-1 text-[11.5px] font-semibold")}
                style={{
                  borderColor: category === c ? "var(--st-accent)" : "var(--st-border)",
                  background: category === c ? "var(--st-accent-subtle)" : "var(--st-surface)",
                  color: category === c ? "var(--st-accent-strong)" : "var(--st-text-2)",
                }}>
                {c}
              </button>
            ))}
          </div>
        )}

        {/* channel grid */}
        {tab === "topics" ? (
          filtered.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((c) => <ChannelCard key={c.id} convo={c} onOpen={() => navigate(`/messaging?c=${c.id}`)} onJoin={() => joinChannel(c.id)} />)}
            </div>
          ) : (
            <EmptyState icon={<Hash size={26} aria-hidden />} title="No channels match"
              body={`Nothing in ${category === "All" ? "the directory" : category} matches “${q}”. Try another category — or start the channel yourself.`}
              action={<Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setCreateOpen(true)}>Create this channel</Btn>} />
          )
        ) : groupsFiltered.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {groupsFiltered.map((g) => <GroupCard key={g.id} convo={g} onOpen={() => navigate(`/messaging?c=${g.id}`)} />)}
          </div>
        ) : (
          <EmptyState icon={<Users size={26} aria-hidden />} title="No groups match"
            body="Your crews live here — reunion planning, chapter cores, volunteer drives."
            action={<Btn variant="primary" size="sm" icon={<Users size={13} aria-hidden />} onClick={() => setGroupOpen(true)}>Start a group</Btn>} />
        )}

        {/* how it works */}
        <div className="grid grid-cols-1 gap-3 rounded-[var(--st-radius-card)] border p-4 sm:grid-cols-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          {[
            { icon: <Hash size={15} aria-hidden />, title: "Channels are open", body: "Anyone can browse public channel history before joining — no cold invites." },
            { icon: <Users size={15} aria-hidden />, title: "Groups are curated", body: "WhatsApp-style crews where everyone knows everyone; admins manage membership." },
            { icon: <Megaphone size={15} aria-hidden />, title: "Announcement rooms", body: "Board circulars and official notices — admins post, everyone reads." },
          ].map((f) => (
            <div key={f.title} className="flex gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>{f.icon}</span>
              <span>
                <span className="block text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{f.title}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-[var(--st-text-2)]">{f.body}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <CreateChannelModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={(id) => navigate(`/messaging?c=${id}`)} />
      <CreateGroupModal open={groupOpen} onClose={() => setGroupOpen(false)} onCreated={(id) => navigate(`/messaging?c=${id}`)} />
    </SiteShell>
  );
}

/* ================= channel card ================= */

function ChannelCard({ convo, onOpen, onJoin }: { convo: Conversation; onOpen: () => void; onJoin: () => void }) {
  const { leaveChannel, currentMember } = useApp();
  const memberCount = (convo.memberIds ?? []).length + (convo.joined ? 1 : 0);
  const mentionCount = convo.messages.filter((m) => !m.read && m.mentions?.includes(currentMember?.id ?? "__none__")).length;
  const pinnedCount = convo.messages.filter((m) => m.pinned).length;
  const last = convo.messages[convo.messages.length - 1];
  const lastSender = last ? memberById(last.fromId) : undefined;

  return (
    <div className="group flex flex-col gap-3 rounded-[var(--st-radius-card)] border p-4 transition-shadow hover:shadow-[var(--st-shadow-md)]"
      style={{ borderColor: convo.joined ? "var(--st-border)" : "var(--st-border)", background: "var(--st-surface)" }}>
      <div className="flex items-start gap-3">
        <ConvoAvatar convo={convo} size={44} />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-bold" style={{ color: "var(--st-link)" }}>#{convo.title}</span>
            {convo.announcement && <Megaphone size={12} aria-hidden style={{ color: "var(--st-accent-strong)" }} />}
          </span>
          <span className="mt-0.5 block line-clamp-2 text-[12.5px] leading-snug text-[var(--st-text-2)]">{convo.description || "No description yet."}</span>
        </button>
        {convo.joined ? (
          <Pill tone="accent">Joined</Pill>
        ) : (
          <Pill tone="neutral">Public</Pill>
        )}
      </div>

      {convo.topic && (
        <p className="flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--st-text-2)]" style={{ background: "var(--st-surface-2)" }}>
          <MessageSquare size={11} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
          <span className="truncate">{convo.topic}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--st-muted)]">
        <span className="flex items-center gap-1"><Users size={11} aria-hidden /> {memberCount}</span>
        <span className="flex items-center gap-1"><MessageSquare size={11} aria-hidden /> {convo.messages.length}</span>
        {pinnedCount > 0 && <span className="flex items-center gap-1"><Pin size={11} aria-hidden /> {pinnedCount}</span>}
        {convo.muted && <span className="flex items-center gap-1"><BellOff size={11} aria-hidden /> muted</span>}
        {mentionCount > 0 && <Pill tone="danger" dot>@{mentionCount}</Pill>}
        {convo.unread > 0 && !convo.muted && <Pill tone="accent" dot>{convo.unread} new</Pill>}
      </div>

      {last && (
        <button type="button" onClick={onOpen} className="t-anim flex items-start gap-2 rounded-[10px] border p-2 text-left hover:bg-[var(--st-surface-2)]"
          style={{ borderColor: "var(--st-border)" }}>
          {lastSender ? <span className="mt-0.5"><Avatar name={lastSender.name} hue={lastSender.hue} size={20} /></span>
            : <span className="mt-0.5 grid h-5 w-5 place-items-center rounded-full text-[9px] font-bold text-white" style={{ background: "var(--st-accent)" }}>You</span>}
          <span className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="min-w-0 truncate text-[12px] text-[var(--st-text-2)]">{lastMessagePreview(convo)}</span>
            <span className="shrink-0 text-[10.5px] text-[var(--st-muted)]">{last.day} · {last.at}</span>
          </span>
          <ArrowUpRight size={12} aria-hidden className="mt-0.5 shrink-0 text-[var(--st-muted)]" />
        </button>
      )}

      <div className="mt-auto flex gap-2">
        <Btn variant="secondary" size="sm" className="flex-1" onClick={onOpen}>{convo.joined ? "Open channel" : "Preview history"}</Btn>
        {convo.joined ? (
          <Btn variant="quiet" size="sm" icon={<X size={13} aria-hidden />} onClick={() => leaveChannel(convo.id)}>Leave</Btn>
        ) : (
          <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={onJoin}>Join</Btn>
        )}
      </div>
    </div>
  );
}

/* ================= group card ================= */

function GroupCard({ convo, onOpen }: { convo: Conversation; onOpen: () => void }) {
  const memberCount = (convo.memberIds ?? []).length + 1;
  const last = convo.messages[convo.messages.length - 1];
  return (
    <div className="flex flex-col gap-3 rounded-[var(--st-radius-card)] border p-4 transition-shadow hover:shadow-[var(--st-shadow-md)]"
      style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
      <div className="flex items-start gap-3">
        <ConvoAvatar convo={convo} size={44} />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-bold" style={{ color: "var(--st-link)" }}>{convo.title}</span>
            {convo.announcement && <Pill tone="warning" dot>Admins only</Pill>}
          </span>
          <span className="mt-0.5 block line-clamp-2 text-[12.5px] leading-snug text-[var(--st-text-2)]">{convo.description || "No description yet."}</span>
        </button>
        {convo.muted && <BellOff size={13} aria-hidden className="shrink-0 text-[var(--st-muted)]" />}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--st-muted)]">
        <span className="flex items-center gap-1"><Users size={11} aria-hidden /> {memberCount} members</span>
        <span className="flex items-center gap-1"><Sparkles size={11} aria-hidden /> created {convo.createdAt}</span>
        {convo.unread > 0 && !convo.muted && <Pill tone="accent" dot>{convo.unread} new</Pill>}
      </div>
      {convo.memberIds && convo.memberIds.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="flex -space-x-1.5">
            {(convo.memberIds ?? []).slice(0, 5).map((id) => {
              const m = memberById(id);
              return m ? <Avatar key={id} name={m.name} hue={m.hue} size={22} src={m.avatarUrl} /> : null;
            })}
          </span>
          <span className="text-[11px] text-[var(--st-muted)]">
            {(convo.adminIds ?? []).length > 0 ? `${memberById(convo.adminIds![0])?.name.split(" ")[0] ?? "Admin"} ${convo.adminIds!.length > 1 ? `+ ${convo.adminIds!.length - 1} admins` : "administers"}` : "no admins listed"}
          </span>
        </div>
      )}
      {last && (
        <p className="mt-auto flex items-center gap-2 rounded-[10px] border p-2 text-[12px] text-[var(--st-text-2)]" style={{ borderColor: "var(--st-border)" }}>
          <MessageSquare size={11} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
          <span className="truncate">{lastMessagePreview(convo)}</span>
          <span className="ml-auto shrink-0 text-[10.5px] text-[var(--st-muted)]">{last.day === "Today" ? last.at : last.day}</span>
        </p>
      )}
      <Btn variant="secondary" size="sm" className="w-full" onClick={onOpen}>Open group chat</Btn>
    </div>
  );
}
