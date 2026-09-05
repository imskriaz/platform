"use client";

import React, { useState } from "react";
import { BadgeCheck, Building2, CheckCircle2, ChevronRight, FileText, Globe, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2, Users2, X } from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import { EntityEditModal } from "./entity-edit";
import {
  Avatar, Banner, Btn, Card, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, KeyValue, Menu,
  MenuItem, Modal, PageHead, Pill, SegTabs, Select, StatusPill, TextInput, Textarea, Toggle, cx,
} from "./ui";
import {
  committeePositions, memberTypes as seedMemberTypes, membershipPlans, members as allMembers,
  networkRoleDefs, profileFields as seedFields, sites,
} from "./data";
import type { ProfileField, RoleDef } from "./types";

/* =================== NETWORK DASHBOARD =================== */

export function NetworkDashboardScreen() {
  const { navigate, memberList, content } = useApp();
  return (
    <AdminShell scope="network">
      <AdminPage title="Riverside University Alumni Association" description="Network-wide view: chapters, people, governance and finance."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate("/admin/network/sites")}>Add chapter site</Btn>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            ["Chapter sites", "4", "1 in formation", undefined],
            ["Network members", (memberList.length * 1070).toLocaleString(), "across all chapters", undefined],
            ["Published posts", String(content.filter((c) => c.status === "published").length * 40), "network-wide", undefined],
            ["Open ballots", "2", "by-law vote + survey", "var(--st-accent)"],
          ].map(([label, value, hint, tone]) => (
            <Card key={label as string}>
              <p className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{label}</span>
                <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{hint}</span>
              </p>
              <p className="mt-1.5 font-mono-technical text-[26px] font-bold leading-none" style={{ color: (tone as string) ?? "var(--st-text)" }}>{value}</p>
            </Card>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Quick actions</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[["Sites", "/admin/network/sites"], ["People", "/admin/network/people"], ["Elections", "/admin/network/elections"], ["Finance", "/admin/network/finance"], ["Memberships", "/admin/network/memberships"], ["Settings", "/admin/network/settings"]].map(([l, to]) => (
                <Btn key={l} variant="secondary" onClick={() => navigate(to)}>{l}</Btn>
              ))}
            </div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Needs your attention</p>
            <div className="mt-3 flex flex-col gap-2.5 text-[12.5px]">
              {[
                ["By-law ballot closes 24 Sep — remind voters", "governance"],
                ["3 proposals await committee review (BDT 1.78 M)", "finance"],
                ["Expiry reminders task failed — retry from task queue", "ops"],
                ["Bulletin theme update 3.0.2 available for chapters", "extend"],
              ].map(([t, tag]) => (
                <div key={t} className="flex items-center gap-2.5">
                  <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-warning)" }} />
                  <span className="min-w-0 flex-1" style={{ color: "var(--st-text-2)" }}>{t}</span>
                  <Pill tone="muted">{tag}</Pill>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Chapter sites</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {sites.filter((s) => s.networkId === "ruaa").map((s) => (
              <button key={s.id} type="button" onClick={() => navigate("/admin/network/sites")} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
                <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `linear-gradient(135deg, hsl(${s.id.length * 37} 40% 42%), var(--st-accent-strong))` }}><Building2 size={16} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{s.name}</span><span className="block text-[12px] text-[var(--st-text-2)]">{s.members.toLocaleString()} members · {s.posts} posts</span></span>
                <StatusPill status={s.status} />
              </button>
            ))}
          </div>
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== SITES (CHAPTERS) =================== */

export function NetworkSitesScreen() {
  const { navigate, toast, setActiveSite } = useApp();
  const [newOpen, setNewOpen] = useState(false);
  const columns: Column<(typeof sites)[0]>[] = [
    { key: "name", label: "Site", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `linear-gradient(135deg, hsl(${r.id.length * 37} 40% 42%), var(--st-accent-strong))` }}><Building2 size={15} /></span>
        <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block font-mono-technical text-[11.5px] text-[var(--st-muted)]">{r.path}</span></div>
      </div>
    ) },
    { key: "chapter", label: "Chapter", render: (r) => <span className="text-[12.5px]">{r.chapter}</span> },
    { key: "members", label: "Members", align: "right", sortable: true, sortValue: (r) => r.members, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.members.toLocaleString()}</span> },
    { key: "theme", label: "Theme", render: (r) => <Pill tone="muted">{r.theme}</Pill> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
    { key: "reg", label: "Registered", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.registered}</span> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Sites" description="Chapter sites of the association. Each site has its own content, directory and admins."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>Add site</Btn>}>
        <DataTable ariaLabel="Sites list" rows={sites.filter((s) => s.networkId === "ruaa")} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.chapter} ${r.path}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["active", "draft", "archived"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Building2 size={14} />} onClick={() => { setActiveSite(r.id); navigate("/admin"); toast("success", `Admin context switched to ${r.name}`); close(); }}>Manage this site</MenuItem>
                <MenuItem icon={<Globe size={14} />} onClick={() => { setActiveSite(r.id); navigate("/www"); close(); }}>Open public site</MenuItem>
              </>)}
            </Menu>
          )} />
        <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Add a chapter site" description="A new site starts with the default Community theme and the network's member types." size="md"
          footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setNewOpen(false); toast("success", "Chapter site created — finish setup in its dashboard"); }}>Create site</Btn></>}>
          <div className="flex flex-col gap-3.5">
            <Field label="Site name" required htmlFor="ns-name"><TextInput id="ns-name" placeholder="e.g. RUAA Singapore Chapter" /></Field>
            <Field label="Chapter label" required htmlFor="ns-ch"><TextInput id="ns-ch" placeholder="e.g. Singapore" /></Field>
            <Field label="Path" required htmlFor="ns-path" hint="ruaa.org/<path>"><TextInput id="ns-path" className="font-mono-technical" placeholder="singapore" /></Field>
            <Field label="Starting theme" htmlFor="ns-theme"><Select id="ns-theme"><option>Community</option><option>Bulletin</option><option>Journal</option></Select></Field>
            <Banner tone="info">The new site inherits member types, profile fields and language packs from the network. Extensions are allowed per-site later.</Banner>
          </div>
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== PEOPLE (network) =================== */

export function NetworkPeopleScreen() {
  const { navigate, memberList, patchMember, toast } = useApp();
  const [edit, setEdit] = useState<(typeof memberList)[0] | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmails, setInviteEmails] = useState("");
  const [inviteType, setInviteType] = useState("Annual member");
  const columns: Column<(typeof memberList)[0]>[] = [
    { key: "name", label: "Person", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <button type="button" className="flex min-w-0 items-center gap-2.5 text-left" onClick={() => navigate(`/member/${r.id}`)}>
        <Avatar name={r.name} hue={r.hue} size={32} />
        <span className="min-w-0"><span className="block truncate font-semibold hover:underline" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block truncate text-[12px] text-[var(--st-muted)]">{r.headline}</span></span>
      </button>
    ) },
    { key: "roles", label: "Network roles", render: (r) => <span className="flex flex-wrap gap-1">{r.id === "m-004" ? <Pill tone="accent">network-admin</Pill> : r.id === "m-005" ? <Pill tone="info">site-manager</Pill> : r.id === "m-002" ? <Pill tone="info">it-team</Pill> : <Pill tone="muted">member</Pill>}</span> },
    { key: "chapter", label: "Chapter", sortable: true, sortValue: (r) => r.chapter, render: (r) => <span className="text-[12.5px]">{r.chapter}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
    { key: "last", label: "Last active", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.lastActive}</span> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="People" description="Everyone in the association with their network and site roles."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setInviteOpen(true)}>Invite person</Btn>}>
        <DataTable ariaLabel="Network people" rows={memberList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.email} ${r.chapter} ${r.company}`.toLowerCase().includes(q)}
          filters={[
            { key: "chapter", label: "Chapter", options: ["Dhaka", "North America", "Europe"].map((c) => ({ value: c, label: c })), predicate: (r, v) => r.chapter === v },
            { key: "status", label: "Status", options: ["active", "invited", "pending", "suspended"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v },
          ]}
          bulkActions={(sel, clear) => (
            <>
              <Btn variant="secondary" size="sm" onClick={() => { toast("success", `Role assignment dialog for ${sel.length} people`); clear(); }}>Assign role</Btn>
              <Btn variant="secondary" size="sm" onClick={() => { toast("success", `${sel.length} re-invitations sent`); clear(); }}>Re-send invite</Btn>
            </>
          )}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit in modal</MenuItem>
                <MenuItem icon={<BadgeCheck size={14} />} onClick={() => { patchMember(r.id, { membershipStatus: "active" }); toast("success", "Membership marked active"); close(); }}>Mark membership active</MenuItem>
                {r.status !== "suspended"
                  ? <MenuItem danger icon={<X size={14} />} onClick={() => { patchMember(r.id, { status: "suspended" }); toast("info", `${r.name} suspended — access paused, record kept`); close(); }}>Suspend access</MenuItem>
                  : <MenuItem icon={<BadgeCheck size={14} />} onClick={() => { patchMember(r.id, { status: "active" }); toast("success", `${r.name} reinstated`); close(); }}>Reinstate access</MenuItem>}
              </>)}
            </Menu>
          )} />

      {/* member edit — admins manage people in a modal, same as members manage their own */}
      <EntityEditModal entity={edit} title="Edit member" description={edit ? `${edit.memberType} · ${edit.chapter}` : ""}
        fields={[
          { key: "name", label: "Name", required: true },
          { key: "headline", label: "Headline", wide: true },
          { key: "memberType", label: "Member type", type: "select", options: ["Life member", "Annual member", "Organization member", "Youth member", "HR / Employer"] },
          { key: "membershipStatus", label: "Membership", type: "select", options: ["active", "expiring", "expired", "pending", "rejected"] },
          { key: "level", label: "Level", type: "select", options: ["New", "Bronze", "Silver", "Gold", "Platinum"] },
          { key: "status", label: "Account status", type: "select", options: ["active", "invited", "pending", "suspended"] },
        ]}
        onClose={() => setEdit(null)}
        onSave={(patch) => { if (edit) { patchMember(edit.id, patch); toast("success", `${patch.name ?? edit.name} updated — live everywhere`); setEdit(null); } }} />

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite people" description="Comma-separated emails — each link expires in 7 days." size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setInviteOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!inviteEmails.trim()} onClick={() => {
            const count = inviteEmails.split(",").map((e) => e.trim()).filter((e) => /.+@.+\..+/.test(e)).length;
            setInviteOpen(false); setInviteEmails("");
            toast("success", `${count} invitation${count === 1 ? "" : "s"} queued — members get a 7-day link`);
          }}>Send invitations</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <Field label="Emails" required htmlFor="np-emails" hint="Comma separated">
            <Textarea id="np-emails" rows={3} value={inviteEmails} onChange={(e) => setInviteEmails(e.target.value)} placeholder="nadia@example.com, rafiq@example.com" />
          </Field>
          <Field label="Member type" htmlFor="np-type">
            <Select id="np-type" value={inviteType} onChange={(e) => setInviteType(e.target.value)}>
              {["Life member", "Annual member", "Organization member", "Youth member", "HR / Employer"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
        </div>
      </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== ROLES EDITOR =================== */

export function RolesScreen({ scope, roleDefs }: { scope: "network" | "platform"; roleDefs: RoleDef[] }) {
  const { toast } = useApp();
  const [selected, setSelected] = useState<string>(roleDefs[0].key);
  const [dirty, setDirty] = useState(false);
  const role = roleDefs.find((r) => r.key === selected) ?? roleDefs[0];

  return (
    <AdminShell scope={scope}>
      <AdminPage title={scope === "network" ? "Roles" : "Global roles"} description={scope === "network" ? "Network roles define what association duties a person can perform. Capabilities inherit downward into sites." : "Platform roles govern operators and support staff across every network."}
        breadcrumb={[{ label: "People", to: scope === "network" ? "/admin/network/people" : "/admin/platform/users" }, { label: "Roles" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New custom role")}>New role</Btn>}>
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="!p-0" padding="0">
            {roleDefs.map((r) => (
              <button key={r.key} type="button" onClick={() => { setSelected(r.key); setDirty(false); }}
                className={cx("t-anim flex w-full flex-wrap items-center gap-2 border-b p-3 text-left last:border-0", selected === r.key && "bg-[var(--st-accent-subtle)]")}
                style={{ borderColor: "var(--st-border)" }}>
                <ShieldCheck size={15} aria-hidden style={{ color: selected === r.key ? "var(--st-accent)" : "var(--st-muted)" }} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span>
                {r.source === "custom" && <Pill tone="info">custom</Pill>}
                <Pill tone="muted">{r.users}</Pill>
              </button>
            ))}
          </Card>
          <div className="flex flex-col gap-4">
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{role.name}</h2>
                    {dirty && <Pill tone="warning" dot>Unsaved changes</Pill>}
                  </div>
                  <p className="mt-1 max-w-xl text-[13px] text-[var(--st-text-2)]">{role.description}</p>
                </div>
                <div className="flex gap-2">
                  <Btn variant="secondary" size="sm" disabled={!dirty} onClick={() => { setDirty(false); }}>Discard</Btn>
                  <Btn variant="primary" size="sm" disabled={!dirty} onClick={() => { setDirty(false); toast("success", `${role.name} capabilities saved`); }}>Save role</Btn>
                </div>
              </div>
              <KeyValue className="mt-4" columns={3} items={[
                { k: "Key", v: role.key, mono: true },
                { k: "Scope", v: role.scope },
                { k: "People with this role", v: String(role.users) },
              ]} />
            </Card>
            <Card padding="0">
              <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Capabilities</p>
              <div className="flex flex-col">
                {role.capabilities.map((cap, i) => (
                  <div key={cap.name} className={cx("flex flex-wrap items-center gap-3 px-3.5 py-3", i > 0 && "border-t")} style={{ borderColor: "var(--st-border)" }}>
                    <Toggle small checked={cap.value} onChange={() => setDirty(true)} label={cap.name} />
                    <span className="min-w-0 flex-1 text-[13px] font-medium" style={{ color: "var(--st-text)" }}>{cap.name}</span>
                    {cap.inherited && <Pill tone="muted">{cap.inherited}</Pill>}
                  </div>
                ))}
              </div>
              <div className="border-t p-3.5" style={{ borderColor: "var(--st-border)" }}>
                <Banner tone="warning" title={`Changing capabilities affects ${role.users} ${role.users === 1 ? "person" : "people"}`}>Users keep their accounts; only what they can do changes. Sites show permission-denied screens for workspaces they lose access to.</Banner>
              </div>
            </Card>
          </div>
        </div>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== MEMBER TYPES =================== */

export function MemberTypesScreen({ scope = "network" }: { scope?: "network" | "platform" }) {
  const { toast, navigate } = useApp();
  const [sel, setSel] = useState(seedMemberTypes[0].id);
  const [dirty, setDirty] = useState(false);
  const mt = seedMemberTypes.find((m) => m.id === sel)!;
  const PERM = [
    ["Directory", ["view", "message", "company-page"]],
    ["Governance", ["vote", "stand"]],
    ["Finance", ["view reports", "entry"]],
    ["Jobs", ["apply", "post"]],
  ] as [string, string[]][];

  return (
    <AdminShell scope={scope}>
      <AdminPage title="Member types" description="Types define standing, directory visibility and what each kind of member can do."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New member type")}>New type</Btn>}>
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="!p-0" padding="0">
            {seedMemberTypes.map((m) => (
              <button key={m.id} type="button" onClick={() => { setSel(m.id); setDirty(false); }} className={cx("t-anim flex w-full items-center gap-2.5 border-b p-3 text-left last:border-0", sel === m.id && "bg-[var(--st-accent-subtle)]")} style={{ borderColor: "var(--st-border)" }}>
                <Users2 size={15} aria-hidden style={{ color: sel === m.id ? "var(--st-accent)" : "var(--st-muted)" }} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m.title}</span><span className="block font-mono-technical text-[11.5px] text-[var(--st-muted)]">{m.members.toLocaleString()} members</span></span>
              </button>
            ))}
          </Card>
          <div className="flex flex-col gap-4">
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{mt.title} {dirty && <Pill tone="warning" dot>Unsaved</Pill>}</h2>
                <div className="flex gap-2">
                  <Btn variant="secondary" size="sm" onClick={() => navigate("/admin/network/memberships")}>Membership plans</Btn>
                  <Btn variant="primary" size="sm" disabled={!dirty} onClick={() => { setDirty(false); toast("success", "Member type saved"); }}>Save</Btn>
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Title" htmlFor="mt-title"><TextInput id="mt-title" defaultValue={mt.title} onChange={() => setDirty(true)} /></Field>
                <Field label="Status" htmlFor="mt-status"><Select id="mt-status" defaultValue={mt.status} onChange={() => setDirty(true)}><option value="active">active</option><option value="draft">draft</option></Select></Field>
                <Field label="Description" className="sm:col-span-2" htmlFor="mt-desc"><Textarea id="mt-desc" defaultValue={mt.description} onChange={() => setDirty(true)} /></Field>
                <Field label="Profile visibility" htmlFor="mt-view"><Select id="mt-view" defaultValue={mt.view} onChange={() => setDirty(true)}><option>Public</option><option>Members only</option><option>Directory only</option></Select></Field>
                <div className="flex items-end"><div className="flex items-center gap-3"><Toggle checked={mt.directory} onChange={() => setDirty(true)} label="Show in directory" /><span className="text-[12px] text-[var(--st-muted)]">pages: grid, map, list</span></div></div>
              </div>
            </Card>
            <Card padding="0">
              <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Permissions</p>
              <div className="grid gap-0 sm:grid-cols-2">
                {PERM.map(([group, caps], gi) => (
                  <div key={group} className={cx("p-3.5", gi < 2 && "border-b sm:border-b-0", gi % 2 === 0 && "sm:border-r", "border-[var(--st-border)]")} style={{ borderColor: "var(--st-border)" }}>
                    <p className="text-[12px] font-bold uppercase tracking-wide text-[var(--st-text-2)]">{group}</p>
                    <div className="mt-2 flex flex-col gap-2">
                      {caps.map((c) => <Checkbox key={c} label={c} checked={mt.permissions[group]?.includes(c) ?? false} onChange={() => setDirty(true)} />)}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== PROFILE FIELDS (fields manager) =================== */

export function ProfileFieldsScreen({ scope = "network" }: { scope?: "network" | "platform" }) {
  const { toast } = useApp();
  const [fields, setFields] = useState<ProfileField[]>(seedFields);
  const [sel, setSel] = useState(seedFields[0].id);
  const [dirty, setDirty] = useState(false);
  const [adding, setAdding] = useState(false);
  const field = fields.find((f) => f.id === sel);
  const sections = [...new Set(fields.map((f) => f.section))];
  const TYPE_LABEL: Record<string, string> = { text: "Text", textarea: "Text area", email: "Email", phone: "Phone", url: "URL", number: "Number", date: "Date", select: "Select", radio: "Radio", checkbox: "Checkbox", file: "File" };

  const update = (id: string, patch: Partial<ProfileField>) => { setFields(fields.map((f) => (f.id === id ? { ...f, ...patch } : f))); setDirty(true); };

  return (
    <AdminShell scope={scope}>
      <AdminPage title="Profile fields" description="The fields manager defines registration and profile forms — type, conditional logic, required, placeholder and access."
        breadcrumb={[{ label: "People", to: "/admin/network/people" }, { label: "Profile fields" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setAdding(true)}>Add field</Btn>}>
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <Card className="!p-0" padding="0">
            {sections.map((sec) => (
              <div key={sec}>
                <p className="border-b px-3.5 py-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>{sec}</p>
                {fields.filter((f) => f.section === sec).map((f) => (
                  <button key={f.id} type="button" onClick={() => setSel(f.id)} className={cx("t-anim flex w-full flex-wrap items-center gap-2 border-b px-3.5 py-2.5 text-left last:border-0", sel === f.id && "bg-[var(--st-accent-subtle)]")} style={{ borderColor: "var(--st-border)" }}>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{f.label}</span>
                    {f.required && <Pill tone="danger">req</Pill>}
                    {f.core && <Pill tone="muted">core</Pill>}
                    <Pill tone="muted">{TYPE_LABEL[f.type]}</Pill>
                  </button>
                ))}
              </div>
            ))}
          </Card>
          <div className="flex flex-col gap-4">
            {field ? (
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{field.label}</h2>
                    {dirty && <Pill tone="warning" dot>Unsaved</Pill>}
                    {field.core && <Pill tone="info">core field</Pill>}
                  </div>
                  <div className="flex gap-2">
                    {!field.core && <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} onClick={() => { setFields(fields.filter((f) => f.id !== field.id)); setSel(fields[0].id); setDirty(true); }}>Delete</Btn>}
                    <Btn variant="primary" size="sm" disabled={!dirty} onClick={() => { setDirty(false); toast("success", "Field saved — registration form updated"); }}>Save field</Btn>
                  </div>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Label" htmlFor="pf-label"><TextInput id="pf-label" value={field.label} onChange={(e) => update(field.id, { label: e.target.value })} /></Field>
                  <Field label="Type" htmlFor="pf-type"><Select id="pf-type" value={field.type} onChange={(e) => update(field.id, { type: e.target.value as ProfileField["type"] })}>{Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
                  <Field label="Placeholder" htmlFor="pf-ph"><TextInput id="pf-ph" value={field.placeholder ?? ""} onChange={(e) => update(field.id, { placeholder: e.target.value })} placeholder="Hint inside the field" /></Field>
                  <Field label="Section" htmlFor="pf-sec"><Select id="pf-sec" value={field.section} onChange={(e) => update(field.id, { section: e.target.value })}>{["Identity", "Contact", "Profile", "Education", "Career"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
                  <div className="flex items-center justify-between rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <span className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Required</span>
                    <Toggle small checked={field.required} onChange={(v) => update(field.id, { required: v })} label="Required" />
                  </div>
                  <Field label="Access" htmlFor="pf-acc" hint="Who can see the stored value."><Select id="pf-acc" value={field.access} onChange={(e) => update(field.id, { access: e.target.value as ProfileField["access"] })}>{["Public", "Members only", "Admins only", "Self only"].map((a) => <option key={a}>{a}</option>)}</Select></Field>
                  <div className="sm:col-span-2">
                    <p className="mb-1.5 text-[12px] font-semibold text-[var(--st-text-2)]">Conditional logic</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select defaultValue="" aria-label="Condition field" className="w-48"><option value="">Always show</option>{fields.filter((f) => f.id !== field.id).map((f) => <option key={f.id}>{f.label}</option>)}</Select>
                      <span className="text-[12px] text-[var(--st-muted)]">equals</span>
                      <TextInput className="h-9 w-40" placeholder="value" aria-label="Condition value" />
                    </div>
                    {field.conditional && <p className="mt-1.5 text-[12px] text-[var(--st-text-2)]">{field.conditional.rules.map((rule) => `${rule.field} ${rule.op} ${rule.value ?? ""}`.trim()).join(` ${field.conditional.logic.toUpperCase()} `)}</p>}
                  </div>
                </div>
                <Banner tone="info" className="mt-4">Changing a field's type on live data asks for a mapping; access changes apply to the directory and profile instantly after saving.</Banner>
              </Card>
            ) : <EmptyState title="Select a field" body="Pick a field on the left to edit it." />}
          </div>
        </div>
      </AdminPage>
      <Modal open={adding} onClose={() => setAdding(false)} title="Add profile field" size="sm"
        footer={<><Btn variant="quiet" onClick={() => setAdding(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setAdding(false); setFields([...fields, { id: `pf-${Date.now()}`, label: "New field", type: "text", required: false, access: "Public", section: "Profile", core: false }]); setDirty(true); }}>Add field</Btn></>}>
        <Field label="Field label" htmlFor="nf-label"><TextInput id="nf-label" placeholder="e.g. LinkedIn profile" /></Field>
      </Modal>
    </AdminShell>
  );
}

/* =================== MEMBERSHIPS & PLANS =================== */

export function MembershipsScreen() {
  const { toast } = useApp();
  const [tab, setTab] = useState<"plans" | "members" | "approval">("plans");
  const [approve, setApprove] = useState<string | null>(null);
  const memberships = [
    { id: "ms-01", member: "Sofia Jensen", type: "Annual member", plan: "Annual membership", status: "expiring", started: "30 Apr 2026", expires: "14 Sep 2026", note: "Auto-renew on" },
    { id: "ms-02", member: "Tomás Silva", type: "Life member", plan: "Life membership", status: "expired", started: "2010", expires: "—", note: "Standing member — verify" },
    { id: "ms-03", member: "Pier Workshop Collective", type: "Organization member", plan: "Organization plan", status: "pending", started: "—", expires: "—", note: "Awaiting payment confirmation" },
    { id: "ms-04", member: "Nadia Chowdhury", type: "Organization member", plan: "Organization plan", status: "active", started: "9 Jun 2026", expires: "9 Jun 2027", note: "Billed to collective" },
    { id: "ms-05", member: "James Whitfield", type: "Annual member", plan: "Annual membership", status: "active", started: "14 Jul 2026", expires: "14 Sep 2026", note: "Concession rate" },
  ];

  return (
    <AdminShell scope="network">
      <AdminPage title="Memberships & plans" description="Plans, standing and the approval queue. Fees are set by the secretariat; type rules come from member types."
        tabs={<SegTabs ariaLabel="Memberships tabs" value={tab} onChange={setTab} tabs={[{ key: "plans", label: `Plans (${membershipPlans.length})` }, { key: "members", label: `Memberships (${memberships.length})` }, { key: "approval", label: "Approval queue (1)" }]} />}>
        {tab === "plans" && (
          <div className="grid gap-4 lg:grid-cols-2">
            {membershipPlans.map((p) => (
              <Card key={p.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2"><h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{p.name}</h2><StatusPill status={p.status} /></div>
                    <p className="mt-1 text-[13px] text-[var(--st-text-2)]">{p.description}</p>
                  </div>
                  <span className="font-mono-technical text-[15px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{p.price}</span>
                </div>
                <KeyValue className="mt-3.5" columns={3} items={[
                  { k: "Audience", v: p.audience },
                  { k: "Duration", v: p.duration },
                  { k: "Members", v: p.members.toLocaleString(), mono: true },
                  { k: "Eligibility", v: p.eligibility },
                  { k: "Grace", v: p.grace },
                  { k: "Voting", v: p.id === "p-4" ? "No" : "Yes" },
                ]} />
                <div className="mt-3.5 flex gap-2 border-t pt-3.5" style={{ borderColor: "var(--st-border)" }}>
                  <Btn variant="secondary" size="sm" icon={<Pencil size={13} aria-hidden />} onClick={() => toast("info", "Plan editor — price, term, grace period and eligibility")}>Edit plan</Btn>
                  <Btn variant="quiet" size="sm" onClick={() => toast("info", "Fee setup is restricted to the secretariat")}>Fee setup</Btn>
                </div>
              </Card>
            ))}
          </div>
        )}
        {tab === "members" && (
          <DataTable ariaLabel="Memberships" rows={memberships} getRowId={(r) => r.id}
            columns={[
              { key: "member", label: "Member", sortable: true, sortValue: (r) => r.member, render: (r) => <span className="font-semibold">{r.member}</span> },
              { key: "type", label: "Type", render: (r) => <Pill tone="muted">{r.type}</Pill> },
              { key: "plan", label: "Plan", render: (r) => <span className="text-[12.5px]">{r.plan}</span> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "expires", label: "Expires", sortable: true, sortValue: (r) => r.expires, render: (r) => <span className="text-[12.5px]">{r.expires}</span> },
              { key: "note", label: "Notes", render: (r) => <span className="text-[12px] text-[var(--st-text-2)]">{r.note}</span> },
            ]}
            search={(r, q) => r.member.toLowerCase().includes(q)}
            filters={[{ key: "status", label: "Status", options: ["active", "expiring", "expired", "pending"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
            rowActions={(r) => <Btn variant="secondary" size="sm" onClick={() => setApprove(r.id)}>Manage</Btn>} />
        )}
        {tab === "approval" && (
          <div className="flex flex-col gap-4">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Pier Workshop Collective</p>
                  <p className="mt-1 text-[13px] text-[var(--st-text-2)]">Organization plan · submitted 31 Aug 2026 · contact Nadia Chowdhury</p>
                </div>
                <div className="flex gap-2">
                  <Btn variant="primary" size="sm" onClick={() => { setApprove(null); toast("success", "Membership approved — welcome email sent"); }}>Approve</Btn>
                  <Btn variant="secondary" size="sm" onClick={() => { setApprove(null); toast("info", "Document request sent — proof of registration and signatory ID due in 5 days"); }}>Request documents</Btn>
                  <Btn variant="quiet" size="sm" onClick={() => { setApprove(null); toast("danger", "Application rejected — reason sent to the contact email"); }}>Reject</Btn>
                </div>
              </div>
              <KeyValue className="mt-3.5" columns={3} items={[
                { k: "Plan", v: "Organization annual" }, { k: "Amount", v: "BDT 15,000", mono: true }, { k: "Payment", v: "Bank transfer — pending confirmation" },
              ]} />
            </Card>
            <Card className="!p-0" padding="0">
              <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Batch approval</p>
              <div className="flex flex-wrap items-center gap-3 p-3.5">
                <span className="text-[13px] text-[var(--st-text-2)]">3 individual applications from the Dhaka spreadsheet import are also ready.</span>
                <Btn variant="secondary" size="sm" icon={<BadgeCheck size={13} aria-hidden />} onClick={() => toast("success", "3 applications approved in bulk")}>Approve 3 in bulk</Btn>
              </div>
            </Card>
          </div>
        )}
      </AdminPage>
      <Modal open={!!approve} onClose={() => setApprove(null)} title="Manage membership" size="sm"
        footer={<><Btn variant="quiet" onClick={() => setApprove(null)}>Close</Btn><Btn variant="danger" onClick={() => { setApprove(null); toast("info", "Membership ended at period close"); }}>End membership</Btn></>}>
        <p className="text-[13.5px] text-[var(--st-text-2)]">Safe state changes: extend, comp, or end at period close. History is always kept in the activity log.</p>
      </Modal>
    </AdminShell>
  );
}

/* =================== COMMITTEE STRUCTURE (taxonomy) =================== */

export function CommitteeStructureScreen() {
  const { toast } = useApp();
  const [items, setItems] = useState(committeePositions);
  const [dirty, setDirty] = useState(false);
  return (
    <AdminShell scope="network">
      <AdminPage title="Positions & structure" description="The taxonomy of committee positions — category, access and whether the position is elected."
        breadcrumb={[{ label: "Committees", to: "/admin/network/committees" }, { label: "Positions" }]}
        actions={<><Btn variant="secondary" disabled={!dirty} onClick={() => { setDirty(false); }}>Discard</Btn><Btn variant="primary" disabled={!dirty} onClick={() => { setDirty(false); toast("success", "Structure saved"); }}>Save structure</Btn></>}>
        <DataTable ariaLabel="Positions" rows={items} getRowId={(r) => r.id}
          columns={[
            { key: "order", label: "#", sortable: true, sortValue: (r) => r.order, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.order}</span> },
            { key: "title", label: "Position", sortable: true, sortValue: (r) => r.title, render: (r) => <span className="font-semibold">{r.title}</span> },
            { key: "category", label: "Category", render: (r) => <Pill tone="muted">{r.category}</Pill> },
            { key: "access", label: "Access", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.access}</span> },
            { key: "elected", label: "Seated by", render: (r) => r.elected ? <Pill tone="accent" dot>Election</Pill> : <Pill tone="info">Appointment</Pill> },
          ]}
          rowActions={(r) => <Btn variant="quiet" size="sm" icon={<Pencil size={13} aria-hidden />} onClick={() => toast("info", `Editing ${r.title}`)}>Edit</Btn>} />
        <Banner tone="info" title="Structure flows into committees">Every committee picks its positions from this list; eligibility checks (life member, chapter, non-candidate) come from the access rules here.</Banner>
      </AdminPage>
    </AdminShell>
  );
}

export const __netUnused = { CheckCircle2, ChevronRight, FileText, allMembers };
