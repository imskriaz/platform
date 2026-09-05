"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Archive, Bookmark, Bell, BellOff, FolderOpen, Hash, MessageSquare, Phone, Search, Trash2, Users, Video, X, Megaphone, ChevronRight } from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, EmptyState, Menu, MenuItem, Modal, Pill, cx } from "./ui";
import { memberById, members } from "./data";
import { ConvoAvatar, ConvoRow, convoTitle, InThreadSearch, isDmConvo, MessageScroll, PinnedPopover, ThreadHeader, lastMessagePreview } from "./chat";
import { ChannelAboutRail, CreateChannelModal, CreateGroupModal, ForwardModal, GroupInfoRail, ThreadPanel } from "./chat-panels";
import { Composer } from "./chat";
import { SiteShell, frameShadow } from "./site-shell";
import type { Conversation } from "./types";

/* ================= full Messaging page — DMs · groups · topic channels ================= */

type RailTab = "chats" | "topics" | "archived";

export function MessagingScreen({ convoId }: { convoId?: string }) {
  const { conversationList, navigate, query, signedIn, sendMessage, sendVoiceNote, sendOffer, sendImage, markConvoRead, unreadMessages, mentionUnread, currentMember, pushSharedMessage, startCall, toast, setChatOpen, openChatWith, chatTarget } = useApp();
  const [tab, setTab] = useState<RailTab>("chats");
  const [search, setSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeQuery, setComposeQuery] = useState("");
  const [groupOpen, setGroupOpen] = useState(false);
  const [channelOpen, setChannelOpen] = useState(false);
  const [forwardMsgId, setForwardMsgId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [threadMsgId, setThreadMsgId] = useState<string | null>(query.t ?? null);

  const active = conversationList.find((c) => c.id === (convoId ?? query.c ?? (chatTarget ?? ""))) ?? null;
  const member = active?.memberId ? memberById(active.memberId) : null;

  /* deep-link ?t= — the hash rewrite syncs an external system (URL), which is exactly what effects are for */
  useEffect(() => {
    if (query.t) navigate(`/messaging?c=${query.c}`);
  }, [query.t]);

  /* follow ?t= changes while mounted (render-time adjust, no cascading effect) */
  const [seenThreadLink, setSeenThreadLink] = useState<string | null>(null);
  if (query.t && query.t !== seenThreadLink) {
    setSeenThreadLink(query.t);
    setThreadMsgId(query.t);
  }

  useEffect(() => {
    if (active) markConvoRead(active.id);
  }, [active?.id]);

  /* leaving a conversation resets its panels (render-time adjust, no effect) */
  const [lastActiveId, setLastActiveId] = useState<string | null | undefined>(undefined);
  if (lastActiveId !== active?.id) {
    setLastActiveId(active?.id);
    if (!active) { setThreadMsgId(null); setSearchOpen(false); setSearchText(""); setInfoOpen(false); }
  }

  const openConvo = (id: string) => navigate(`/messaging?c=${id}`);

  const needle = search.trim().toLowerCase();
  const notArchived = conversationList.filter((c) => !c.archived);
  const chatsList = notArchived.filter((c) => (c.type ?? "dm") !== "channel");
  const joinedChannels = notArchived.filter((c) => c.type === "channel" && c.joined);
  const discoverChannels = conversationList.filter((c) => c.type === "channel" && !c.joined && c.visibility !== "private");
  const archivedList = conversationList.filter((c) => c.archived);

  const filterList = (list: Conversation[]) => list
    .filter((c) => (unreadOnly ? c.unread > 0 : true))
    .filter((c) => !needle || `${convoTitle(c)} ${lastMessagePreview(c)}`.toLowerCase().includes(needle))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

  const railTab = tab === "chats" ? filterList(chatsList) : tab === "topics" ? filterList(joinedChannels) : filterList(archivedList);

  const composeList = members
    .filter((m) => m.id !== currentMember?.id && m.status === "active")
    .filter((m) => `${m.name} ${m.headline}`.toLowerCase().includes(composeQuery.trim().toLowerCase()));

  const canPost = (c: Conversation) => {
    if (c.type === "channel") return c.joined;
    if (c.announcement) return c.adminIds?.includes("me") || c.adminIds?.includes(currentMember?.id ?? "");
    return true;
  };

  const searchMatches = useMemo(() => {
    if (!active || !searchOpen || !searchText.trim()) return 0;
    return active.messages.filter((m) => m.text.toLowerCase().includes(searchText.trim().toLowerCase())).length;
  }, [active, searchOpen, searchText]);

  /* right rail: thread panel wins, then contextual info, then DM contact card */
  const showThreadPanel = !!(active && threadMsgId);
  const showGroupInfo = !!(active && active.type === "group" && (infoOpen || true));
  const showChannelAbout = !!(active && active.type === "channel");

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-4">
        {/* page header — one row: title · unread pills · compact actions (icon-only where better) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[20px] font-bold" style={{ color: "var(--st-text)" }}>Messaging</h1>
          {unreadMessages > 0 && <Pill tone="accent" dot>{unreadMessages} unread</Pill>}
          {mentionUnread > 0 && <Pill tone="danger" dot>@{mentionUnread} mention{mentionUnread > 1 ? "s" : ""}</Pill>}
          <span className="ml-auto flex items-center gap-1.5">
            <button type="button" aria-label="New topic channel" title="New topic channel" onClick={() => setChannelOpen(true)}
              className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
              <Hash size={15} aria-hidden />
            </button>
            <button type="button" aria-label="New group chat" title="New group chat" onClick={() => setGroupOpen(true)}
              className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
              <Users size={15} aria-hidden />
            </button>
            <Btn variant="primary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => setComposeOpen(true)}>New message</Btn>
          </span>
        </div>

        <div className="grid h-[calc(100dvh-290px)] min-h-[420px] grid-cols-1 overflow-hidden rounded-[var(--st-radius-card)] border md:h-[calc(100dvh-202px)] md:max-h-[820px] md:grid-cols-[minmax(300px,340px)_minmax(0,1fr)] md:grid-rows-1 xl:grid-cols-[minmax(300px,340px)_minmax(0,1fr)_minmax(300px,330px)]"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>

          {/* ---- left rail: chats · topics · archived — search, tabs & unread filter share ONE row ---- */}
          <div className={cx("flex min-h-0 min-w-0 flex-col border-b md:border-b-0 md:border-r", active && "hidden md:flex")} style={{ borderColor: "var(--st-border)" }}>
            <div className="flex flex-wrap items-center gap-1.5 border-b px-2.5 py-2" style={{ borderColor: "var(--st-border)" }}>
              <div className="relative min-w-[130px] flex-1">
                <Search size={13} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations" aria-label="Search conversations"
                  className="h-8 w-full rounded-full border bg-[var(--st-surface-2)] pl-8 pr-3 text-[12.5px] font-medium text-[var(--st-text)] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]"
                  style={{ borderColor: "var(--st-border)" }} />
              </div>
              <div className="flex items-center gap-1">
                {([
                  ["chats", "Chats", chatsList.length],
                  ["topics", "Topics", joinedChannels.length],
                  ["archived", "Archived", archivedList.length],
                ] as const).map(([key, label, count]) => (
                  <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key}
                    title={label}
                    className={cx("t-anim flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-bold")}
                    style={tab === key
                      ? { background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                      : { background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
                    {key === "archived" ? <Archive size={12} aria-hidden /> : label}
                    {count > 0 && <span className="font-mono-technical text-[10.5px] opacity-70">{count}</span>}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setUnreadOnly((u) => !u)} aria-pressed={unreadOnly} title="Unread only"
                aria-label="Filter unread only"
                className={cx("t-anim relative grid h-8 w-8 shrink-0 place-items-center rounded-full")}
                style={{ background: unreadOnly ? "var(--st-accent-subtle)" : "var(--st-surface-2)", color: unreadOnly ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
                {unreadOnly ? <Bell size={13} aria-hidden /> : <BellOff size={13} aria-hidden />}
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {railTab.map((c) => <ConvoRow key={c.id} convo={c} active={active?.id === c.id} onOpen={() => openConvo(c.id)} />)}

              {/* topics tab: discover unjoined channels */}
              {tab === "topics" && discoverChannels.length > 0 && !needle && (
                <div className="border-t" style={{ borderColor: "var(--st-border)" }}>
                  <p className="flex items-center gap-1.5 px-4 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">
                    <Search size={11} aria-hidden /> Discover more topics
                  </p>
                  {discoverChannels.slice(0, 4).map((c) => (
                    <DiscoverRow key={c.id} convo={c} onOpen={() => openConvo(c.id)} />
                  ))}
                  <button type="button" onClick={() => navigate("/topics")}
                    className="t-anim flex w-full items-center gap-2 px-4 py-2.5 text-[12.5px] font-bold hover:bg-[var(--st-surface-2)]"
                    style={{ color: "var(--st-accent-strong)" }}>
                    Browse the full topics directory <ChevronRight size={14} aria-hidden />
                  </button>
                </div>
              )}

              {railTab.length === 0 && (
                <p className="px-4 py-10 text-center text-[13px] text-[var(--st-text-2)]">
                  {tab === "archived" ? "Nothing archived — conversations you archive land here." : "Nothing here — try another filter or tab."}
                </p>
              )}
            </div>
          </div>

          {/* ---- center: thread ---- */}
          <div className={cx("flex min-h-0 min-w-0 flex-col", !active && "hidden md:flex")}>
            {active ? (
              <>
                <ThreadHeader convo={active} onBack={() => navigate("/messaging")} onInfo={() => setInfoOpen(true)}
                  searchOpen={searchOpen} onToggleSearch={() => { setSearchOpen((s) => !s); setSearchText(""); }}
                  onExpand={() => { setChatOpen(false); toast("info", "You're already in the full view"); }} />
                <PinnedPopover convo={active} />
                {searchOpen && (
                  <InThreadSearch value={searchText} onChange={setSearchText} onClear={() => { setSearchOpen(false); setSearchText(""); }}
                    count={searchMatches} total={active.messages.length} />
                )}
                {active.context?.label && (
                  <p className="truncate border-b bg-[var(--st-surface-2)] px-4 py-2 text-[11.5px] font-semibold text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>
                    {active.context.to ? (
                      <button type="button" className="t-anim hover:underline" onClick={() => navigate(active.context!.to!)}>{active.context.label} →</button>
                    ) : active.context.label}
                  </p>
                )}
                <MessageScroll convo={active} className="min-h-0 flex-1"
                  filter={searchOpen ? searchText : undefined}
                  clearFilter={() => { setSearchOpen(false); setSearchText(""); }}
                  onOpenThread={(msgId) => setThreadMsgId(msgId)}
                  onForward={(msgId) => setForwardMsgId(msgId)} />
                {canPost(active) ? (
                  <Composer convo={active} onSend={(t) => sendMessage(active.id, t)} onVoice={(s) => sendVoiceNote(active.id, s)}
                    onOffer={(offer) => sendOffer(active.id, offer)}
                    onImage={(url) => sendImage(active.id, url, "Shared a photo")}
                    onShare={(shared) => pushSharedMessage(active.id, { ...shared, note: shared.note ?? "Shared for review" })} />
                ) : (
                  <Composer convo={active} locked={{
                    note: active.announcement ? "Only admins can post in this announcement group" : "Join this channel to post — browse the history freely",
                    icon: <Megaphone size={14} aria-hidden />,
                  }} onSend={() => undefined} />
                )}
              </>
            ) : (
              <div className="grid flex-1 place-items-center p-8">
                <EmptyState
                  icon={<MessageSquare size={28} aria-hidden />}
                  title="Select a conversation"
                  body="Pick a chat, group or topic channel from the left — or start a new message with any member, group or channel."
                  action={(
                    <div className="flex flex-wrap justify-center gap-2">
                      <Btn variant="primary" size="sm" onClick={() => setComposeOpen(true)}>New message</Btn>
                      <Btn variant="secondary" size="sm" icon={<Users size={13} aria-hidden />} onClick={() => setGroupOpen(true)}>New group</Btn>
                      <Btn variant="secondary" size="sm" icon={<Hash size={13} aria-hidden />} onClick={() => navigate("/topics")}>Browse topics</Btn>
                    </div>
                  )} />
              </div>
            )}
          </div>

          {/* ---- right rail: thread panel · group info · channel about · DM contact ---- */}
          {active && (
            <>
              {/* xl column rail */}
              <aside className="hidden min-h-0 min-w-0 flex-col border-t md:hidden xl:flex" style={{ borderColor: "var(--st-border)" }}>
                {showThreadPanel ? (
                  <ThreadPanel convo={active} msgId={threadMsgId!} onClose={() => setThreadMsgId(null)} />
                ) : isDmConvo(active) && member ? (
                  <DmContactRail convo={active} memberId={member.id} />
                ) : active.type === "group" ? (
                  <GroupInfoRail convo={active} />
                ) : active.type === "channel" ? (
                  <ChannelAboutRail convo={active} />
                ) : null}
              </aside>

              {/* mobile / tablet overlay drawer */}
              {(showThreadPanel || infoOpen) && (
                <div className="fixed inset-0 z-[96] flex justify-end bg-black/40 md:hidden xl:hidden" role="dialog" aria-label="Conversation details"
                  onClick={() => { setInfoOpen(false); setThreadMsgId(null); }}>
                  <div className="anim-pop flex h-full w-[min(380px,92vw)] flex-col border-l shadow-[var(--st-shadow-md)]"
                    style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }} onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => { setInfoOpen(false); setThreadMsgId(null); }} aria-label="Close"
                      className="t-anim absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                      <X size={15} aria-hidden />
                    </button>
                    {showThreadPanel ? (
                      <ThreadPanel convo={active} msgId={threadMsgId!} onClose={() => setThreadMsgId(null)} />
                    ) : isDmConvo(active) && member ? (
                      <DmContactRail convo={active} memberId={member.id} onClose={() => setInfoOpen(false)} />
                    ) : active.type === "group" ? (
                      <GroupInfoRail convo={active} onClose={() => setInfoOpen(false)} />
                    ) : (
                      <ChannelAboutRail convo={active} onClose={() => setInfoOpen(false)} />
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* compose modal (new DM) */}
      <Modal open={composeOpen} onClose={() => setComposeOpen(false)} title="New message" description="Pick a member — the conversation opens right away." size="sm">
        <div className="relative">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
          <input autoFocus value={composeQuery} onChange={(e) => setComposeQuery(e.target.value)} placeholder="Search members by name or headline…" aria-label="Search members"
            className="h-11 w-full rounded-[var(--st-radius-ctl)] border pl-9 pr-3 text-[13.5px] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
        </div>
        <div className="mt-2 flex max-h-80 flex-col gap-0.5 overflow-y-auto">
          {composeList.slice(0, 10).map((m) => (
            <button key={m.id} type="button"
              onClick={() => { openChatWith(m.id); setChatOpen(false); setComposeOpen(false); setComposeQuery(""); toast("info", `Conversation with ${m.name.split(" ")[0]} opened`); }}
              className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]">
              <Avatar name={m.name} hue={m.hue} size={38} src={m.avatarUrl} />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                  {m.rating && <span className="font-mono-technical text-[10.5px] font-bold text-[var(--st-accent-strong)]">{m.rating}</span>}
                </span>
                <span className="block truncate text-[12px] text-[var(--st-text-2)]">{m.headline}</span>
              </span>
              <MessageSquare size={14} aria-hidden className="ml-auto shrink-0 text-[var(--st-muted)]" />
            </button>
          ))}
          {composeList.length === 0 && <p className="py-6 text-center text-[13px] text-[var(--st-text-2)]">No members match “{composeQuery}”.</p>}
        </div>
        <p className="border-t px-1 pt-3 text-[11px] text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>
          Tip: for crew coordination start a <span className="font-bold">group</span>; for open topics start a <span className="font-bold">channel</span>.
        </p>
      </Modal>

      {/* create group / channel / forward modals */}
      <CreateGroupModal open={groupOpen} onClose={() => setGroupOpen(false)} onCreated={(id) => openConvo(id)} />
      <CreateChannelModal open={channelOpen} onClose={() => setChannelOpen(false)} onCreated={(id) => openConvo(id)} />
      <ForwardModal open={forwardMsgId !== null} onClose={() => setForwardMsgId(null)} convo={active ?? undefined} msgId={forwardMsgId ?? undefined} />

      {!signedIn && null}
    </SiteShell>
  );
}

/* ================= discover row (unjoined channel) ================= */

function DiscoverRow({ convo, onOpen }: { convo: Conversation; onOpen: () => void }) {
  const { joinChannel } = useApp();
  return (
    <div className="flex items-center gap-2.5 border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
      <button type="button" onClick={onOpen} className="t-anim flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <ConvoAvatar convo={convo} size={34} />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>#{convo.title}</span>
          <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{convo.description}</span>
        </span>
      </button>
      <button type="button" onClick={() => joinChannel(convo.id)}
        className="t-anim shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-bold"
        style={{ borderColor: "var(--st-accent)", color: "var(--st-accent-strong)", background: "var(--st-accent-subtle)" }}>
        + Join
      </button>
    </div>
  );
}

/* ================= DM contact card rail ================= */

function DmContactRail({ convo, memberId, onClose }: { convo: Conversation; memberId: string; onClose?: () => void }) {
  const { navigate, startCall, toast, setConvoMuted } = useApp();
  const member = memberById(memberId);
  if (!member) return null;
  return (
    <aside className="flex h-full min-w-0 flex-col overflow-y-auto" aria-label="Contact card">
      <div className="flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: "var(--st-border)" }}>
        <p className="flex-1 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Contact</p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close contact card"
            className="t-anim grid h-8 w-8 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
            <X size={15} aria-hidden />
          </button>
        )}
      </div>
      <div className="flex flex-col items-center gap-2 border-b p-4 text-center" style={{ borderColor: "var(--st-border)" }}>
        <span className="rounded-full" style={frameShadow(member.highlight)}>
          <Avatar name={member.name} hue={member.hue} size={72} src={member.avatarUrl} />
        </span>
        <button type="button" className="t-anim text-[15px] font-bold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => navigate(`/member/${member.id}`)}>
          {member.name}
        </button>
        <p className="text-[12px] text-[var(--st-text-2)]">{member.headline}</p>
        <p className="text-[11.5px] text-[var(--st-muted)]">{member.city} · {member.dept} · Class of {member.batch}</p>
        <div className="mt-1 flex gap-2">
          <Btn variant="secondary" size="sm" icon={<Phone size={13} aria-hidden />} onClick={() => startCall(member.id, "voice")}>Call</Btn>
          <Btn variant="secondary" size="sm" icon={<Video size={13} aria-hidden />} onClick={() => startCall(member.id, "video")}>Video</Btn>
        </div>
      </div>
      <div className="flex flex-col gap-0.5 p-2">
        <p className="px-2 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Conversation</p>
        <RailRow icon={<MessageSquare size={13} aria-hidden />} label={`${convo.messages.length} messages`} />
        <RailRow icon={<Bookmark size={13} aria-hidden />} label={convo.pinned ? "Pinned to top" : "Not pinned"} />
        <RailRow icon={<FolderOpen size={13} aria-hidden />} label={convo.context?.label ?? "Direct message"} mono={false} />
        <RailRow icon={<Users size={13} aria-hidden />} label={`From ${member.chapter} chapter`} />
        <Menu width={200} trigger={<button type="button" className="t-anim flex min-h-9 w-full items-center gap-2.5 rounded-[var(--st-radius-ctl)] px-2 text-left text-[12.5px] font-semibold text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]"><Archive size={13} aria-hidden /> Manage</button>}>
          {(close) => (<>
            <MenuItem icon={<Bookmark size={14} />} onClick={() => { toast("success", "Conversation pinned to Focused"); close(); }}>Pin conversation</MenuItem>
            <MenuItem icon={<BellOff size={14} />} onClick={() => { setConvoMuted(convo.id, !convo.muted); close(); }}>
              {convo.muted ? "Unmute" : "Mute notifications"}
            </MenuItem>
            <MenuItem icon={<Archive size={14} />} onClick={() => { toast("info", "Archived — the thread stays hidden for 30 days"); close(); }}>Archive</MenuItem>
            <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { toast("danger", "Deletion needs confirmation from both sides"); close(); }}>Delete conversation</MenuItem>
          </>)}
        </Menu>
      </div>
      <div className="mt-auto border-t p-3" style={{ borderColor: "var(--st-border)" }}>
        <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Also in</p>
        <div className="flex flex-wrap gap-1.5">
          <Pill tone="neutral">{member.dept} alumni</Pill>
          <Pill tone="neutral">{member.chapter} chapter</Pill>
          {member.willingToMentor && <Pill tone="accent">Mentor</Pill>}
        </div>
      </div>
    </aside>
  );
}

function RailRow({ icon, label, mono }: { icon: React.ReactNode; label: string; mono?: boolean }) {
  return (
    <div className="flex min-h-9 items-center gap-2.5 px-2 text-[12.5px] text-[var(--st-text-2)]">
      <span aria-hidden className="shrink-0 text-[var(--st-muted)]">{icon}</span>
      <span className={cx("truncate", mono && "font-mono-technical")}>{label}</span>
    </div>
  );
}
