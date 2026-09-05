"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2, ChevronRight, Droplet, Flag, FolderOpen, Heart, MoreHorizontal, Pencil, Plus,
  Shield, ShieldCheck, Trash2, Users, X,
} from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, ConfirmDialog, EmptyState, Field, IconButton, KeyValue, Menu,
  MenuItem, Modal, Pill, Progress, Select, StatusPill, TextInput, Textarea, Toggle, cx,
} from "./ui";
import { memberById, moderationTrend } from "./data";
import { ChartBars } from "./visuals";
import type { BloodDonorEntry, Group, ReportItem } from "./types";

/* =================== REPORT MODERATION QUEUE (network) =================== */

export function ReportsModerationScreen() {
  const { reportList, setReportStatus, memberList, toast } = useApp();
  const [detail, setDetail] = useState<ReportItem | null>(null);
  const [confirm, setConfirm] = useState<{ report: ReportItem; action: "uphold" | "dismiss" } | null>(null);

  const active = reportList.filter((r) => r.status === "active");
  const reviewed = reportList.filter((r) => r.status === "reviewed");
  const dismissed = reportList.filter((r) => r.status === "dismissed");
  const penalized = active.reduce((s, r) => s + r.pointsPenalty, 0);
  const membersAffected = new Set(active.map((r) => r.memberId)).size;

  const columns: Column<ReportItem>[] = [
    { key: "member", label: "Reported member", sortable: true, sortValue: (r) => memberById(r.memberId)?.name ?? "", render: (r) => {
      const m = memberById(r.memberId);
      return m ? (
        <div className="flex items-center gap-2.5">
          <Avatar name={m.name} hue={m.hue} size={34} />
          <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span><span className="block text-[11.5px] text-[var(--st-muted)]">{m.dept} · {m.batch}</span></div>
        </div>
      ) : <span className="text-[12.5px]">—</span>;
    } },
    { key: "reason", label: "Reason", render: (r) => <Pill tone={r.status === "active" ? "danger" : "muted"}>{r.reason}</Pill> },
    { key: "reporter", label: "Reported by", sortable: true, sortValue: (r) => memberById(r.reporterId)?.name ?? "", render: (r) => <span className="text-[12.5px]">{memberById(r.reporterId)?.name ?? "—"}</span> },
    { key: "penalty", label: "Ranking impact", align: "right", sortable: true, sortValue: (r) => r.pointsPenalty, render: (r) => (
      <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: r.pointsPenalty && r.status === "active" ? "var(--st-danger)" : "var(--st-muted)" }}>
        {r.status === "active" ? `−${r.pointsPenalty}` : "0"}
      </span>
    ) },
    { key: "date", label: "Filed", sortable: true, sortValue: (r) => r.date, render: (r) => <span className="text-[12.5px]">{r.date}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];

  return (
    <AdminShell scope="network">
      <AdminPage title="Report moderation" description="Community flags against members. Active reports subtract ranking points in search; upholding keeps the penalty, dismissing removes it."
        breadcrumb={[{ label: "Network", to: "/admin/network" }, { label: "Report moderation" }]}>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Active reports", value: active.length, hint: "awaiting review", tone: "danger" as const, icon: Flag },
            { label: "Members affected", value: membersAffected, hint: "flagged profiles", tone: "warning" as const, icon: Users },
            { label: "Points deducted", value: penalized, hint: "from live rankings", tone: "danger" as const, icon: Shield },
            { label: "Resolved this term", value: reviewed.length + dismissed.length, hint: `${reviewed.length} upheld · ${dismissed.length} dismissed`, tone: "success" as const, icon: CheckCircle2 },
          ].map((s) => (
            <Card key={s.label}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex min-w-0 items-baseline justify-between gap-2">
                    <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{s.label}</span>
                    <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{s.hint}</span>
                  </p>
                  <p className="font-mono-technical mt-1 text-[24px] font-bold" style={{ color: s.tone === "danger" ? "var(--st-danger)" : s.tone === "success" ? "var(--st-accent-strong)" : "var(--st-text)" }}>{s.value}</p>
                </div>
                <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <s.icon size={16} />
                </span>
              </div>
            </Card>
          ))}
        </div>

        {/* report trend */}
        <Card className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Reports filed vs upheld — last 8 months</p>
              <p className="text-[12px] text-[var(--st-text-2)]">Upheld reports deduct ranking points; dismissals restore them automatically.</p>
            </div>
            <Pill tone="muted">~36% uphold rate</Pill>
          </div>
          <div className="mt-2">
            <ChartBars data={moderationTrend} xKey="month" series={[{ key: "filed", label: "Filed" }, { key: "upheld", label: "Upheld", tone: "success" }]} height={180} />
          </div>
        </Card>

        <DataTable ariaLabel="Member reports" rows={reportList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${memberById(r.memberId)?.name ?? ""} ${memberById(r.reporterId)?.name ?? ""} ${r.reason} ${r.details}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["active", "reviewed", "dismissed"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<ChevronRight size={14} />} onClick={() => { setDetail(r); close(); }}>Review details</MenuItem>
                {r.status === "active" && (<>
                  <MenuItem icon={<ShieldCheck size={14} />} onClick={() => { setConfirm({ report: r, action: "uphold" }); close(); }}>Uphold (keep penalty)</MenuItem>
                  <MenuItem icon={<X size={14} />} onClick={() => { setConfirm({ report: r, action: "dismiss" }); close(); }}>Dismiss (restore points)</MenuItem>
                </>)}
              </>)}
            </Menu>
          )} />

        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">How penalties work</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--st-text-2)]">
            Search ranking adds a member's standing (community points and peer rating) and subtracts <strong>25 points per active report</strong>. Upholding a report freezes it as reviewed — the penalty stays applied and the member is notified with a remediation path. Dismissing removes the penalty entirely and logs the decision for audit.
          </p>
        </Card>
      </AdminPage>

      {/* review modal */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Review report" size="lg"
        footer={<>
          <Btn variant="quiet" onClick={() => setDetail(null)}>Close</Btn>
          {detail?.status === "active" && (<>
            <Btn variant="secondary" onClick={() => { setConfirm({ report: detail, action: "dismiss" }); setDetail(null); }}>Dismiss</Btn>
            <Btn variant="primary" onClick={() => { setConfirm({ report: detail, action: "uphold" }); setDetail(null); }}>Uphold penalty</Btn>
          </>)}
        </>}>
        {detail && (() => {
          const m = memberById(detail.memberId);
          const reporter = memberById(detail.reporterId);
          return (
            <div className="flex flex-col gap-4">
              {m && (
                <div className="flex items-center gap-3.5 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                  <Avatar name={m.name} hue={m.hue} size={46} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</p>
                    <p className="text-[12.5px] text-[var(--st-text-2)]">{m.headline}</p>
                    <p className="mt-1 font-mono-technical text-[11.5px] text-[var(--st-muted)]">memberID {m.id} · {m.points} pts · rating {m.rating ?? "—"}</p>
                  </div>
                  <Pill tone="danger">−{detail.pointsPenalty} live</Pill>
                </div>
              )}
              <KeyValue columns={2} items={[
                { k: "Reason", v: detail.reason },
                { k: "Filed", v: detail.date },
                { k: "Reporter", v: reporter?.name ?? "—" },
                { k: "Status", v: detail.status },
              ]} />
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Details from the reporter</p>
                <p className="mt-1.5 rounded-[var(--st-radius-ctl)] border p-3 text-[13.5px] leading-relaxed text-[var(--st-text-2)]" style={{ borderColor: "var(--st-border)" }}>{detail.details}</p>
              </div>
              <Banner tone="info" title="Moderation policy">
                Uphold only with evidence — peer testimony or activity logs. Penalties are visible to the member as "active community reports" on their profile and demote them in every search ranking.
              </Banner>
            </div>
          );
        })()}
      </Modal>

      {/* decision confirmation — the final interaction stage before the ruling */}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          const m = memberById(confirm.report.memberId);
          if (confirm.action === "uphold") {
            setReportStatus(confirm.report.id, "reviewed");
            toast("success", `Report upheld — ${m?.name} keeps −${confirm.report.pointsPenalty} ranking points and is notified`);
          } else {
            setReportStatus(confirm.report.id, "dismissed");
            toast("success", `Report dismissed — ${m?.name} regains ${confirm.report.pointsPenalty} ranking points`);
          }
          setConfirm(null);
        }}
        title={confirm?.action === "uphold" ? "Uphold this report?" : "Dismiss this report?"}
        body={confirm ? (confirm.action === "uphold"
          ? `${memberById(confirm.report.memberId)?.name} keeps a −${confirm.report.pointsPenalty} ranking penalty, sees the "active community reports" banner on their profile, and receives a remediation notice. The decision is logged for audit.`
          : `${memberById(confirm.report.memberId)?.name} regains ${confirm.report.pointsPenalty} ranking points immediately, the profile banner clears, and search rankings re-rank within the hour. The dismissal is logged for audit.`)
          : ""}
        confirmLabel={confirm?.action === "uphold" ? "Uphold penalty" : "Dismiss report"}
        danger={confirm?.action === "uphold"} />
    </AdminShell>
  );
}

/* =================== GROUPS ADMIN (network) =================== */

export function GroupsAdminScreen() {
  const { groupList, patchGroup, addGroup, toast } = useApp();
  const [edit, setEdit] = useState<Group | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [pauseTarget, setPauseTarget] = useState<Group | null>(null);

  const totalMembers = groupList.reduce((s, g) => s + g.members, 0);

  const columns: Column<Group>[] = [
    { key: "name", label: "Group", sortable: true, sortValue: (g) => g.name, render: (g) => (
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${g.hue} 42% 44%)` }}><FolderOpen size={15} /></span>
        <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{g.name}</span><span className="block text-[11.5px] text-[var(--st-muted)]">{g.category}</span></div>
      </div>
    ) },
    { key: "privacy", label: "Privacy", render: (g) => <Pill tone="muted">{g.privacy}</Pill> },
    { key: "members", label: "Members", align: "right", sortable: true, sortValue: (g) => g.members, render: (g) => <span className="font-mono-technical text-[12.5px] font-semibold">{g.members.toLocaleString()}</span> },
    { key: "posts", label: "Posts / mo", align: "right", sortable: true, sortValue: (g) => g.posts, render: (g) => <span className="font-mono-technical text-[12.5px]">{g.posts}</span> },
    { key: "activity", label: "Activity", render: (g) => <Pill tone={g.activity === "Very active" ? "success" : g.activity === "Active" ? "accent" : "muted"} dot>{g.activity}</Pill> },
    { key: "organizer", label: "Organizer", render: (g) => {
      const m = memberById(g.organizerId);
      return <span className="text-[12.5px]">{m?.name ?? "—"}</span>;
    } },
    { key: "status", label: "Status", render: (g) => <Pill tone={g.status === "active" ? "success" : "warning"} dot>{g.status}</Pill> },
  ];

  return (
    <AdminShell scope="network">
      <AdminPage title="Groups" description="Departments, affinity circles and service squads. Group privacy and activity drive their visibility across the member app."
        breadcrumb={[{ label: "Network", to: "/admin/network" }, { label: "Groups" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>Create group</Btn>}>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: "Groups", value: groupList.length, hint: `${groupList.filter((g) => g.status === "active").length} active` },
            { label: "Total members", value: totalMembers.toLocaleString(), hint: "across all groups" },
            { label: "Very active", value: groupList.filter((g) => g.activity === "Very active").length, hint: "150+ posts/month" },
          ].map((s) => (
            <Card key={s.label}>
              <p className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{s.label}</span>
                <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{s.hint}</span>
              </p>
              <p className="font-mono-technical mt-1 text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{s.value}</p>
            </Card>
          ))}
        </div>

        <DataTable ariaLabel="Groups" rows={groupList} columns={columns} getRowId={(g) => g.id}
          search={(g, q) => `${g.name} ${g.category} ${g.description} ${memberById(g.organizerId)?.name ?? ""}`.toLowerCase().includes(q)}
          filters={[{ key: "privacy", label: "Privacy", options: ["Public", "Members only"].map((p) => ({ value: p, label: p })), predicate: (g, v) => g.privacy === v }]}
          rowActions={(g) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(g); close(); }}>Edit group</MenuItem>
                <MenuItem icon={<Users size={14} />} onClick={() => { toast("info", `Members list (g: ${g.name})`); close(); }}>Members</MenuItem>
                <MenuItem danger icon={g.status === "active" ? <X size={14} /> : <CheckCircle2 size={14} />} onClick={() => { setPauseTarget(g); close(); }}>
                  {g.status === "active" ? "Pause group" : "Reactivate group"}
                </MenuItem>
                <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { toast("info", "Deletion requires two approvers"); close(); }}>Delete</MenuItem>
              </>)}
            </Menu>
          )} />
      </AdminPage>

      {/* edit modal */}
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit group" description={edit?.name} size="lg"
        footer={<><Btn variant="quiet" onClick={() => setEdit(null)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => {
            if (!edit) return;
            const form = document.getElementById("edit-group-form") as HTMLFormElement | null;
            const fd = new FormData(form ?? undefined);
            const name = String(fd.get("name") || edit.name).trim();
            if (!name) { toast("danger", "Group name is required"); return; }
            patchGroup(edit.id, {
              name,
              category: String(fd.get("category") || edit.category),
              privacy: (String(fd.get("privacy") || edit.privacy)) as Group["privacy"],
              description: String(fd.get("description") || edit.description),
            });
            setEdit(null);
            toast("success", `${name} updated — the public group page reflects the change`);
          }}>Save changes</Btn></>}>
        {edit && (
          <form id="edit-group-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
            <Field label="Group name" required className="sm:col-span-2" htmlFor="g-name"><TextInput id="g-name" name="name" defaultValue={edit.name} /></Field>
            <Field label="Category" htmlFor="g-cat"><Select id="g-cat" name="category" defaultValue={edit.category}>{["Department", "Affinity", "Career", "Social", "Service"].map((c) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Privacy" htmlFor="g-priv"><Select id="g-priv" name="privacy" defaultValue={edit.privacy}><option>Public</option><option>Members only</option></Select></Field>
            <Field label="Description" className="sm:col-span-2" htmlFor="g-desc"><Textarea id="g-desc" name="description" rows={3} defaultValue={edit.description} /></Field>
            <div className="sm:col-span-2 flex flex-col gap-3">
              <Toggle checked={edit.status === "active"} onChange={(v) => patchGroup(edit.id, { status: v ? "active" : "paused" })} label="Active — visible in discovery" />
              <Toggle checked={edit.joined} onChange={(v) => patchGroup(edit.id, { joined: v })} label="Your admin account is a member" />
            </div>
          </form>
        )}
      </Modal>

      {/* create modal — actually adds the group to the store */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Create group" size="lg"
        footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => {
            const form = document.getElementById("create-group-form") as HTMLFormElement | null;
            const fd = new FormData(form ?? undefined);
            const name = String(fd.get("name") ?? "").trim();
            if (!name) { toast("danger", "Give the group a name"); return; }
            addGroup({
              name,
              category: String(fd.get("category") || "Affinity"),
              privacy: (String(fd.get("privacy") || "Members only")) as Group["privacy"],
              description: String(fd.get("description") || ""),
            });
            setNewOpen(false);
            toast("success", `${name} created — live in the public groups directory`);
          }}>Create group</Btn></>}>
        <form id="create-group-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          <Field label="Group name" required className="sm:col-span-2" htmlFor="gn-name"><TextInput id="gn-name" name="name" placeholder="e.g. EEE Startup Circle" /></Field>
          <Field label="Category" htmlFor="gn-cat"><Select id="gn-cat" name="category">{["Department", "Affinity", "Career", "Social", "Service"].map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Privacy" htmlFor="gn-priv"><Select id="gn-priv" name="privacy"><option>Members only</option><option>Public</option></Select></Field>
          <Field label="Description" className="sm:col-span-2" htmlFor="gn-desc"><Textarea id="gn-desc" name="description" rows={3} placeholder="What happens in this group, and who should join?" /></Field>
        </form>
      </Modal>

      {/* pause confirmation */}
      <ConfirmDialog
        open={!!pauseTarget}
        onClose={() => setPauseTarget(null)}
        onConfirm={() => {
          if (!pauseTarget) return;
          const pausing = pauseTarget.status === "active";
          patchGroup(pauseTarget.id, { status: pausing ? "paused" : "active" });
          toast(pausing ? "danger" : "success", pausing ? `${pauseTarget.name} paused — join is disabled and it leaves discovery` : `${pauseTarget.name} reactivated — back in discovery`);
          setPauseTarget(null);
        }}
        title={pauseTarget?.status === "active" ? `Pause ${pauseTarget?.name}?` : `Reactivate ${pauseTarget?.name}?`}
        body={pauseTarget?.status === "active"
          ? "Members keep their membership and history, but the group leaves discovery, the join button disables, and organizers get a notice. You can reactivate any time."
          : "The group returns to public discovery with join enabled, and organizers are notified it's live again."}
        confirmLabel={pauseTarget?.status === "active" ? "Pause group" : "Reactivate group"}
        danger={pauseTarget?.status === "active"} />
    </AdminShell>
  );
}

/* =================== BLOOD BANK ADMIN (site) =================== */

const BLOOD_GROUPS = ["O+", "O−", "A+", "A−", "B+", "B−", "AB+", "AB−"];

export function BloodBankAdminScreen() {
  const { donorList, patchDonor, memberList, toast } = useApp();
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastSent, setBroadcastSent] = useState<{ group: string; need: string; reached: number } | null>(null);

  const rows = donorList.map((d) => ({ ...d, member: memberList.find((m) => m.id === d.memberId) }));
  const available = donorList.filter((d) => d.available).length;
  const donations = donorList.reduce((s, d) => s + d.donations, 0);

  const columns: Column<BloodDonorEntry & { member?: ReturnType<typeof memberById> }>[] = [
    { key: "donor", label: "Donor", sortable: true, sortValue: (d) => d.member?.name ?? "", render: (d) => d.member ? (
      <div className="flex items-center gap-2.5">
        <Avatar name={d.member.name} hue={d.member.hue} size={34} />
        <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{d.member.name}</span><span className="block text-[11.5px] text-[var(--st-muted)]">{d.member.dept} · {d.member.batch} · {d.member.city}</span></div>
      </div>
    ) : <span className="text-[12.5px]">—</span> },
    { key: "bloodGroup", label: "Group", render: (d) => (
      <span className="grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)] font-mono-technical text-[12px] font-bold" style={{ background: "var(--st-danger-subtle, rgba(190,18,60,0.1))", color: "var(--st-danger)" }}>{d.bloodGroup}</span>
    ) },
    { key: "available", label: "Available", render: (d) => (
      <Toggle checked={d.available} onChange={(v) => { patchDonor(d.memberId, { available: v }); toast(v ? "success" : "info", v ? "Donor marked available — joins matching broadcasts" : "Donor marked recovering — excluded from broadcasts"); }} label="" small />
    ) },
    { key: "lastDonation", label: "Last donation", sortable: true, sortValue: (d) => d.lastDonation, render: (d) => <span className="text-[12.5px]">{d.lastDonation}</span> },
    { key: "donations", label: "Lifetime", align: "right", sortable: true, sortValue: (d) => d.donations, render: (d) => <span className="font-mono-technical text-[12.5px] font-semibold">{d.donations}</span> },
    { key: "eligibility", label: "Eligibility", render: (d) => {
      const eligible = d.available && d.donations > 0;
      return <Pill tone={eligible ? "success" : d.available ? "warning" : "muted"} dot>{eligible ? "Eligible" : d.available ? "New donor" : "Recovering"}</Pill>;
    } },
  ];

  const groupCounts = BLOOD_GROUPS.map((g) => ({ group: g, count: donorList.filter((d) => d.bloodGroup === g).length, available: donorList.filter((d) => d.bloodGroup === g && d.available).length }));
  const maxCount = Math.max(1, ...groupCounts.map((g) => g.count));

  return (
    <AdminShell scope="site">
      <AdminPage title="Blood bank" description="The donor register — availability, eligibility windows and broadcast history for urgent requests."
        breadcrumb={[{ label: "Site", to: "/admin" }, { label: "Blood bank" }]}
        actions={<Btn variant="primary" icon={<Droplet size={14} aria-hidden />} onClick={() => { setBroadcastOpen(true); setBroadcastSent(null); }}>Broadcast request</Btn>}>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Registered donors", value: donorList.length, hint: "on the list" },
            { label: "Available now", value: available, hint: "can donate today" },
            { label: "Lifetime donations", value: donations, hint: "logged by admins" },
            { label: "Median response", value: "42 min", hint: "broadcast → first donor" },
          ].map((s) => (
            <Card key={s.label}>
              <p className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{s.label}</span>
                <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{s.hint}</span>
              </p>
              <p className="font-mono-technical mt-1 text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{s.value}</p>
            </Card>
          ))}
        </div>

        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Coverage by blood group</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {groupCounts.map((g) => (
              <div key={g.group} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <div className="flex items-center justify-between">
                  <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-danger)" }}>{g.group}</span>
                  <span className="text-[11.5px] text-[var(--st-muted)]">{g.available}/{g.count} free</span>
                </div>
                <div className="mt-2"><Progress value={(g.count / maxCount) * 100} tone={g.count === 0 ? "danger" : "accent"} /></div>
              </div>
            ))}
          </div>
        </Card>

        <DataTable ariaLabel="Blood donors" rows={rows} columns={columns} getRowId={(d) => d.memberId}
          search={(d, q) => `${d.member?.name ?? ""} ${d.bloodGroup}`.toLowerCase().includes(q)}
          filters={[{ key: "group", label: "Blood group", options: BLOOD_GROUPS.map((g) => ({ value: g, label: g })), predicate: (d, v) => d.bloodGroup === v }]} />

        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Recent broadcasts</p>
          <div className="mt-2.5 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
            {[
              { date: "28 Aug 2026", group: "O−", need: "Surgical, Square Hospital, Dhaka", reached: 3, responded: "1 donor in 22 min" },
              { date: "11 Jul 2026", group: "B+", need: "Thalassemia transfusion, chattogram", reached: 7, responded: "3 donors confirmed" },
              { date: "2 Jun 2026", group: "A+", need: "Maternal, Rajshahi Medical", reached: 5, responded: "2 donors confirmed" },
            ].map((b) => (
              <div key={b.date + b.group} className="flex flex-wrap items-center gap-3 py-3">
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "var(--st-danger)" }}><Heart size={15} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{b.need}</p>
                  <p className="text-[11.5px] text-[var(--st-muted)]">{b.date} · {b.group} · reached {b.reached} donors</p>
                </div>
                <Pill tone="success" dot>{b.responded}</Pill>
              </div>
            ))}
          </div>
        </Card>
      </AdminPage>

      {/* broadcast composer — full interaction flow with review + sent summary */}
      <Modal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} title="Broadcast a blood request" size="md"
        description="Targets available donors of the group by SMS, email and push — median first response is 42 minutes."
        footer={broadcastSent ? (<>
          <Btn variant="quiet" onClick={() => setBroadcastOpen(false)}>Close</Btn>
          <Btn variant="primary" onClick={() => setBroadcastOpen(false)}>Done</Btn>
        </>) : (<>
          <Btn variant="quiet" onClick={() => setBroadcastOpen(false)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => {
            const form = document.getElementById("broadcast-form") as HTMLFormElement | null;
            const fd = new FormData(form ?? undefined);
            const group = String(fd.get("group") || "O−");
            const need = String(fd.get("need") ?? "").trim();
            const hospital = String(fd.get("hospital") ?? "").trim();
            if (!need || !hospital) { toast("danger", "Describe the need and the hospital"); return; }
            const reached = donorList.filter((d) => d.bloodGroup === group && d.available).length;
            setBroadcastSent({ group, need: `${need} · ${hospital}`, reached });
            toast("success", `Broadcast sent to ${reached} available ${group} donors`);
          }}>Review and send</Btn>
        </>)}>
        {broadcastSent ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <span aria-hidden className="grid h-14 w-14 place-items-center rounded-full text-white" style={{ background: "var(--st-success)" }}>
              <Heart size={22} />
            </span>
            <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>Broadcast delivered</p>
            <p className="text-[13px] text-[var(--st-text-2)]">{broadcastSent.reached} available {broadcastSent.group} donors received: <b>{broadcastSent.need}</b></p>
            <KeyValue className="w-full" columns={2} items={[
              { k: "Channels", v: "SMS · Email · Push" },
              { k: "Median response", v: "42 minutes" },
              { k: "Expires", v: "in 24 hours" },
              { k: "Logged in", v: "broadcast history" },
            ]} />
          </div>
        ) : (
          <form id="broadcast-form" className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
            <Field label="Blood group" required htmlFor="bb-group">
              <Select id="bb-group" name="group" defaultValue="O−">
                {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </Select>
            </Field>
            <Field label="Hospital / unit" required htmlFor="bb-hospital" hint="Where donors should report.">
              <TextInput id="bb-hospital" name="hospital" placeholder="e.g. Square Hospital, ICU 4B" />
            </Field>
            <Field label="What is needed" required htmlFor="bb-need">
              <Select id="bb-need" name="need">
                <option>Surgical — 2 units</option>
                <option>Thalassemia transfusion</option>
                <option>Maternal emergency</option>
                <option>Accident trauma — 3 units</option>
              </Select>
            </Field>
            <Banner tone="warning" title="Confirm before sending">
              Only donors marked <b>available</b> in this group are notified — pausing a donor excludes them for 90 days (recovery window).
            </Banner>
          </form>
        )}
      </Modal>
    </AdminShell>
  );
}
