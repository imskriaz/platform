"use client";

import React, { useState } from "react";
import { Banknote, Building2, CheckCircle2, ChevronRight, Download, FileText, Landmark, MoreHorizontal, Pencil, Plus, Printer, Target, Upload } from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, ConfirmDialog, EmptyState, Field, IconButton, KeyValue, Menu, MenuItem,
  Modal, PageHead, Pill, Progress, SegTabs, Select, StatusPill, TextInput, Textarea, Toggle, cx, money,
} from "./ui";
import { accounts, budgets, companies, ledger, memberById, proposals } from "./data";
import type { Budget, LedgerEntry, Proposal } from "./types";
import { ChartBars, ChartDonut } from "./visuals";

const PROPOSAL_TYPES = ["Events", "Donation", "Visit", "Publication", "Establishment", "Meeting"] as const;

/* =================== FINANCIAL TRACKER DASHBOARD =================== */

export function FinanceDashboardScreen() {
  const { navigate } = useApp();
  const totalAllocated = budgets.reduce((s, b) => s + b.allocated, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const balance = accounts.reduce((s, a) => s + a.balance, 0);
  const pendingApproval = ledger.filter((l) => l.status === "pending-approval").length;
  const pendingProposals = proposals.filter((p) => ["submitted", "under-review"].includes(p.status)).length;

  return (
    <AdminShell scope="network">
      <AdminPage title="Financial tracker" description="Proposals, budgets, ledger and accounts — one money trail from approval to payment slip."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate("/admin/network/finance/proposals")}>New proposal</Btn>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card><p className="flex min-w-0 items-baseline justify-between gap-2"><span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Total funds</span><span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">across {accounts.length} accounts</span></p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{money(balance)}</p></Card>
          <Card><p className="flex min-w-0 items-baseline justify-between gap-2"><span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Budgets allocated</span><span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{budgets.filter((b) => b.status === "active").length} active budgets</span></p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{money(totalAllocated)}</p></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Spent to date</p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-warning)" }}>{money(totalSpent)}</p><div className="mt-2"><Progress value={(totalSpent / totalAllocated) * 100} tone="warning" /></div></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Awaiting approval</p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: pendingApproval + pendingProposals > 0 ? "var(--st-danger)" : "var(--st-text)" }}>{pendingApproval + pendingProposals}</p><p className="text-[12px] text-[var(--st-text-2)]">{pendingProposals} proposals · {pendingApproval} ledger entries</p></Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Budget utilisation</p>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/admin/network/finance/budgets")}>All budgets</Btn>
            </div>
            <div className="mt-3 flex flex-col gap-3.5">
              {budgets.slice(0, 4).map((b) => (
                <button key={b.id} type="button" onClick={() => navigate("/admin/network/finance/budgets")} className="text-left">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate font-semibold" style={{ color: "var(--st-text)" }}>{b.subject}</span>
                    <span className="font-mono-technical whitespace-nowrap" style={{ color: "var(--st-text-2)" }}>{money(b.spent)} / {money(b.allocated)}</span>
                  </div>
                  <div className="mt-1"><Progress value={(b.spent / b.allocated) * 100} tone={b.status === "exhausted" ? "danger" : "accent"} /></div>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Recent ledger</p>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/admin/network/finance/ledger")}>Open ledger</Btn>
            </div>
            <div className="mt-3 flex flex-col">
              {ledger.slice(0, 4).map((l) => (
                <div key={l.id} className="flex items-center gap-3 border-b py-2.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: l.type === "Credit" ? "var(--st-success-subtle)" : "var(--st-danger-subtle)", color: l.type === "Credit" ? "var(--st-success)" : "var(--st-danger)" }}>
                    <Banknote size={14} />
                  </span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{l.subject}</span><span className="block truncate text-[11.5px] text-[var(--st-muted)]">{l.date} · {l.account.split(" (")[0]}</span></span>
                  <span className="shrink-0 text-right"><span className="whitespace-nowrap font-mono-technical text-[12.5px] font-bold" style={{ color: l.type === "Credit" ? "var(--st-success)" : "var(--st-text)" }}>{l.type === "Credit" ? "+" : "−"}{money(l.amount)}</span><span className="mt-0.5 block"><StatusPill status={l.status} /></span></span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Accounts</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {accounts.map((a) => (
              <div key={a.id} className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                <div className="flex items-center justify-between"><p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{a.name}</p><StatusPill status={a.status} /></div>
                <p className="mt-1.5 font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(a.balance)}</p>
                <p className="mt-1 text-[11.5px] text-[var(--st-muted)]">{a.type}</p>
              </div>
            ))}
          </div>
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== PROPOSALS =================== */

export function ProposalsScreen() {
  const { toast, navigate } = useApp();
  const [newOpen, setNewOpen] = useState(false);
  const columns: Column<Proposal>[] = [
    { key: "subject", label: "Proposal", sortable: true, sortValue: (r) => r.subject, render: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.subject}</span>
          <span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{r.id}</span>
        </div>
        <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{r.type} · submitted by {memberById(r.submittedBy)?.name}</p>
      </div>
    ) },
    { key: "amount", label: "Proposed", align: "right", sortable: true, sortValue: (r) => r.proposedAmount, render: (r) => <span className="font-mono-technical font-semibold" style={{ color: "var(--st-accent-strong)" }}>{money(r.proposedAmount)}</span> },
    { key: "submittedTo", label: "Submitted to", render: (r) => <span className="text-[12.5px]">{r.submittedTo}</span> },
    { key: "meeting", label: "Committee sitting", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.meetingDate}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Proposals" description="Spending proposals before the committee: events, donations, visits, publications, establishment and meetings."
        breadcrumb={[{ label: "Financial tracker", to: "/admin/network/finance" }, { label: "Proposals" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>New proposal</Btn>}>
        <DataTable ariaLabel="Proposals" rows={proposals} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.subject} ${r.type} ${r.details}`.toLowerCase().includes(q)}
          filters={[
            { key: "type", label: "Type", options: PROPOSAL_TYPES.map((t) => ({ value: t, label: t })), predicate: (r, v) => r.type === v },
            { key: "status", label: "Status", options: ["draft", "submitted", "under-review", "approved", "rejected"].map((s) => ({ value: s, label: s.replace(/-/g, " ") })), predicate: (r, v) => r.status === v },
          ]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<FileText size={14} />} onClick={close}>Open proposal</MenuItem>
                <MenuItem icon={<Download size={14} />} onClick={close}>Download documents</MenuItem>
                {r.status === "under-review" && <MenuItem icon={<CheckCircle2 size={14} />} onClick={() => { toast("success", `Approved — budget ${r.proposedAmount > 500000 ? "draft" : "created"} for ${r.subject}`); close(); }}>Approve</MenuItem>}
                <MenuItem danger icon={<Pencil size={14} />} onClick={close}>Withdraw</MenuItem>
              </>)}
            </Menu>
          )} />
        <Banner tone="info" title="Approval creates the budget">Approving a proposal opens a budget line against the chosen account; rejected proposals stay in the register with their documents.</Banner>
      </AdminPage>
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New proposal" description="Proposals go to the next committee sitting with your documents attached." size="lg"
        footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setNewOpen(false); toast("success", "Proposal submitted to the committee"); }}>Submit proposal</Btn></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Subject" required className="sm:col-span-2" htmlFor="pr-sub"><TextInput id="pr-sub" placeholder="e.g. Winter webinar series — platform licence" /></Field>
          <Field label="Type" required htmlFor="pr-type"><Select id="pr-type">{PROPOSAL_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Company (if billed)" htmlFor="pr-co"><Select id="pr-co"><option value="">—</option>{companies.map((c) => <option key={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Proposed amount" required htmlFor="pr-amt" hint="Include VAT where applicable."><TextInput id="pr-amt" type="number" className="font-mono-technical" placeholder="250000" /></Field>
          <Field label="Committee sitting" htmlFor="pr-mt"><Select id="pr-mt"><option>Monthly Executive Meeting — 7 Sep 2026</option><option>Next sitting (TBA)</option></Select></Field>
          <Field label="Agenda / details" required className="sm:col-span-2" htmlFor="pr-det"><Textarea id="pr-det" placeholder="What is being bought, why now, and what alternatives were considered." /></Field>
          <div className="sm:col-span-2">
            <div className="flex items-center justify-center gap-3 rounded-[var(--st-radius-ctl)] border-2 border-dashed p-5" style={{ borderColor: "var(--st-border-strong)" }}>
              <Upload size={16} aria-hidden style={{ color: "var(--st-muted)" }} />
              <span className="text-[13px] font-medium text-[var(--st-text-2)]">Drop quotes and supporting documents (PDF, XLSX)</span>
            </div>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}

/* =================== BUDGETS =================== */

export function BudgetsScreen() {
  const { toast } = useApp();
  const [confirmClose, setConfirmClose] = useState<Budget | null>(null);
  const columns: Column<Budget>[] = [
    { key: "subject", label: "Budget", sortable: true, sortValue: (r) => r.subject, render: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.subject}</span><span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{r.id}</span></div>
        {r.proposalId && <p className="mt-0.5 text-[11.5px] text-[var(--st-muted)]">from proposal {r.proposalId}</p>}
      </div>
    ) },
    { key: "allocated", label: "Allocated", align: "right", sortable: true, sortValue: (r) => r.allocated, render: (r) => <span className="font-mono-technical font-semibold">{money(r.allocated)}</span> },
    { key: "utilised", label: "Utilisation", render: (r) => (
      <div className="min-w-[120px]">
        <div className="flex items-center justify-between text-[11.5px]"><span className="font-mono-technical" style={{ color: "var(--st-text-2)" }}>{money(r.spent)}</span><span className="font-mono-technical" style={{ color: "var(--st-muted)" }}>{Math.round((r.spent / r.allocated) * 100)}%</span></div>
        <div className="mt-1"><Progress value={(r.spent / r.allocated) * 100} tone={r.status === "exhausted" ? "danger" : r.spent / r.allocated > 0.8 ? "warning" : "accent"} /></div>
      </div>
    ) },
    { key: "account", label: "Account", render: (r) => <span className="text-[12.5px]">{r.account}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
    { key: "approval", label: "Approved", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.approvalDate === "pending" ? "— pending —" : `${r.approvalDate} · ${r.approvedBy}`}</span> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Budgets" description="Approved spending envelopes. Ledger entries draw against budgets; exhausted budgets block new entries."
        breadcrumb={[{ label: "Financial tracker", to: "/admin/network/finance" }, { label: "Budgets" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New budget — starts from an approved proposal; committee sign-off required")}>New budget</Btn>}>
        <DataTable ariaLabel="Budgets" rows={budgets} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.subject.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["draft", "active", "exhausted", "closed"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Target size={14} />} onClick={close}>Open budget</MenuItem>
                <MenuItem icon={<Download size={14} />} onClick={close}>Export ledger lines</MenuItem>
                {r.status === "active" && <MenuItem icon={<Pencil size={14} />} onClick={close}>Adjust allocation</MenuItem>}
                {r.status !== "closed" && <MenuItem danger icon={<CheckCircle2 size={14} />} onClick={() => { setConfirmClose(r); close(); }}>Close budget</MenuItem>}
              </>)}
            </Menu>
          )} />
      </AdminPage>
      <ConfirmDialog open={!!confirmClose} onClose={() => setConfirmClose(null)} confirmLabel="Close budget" danger
        title={`Close “${confirmClose?.subject}”?`}
        body="Remaining allocation returns to the account. Existing ledger entries stay attached and visible in reports."
        onConfirm={() => toast("success", "Budget closed")} />
    </AdminShell>
  );
}

/* =================== LEDGER + PAYMENT SLIP =================== */

export function LedgerScreen() {
  const { toast } = useApp();
  const [entryOpen, setEntryOpen] = useState(false);
  const [slipFor, setSlipFor] = useState<LedgerEntry | null>(null);
  const columns: Column<LedgerEntry>[] = [
    { key: "date", label: "Date", sortable: true, sortValue: (r) => r.date, render: (r) => <span className="text-[12.5px]">{r.date}</span> },
    { key: "subject", label: "Subject", sortable: true, sortValue: (r) => r.subject, render: (r) => (
      <div className="min-w-0">
        <span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.subject}</span>
        <span className="block text-[11.5px] text-[var(--st-muted)]">{r.payee} · {r.mode} · {r.tenure}</span>
      </div>
    ) },
    { key: "account", label: "Account", render: (r) => <span className="text-[12.5px]">{r.account.split(" (")[0]}</span> },
    { key: "type", label: "Type", render: (r) => r.type === "Credit" ? <Pill tone="success" dot>Credit</Pill> : <Pill tone="danger" dot>Debit</Pill> },
    { key: "amount", label: "Amount", align: "right", sortable: true, sortValue: (r) => r.amount, render: (r) => <span className="font-mono-technical font-semibold" style={{ color: r.type === "Credit" ? "var(--st-success)" : "var(--st-text)" }}>{money(r.amount)}</span> },
    { key: "slip", label: "Slip", render: (r) => r.slip === "attached" ? <Pill tone="success">attached</Pill> : r.slip === "pending" ? <Pill tone="warning" dot>pending</Pill> : <span className="text-[12px] text-[var(--st-muted)]">n/a</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  const credit = ledger.filter((l) => l.type === "Credit").reduce((s, l) => s + l.amount, 0);
  const debit = ledger.filter((l) => l.type === "Debit").reduce((s, l) => s + l.amount, 0);
  return (
    <AdminShell scope="network">
      <AdminPage title="Ledger" description="Every credit and debit with payee, mode, approvals and payment slips. Entries are immutable once approved — corrections are new entries."
        breadcrumb={[{ label: "Financial tracker", to: "/admin/network/finance" }, { label: "Ledger" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setEntryOpen(true)}>New entry</Btn>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Credits (2026–27)</p><p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-success)" }}>{money(credit)}</p></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Debits (2026–27)</p><p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-danger)" }}>{money(debit)}</p></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Net</p><p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{money(credit - debit)}</p></Card>
          <Card><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Pending sign-off</p><p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-warning)" }}>{ledger.filter((l) => l.status === "pending-approval").length}</p></Card>
        </div>
        <DataTable ariaLabel="Ledger" rows={ledger} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.subject} ${r.payee} ${r.description}`.toLowerCase().includes(q)}
          filters={[
            { key: "type", label: "Type", options: [{ value: "Credit", label: "Credit" }, { value: "Debit", label: "Debit" }], predicate: (r, v) => r.type === v },
            { key: "status", label: "Status", options: ["draft", "pending-approval", "approved"].map((s) => ({ value: s, label: s.replace(/-/g, " ") })), predicate: (r, v) => r.status === v },
          ]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Printer size={14} />} onClick={() => { setSlipFor(r); close(); }}>Payment slip</MenuItem>
                <MenuItem icon={<FileText size={14} />} onClick={close}>Open entry</MenuItem>
                {r.status === "pending-approval" && <MenuItem icon={<CheckCircle2 size={14} />} onClick={() => { toast("success", "Entry approved — signed by finance"); close(); }}>Approve</MenuItem>}
                {r.status === "draft" && <MenuItem icon={<Pencil size={14} />} onClick={close}>Edit entry</MenuItem>}
              </>)}
            </Menu>
          )} />
      </AdminPage>

      {/* new entry modal */}
      <Modal open={entryOpen} onClose={() => setEntryOpen(false)} title="New ledger entry" description="Draft entries become immutable after three-way sign-off." size="lg"
        footer={<><Btn variant="quiet" onClick={() => setEntryOpen(false)}>Cancel</Btn><Btn variant="secondary" onClick={() => { setEntryOpen(false); toast("info", "Draft saved — finish the slip before submitting"); }}>Save draft</Btn><Btn variant="primary" onClick={() => { setEntryOpen(false); toast("success", "Entry submitted for approval"); }}>Submit for approval</Btn></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" required htmlFor="lg-date"><TextInput id="lg-date" type="date" defaultValue="2026-09-01" /></Field>
          <Field label="Type" required htmlFor="lg-type"><Select id="lg-type"><option>Debit</option><option>Credit</option></Select></Field>
          <Field label="Account" required htmlFor="lg-acc"><Select id="lg-acc">{accounts.map((a) => <option key={a.id}>{a.name}</option>)}</Select></Field>
          <Field label="Mode" required htmlFor="lg-mode"><Select id="lg-mode">{["bKash", "Card", "Bank transfer", "Cash", "Cheque"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
          <Field label="Payee" required htmlFor="lg-payee"><TextInput id="lg-payee" placeholder="Who the money goes to / comes from" /></Field>
          <Field label="Amount" required htmlFor="lg-amt"><TextInput id="lg-amt" type="number" className="font-mono-technical" placeholder="0" /></Field>
          <Field label="Subject" required className="sm:col-span-2" htmlFor="lg-sub"><TextInput id="lg-sub" placeholder="Short purpose — appears on the slip" /></Field>
          <Field label="Description" className="sm:col-span-2" htmlFor="lg-desc"><Textarea id="lg-desc" placeholder="Detail for the register" /></Field>
          <Field label="Budget" htmlFor="lg-budget"><Select id="lg-budget"><option value="">—</option>{budgets.filter((b) => b.status === "active").map((b) => <option key={b.id}>{b.subject}</option>)}</Select></Field>
          <Field label="Proposal" htmlFor="lg-prop"><Select id="lg-prop"><option value="">—</option>{proposals.filter((p) => p.status === "approved").map((p) => <option key={p.id}>{p.subject}</option>)}</Select></Field>
          <div className="sm:col-span-2">
            <div className="flex items-center justify-center gap-3 rounded-[var(--st-radius-ctl)] border-2 border-dashed p-5" style={{ borderColor: "var(--st-border-strong)" }}>
              <Upload size={16} aria-hidden style={{ color: "var(--st-muted)" }} />
              <span className="text-[13px] font-medium text-[var(--st-text-2)]">Attach the payment slip (scan or photo)</span>
            </div>
          </div>
          <Banner tone="info" className="sm:col-span-2">Approval requires the payer, payee and finance signatures. The standard slip format prints from this entry after approval.</Banner>
        </div>
      </Modal>

      {/* payment slip */}
      <Modal open={!!slipFor} onClose={() => setSlipFor(null)} title="Payment slip" description={slipFor?.subject} size="md"
        footer={<><Btn variant="quiet" onClick={() => setSlipFor(null)}>Close</Btn><Btn variant="secondary" icon={<Printer size={13} aria-hidden />} onClick={() => toast("success", "Slip sent to printer")}>Print</Btn><Btn variant="primary" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Slip downloaded (PDF)")}>Download</Btn></>}>
        {slipFor && (
          <div className="rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border-strong)" }}>
            <div className="border-b p-4 text-center" style={{ borderColor: "var(--st-border)" }}>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: "var(--st-accent)" }}>Riverside University Alumni Association</p>
              <p className="mt-1 text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Payment Slip · <span className="font-mono-technical">SL-{slipFor.id.slice(-3).toUpperCase()}{slipFor.date.slice(-2)}</span></p>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 p-4 text-[12.5px]">
              {[
                ["Date", slipFor.date], ["Type", slipFor.type], ["Amount", money(slipFor.amount)], ["Mode", slipFor.mode],
                ["Payee", slipFor.payee], ["Paid to", slipFor.paidTo === "—" ? "—" : slipFor.paidTo], ["Account", slipFor.account.split(" (")[0]], ["Budget", slipFor.budgetId ?? "—"],
                ["Entered by", `${slipFor.entryBy} · ${slipFor.entryDate}`], ["Approved by", slipFor.approvalBy === "—" ? "pending" : `${slipFor.approvalBy} · ${slipFor.approvalDate}`],
              ].map(([k, v]) => (
                <div key={k as string}><span className="block text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{k}</span><span className="block font-medium" style={{ color: "var(--st-text)" }}>{v}</span></div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3 border-t p-4" style={{ borderColor: "var(--st-border)" }}>
              {([["Payee", slipFor.signs.payee], ["Payer", slipFor.signs.payer], ["Finance", slipFor.signs.finance]] as [string, boolean][]).map(([who, signed]) => (
                <div key={who} className="text-center">
                  <div className="mx-auto h-9 border-b border-dashed" style={{ borderColor: "var(--st-border-strong)" }} />
                  <p className="mt-1 text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{who}{signed ? " ✓" : ""}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

/* =================== ACCOUNTS =================== */

export function AccountsScreen() {
  const { toast } = useApp();
  return (
    <AdminShell scope="network">
      <AdminPage title="Accounts" description="Where association money lives. Manage and approval authorities control who can transact and who can sign."
        breadcrumb={[{ label: "Financial tracker", to: "/admin/network/finance" }, { label: "Accounts" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New account — needs two authorities")}>New account</Btn>}>
        <div className="grid gap-4 lg:grid-cols-2">
          {accounts.map((a) => (
            <Card key={a.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid h-11 w-11 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}><Landmark size={17} /></span>
                  <div>
                    <div className="flex items-center gap-2"><h2 className="text-[15.5px] font-bold" style={{ color: "var(--st-text)" }}>{a.name}</h2><StatusPill status={a.status} /></div>
                    <p className="text-[12.5px] text-[var(--st-text-2)]">{a.type}</p>
                  </div>
                </div>
                <span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(a.balance)}</span>
              </div>
              <KeyValue className="mt-3.5" columns={2} items={[
                { k: "Manage authority", v: a.manageAuthority },
                { k: "Approval authority", v: a.approvalAuthority },
              ]} />
              <div className="mt-3.5 flex flex-wrap gap-2 border-t pt-3.5" style={{ borderColor: "var(--st-border)" }}>
                <Btn variant="secondary" size="sm" onClick={() => toast("info", "Ledger filtered to this account")}>View ledger</Btn>
                <Btn variant="secondary" size="sm" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Statement downloaded")}>Statement</Btn>
                <Btn variant="quiet" size="sm" onClick={() => toast("info", "Documents: " + (a.documents.join(", ") || "none"))}>Documents</Btn>
              </div>
            </Card>
          ))}
        </div>
        <Banner tone="info" title="Two-of-three rule">Bank accounts require any two of President, Treasurer and General Secretary to sign. Changing the mandate attaches to the account log.</Banner>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== COMPANIES =================== */

export function CompaniesScreen() {
  const { toast, navigate } = useApp();
  const [verify, setVerify] = useState<string | null>(null);
  const columns: Column<(typeof companies)[0]>[] = [
    { key: "name", label: "Company", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] text-[12px] font-bold text-white" style={{ background: `hsl(${r.hue} 40% 45%)` }}>{r.logo}</span>
        <div className="min-w-0"><span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block text-[11.5px] text-[var(--st-muted)]">{r.categories.join(" · ")}</span></div>
      </div>
    ) },
    { key: "city", label: "City", render: (r) => <span className="text-[12.5px]">{r.city}</span> },
    { key: "contact", label: "Contact person", render: (r) => <span className="text-[12.5px]">{r.contactPerson} · <span className="text-[var(--st-muted)]">{r.contactPosition}</span></span> },
    { key: "members", label: "Alumni", align: "right", sortable: true, sortValue: (r) => r.associatedMembers, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.associatedMembers}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Companies" description="Business directory entries: employers, sponsors and partners connected to alumni."
        breadcrumb={[{ label: "Financial tracker", to: "/admin/network/finance" }, { label: "Companies" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New company form")}>Add company</Btn>}>
        <DataTable ariaLabel="Companies" rows={companies} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.city} ${r.categories.join(" ")} ${r.contactPerson}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["verified", "pending", "unverified"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Building2 size={14} />} onClick={() => { toast("info", "Company page opened"); close(); }}>Open company page</MenuItem>
                {r.status === "pending" && <MenuItem icon={<CheckCircle2 size={14} />} onClick={() => { setVerify(r.id); close(); }}>Verify company</MenuItem>}
                <MenuItem icon={<Pencil size={14} />} onClick={close}>Edit details</MenuItem>
                <MenuItem danger icon={<ChevronRight size={14} />} onClick={close}>Remove</MenuItem>
              </>)}
            </Menu>
          )} />
        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Company record fields</p>
          <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">Each company carries photo, cover, name, phone, email, address, map, website, categories, associated members, social links, contact person (name, position, type) and a description — plus a change log and remarks.</p>
        </Card>
      </AdminPage>
      <ConfirmDialog open={!!verify} onClose={() => setVerify(null)} confirmLabel="Verify company"
        title={`Verify ${companies.find((c) => c.id === verify)?.name}?`}
        body="Verified companies appear in the public business directory and can post jobs. The contact person gets notified."
        onConfirm={() => toast("success", "Company verified — job posting unlocked")} />
    </AdminShell>
  );
}

export const __finUnused = { Avatar, EmptyState, SegTabs, cx };

/* =================== FINANCE REPORTS =================== */

const MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];

export function FinanceReportsScreen() {
  const { navigate, toast } = useApp();
  const [year, setYear] = useState("2025–26");

  /* FY2025–26 association finance summary (prototype figures) */
  const income = [
    { label: "Membership dues", amount: 2485000, hue: 168 },
    { label: "Event tickets", amount: 1260000, hue: 25 },
    { label: "Donations & causes", amount: 1842000, hue: 12 },
    { label: "Shop & merch", amount: 386000, hue: 210 },
    { label: "Corporate partnerships", amount: 900000, hue: 285 },
  ];
  const expense = [
    { label: "Scholarships", amount: 2740000, hue: 12 },
    { label: "Events & reunion", amount: 986000, hue: 25 },
    { label: "Platform & webmail", amount: 418000, hue: 210 },
    { label: "Blood bank ops", amount: 152000, hue: 355 },
    { label: "Secretariat & admin", amount: 244000, hue: 150 },
  ];
  const totalIn = income.reduce((s, i) => s + i.amount, 0);
  const totalOut = expense.reduce((s, i) => s + i.amount, 0);
  const net = totalIn - totalOut;

  /* monthly flow (income, expense) in thousands */
  const flow = [
    { m: "Jul", in: 320, out: 210 }, { m: "Aug", in: 285, out: 260 }, { m: "Sep", in: 410, out: 300 },
    { m: "Oct", in: 620, out: 340 }, { m: "Nov", in: 380, out: 415 }, { m: "Dec", in: 940, out: 520 },
    { m: "Jan", in: 420, out: 280 }, { m: "Feb", in: 310, out: 355 }, { m: "Mar", in: 560, out: 380 },
    { m: "Apr", in: 480, out: 610 }, { m: "May", in: 350, out: 290 }, { m: "Jun", in: 510, out: 330 },
  ];

  const duesByChapter = [
    { label: "Dhaka", collected: 1648000, expected: 1820000 },
    { label: "North America", collected: 520000, expected: 640000 },
    { label: "Europe", collected: 317000, expected: 390000 },
  ];

  return (
    <AdminShell scope="network">
      <AdminPage title="Finance reports" description={`Association-level statements, category breakdowns and member-facing transparency — FY ${year}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Fiscal year" className="!w-auto">
              <option>2025–26</option>
              <option>2024–25</option>
              <option>2023–24</option>
            </Select>
            <Btn variant="secondary" icon={<Download size={14} aria-hidden />} onClick={() => toast("success", "Annual report PDF (42 pages) export started")}>Annual PDF</Btn>
            <Btn variant="secondary" icon={<FileText size={14} aria-hidden />} onClick={() => toast("success", "CSV export ready — all ledger lines")}>CSV</Btn>
            <Btn variant="primary" onClick={() => toast("info", "Publishing the summary to /www — members see the transparency card")}>Publish to members</Btn>
          </div>
        }>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card>
            <p className="flex min-w-0 items-baseline justify-between gap-2">
              <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Total income</span>
              <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">+9.2% vs last FY</span>
            </p>
            <p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-success)" }}>{money(totalIn)}</p>
          </Card>
          <Card>
            <p className="flex min-w-0 items-baseline justify-between gap-2">
              <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Total expense</span>
              <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">+4.1% vs last FY</span>
            </p>
            <p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-danger)" }}>{money(totalOut)}</p>
          </Card>
          <Card>
            <p className="flex min-w-0 items-baseline justify-between gap-2">
              <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Net surplus</span>
              <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">to the scholarship reserve</span>
            </p>
            <p className="mt-1.5 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{money(net)}</p>
          </Card>
          <Card className="flex flex-col gap-1">
            <p className="flex min-w-0 items-baseline justify-between gap-2">
              <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Dues collection</span>
              <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">3,120 of 4,310 members</span>
            </p>
            <p className="font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-accent-strong)" }}>72.4%</p>
            <Progress value={72.4} tone="accent" />
          </Card>
        </div>

        {/* monthly flow */}
        <Card className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Monthly cash flow</p>
              <p className="text-[12px] text-[var(--st-text-2)]">Income vs expense across the fiscal year (thousand BDT) — hover for exact figures</p>
            </div>
            <Pill tone="success" dot>Surplus 8 of 12 months</Pill>
          </div>
          <div className="mt-3">
            <ChartBars data={flow} xKey="m" series={[{ key: "in", label: "Income", tone: "success" }, { key: "out", label: "Expense", tone: "danger" }]} height={200} />
          </div>
        </Card>

        {/* category breakdowns */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Income by source</p>
            <div className="mt-2">
              <ChartDonut data={income.map((i) => ({ source: i.label, amount: i.amount }))} nameKey="source" valueKey="amount" centerValue={money(totalIn).replace(" BDT", "")} centerLabel="total income" height={190} />
            </div>
          </Card>
          <Card>
            <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Expense by programme</p>
            <div className="mt-3 flex flex-col gap-3">
              {expense.map((r) => (
                <div key={r.label}>
                  <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
                    <span className="flex items-center gap-2 font-semibold" style={{ color: "var(--st-text)" }}>
                      <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: `hsl(${r.hue} 45% 45%)` }} />
                      {r.label}
                    </span>
                    <span className="font-mono-technical font-semibold" style={{ color: "var(--st-text)" }}>{money(r.amount)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
                    <div className="h-full rounded-full" style={{ width: `${(r.amount / totalOut) * 100}%`, background: `hsl(${r.hue} 45% 45%)` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between border-t pt-3 text-[13.5px] font-bold" style={{ borderColor: "var(--st-border)" }}>
              <span style={{ color: "var(--st-text)" }}>Total</span>
              <span className="font-mono-technical" style={{ color: "var(--st-danger)" }}>{money(totalOut)}</span>
            </div>
          </Card>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <Card>
            <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Dues collection by chapter</p>
            <div className="mt-2">
              <ChartBars data={duesByChapter.map((c) => ({ chapter: c.label, collected: Math.round(c.collected / 1000), expected: Math.round(c.expected / 1000) }))} xKey="chapter" series={[{ key: "collected", label: "Collected (k)" }, { key: "expected", label: "Expected (k)", tone: "warning" }]} layout="horizontal" height={120} />
            </div>
            <div className="mt-3 flex flex-col gap-3.5">
              {duesByChapter.map((c) => (
                <div key={c.label}>
                  <div className="mb-1 flex items-baseline justify-between text-[12.5px] font-semibold">
                    <span style={{ color: "var(--st-text)" }}>{c.label} chapter</span>
                    <span className="font-mono-technical" style={{ color: "var(--st-text-2)" }}>{money(c.collected)} <span className="text-[var(--st-muted)]">/ {money(c.expected)}</span></span>
                  </div>
                  <Progress value={(c.collected / c.expected) * 100} tone="accent" />
                </div>
              ))}
            </div>
            <Btn variant="quiet" size="sm" className="mt-3" onClick={() => navigate("/admin/network/people")}>Chase pending dues (1,190 members)</Btn>
          </Card>
          <Card>
            <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Statements & filings</p>
            <div className="mt-2.5 flex flex-col gap-2">
              {[
                "Q4 statement (Apr–Jun 2026).pdf",
                "AGM finance pack 2026.pdf",
                "Audited accounts FY2024–25.pdf",
                "Scholarship fund statement.pdf",
                "Bank reconciliation — June.pdf",
              ].map((f) => (
                <button key={f} type="button" onClick={() => toast("success", `${f} download started`)}
                  className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <FileText size={14} aria-hidden style={{ color: "var(--st-accent)" }} />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{f}</span>
                  <Download size={13} aria-hidden className="text-[var(--st-muted)]" />
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">The member-facing transparency card is published from “Publish to members” and mirrors these figures.</p>
          </Card>
        </div>
      </AdminPage>
    </AdminShell>
  );
}

void MONTHS;
