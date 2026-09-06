"use client";

import React, { useMemo, useState } from "react";
import {
  BookUser, CheckCircle2, ChevronDown, Copy, Download, Heart, IdCard, Mail, MessageSquare, Phone,
  QrCode as QrIcon, Share2, Star, Trash2, UserPlus, MapPin, Building2,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell, frameShadow } from "./site-shell";
import {
  Avatar, Banner, Btn, Card, Crumbs, DegreeBadge, EmptyState, Field, KeyValue, Modal, PageHead,
  Pill, QrCode, TextInput, Textarea, SectionHead, StatTile, cx,
} from "./ui";
import { membershipShareUrl } from "./social";
import type { ContactBookEntry } from "./types";

/* =================== CONTACT BOOK =================== */

export function ContactsScreen() {
  const {
    contactBookList, toggleContactFavorite, removeContact, addManualContact, navigate, signedIn,
    openChatWith, connectTo, memberList, toast, myConnectionIds, degreeWith, mutualsWith, query,
    invitationList, acceptInvitation, respondInvitation, currentMember,
  } = useApp();
  /* filters live in the subheader (query-driven) — no local filter row */
  const q = query.q ?? "";
  const source = query.source ?? (query.view === "From connections" ? "connection" : query.view === "From QR" ? "card-qr" : query.view === "Manual" ? "manual" : "");
  const tab: "all" | "favorites" | "members" = query.view === "Favorites" ? "favorites" : query.view === "Members" ? "members" : "all";
  const [addOpen, setAddOpen] = useState(query.add === "1");
  const [invOpen, setInvOpen] = useState(false);
  const [form, setForm] = useState({ name: "", headline: "", org: "", email: "", phone: "", city: "" });

  /* invitations live with the contact book — accepting one grows this list */
  const incoming = invitationList.filter((i) => i.status === "pending" && i.toId === (currentMember?.id ?? ""));
  const outgoing = invitationList.filter((i) => i.status === "pending" && i.fromId === (currentMember?.id ?? ""));

  const filtered = useMemo(() => contactBookList.filter((c) => {
    if (q && !`${c.name} ${c.org} ${c.tags.join(" ")} ${c.city}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (source && c.source !== source) return false;
    if (tab === "favorites" && !c.favorite) return false;
    if (tab === "members" && !c.memberId) return false;
    return true;
  }), [contactBookList, q, source, tab]);

  if (!signedIn) {
    return (
      <SiteShell wide>
        <Banner tone="info" title="Sign in to open your contact book">
          Every accepted connection and scanned membership card lands here automatically.
          <span className="mt-2 block"><Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn></span>
        </Banner>
      </SiteShell>
    );
  }

  return (
    <SiteShell wide>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile value={contactBookList.length} label="Total contacts" hint="synced across devices" />
        <StatTile value={myConnectionIds.length} label="Connections" tone="accent" hint="1st-degree circle" />
        <StatTile value={contactBookList.filter((c) => c.source === "card-qr").length} label="From QR scans" hint="membership cards" />
        <StatTile value={contactBookList.filter((c) => c.favorite).length} label="Favorites" tone="warning" hint="pinned to the top" />
      </div>

      {/* invitations — a staged disclosure above the contact list */}
      {(incoming.length > 0 || outgoing.length > 0) && (
        <Card className="mt-4 !p-0" padding="0">
          <button type="button" onClick={() => setInvOpen((v) => !v)} aria-expanded={invOpen}
            className="t-anim flex w-full items-center gap-3 p-3.5 text-left hover:bg-[var(--st-surface-2)]">
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
              <UserPlus size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Invitations · {incoming.length} pending{outgoing.length > 0 ? ` · ${outgoing.length} sent` : ""}</span>
              <span className="block text-[11.5px] text-[var(--st-text-2)]">Accept to grow your contact book automatically</span>
            </span>
            <ChevronDown size={14} aria-hidden className={cx("shrink-0 t-anim", invOpen && "rotate-180")} />
          </button>
          {invOpen && (
            <div className="grid grid-cols-1 gap-3 border-t p-3.5 sm:grid-cols-2" style={{ borderColor: "var(--st-border)" }}>
              {incoming.map((inv) => {
                const m = memberList.find((x) => x.id === inv.fromId);
                if (!m) return null;
                const mutuals = mutualsWith(m.id);
                return (
                  <div key={inv.id} className="flex items-start gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <Avatar name={m.name} hue={m.hue} size={44} src={m.avatarUrl} />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => navigate(`/member/${m.id}`)} className="block truncate text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{m.name}</button>
                      <span className="block truncate text-[12px] text-[var(--st-text-2)]">{m.headline}</span>
                      {inv.note && <p className="mt-1.5 line-clamp-2 rounded-[var(--st-radius-ctl)] bg-[var(--st-surface-2)] p-2 text-[11.5px] italic text-[var(--st-text-2)]">“{inv.note}”</p>}
                      {mutuals.length > 0 && <p className="mt-1 text-[11px] text-[var(--st-muted)]">{mutuals.length} mutual connection{mutuals.length > 1 ? "s" : ""}</p>}
                    </div>
                    <span className="flex flex-col gap-1.5">
                      <Btn variant="primary" size="sm" onClick={() => acceptInvitation(inv.id)}>Accept</Btn>
                      <Btn variant="quiet" size="sm" onClick={() => respondInvitation(inv.id, "declined")}>Ignore</Btn>
                    </span>
                  </div>
                );
              })}
              {outgoing.map((inv) => {
                const m = memberList.find((x) => x.id === inv.toId);
                return m ? (
                  <div key={inv.id} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border border-dashed p-2.5 sm:col-span-2" style={{ borderColor: "var(--st-border)" }}>
                    <Avatar name={m.name} hue={m.hue} size={32} />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--st-text-2)]">To <b style={{ color: "var(--st-text)" }}>{m.name}</b> · sent {inv.sentAt}</span>
                    <Btn variant="quiet" size="sm" onClick={() => respondInvitation(inv.id, "withdrawn")}>Withdraw</Btn>
                  </div>
                ) : null;
              })}
            </div>
          )}
        </Card>
      )}

      <Card className="mt-4 !p-0" padding="0">
        {filtered.map((c) => {
          const member = c.memberId ? memberList.find((m) => m.id === c.memberId) : undefined;
          return (
            <div key={c.id} className="t-anim flex flex-wrap items-center gap-3 border-b p-3.5 last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <button type="button" aria-label={c.favorite ? "Unfavorite" : "Favorite"} onClick={() => toggleContactFavorite(c.id)}
                className="t-anim grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] hover:bg-[var(--st-surface-2)]"
                style={{ color: c.favorite ? "var(--st-warning)" : "var(--st-muted)" }}>
                <Star size={15} fill={c.favorite ? "currentColor" : "none"} aria-hidden />
              </button>
              <span className="rounded-full" style={frameShadow(member?.highlight)}>
                <Avatar name={c.name} hue={member?.hue ?? 140} size={42} src={member?.avatarUrl} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }}
                    onClick={() => member ? navigate(`/member/${member.id}`) : undefined}>{c.name}</button>
                  {c.memberId && <DegreeBadge degree={degreeWith(c.memberId)} />}
                  <Pill tone="muted">{c.source === "card-qr" ? "QR scan" : c.source === "connection" ? "Connection" : c.source === "webmail" ? "Webmail" : "Manual"}</Pill>
                </div>
                <p className="mt-0.5 truncate text-[12.5px] text-[var(--st-text-2)]">{c.headline}</p>
                <div className="mt-1 flex flex-wrap gap-x-3.5 gap-y-0.5 text-[11.5px] text-[var(--st-muted)]">
                  <span className="flex items-center gap-1"><Building2 size={11} aria-hidden /> {c.org}</span>
                  <span className="flex items-center gap-1"><MapPin size={11} aria-hidden /> {c.city}</span>
                  <span className="flex items-center gap-1"><Mail size={11} aria-hidden /> {c.email}</span>
                  <span className="flex items-center gap-1"><Phone size={11} aria-hidden /> {c.phone}</span>
                </div>
                {c.tags.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {c.tags.map((t) => <Pill key={t} tone="neutral">{t}</Pill>)}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {member && <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} aria-label={`Message ${c.name}`}
                  onClick={() => openChatWith(member.id, { label: `From contact book · ${c.name.split(" ")[0]}`, to: `/member/${member.id}` })} />}
                {member && !myConnectionIds.includes(member.id) && (
                  <Btn variant="ghost-accent" size="sm" icon={<UserPlus size={13} aria-hidden />} aria-label={`Connect with ${c.name}`} onClick={() => connectTo(member.id)} />
                )}
                {member && <Btn variant="secondary" size="sm" icon={<QrIcon size={13} aria-hidden />} aria-label={`Open ${c.name} membership card`} onClick={() => navigate(`/card/${member.id}`)} />}
                <button type="button" aria-label={`Remove ${c.name}`} onClick={() => removeContact(c.id)}
                  className="t-anim grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-muted)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-danger)]">
                  <Trash2 size={14} aria-hidden />
                </button>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="p-6">
            <EmptyState icon={<BookUser size={22} aria-hidden />} title="No contacts yet" body="Accept a connection or scan a membership card QR — contacts sync here automatically."
              action={<Btn variant="primary" size="sm" onClick={() => navigate("/directory")}>Grow your network</Btn>} />
          </div>
        )}
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add a contact" description="For people outside the association — vendors, contacts from QR exchanges.">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Name" required><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Headline"><TextInput value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} placeholder="e.g. Operations Head" /></Field>
          <Field label="Organisation"><TextInput value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })} /></Field>
          <Field label="City"><TextInput value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
          <Field label="Email"><TextInput value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} type="email" /></Field>
          <Field label="Phone"><TextInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => setAddOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!form.name.trim()} onClick={() => {
            addManualContact({ ...form, name: form.name.trim(), source: "manual", tags: ["Manual"] });
            setForm({ name: "", headline: "", org: "", email: "", phone: "", city: "" });
            setAddOpen(false);
          }}>Save contact</Btn>
        </div>
      </Modal>
    </SiteShell>
  );
}

/* =================== MEMBERSHIP CARD =================== */

export function MembershipCardScreen() {
  const { currentMember, navigate, signedIn, toast, site, network } = useApp();
  const [showQr, setShowQr] = useState(false);

  if (!signedIn || !currentMember) {
    return (
      <SiteShell>
        <PageHead title="Membership card" description="Your digital card with a shareable QR." />
        <Banner tone="info" title="Members only" action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}>
          The digital membership card carries your QR — share it so others can save your contact instantly.
        </Banner>
      </SiteShell>
    );
  }

  const shareUrl = membershipShareUrl(currentMember.id);
  const cardNo = `RUAA-${currentMember.id.replace("m-", "")}-${currentMember.batch}`;

  return (
    <SiteShell>
      <Crumbs items={[{ label: "My association", to: "/governance" }, { label: "Membership card" }]} />
      <PageHead title="Membership card" description="Show it at events, or let someone scan the QR to open your shared contact page." />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        {/* the card */}
        <div>
          <div className="relative overflow-hidden rounded-[var(--st-radius-card)] p-6 shadow-[var(--st-shadow-md)]"
            style={{ background: "linear-gradient(135deg, hsl(" + (currentMember.hue - 20) + " 40% 24%), hsl(190 45% 26%))", color: "#fff" }}>
            <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-10" style={{ background: "radial-gradient(circle, #fff 40%, transparent)" }} />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-bold uppercase tracking-[0.2em] opacity-70">{network.short}</p>
                <p className="text-[17px] font-bold leading-tight">{site.name}</p>
              </div>
              <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[10px] bg-white/15">
                <IdCard size={18} aria-hidden />
              </span>
            </div>
            <div className="mt-6 flex items-center gap-4">
              <span className="rounded-full" style={frameShadow(currentMember.highlight)}>
                <Avatar name={currentMember.name} hue={currentMember.hue} size={56} src={currentMember.avatarUrl} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[19px] font-bold leading-tight">{currentMember.name}</p>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] opacity-80">{currentMember.headline}</p>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-3 text-[11px]">
              <div><p className="opacity-60">Card no.</p><p className="font-mono-technical font-bold">{cardNo}</p></div>
              <div><p className="opacity-60">Member type</p><p className="font-bold">{currentMember.memberType}</p></div>
              <div><p className="opacity-60">Valid till</p><p className="font-bold">{currentMember.expires}</p></div>
            </div>
            <div className="mt-5 flex items-end justify-between gap-3 border-t border-white/15 pt-4">
              <p className="text-[10.5px] opacity-60">Scanning the QR opens your shared contact page — no app needed.</p>
              <span className="rounded-lg bg-white p-1.5" style={{ color: "var(--st-text)" }}>
                <QrCode seed={currentMember.id} size={54} quiet={false} />
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Btn variant="primary" icon={<QrIcon size={14} aria-hidden />} onClick={() => setShowQr(true)}>Show QR</Btn>
            <Btn variant="secondary" icon={<Share2 size={14} aria-hidden />} onClick={() => {
              void navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
              toast("success", "Share link copied — anyone can open it, even without an account");
            }}>Share link</Btn>
            <Btn variant="secondary" icon={<Copy size={14} aria-hidden />} onClick={() => {
              void navigator.clipboard?.writeText(`${currentMember.name} · ${currentMember.headline} · ${currentMember.email}`).catch(() => undefined);
              toast("success", "Contact details copied to the clipboard");
            }}>Copy details</Btn>
            <Btn variant="secondary" icon={<Download size={14} aria-hidden />} onClick={() => toast("success", "Card image exported for printing")}>Download</Btn>
          </div>
        </div>

        {/* guidance */}
        <div className="flex flex-col gap-4">
          <Card>
            <SectionHead title="How card sharing works" hint="Like a business card, but it lands in the contact book." />
            <ol className="flex flex-col gap-3">
              {[
                { t: "You show the QR", d: "At mixers, AGMs or on your phone lock screen — it works offline as a printed badge too." },
                { t: "They scan it", d: "Any phone camera opens your public contact page (no membership needed to view it)." },
                { t: "They tap Save", d: "One tap adds your card into their RUAA contact book — and shows a Connect button if they're a member." },
              ].map((s, i) => (
                <li key={s.t} className="flex gap-3">
                  <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold"
                    style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>{i + 1}</span>
                  <span><b className="text-[13.5px]" style={{ color: "var(--st-text)" }}>{s.t}</b><span className="mt-0.5 block text-[12.5px] text-[var(--st-text-2)]">{s.d}</span></span>
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <SectionHead title="Your shared contact page" hint="Exactly what non-members see after scanning." />
            <div className="flex flex-wrap gap-2">
              <Btn variant="secondary" size="sm" onClick={() => navigate(`/card/${currentMember.id}`)}>Preview my page</Btn>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/me?tab=settings&sec=visibility")}>Control what's shared</Btn>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-[var(--st-muted)]">
              Privacy settings decide which fields appear: email, phone, city and company are each switchable. Your blood group and address are never shared.
            </p>
          </Card>
          <Card>
            <SectionHead title="Card status" />
            <KeyValue items={[
              { k: "Status", v: <Pill tone={currentMember.membershipStatus === "active" ? "success" : "warning"} dot>{currentMember.membershipStatus}</Pill> },
              { k: "Plan", v: currentMember.plan },
              { k: "Member since", v: currentMember.since },
              { k: "Standing points", v: `${currentMember.points} · ${currentMember.level}` },
            ]} />
          </Card>
        </div>
      </div>

      <Modal open={showQr} onClose={() => setShowQr(false)} title="Your membership QR" description="Point a phone camera here — it opens your shared contact page in the browser.">
        <div className="flex flex-col items-center gap-4 py-2">
          <button type="button" aria-label="Open my shared contact page" className="t-anim rounded-[var(--st-radius-card)] border p-4 hover:bg-[var(--st-surface-2)]"
            style={{ borderColor: "var(--st-border)" }} onClick={() => { setShowQr(false); navigate(`/card/${currentMember.id}`); }}>
            <QrCode seed={currentMember.id} size={200} />
            <p className="mt-2 text-center text-[11px] font-semibold text-[var(--st-muted)]">Tap the code to simulate a scan</p>
          </button>
          <p className="max-w-xs text-center text-[12px] leading-relaxed text-[var(--st-text-2)]">
            Non-members see a public contact card; members get a one-tap “Save to contact book” button.
          </p>
        </div>
      </Modal>
    </SiteShell>
  );
}

/* =================== SHARED CONTACT PAGE (public, from QR) =================== */

export function CardShareScreen({ id }: { id: string }) {
  const { memberList, signedIn, navigate, addContactFromMember, connectTo, openChatWith, myConnectionIds, toast, site } = useApp();
  const member = memberList.find((m) => m.id === id);

  if (!member) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-md py-16">
          <EmptyState icon={<QrIcon size={22} aria-hidden />} title="Card not found" body="This QR link doesn't match a membership card — ask them to re-share."
            action={<Btn variant="primary" onClick={() => navigate("/")}>Back to the site</Btn>} />
        </div>
      </SiteShell>
    );
  }

  const shareUrl = membershipShareUrl(member.id);
  const connected = myConnectionIds.includes(member.id);

  return (
    <SiteShell>
      <div className="mx-auto max-w-2xl">
        <Card className="relative overflow-hidden !p-0" padding="0">
          <div aria-hidden className="h-24" style={{ background: `linear-gradient(135deg, hsl(${member.hue} 45% 38%), hsl(190 45% 30%))` }} />
          <div className="px-6 pb-6">
            <div className="-mt-10 flex items-end justify-between gap-3">
              <span className="rounded-full border-4" style={{ ...frameShadow(member.highlight), borderColor: "var(--st-surface)" }}>
                <Avatar name={member.name} hue={member.hue} size={84} src={member.avatarUrl} />
              </span>
              {signedIn && <Pill tone="accent" dot>{site.name} member</Pill>}
            </div>
            <h1 className="mt-3 text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{member.name}</h1>
            <p className="mt-0.5 text-[14px] text-[var(--st-text-2)]">{member.headline}</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Pill tone="muted">{member.dept} · batch {member.batch}</Pill>
              <Pill tone="muted">{member.chapter} chapter</Pill>
              {member.openToWork && <Pill tone="success" dot>Open to work</Pill>}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Email</p>
                <p className="mt-0.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{member.email}</p>
              </div>
              <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Phone</p>
                <p className="mt-0.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{member.phone}</p>
              </div>
              <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Company</p>
                <p className="mt-0.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{member.company}</p>
              </div>
              <div className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Location</p>
                <p className="mt-0.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{member.city}, {member.country}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-col items-center gap-3 rounded-[var(--st-radius-ctl)] border border-dashed p-5 sm:flex-row sm:gap-5" style={{ borderColor: "var(--st-border)" }}>
              <QrCode seed={member.id} size={104} />
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>Scanned from a membership card</p>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">This page was shared via QR. Save the contact, connect, or message — all in one place.</p>
                <p className="mt-1.5 truncate font-mono-technical text-[10.5px] text-[var(--st-muted)]">{shareUrl.replace(/^https?:\/\//, "")}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {signedIn ? (
                <>
                  <Btn variant="primary" icon={<BookUser size={14} aria-hidden />} onClick={() => addContactFromMember(member.id, "card-qr", ["QR scan", member.dept])}>Save to contact book</Btn>
                  {connected ? (
                    <Btn variant="secondary" icon={<CheckCircle2 size={14} aria-hidden />} disabled>Connected</Btn>
                  ) : (
                    <Btn variant="ghost-accent" icon={<UserPlus size={14} aria-hidden />} onClick={() => connectTo(member.id)}>Connect</Btn>
                  )}
                  <Btn variant="secondary" icon={<MessageSquare size={14} aria-hidden />} onClick={() => openChatWith(member.id, { label: `From shared card · ${member.name.split(" ")[0]}`, to: `/member/${member.id}` })}>Message</Btn>
                </>
              ) : (
                <>
                  <Btn variant="primary" icon={<BookUser size={14} aria-hidden />} onClick={() => { toast("info", "Sign in to save this contact to your book"); navigate("/login"); }}>Sign in to save</Btn>
                  <Btn variant="secondary" onClick={() => void navigator.clipboard?.writeText(`${member.name} · ${member.email} · ${member.phone}`).catch(() => undefined)}>Copy details</Btn>
                </>
              )}
              <Btn variant="quiet" onClick={() => navigate(`/member/${member.id}`)}>View full profile</Btn>
            </div>
          </div>
        </Card>

        <p className="mt-4 text-center text-[11.5px] text-[var(--st-muted)]">
          Shared via the {site.name} membership card · fields respect the member's privacy settings.
        </p>
      </div>
    </SiteShell>
  );
}
