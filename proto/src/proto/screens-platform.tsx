"use client";

import React, { useState } from "react";
import { Building2, CheckCircle2, ChevronRight, Clock, Database, Download, Globe, MoreHorizontal, Pencil, Plus, RotateCcw, Search, Trash2, Users, X } from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, ConfirmDialog, EmptyState, Field, IconButton, KeyValue, Menu, MenuItem,
  Pill, Progress, Select, StatusPill, TextInput, cx, money,
} from "./ui";
import { dbTables, members, networkSubscriptions, networks, platformRoleDefs, sites, tasks as seedTasks } from "./data";
import { RolesScreen, MemberTypesScreen, ProfileFieldsScreen } from "./screens-network";
import { ExtensionsScreen, SettingsScreen } from "./screens-ops";

/* =================== PLATFORM DASHBOARD =================== */

export function PlatformDashboardScreen() {
  const { navigate, memberList } = useApp();
  return (
    <AdminShell scope="platform">
      <AdminPage title="Platform dashboard" description="All networks, sites and platform operations."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate("/admin/platform/networks")}>Add network</Btn>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            ["Networks", String(networks.length), "alumni associations"],
            ["Sites", String(sites.length), "across all networks"],
            ["Active users", ((memberList.length * 1283).toLocaleString()), "signed in last 30 days"],
            ["Published posts", "9,412", "network-wide"],
          ].map(([label, value, hint]) => (
            <Card key={label}>
              <p className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{label}</span>
                <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{hint}</span>
              </p>
              <p className="mt-1.5 font-mono-technical text-[26px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{value}</p>
            </Card>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Networks</p>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/admin/platform/networks")}>Manage networks</Btn>
            </div>
            <div className="mt-3 flex flex-col gap-2.5">
              {networks.map((n) => (
                <div key={n.id} className="flex items-center gap-3">
                  <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `linear-gradient(135deg, hsl(${n.id.length * 47} 40% 40%), var(--st-accent-strong))` }}><Globe size={15} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{n.name}</span><span className="block text-[12px] text-[var(--st-text-2)]">{n.sitesCount} sites · {n.membersCount.toLocaleString()} members</span></span>
                  <StatusPill status={n.status} />
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Task queue</p>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/admin/platform/tasks")}>Open queue</Btn>
            </div>
            <div className="mt-3 flex flex-col gap-2">
              {seedTasks.filter((t) => ["failed", "retrying", "running"].includes(t.status)).map((t) => (
                <div key={t.id} className="flex items-center gap-3 text-[12.5px]">
                  <StatusPill status={t.status} />
                  <span className="min-w-0 flex-1 truncate" style={{ color: "var(--st-text-2)" }}>{t.label}</span>
                  <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">{t.attempts}/{t.maxAttempts}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== NETWORKS =================== */

export function PlatformNetworksScreen() {
  const { toast } = useApp();
  const [newOpen, setNewOpen] = useState(false);
  const columns: Column<(typeof networks)[0]>[] = [
    { key: "name", label: "Network", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `linear-gradient(135deg, hsl(${r.id.length * 47} 40% 40%), var(--st-accent-strong))` }}><Globe size={14} /></span>
        <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block font-mono-technical text-[11.5px] text-[var(--st-muted)]">{r.domain}</span></div>
      </div>
    ) },
    { key: "plan", label: "Subscription", render: (r) => <div className="flex items-center gap-2"><Pill tone={r.planStatus === "active" ? "success" : r.planStatus === "trial" ? "info" : "warning"} dot>{r.plan} · {r.planStatus}</Pill><span className="text-[11.5px] text-[var(--st-muted)]">{r.renews}</span></div> },
    { key: "sites", label: "Sites", align: "right", sortable: true, sortValue: (r) => r.sitesCount, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.sitesCount}</span> },
    { key: "members", label: "Members", align: "right", sortable: true, sortValue: (r) => r.membersCount, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.membersCount.toLocaleString()}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="platform">
      <AdminPage title="Networks" description="Alumni associations hosted on the platform."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>Add network</Btn>}>
        <DataTable ariaLabel="Networks" rows={networks} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.domain} ${r.short}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["active", "suspended"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Building2 size={14} />} onClick={() => { toast("info", `Admin context switched to ${r.name}`); close(); }}>Administer network</MenuItem>
                <MenuItem icon={<Pencil size={14} />} onClick={close}>Edit network</MenuItem>
                <MenuItem danger icon={<X size={14} />} onClick={close}>Suspend network</MenuItem>
              </>)}
            </Menu>
          )} />
      </AdminPage>
      <Modal2 open={newOpen} onClose={() => setNewOpen(false)} title="Add network" description="Creates an association with its first site and default member types."
        footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setNewOpen(false); toast("success", "Network created — trial subscription started"); }}>Create network</Btn></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Network name" required className="sm:col-span-2" htmlFor="nn-name"><TextInput id="nn-name" placeholder="e.g. Riverside Institute of Design Alumni" /></Field>
          <Field label="Short label" required htmlFor="nn-short"><TextInput id="nn-short" placeholder="RIDA" /></Field>
          <Field label="Domain" required htmlFor="nn-dom"><TextInput id="nn-dom" className="font-mono-technical" placeholder="rida.org" /></Field>
          <Field label="Plan" htmlFor="nn-plan"><Select id="nn-plan"><option>Trial (30 days)</option><option>Standard</option><option>Pro</option></Select></Field>
          <Field label="Primary language" htmlFor="nn-lang"><Select id="nn-lang"><option>English (United States)</option><option>বাংলা (Bangla)</option></Select></Field>
        </div>
      </Modal2>
    </AdminShell>
  );
}

/* =================== PLATFORM SITES =================== */

export function PlatformSitesScreen() {
  const { navigate } = useApp();
  const columns: Column<(typeof sites)[0]>[] = [
    { key: "name", label: "Site", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block font-mono-technical text-[11.5px] text-[var(--st-muted)]">{r.path}</span></div>
    ) },
    { key: "network", label: "Network", render: (r) => <Pill tone="muted">{networks.find((n) => n.id === r.networkId)?.short}</Pill> },
    { key: "chapter", label: "Chapter", render: (r) => <span className="text-[12.5px]">{r.chapter}</span> },
    { key: "members", label: "Members", align: "right", sortable: true, sortValue: (r) => r.members, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.members.toLocaleString()}</span> },
    { key: "theme", label: "Theme", render: (r) => <Pill tone="muted">{r.theme}</Pill> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="platform">
      <AdminPage title="All sites" description="Every site across the platform with its network context.">
        <DataTable ariaLabel="All sites" rows={sites} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.path} ${r.chapter}`.toLowerCase().includes(q)}
          filters={[
            { key: "network", label: "Network", options: networks.map((n) => ({ value: n.id, label: n.short })), predicate: (r, v) => r.networkId === v },
            { key: "status", label: "Status", options: ["active", "draft", "archived"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v },
          ]} />
      </AdminPage>
    </AdminShell>
  );
}

/* =================== PLATFORM USERS =================== */

export function PlatformUsersScreen() {
  const { navigate } = useApp();
  const columns: Column<(typeof members)[0]>[] = [
    { key: "name", label: "User", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <button type="button" className="flex min-w-0 items-center gap-2.5 text-left" onClick={() => navigate(`/member/${r.id}`)}>
        <Avatar name={r.name} hue={r.hue} size={30} />
        <span className="min-w-0"><span className="block truncate font-semibold hover:underline" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block truncate font-mono-technical text-[11.5px] text-[var(--st-muted)]">{r.email}</span></span>
      </button>
    ) },
    { key: "role", label: "Platform role", render: (r) => r.id === "m-001" ? <Pill tone="accent">platform-admin</Pill> : r.id === "m-002" ? <Pill tone="info">platform-operator</Pill> : r.id === "m-003" ? <Pill tone="muted">support</Pill> : <Pill tone="muted">member</Pill> },
    { key: "network", label: "Networks", render: () => <span className="text-[12.5px]">RUAA · GLHA</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
    { key: "last", label: "Last active", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.lastActive}</span> },
  ];
  return (
    <AdminShell scope="platform">
      <AdminPage title="Global users" description="Platform-level users. Association members belong to their networks.">
        <DataTable ariaLabel="Global users" rows={members} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.email}`.toLowerCase().includes(q)} />
      </AdminPage>
    </AdminShell>
  );
}

/* =================== SUBSCRIPTIONS =================== */

export function SubscriptionsScreen() {
  const { toast } = useApp();
  const columns: Column<(typeof networkSubscriptions)[0]>[] = [
    { key: "network", label: "Network", sortable: true, sortValue: (r) => r.network, render: (r) => <span className="font-semibold">{r.network}</span> },
    { key: "plan", label: "Plan", render: (r) => <Pill tone="muted">{r.plan}</Pill> },
    { key: "sites", label: "Sites", render: (r) => <span className="text-[12.5px]">{r.sites}</span> },
    { key: "renews", label: "Renews", sortable: true, sortValue: (r) => r.renews, render: (r) => <span className="text-[12.5px]">{r.renews}</span> },
    { key: "mrr", label: "MRR", align: "right", render: (r) => <span className="font-mono-technical font-semibold" style={{ color: "var(--st-accent-strong)" }}>{r.mrr}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="platform">
      <AdminPage title="Network subscriptions" description="Plan, seat usage, renewal and revenue per network."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "Assign plan flow")}>Assign plan</Btn>}>
        <DataTable ariaLabel="Subscriptions" rows={networkSubscriptions} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.network.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["active", "expiring", "trial"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          rowActions={(r) => <Btn variant="secondary" size="sm" onClick={() => toast("info", `Subscription detail — ${r.network}`)}>Manage</Btn>} />
        <Card>
          <p className="flex min-w-0 items-baseline justify-between gap-2">
            <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Total MRR</span>
            <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">3 networks · Northside renews in 21 days</span>
          </p>
          <p className="mt-1.5 font-mono-technical text-[26px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(33000)}</p>
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== TASK QUEUE =================== */

export function TasksScreen() {
  const { taskList, retryTask, toast } = useApp();
  const [confirmRetry, setConfirmRetry] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const task = sel ? taskList.find((t) => t.id === sel) : null;
  const columns: Column<(typeof taskList)[0]>[] = [
    { key: "label", label: "Task", sortable: true, sortValue: (r) => r.label, render: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.label}</span><span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{r.id}</span></div>
        <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">{r.type}</span>
      </div>
    ) },
    { key: "queue", label: "Queue", render: (r) => <Pill tone="muted">{r.queue}</Pill> },
    { key: "attempts", label: "Attempts", align: "right", render: (r) => <span className="font-mono-technical text-[12.5px]" style={{ color: r.attempts >= r.maxAttempts && r.status === "failed" ? "var(--st-danger)" : "var(--st-text)" }}>{r.attempts}/{r.maxAttempts}</span> },
    { key: "scheduled", label: "Scheduled", render: (r) => <span className="text-[12.5px]">{r.scheduled}</span> },
    { key: "updated", label: "Updated", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.updated}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="platform">
      <AdminPage title="Task queue" description="Background jobs: memberships, search indexing, exports and delivery. Retrying is safe — tasks are idempotent."
        tabs={undefined}
        actions={<Btn variant="secondary" icon={<RotateCcw size={14} aria-hidden />} onClick={() => toast("info", "Retried all failed tasks")}>Retry all failed</Btn>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {(["pending", "running", "retrying", "failed", "completed"] as const).map((s) => (
            <Card key={s}><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{s}</p>
              <p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: s === "failed" ? "var(--st-danger)" : s === "running" ? "var(--st-accent)" : "var(--st-text)" }}>{taskList.filter((t) => t.status === s).length}</p></Card>
          ))}
        </div>
        <DataTable ariaLabel="Task queue" rows={taskList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.label} ${r.type} ${r.queue}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["pending", "running", "retrying", "failed", "completed"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setSel(r.id)}
          rowActions={(r) => (
            (r.status === "failed" || r.status === "retrying") ? (
              <Btn variant="primary" size="sm" onClick={() => setConfirmRetry(r.id)}>Retry</Btn>
            ) : r.status === "completed" ? (
              <Btn variant="secondary" size="sm" onClick={() => { setSel(r.id); }}>Detail</Btn>
            ) : <IconButton label="Task detail" onClick={() => setSel(r.id)}><ChevronRight size={14} aria-hidden /></IconButton>
          )} />
      </AdminPage>
      <ConfirmDialog open={!!confirmRetry} onClose={() => setConfirmRetry(null)} confirmLabel="Retry task"
        title="Retry this task?" body="Retrying resets attempts and re-queues the job. Failed sends are skipped — only undelivered work runs again."
        onConfirm={() => { if (confirmRetry) { retryTask(confirmRetry); toast("success", "Task re-queued — watch the status transition"); } }} />

      <Modal2 open={!!task} onClose={() => setSel(null)} title={task?.label ?? ""} description={task ? `${task.type} · queue: ${task.queue}` : ""} size="lg"
        footer={<><Btn variant="quiet" onClick={() => setSel(null)}>Close</Btn>{task && (task.status === "failed" || task.status === "retrying") && <Btn variant="primary" onClick={() => { retryTask(task.id); setSel(null); toast("success", "Retry started"); }}>Retry task</Btn>}</>}>
        {task && (
          <div className="flex flex-col gap-4">
            <KeyValue columns={3} items={[
              { k: "Status", v: <StatusPill status={task.status} /> },
              { k: "Attempts", v: `${task.attempts}/${task.maxAttempts}`, mono: true },
              { k: "Worker", v: task.worker ?? "—" },
              { k: "Scheduled", v: task.scheduled }, { k: "Updated", v: task.updated }, { k: "Queue", v: task.queue },
            ]} />
            {task.lastError && (
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Last error</p>
                <pre className="mt-2 overflow-x-auto rounded-[var(--st-radius-ctl)] border p-3 font-mono-technical text-[12px]" style={{ borderColor: "var(--st-danger)", background: "var(--st-danger-subtle)", color: "var(--st-text)" }}>{task.lastError}</pre>
              </div>
            )}
            {task.detail && <Banner tone="warning" title="Diagnostic detail">{task.detail}</Banner>}
            <Banner tone="info" title="Worker health">workers-1..4 · 4 online · queue depth 11 · oldest pending 6 h</Banner>
          </div>
        )}
      </Modal2>
    </AdminShell>
  );
}

/* =================== DATABASE =================== */

export function DatabaseScreen() {
  const { toast } = useApp();
  const [table, setTable] = useState<keyof typeof dbTables>("members");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const conf = dbTables[table];
  const rows = conf.rows.filter((r) => !q || Object.values(r).some((v) => v.toLowerCase().includes(q.toLowerCase())));

  return (
    <AdminShell scope="platform">
      <AdminPage title="Database" description="Read-oriented inspection of platform records. Operators can view, filter and export — this is not a query console."
        actions={<Btn variant="secondary" icon={<Download size={14} aria-hidden />} onClick={() => toast("success", `${table}.csv exported`)}>Export view</Btn>}>
        <Card className="flex flex-wrap items-center gap-3">
          <Field label="Table" htmlFor="db-table" className="mb-0">
            <Select id="db-table" value={table} onChange={(e) => { setTable(e.target.value as keyof typeof dbTables); setLoading(true); setError(false); setTimeout(() => setLoading(false), 500); }}>
              {Object.keys(dbTables).map((k) => <option key={k} value={k}>{k}</option>)}
            </Select>
          </Field>
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter rows…" className="pl-9" aria-label="Filter rows" />
          </div>
          <Btn variant="secondary" size="sm" onClick={() => { setError(true); setTimeout(() => setError(false), 1200); }}>Simulate read failure</Btn>
        </Card>

        {error ? (
          <div role="alert" className="rounded-[var(--st-radius-card)] border p-5" style={{ borderColor: "var(--st-danger)", background: "var(--st-danger-subtle)" }}>
            <p className="font-semibold" style={{ color: "var(--st-text)" }}>Read timed out</p>
            <p className="mt-1 text-[13px] text-[var(--st-text-2)]">The database proxy didn't respond within 5 s. No records were changed.</p>
            <Btn variant="secondary" size="sm" className="mt-2" onClick={() => setError(false)}>Retry</Btn>
          </div>
        ) : loading ? (
          <div className="flex flex-col gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-10 w-full" />)}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[var(--st-radius-card)] border" style={{ borderColor: "var(--st-border)" }}>
            <table className="w-full min-w-[640px] text-left">
              <thead><tr className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                {conf.columns.map((c) => <th key={c.key} scope="col" className="px-4 py-2.5 text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{c.label}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                    {conf.columns.map((c) => (
                      <td key={c.key} className={cx("px-4 py-2.5 text-[13px]")} style={{ color: "var(--st-text)" }}>
                        {c.mono ? <span className="font-mono-technical text-[12px]">{r[c.key]}</span> : <StatusPillOrText value={r[c.key]} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <div className="p-6"><EmptyState title="No rows match" body="Clear the filter to see all records in this table." /></div>}
          </div>
        )}
        <Banner tone="info" title="Read-only by design">Schema changes, migrations and bulk edits happen through deployments and task-queue jobs, never from this screen. Every read is logged.</Banner>
      </AdminPage>
    </AdminShell>
  );
}

function StatusPillOrText({ value }: { value: string }) {
  const known = ["active", "pending", "failed", "expired", "counted", "approved", "pending-approval", "draft", "running", "retrying", "completed", "suspended"];
  if (known.includes(value)) return <StatusPill status={value} />;
  return <span style={{ color: "var(--st-text)" }}>{value}</span>;
}

/* =================== re-exported screens =================== */

export function PlatformRolesScreen() { return <RolesScreen scope="platform" roleDefs={platformRoleDefs} />; }
export function PlatformMemberTypesScreen() { return <MemberTypesScreen scope="platform" />; }
export function PlatformProfileFieldsScreen() { return <ProfileFieldsScreen scope="platform" />; }
export function PlatformSettingsScreen() { return <SettingsScreen section="general" scope="platform" />; }
export function PlatformPluginsScreen() { return <ExtensionsScreen scope="platform" family="plugin" />; }
export function PlatformThemesScreen() { return <ExtensionsScreen scope="platform" family="theme" />; }
export function PlatformLanguagesScreen() { return <ExtensionsScreen scope="platform" family="locale" />; }

/* modal shim to avoid import name clash */
import { Modal } from "./ui";
function Modal2(props: React.ComponentProps<typeof Modal>) { return <Modal {...props} />; }
void Modal2;

export const __platUnused = { Building2, CheckCircle2, Clock, Database, Globe, KeyValue, Users, Progress, cx, Trash2 };
