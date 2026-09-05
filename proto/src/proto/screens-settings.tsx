"use client";

import React, { useState } from "react";
import {
  Bell, Database, Globe, KeyRound, Laptop, Lock, Mail, MessageSquare, Shield,
  Smartphone, Trash2, UserRound, Eye, Download,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import {
  Accordion, Avatar, Btn, Card, ConfirmDialog, Field, KeyValue, Modal, PageHead, Pill, SectionHead,
  Select, OtpCells, TextInput, Toggle,
} from "./ui";
import type { NotifCategory, NotifChannel } from "./types";

const SECTIONS = [
  { key: "profile", label: "Profile & view", icon: UserRound, hint: "Name, headline, photo" },
  { key: "account", label: "Account", icon: Globe, hint: "Email, phone, language" },
  { key: "security", label: "Sign-in & security", icon: Shield, hint: "Password, 2FA, sessions" },
  { key: "visibility", label: "Visibility", icon: Eye, hint: "Who sees what" },
  { key: "notifications", label: "Notifications", icon: Bell, hint: "5 delivery channels" },
  { key: "messaging", label: "Messaging", icon: MessageSquare, hint: "Requests, receipts" },
  { key: "data", label: "Data & privacy", icon: Database, hint: "Export, masking, delete" },
] as const;

const NOTIF_CATEGORIES: { key: NotifCategory; label: string; hint: string }[] = [
  { key: "mentions", label: "Mentions & replies", hint: "Someone @mentions you or replies" },
  { key: "messages", label: "Messages", hint: "New chat messages and offers" },
  { key: "connections", label: "Connections", hint: "Invitations, accepts, contact sync" },
  { key: "jobs", label: "Jobs & alerts", hint: "Job alert matches and application stages" },
  { key: "events", label: "Events", hint: "Reminders, RSVPs, changes" },
  { key: "groups", label: "Groups", hint: "New posts in your groups" },
  { key: "governance", label: "Governance", hint: "Meetings, minutes, elections" },
  { key: "payments", label: "Payments", hint: "Invoices, receipts, dues" },
  { key: "rewards", label: "Rewards", hint: "Points, badges, redemptions" },
  { key: "digest", label: "Weekly digest", hint: "One email summary of everything" },
];

const CHANNELS: { key: NotifChannel; label: string; icon: React.ElementType }[] = [
  { key: "in-app", label: "In app", icon: Bell },
  { key: "push", label: "Push", icon: Smartphone },
  { key: "sms", label: "SMS", icon: MessageSquare },
  { key: "email", label: "Email", icon: Mail },
  { key: "whatsapp", label: "WhatsApp", icon: Globe },
];

/* =================== SETTINGS BODY (embedded in /me → Settings tab) =================== */

/** The single account workspace (/me) embeds this body — sections are second-level
 *  tabs (layered), so /settings is no longer a separate page. */
export function SettingsBody({ initialSection }: { initialSection?: string }) {
  const { currentMember, navigate, patchMember, toast, locale, setLocale, notifPrefs, setNotifPref, realtimeNotifications, setRealtimeNotifications } = useApp();
  /* accordion rule: many settings render as collapsible rows — one open at a time,
   * deep links (?sec=…) open the right one */
  const [sec, setSec] = useState<string>(
    SECTIONS.some((s) => s.key === initialSection) ? (initialSection as (typeof SECTIONS)[number]["key"]) : "profile",
  );
  const toggle = (k: string) => setSec((cur) => (cur === k ? "" : k));
  const [pwOpen, setPwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current: "", next: "", repeat: "" });
  const [twoFa, setTwoFa] = useState(false);
  const [otp, setOtp] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sessions, setSessions] = useState([
    { id: "s-1", device: "This device — Chrome on macOS", place: "Dhaka, BD · current", current: true },
    { id: "s-2", device: "iPhone 14 — Safari", place: "Dhaka, BD · 2 h ago" },
    { id: "s-3", device: "Windows — Edge", place: "Frankfurt, DE · 3 d ago" },
  ]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Accordion title={SECTIONS[0].label} hint={SECTIONS[0].hint} icon={SECTIONS[0].icon} open={sec === "profile"} onToggle={() => toggle("profile")}>
        <ProfileSection />
      </Accordion>

      <Accordion title={SECTIONS[1].label} hint={SECTIONS[1].hint} icon={SECTIONS[1].icon} open={sec === "account"} onToggle={() => toggle("account")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Primary email"><TextInput defaultValue={currentMember?.email} /></Field>
          <Field label="Phone"><TextInput defaultValue={currentMember?.phone} /></Field>
          <Field label="Interface language">
            <Select defaultValue={locale} onChange={(e) => { setLocale(e.target.value as "en" | "bn"); toast("success", `Language switched to ${e.target.value === "bn" ? "বাংলা" : "English"}`); }}>
              <option value="en">English</option>
              <option value="bn">বাংলা (Bangla)</option>
            </Select>
          </Field>
          <Field label="Timezone">
            <Select defaultValue="Asia/Dhaka">
              <option>Asia/Dhaka (UTC+6)</option>
              <option>Europe/London (UTC+0/+1)</option>
              <option>America/New_York (UTC−5)</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end"><Btn variant="primary" onClick={() => toast("success", "Account details saved")}>Save changes</Btn></div>
      </Accordion>

      <Accordion title={SECTIONS[2].label} hint={SECTIONS[2].hint} icon={SECTIONS[2].icon} open={sec === "security"} onToggle={() => toggle("security")}>
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Password — last changed 4 months ago</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-[var(--st-text-2)]">Use at least 10 characters with a number and a symbol.</p>
              <Btn variant="secondary" icon={<KeyRound size={14} aria-hidden />} onClick={() => setPwOpen(true)}>Change password</Btn>
            </div>
          </div>
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Two-step verification</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{twoFa ? "Enabled — codes go to +880 1711-•••009" : "Off"}</p>
                <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">Recommended for committee members and admins.</p>
              </div>
              <Toggle checked={twoFa} onChange={(v) => { setTwoFa(v); toast(v ? "info" : "success", v ? "Enroll with the code sent to your phone" : "Two-step verification off"); }} />
            </div>
            {twoFa && (
              <div className="mt-4 max-w-xs">
                <Field label="Verification code"><OtpCells value={otp} onChange={setOtp} length={6} /></Field>
                <Btn variant="primary" size="sm" className="mt-2.5" disabled={otp.length < 6} onClick={() => toast("success", "Two-step verification enabled")}>Verify & enable</Btn>
              </div>
            )}
          </div>
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Where you're signed in — revoke anything you don't recognise</p>
            <div className="mt-2 flex flex-col gap-2.5">
              {sessions.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-surface-2)", color: "var(--st-accent)" }}>
                    {s.device.includes("iPhone") ? <Smartphone size={15} /> : <Laptop size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{s.device}</p>
                    <p className="text-[11.5px] text-[var(--st-muted)]">{s.place}</p>
                  </div>
                  {s.current ? <Pill tone="success" dot>Active</Pill>
                    : <Btn variant="quiet" size="sm" onClick={() => { setSessions((ss) => ss.filter((x) => x.id !== s.id)); toast("info", "Session revoked"); }}>Revoke</Btn>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </Accordion>

      <Accordion title={SECTIONS[3].label} hint={SECTIONS[3].hint} icon={SECTIONS[3].icon} open={sec === "visibility"} onToggle={() => toggle("visibility")}>
        <VisibilitySection />
      </Accordion>

      <Accordion title={SECTIONS[4].label} hint={SECTIONS[4].hint} icon={SECTIONS[4].icon} open={sec === "notifications"} onToggle={() => toggle("notifications")}
        meta={<Pill tone="muted">{NOTIF_CATEGORIES.length} categories</Pill>}>
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Delivery channels — per category, per channel</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left">
                <thead>
                  <tr>
                    <th scope="col" className="w-[34%] pb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Category</th>
                    {CHANNELS.map((c) => (
                      <th key={c.key} scope="col" className="pb-2 text-center text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">
                        <span className="flex flex-col items-center gap-0.5">
                          <c.icon size={13} aria-hidden />
                          {c.label}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {NOTIF_CATEGORIES.map((cat) => (
                    <tr key={cat.key} className="border-t" style={{ borderColor: "var(--st-border)" }}>
                      <td className="py-2.5 pr-3">
                        <p className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{cat.label}</p>
                        <p className="text-[11px] text-[var(--st-muted)]">{cat.hint}</p>
                      </td>
                      {CHANNELS.map((ch) => (
                        <td key={ch.key} className="py-2.5 text-center">
                          <span className="inline-grid place-items-center">
                            <Toggle small checked={notifPrefs[cat.key]?.[ch.key] ?? false} onChange={(v) => setNotifPref(cat.key, ch.key, v)} />
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Push and WhatsApp need the mobile app and a verified number; SMS is reserved for payments and governance to protect members from spam.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>Live activity {realtimeNotifications ? "— events arrive every ~40s" : "paused"}</p>
              <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">Job alert matches, invitation accepts, event reminders and minutes.</p>
            </div>
            <Toggle checked={realtimeNotifications} onChange={setRealtimeNotifications} />
          </div>
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Quiet hours — mute non-critical push</p>
            <div className="mt-2 grid max-w-sm grid-cols-2 gap-3">
              <Field label="From"><TextInput type="time" defaultValue="22:00" /></Field>
              <Field label="To"><TextInput type="time" defaultValue="07:00" /></Field>
            </div>
            <p className="mt-2 text-[11.5px] text-[var(--st-muted)]">Payments and governance remain urgent during quiet hours.</p>
          </div>
        </div>
      </Accordion>

      <Accordion title={SECTIONS[5].label} hint={SECTIONS[5].hint} icon={SECTIONS[5].icon} open={sec === "messaging"} onToggle={() => toggle("messaging")}>
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Message requests</p>
            <div className="mt-2">
              <KeyValue items={[
                { k: "Allow messages from", v: "Connections + 2nd-degree" },
                { k: "Sponsored offers", v: "Members you've interacted with" },
                { k: "Blocked members", v: "0" },
              ]} />
              <Btn variant="secondary" size="sm" className="mt-3" onClick={() => toast("info", "Blocked list is empty")}>Manage blocked list</Btn>
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <Toggle label="Send read receipts (blue double ticks)" checked onChange={() => toast("info", "Read receipts are always on for community trust")} />
            <Toggle label="Show when I'm typing" checked onChange={(v) => toast("success", v ? "Typing indicators on" : "Typing indicators off")} />
          </div>
        </div>
      </Accordion>

      <Accordion title={SECTIONS[6].label} hint={SECTIONS[6].hint} icon={SECTIONS[6].icon} open={sec === "data"} onToggle={() => toggle("data")}>
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Your data — portable</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Btn variant="secondary" icon={<Download size={14} aria-hidden />} onClick={() => toast("success", "Archive request received — download link by email within 24 h")}>Request archive</Btn>
              <Btn variant="secondary" onClick={() => toast("success", "Profile data exported as CSV")}>Export CSV</Btn>
              <Btn variant="secondary" onClick={() => toast("info", "Points & payments history opens in Rewards")}>Points & payments</Btn>
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <Toggle label="Mask my documents in the CV bank by default" checked onChange={(v) => toast("success", v ? "Masking on — HR passes unmask requests through you" : "Masking off — documents open on request")} />
            <Toggle label="Notify me when someone views my documents" checked onChange={(v) => toast("success", v ? "View alerts on" : "View alerts off")} />
          </div>
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-danger)]">Delete account — serious and permanent</p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
              Deleting removes your profile, points and contact cards from every member's book. Committee positions and ledger entries are retained for statutory records, anonymised.
            </p>
            <Btn variant="danger" size="sm" className="mt-3" icon={<Trash2 size={14} aria-hidden />} onClick={() => setDeleteOpen(true)}>Delete my account</Btn>
          </div>
        </div>
      </Accordion>

      {/* change password modal */}
      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Change password" size="sm">
        <div className="flex flex-col gap-3.5">
          <Field label="Current password" required><TextInput type="password" value={pwForm.current} onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })} /></Field>
          <Field label="New password" required hint="10+ characters, 1 number, 1 symbol"><TextInput type="password" value={pwForm.next} onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })} /></Field>
          <Field label="Repeat new password" required><TextInput type="password" invalid={pwForm.repeat.length > 0 && pwForm.repeat !== pwForm.next} value={pwForm.repeat} onChange={(e) => setPwForm({ ...pwForm, repeat: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => setPwOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!pwForm.current || pwForm.next.length < 10 || pwForm.next !== pwForm.repeat}
            onClick={() => { setPwOpen(false); setPwForm({ current: "", next: "", repeat: "" }); toast("success", "Password changed — other sessions signed out"); }}>Update password</Btn>
        </div>
      </Modal>

      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} danger confirmLabel="Delete everything"
        title="Delete your account?" body="Your profile, points, contact cards and messages will be permanently removed. This action cannot be undone."
        onConfirm={() => { setDeleteOpen(false); toast("danger", "Deletion scheduled — you have 14 days to cancel"); }} />
    </div>
  );
}

function ProfileSection() {
  const { currentMember, patchMember, toast, navigate, profileScore } = useApp();
  const m = currentMember!;
  const [form, setForm] = useState({ name: m.name, headline: m.headline, pronouns: m.pronouns ?? "", bio: m.bio ?? "" });
  return (
    <>
      <Card>
        <SectionHead title="Profile basics" hint={`Completeness ${profileScore.score}% — complete profiles rank higher.`} action={<Btn variant="quiet" size="sm" onClick={() => navigate("/onboarding")}>Run setup wizard</Btn>} />
        <div className="flex items-center gap-4">
          <Avatar name={m.name} hue={m.hue} size={72} src={m.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</p>
            <p className="text-[12.5px] text-[var(--st-text-2)]">{m.headline}</p>
            <div className="mt-1.5"><Pill tone="muted">{m.batch} · {m.dept} · {m.chapter}</Pill></div>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Name"><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Pronouns"><TextInput value={form.pronouns} placeholder="she/her" onChange={(e) => setForm({ ...form, pronouns: e.target.value })} /></Field>
          <Field label="Headline" className="sm:col-span-2"><TextInput value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} /></Field>
          <Field label="About" className="sm:col-span-2"><TextInput value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end">
          <Btn variant="primary" onClick={() => { patchMember(m.id, { name: form.name, headline: form.headline, pronouns: form.pronouns || undefined, bio: form.bio || undefined }); toast("success", "Profile saved — live on your public page"); }}>Save profile</Btn>
        </div>
      </Card>
      <Card>
        <SectionHead title="Profile tools" />
        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" onClick={() => navigate(`/member/${m.id}`)}>Preview public profile</Btn>
          <Btn variant="secondary" onClick={() => navigate("/me?tab=id")}>Membership card & QR</Btn>
          <Btn variant="secondary" onClick={() => navigate("/rewards")}>Rewards & achievements</Btn>
        </div>
      </Card>
    </>
  );
}

function VisibilitySection() {
  const { toast } = useApp();
  const [profileVis, setProfileVis] = useState("members");
  const [photoToNonMembers, setPhotoToNonMembers] = useState(true);
  const [searchEngines, setSearchEngines] = useState(true);
  const [showEmail, setShowEmail] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [showPoints, setShowPoints] = useState(true);
  const [showConnections, setShowConnections] = useState(true);
  return (
    <>
      <Card>
        <SectionHead title="Profile visibility" hint="Who can open your full profile." />
        <div className="flex flex-wrap gap-2">
          {[
            { key: "public", label: "Public", hint: "Anyone with the link" },
            { key: "members", label: "Members only", hint: "Signed-in alumni" },
            { key: "connections", label: "Connections", hint: "1st-degree only" },
          ].map((o) => (
            <button key={o.key} type="button" onClick={() => { setProfileVis(o.key); toast("success", `Profile visible to ${o.hint}`); }}
              className="t-anim rounded-[var(--st-radius-ctl)] border px-3.5 py-2 text-left"
              style={profileVis === o.key ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" } : { borderColor: "var(--st-border-strong)" }}>
              <span className="block text-[13px] font-semibold" style={{ color: profileVis === o.key ? "var(--st-accent-strong)" : "var(--st-text)" }}>{o.label}</span>
              <span className="block text-[11px] text-[var(--st-muted)]">{o.hint}</span>
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-3">
          <Toggle label="Show my photo to non-members (shared pages)" checked={photoToNonMembers} onChange={setPhotoToNonMembers} />
          <Toggle label="Allow search engines to index my public page" checked={searchEngines} onChange={setSearchEngines} />
        </div>
      </Card>
      <Card>
        <SectionHead title="Contact & activity fields" hint="These also control the QR shared card." />
        <div className="flex flex-col gap-3">
          <Toggle label="Show my email address" checked={showEmail} onChange={setShowEmail} />
          <Toggle label="Show my phone number" checked={showPhone} onChange={setShowPhone} />
          <Toggle label="Show my points & level" checked={showPoints} onChange={setShowPoints} />
          <Toggle label="Show my connections count" checked={showConnections} onChange={setShowConnections} />
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-[var(--st-muted)]">
          <Lock size={12} aria-hidden className="mt-0.5 shrink-0" />
          Blood group, address and date of birth are never public — they only serve the donor circle and ID verification.
        </p>
      </Card>
    </>
  );
}

/* =================== SETTINGS SCREEN (standalone page — separate concern) =================== */

/** Settings is its own concern (not a /me tab): account preferences, security,
 *  privacy and channels live here so the /me workspace stays about "me".
 *  Deep links /settings?sec=… land on the right section (remount via key). */
export function SettingsScreen() {
  const { query, navigate, currentMember } = useApp();
  const sec = typeof query.sec === "string" ? query.sec : undefined;
  if (!currentMember) {
    return (
      <SiteShell>
        <PageHead title="Settings" description="Preferences for your account, privacy and channels." />
        <Card>
          <p className="text-[13.5px]" style={{ color: "var(--st-text-2)" }}>Sign in to manage your settings.</p>
          <Btn variant="primary" size="sm" className="mt-3" onClick={() => navigate("/login")}>Sign in</Btn>
        </Card>
      </SiteShell>
    );
  }
  return (
    <SiteShell>
      <PageHead title="Settings" description="Preferences for your account, privacy, notifications and data — separated from your profile workspace." />
      <SettingsBody key={sec ?? "settings"} initialSection={sec} />
    </SiteShell>
  );
}
