"use client";

import React, { useState } from "react";
import { Calendar, CheckCircle2, ChevronRight, ClipboardList, Download, Gavel, Landmark, MoreHorizontal, Pencil, Plus, Trash2, Users, Vote, X } from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, ConfirmDialog, EmptyState, Field, IconButton, KeyValue, Menu, MenuItem,
  Modal, Pill, Progress, SegTabs, Select, StatusPill, TextInput, Textarea, Toggle, cx,
} from "./ui";
import { committeePositions, companyById, jobs, meetings, memberById } from "./data";
import { EntityEditModal } from "./entity-edit";
import type { Committee, Election, Job, Meeting } from "./types";

/* =================== COMMITTEES ADMIN =================== */

export function CommitteesAdminScreen() {
  const { toast, navigate, committeeList, patchCommittee } = useApp();
  const [edit, setEdit] = useState<Committee | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editCtx, setEditCtx] = useState("");
  const openEdit = (c: Committee) => { setEdit(c); setEditCtx(c.context); };
  const columns: Column<Committee>[] = [
    { key: "title", label: "Committee", sortable: true, sortValue: (r) => r.title, render: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span><span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{r.id}</span></div>
        <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{r.scope}</p>
      </div>
    ) },
    { key: "type", label: "Type", render: (r) => <Pill tone="muted">{r.type}</Pill> },
    { key: "term", label: "Term", render: (r) => <span className="text-[12.5px]">{r.starting} → {r.ending}</span> },
    { key: "members", label: "Members", align: "right", sortable: true, sortValue: (r) => r.members.length, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.members.length}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Committees" description="Executive, standing, ad-hoc and sub-committees with their composition and terms."
        actions={<><Btn variant="secondary" onClick={() => navigate("/admin/network/committee-structure")}>Positions & structure</Btn><Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>New committee</Btn></>}>
        <DataTable ariaLabel="Committees" rows={committeeList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.title} ${r.scope} ${r.context}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["active", "concluded", "upcoming"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => openEdit(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Landmark size={14} />} onClick={() => { navigate(`/governance/committee/${r.id}`); close(); }}>Open details</MenuItem>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { openEdit(r); close(); }}>Edit composition</MenuItem>
                <MenuItem icon={<Users size={14} />} onClick={() => { navigate("/admin/network/meetings"); close(); }}>Meetings</MenuItem>
                <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { close(); patchCommittee(r.id, { status: "concluded" }); toast("info", `${r.title} archived`); }}>Archive committee</MenuItem>
              </>)}
            </Menu>
          )} />

        <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.title ?? ""} description={edit ? `${edit.scope} · ${edit.starting} → ${edit.ending}` : ""} size="lg"
          footer={<><Btn variant="quiet" onClick={() => setEdit(null)}>Close</Btn><Btn variant="primary" onClick={() => { if (edit) { patchCommittee(edit.id, { context: editCtx }); toast("success", "Committee saved — charter, context and composition persisted"); } setEdit(null); }}>Save committee</Btn></>}>
          {edit && (
            <div className="flex flex-col gap-4">
              <KeyValue columns={3} items={[
                { k: "Type", v: edit.type }, { k: "Category", v: edit.category }, { k: "Seated by election", v: edit.electionId ? `Election ${edit.electionId}` : "Appointments" },
              ]} />
              <Field label="Context" htmlFor="cm-ctx"><Textarea id="cm-ctx" value={editCtx} onChange={(e) => setEditCtx(e.target.value)} rows={2} /></Field>
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Members</p>
                  <Btn variant="secondary" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => toast("info", "Add member — pick from the people directory or invite by email")}>Add member</Btn>
                </div>
                <div className="mt-2.5 flex flex-col gap-2">
                  {edit.members.map((m) => {
                    const mem = memberById(m.memberId);
                    return (
                      <div key={m.memberId} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                        <Avatar name={mem?.name ?? "?"} hue={mem?.hue ?? 140} size={34} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{mem?.name}</p>
                          <p className="truncate text-[12px] text-[var(--st-muted)]">{m.since}{m.electionId ? ` · via election ${m.electionId}` : ""}</p>
                        </div>
                        <Select defaultValue={m.position} aria-label="Position" className="w-44">
                          {committeePositions.map((p) => <option key={p.id}>{p.title}</option>)}
                        </Select>
                        <Toggle small checked={m.active} label="Active" onChange={() => undefined} />
                        <IconButton label="Remove member" onClick={() => undefined}><X size={13} aria-hidden /></IconButton>
                      </div>
                    );
                  })}
                  {edit.members.length === 0 && <EmptyState title="No members yet" body="Add members or seat them from an election result." />}
                </div>
              </div>
            </div>
          )}
        </Modal>

        <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New committee" size="md"
          footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setNewOpen(false); toast("success", "Committee created"); }}>Create</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" required className="sm:col-span-2" htmlFor="nc-title"><TextInput id="nc-title" placeholder="e.g. Scholarship Committee 2026–28" /></Field>
            <Field label="Type" htmlFor="nc-type"><Select id="nc-type">{["Executive", "Standing", "Ad-hoc", "Sub"].map((t) => <option key={t}>{t}</option>)}</Select></Field>
            <Field label="Scope" htmlFor="nc-scope"><Select id="nc-scope"><option>Network — RUAA</option><option>Site — Dhaka Chapter</option><option>Site — North America Chapter</option></Select></Field>
            <Field label="Starting" htmlFor="nc-start"><TextInput id="nc-start" type="date" /></Field>
            <Field label="Ending" htmlFor="nc-end"><TextInput id="nc-end" type="date" /></Field>
            <Field label="Context" className="sm:col-span-2" htmlFor="nc-ctx"><Textarea id="nc-ctx" placeholder="What this committee is for" /></Field>
          </div>
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== MEETINGS ADMIN =================== */

export function MeetingsAdminScreen() {
  const { meetingList, committeeList, toast, createMeeting, patchMeeting, patchMeetingAttendee, navigate } = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newMeeting, setNewMeeting] = useState({ committeeId: committeeList[0]?.id ?? "", title: "", date: "", time: "19:00–21:00", location: "Secretariat + VC", agenda: "", quorum: 7 });
  const mt = sel ? meetingList.find((m) => m.id === sel) : null;
  const columns: Column<Meeting>[] = [
    { key: "title", label: "Meeting", sortable: true, sortValue: (r) => r.title, render: (r) => (
      <div className="min-w-0">
        <span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span>
        <span className="block text-[11.5px] text-[var(--st-muted)]">{committeeList.find((c) => c.id === r.committeeId)?.title}</span>
      </div>
    ) },
    { key: "date", label: "Date & time", sortable: true, sortValue: (r) => r.date, render: (r) => <span className="text-[12.5px]">{r.date}<br /><span className="text-[11.5px] text-[var(--st-muted)]">{r.time}</span></span> },
    { key: "attendees", label: "Attendees", align: "right", sortable: true, sortValue: (r) => r.attendees.length, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.attendees.filter((a) => a.presence === "present").length}/{r.attendees.length}</span> },
    { key: "minutes", label: "Minutes", render: (r) => r.status === "concluded" ? <Pill tone="success">recorded</Pill> : <Pill tone="muted">—</Pill> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Meetings" description="Sittings with agenda, RSVP, presence, remarks and minutes."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>Schedule meeting</Btn>}>
        <DataTable ariaLabel="Meetings" rows={meetingList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.title.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["upcoming", "live", "concluded", "cancelled"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setSel(r.id)}
          rowActions={(r) => <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>{(close) => (<><MenuItem icon={<Calendar size={14} />} onClick={() => { navigate(`/governance/meeting/${r.id}`); close(); }}>Open details</MenuItem><MenuItem icon={<Pencil size={14} />} onClick={() => { setSel(r.id); close(); }}>Manage meeting</MenuItem></>)}</Menu>} />

        <Modal open={!!mt} onClose={() => setSel(null)} title={mt?.title ?? ""} description={mt ? `${mt.date} · ${mt.time} · ${mt.location}` : ""} size="lg"
          footer={<><Btn variant="quiet" onClick={() => setSel(null)}>Close</Btn><Btn variant="secondary" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Minutes PDF downloaded")}>Minutes PDF</Btn><Btn variant="primary" onClick={() => { setSel(null); toast("success", "Minutes saved and circulated"); }}>Save minutes</Btn></>}>
          {mt && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Agenda (meta query order)</p>
                  <Btn variant="quiet" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => patchMeeting(mt.id, { agenda: [...mt.agenda, "New agenda item"] })}>Add item</Btn>
                </div>
                <div className="mt-2 flex flex-col gap-2">
                  {mt.agenda.map((a, i) => (
                    <div key={i} className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <span className="font-mono-technical w-5 text-[12px] font-bold" style={{ color: "var(--st-accent)" }}>{i + 1}.</span>
                      <TextInput value={a} className="h-8" aria-label={`Agenda item ${i + 1}`} onChange={(e) => patchMeeting(mt.id, { agenda: mt.agenda.map((item, j) => j === i ? e.target.value : item) })} />
                    </div>
                  ))}
                </div>
              </div>
              <Field label="Minutes" htmlFor="mt-min"><Textarea id="mt-min" value={mt.minutes} onChange={(e) => patchMeeting(mt.id, { minutes: e.target.value })} rows={4} placeholder="Numbered minutes; decisions and action list at the end." /></Field>
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Attendance — RSVP, presence & remarks</p>
                  <Pill tone="info">Quorum {mt.quorum}</Pill>
                </div>
                <div className="mt-2.5 overflow-x-auto rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
                  <table className="w-full min-w-[560px] text-left">
                    <thead><tr className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                      {["Member", "RSVP", "Presence", "Remarks"].map((h) => <th key={h} className="px-3 py-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {mt.attendees.map((a) => {
                        const mem = memberById(a.memberId);
                        return (
                          <tr key={a.memberId} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                            <td className="px-3 py-2"><span className="flex items-center gap-2"><Avatar name={mem?.name ?? "?"} hue={mem?.hue ?? 140} size={24} /><span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{mem?.name}</span></span></td>
                            <td className="px-3 py-2"><Select value={a.rsvp} aria-label={`RSVP for ${mem?.name ?? "member"}`} className="h-7 text-[12px]" onChange={(e) => patchMeetingAttendee(mt.id, a.memberId, { rsvp: e.target.value as Meeting["attendees"][number]["rsvp"] })}><option value="yes">yes</option><option value="no">no</option><option value="maybe">maybe</option><option value="pending">pending</option></Select></td>
                            <td className="px-3 py-2"><Select value={a.presence} aria-label={`Presence for ${mem?.name ?? "member"}`} className="h-7 text-[12px]" onChange={(e) => patchMeetingAttendee(mt.id, a.memberId, { presence: e.target.value as Meeting["attendees"][number]["presence"] })}><option value="—">—</option><option value="present">present</option><option value="absent">absent</option><option value="late">late</option></Select></td>
                            <td className="px-3 py-2"><TextInput value={a.remarks} className="h-7 text-[12px]" aria-label={`Remarks for ${mem?.name ?? "member"}`} placeholder="—" onChange={(e) => patchMeetingAttendee(mt.id, a.memberId, { remarks: e.target.value })} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </Modal>

        <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Schedule meeting" size="md"
          footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="primary" disabled={!newMeeting.title.trim() || !newMeeting.date || !newMeeting.committeeId} onClick={() => { const id = createMeeting({ committeeId: newMeeting.committeeId, title: newMeeting.title.trim(), date: newMeeting.date, time: newMeeting.time.trim() || "TBC", location: newMeeting.location.trim() || "TBC", agenda: newMeeting.agenda.split("\n").map((x) => x.trim()).filter(Boolean), quorum: Math.max(1, Number(newMeeting.quorum) || 1) }); setNewOpen(false); setSel(id); setNewMeeting({ committeeId: committeeList[0]?.id ?? "", title: "", date: "", time: "19:00–21:00", location: "Secretariat + VC", agenda: "", quorum: 7 }); toast("success", "Meeting scheduled — committee members can now RSVP"); }}>Schedule</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" required className="sm:col-span-2" htmlFor="nm-title"><TextInput id="nm-title" value={newMeeting.title} onChange={(e) => setNewMeeting((d) => ({ ...d, title: e.target.value }))} placeholder="e.g. Monthly Executive Meeting — October" /></Field>
            <Field label="Committee" required htmlFor="nm-committee"><Select id="nm-committee" value={newMeeting.committeeId} onChange={(e) => setNewMeeting((d) => ({ ...d, committeeId: e.target.value }))}>{committeeList.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
            <Field label="Date" required htmlFor="nm-date"><TextInput id="nm-date" type="date" value={newMeeting.date} onChange={(e) => setNewMeeting((d) => ({ ...d, date: e.target.value }))} /></Field>
            <Field label="Time" htmlFor="nm-time"><TextInput id="nm-time" value={newMeeting.time} onChange={(e) => setNewMeeting((d) => ({ ...d, time: e.target.value }))} placeholder="19:00–21:00" /></Field>
            <Field label="Location" htmlFor="nm-loc"><TextInput id="nm-loc" value={newMeeting.location} onChange={(e) => setNewMeeting((d) => ({ ...d, location: e.target.value }))} placeholder="Secretariat + VC" /></Field>
            <Field label="Quorum" htmlFor="nm-quorum"><TextInput id="nm-quorum" type="number" min={1} value={newMeeting.quorum} onChange={(e) => setNewMeeting((d) => ({ ...d, quorum: Number(e.target.value) }))} /></Field>
            <Field label="Agenda" hint="One item per line" className="sm:col-span-2" htmlFor="nm-agenda"><Textarea id="nm-agenda" value={newMeeting.agenda} onChange={(e) => setNewMeeting((d) => ({ ...d, agenda: e.target.value }))} rows={4} placeholder="Treasurer's report\nMembership update\nAny other business" /></Field>
          </div>
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== ELECTIONS ADMIN =================== */

export function ElectionsAdminScreen() {
  const { toast, navigate, electionList } = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const el = sel ? electionList.find((e) => e.id === sel) : null;
  const columns: Column<Election>[] = [
    { key: "title", label: "Ballot", sortable: true, sortValue: (r) => r.title, render: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span><span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{r.id}</span></div>
        <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{r.subject}</p>
      </div>
    ) },
    { key: "type", label: "Type", render: (r) => <Pill tone="muted">{r.type}</Pill> },
    { key: "mode", label: "Mode", render: (r) => <span className="text-[12.5px]">{r.mode}</span> },
    { key: "deadline", label: "Closes", sortable: true, sortValue: (r) => r.deadline, render: (r) => <span className="text-[12.5px]">{r.deadline}</span> },
    { key: "voters", label: "Ballots", align: "right", sortable: true, sortValue: (r) => r.totalVoters, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.totalVoters.toLocaleString()}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Elections & votes" description="Elections, policy ballots and surveys with candidates, vote records and results."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>New ballot</Btn>}>
        <DataTable ariaLabel="Elections" rows={electionList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.title} ${r.subject}`.toLowerCase().includes(q)}
          filters={[
            { key: "type", label: "Type", options: ["Election", "Policy", "Survey"].map((t) => ({ value: t, label: t })), predicate: (r, v) => r.type === v },
            { key: "status", label: "Status", options: ["draft", "open", "closed"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v },
          ]}
          onRowClick={(r) => setSel(r.id)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Vote size={14} />} onClick={() => { navigate(`/governance/election/${r.id}`); close(); }}>Open member view</MenuItem>
                <MenuItem icon={<ClipboardList size={14} />} onClick={() => { setSel(r.id); close(); }}>Manage ballot</MenuItem>
                {r.status === "closed" && !r.resultsPublished && <MenuItem icon={<CheckCircle2 size={14} />} onClick={() => { toast("success", "Results gazetted to all members"); close(); }}>Publish results</MenuItem>}
              </>)}
            </Menu>
          )} />

        <Modal open={!!el} onClose={() => setSel(null)} title={el?.title ?? ""} description={el ? `${el.type} · ${el.mode}` : ""} size="lg"
          footer={<><Btn variant="quiet" onClick={() => setSel(null)}>Close</Btn><Btn variant="secondary" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Vote register (hash log) exported")}>Export vote log</Btn><Btn variant="primary" onClick={() => { setSel(null); toast("success", "Ballot saved"); }}>Save ballot</Btn></>}>
          {el && (
            <div className="flex flex-col gap-4">
              <KeyValue columns={3} items={[
                { k: "Opens", v: el.opens }, { k: "Closes", v: el.deadline }, { k: "Eligibility", v: el.eligibility },
                { k: "Access", v: el.access }, { k: "Ballots cast", v: el.totalVoters.toLocaleString(), mono: true }, { k: "Turnout", v: `${Math.round((el.totalVoters / 12840) * 100)}%` },
              ]} />
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Candidates / options</p>
                  <Btn variant="secondary" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => toast("info", "Add candidate — nominee must accept before appearing on the ballot")}>Add candidate</Btn>
                </div>
                <div className="mt-2.5 flex flex-col gap-2">
                  {el.candidates.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{c.name}</p>
                        <p className="truncate text-[11.5px] text-[var(--st-muted)]">{c.position} · {c.email}</p>
                      </div>
                      {el.resultsPublished && <span className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-text-2)" }}>{(c.votes ?? 0).toLocaleString()} votes</span>}
                      {el.resultsPublished && <div className="w-28"><Progress value={((c.votes ?? 0) / (el.candidates[0].votes || 1)) * 100} /></div>}
                      <IconButton label="Remove candidate" onClick={() => undefined}><X size={13} aria-hidden /></IconButton>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Documents" htmlFor="el-docs"><TextInput id="el-docs" defaultValue={el.documents.join(", ")} placeholder="rules.pdf, statements.pdf" /></Field>
                <div className="flex flex-col justify-end gap-2">
                  <div className="flex items-center gap-3"><Toggle checked={el.resultsPublished} onChange={() => undefined} label="Results published" /><span className="text-[12px] text-[var(--st-muted)]">gazette goes to all members</span></div>
                </div>
              </div>
              <Banner tone="info" title="Secret ballots stay sealed">Admins see turnout and tallies; individual choices are never exposed, not even to election commissioners. Logged ballots show voter names in the register with sealed choices for 90 days.</Banner>
            </div>
          )}
        </Modal>

        <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New ballot" description="Election, policy vote or survey." size="lg"
          footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="secondary" onClick={() => { setNewOpen(false); toast("info", "Draft saved"); }}>Save draft</Btn><Btn variant="primary" onClick={() => { setNewOpen(false); toast("success", "Ballot created — open it when ready"); }}>Create ballot</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" required className="sm:col-span-2" htmlFor="ne-title"><TextInput id="ne-title" placeholder="e.g. Executive Committee Election 2028" /></Field>
            <Field label="Type" required htmlFor="ne-type"><Select id="ne-type"><option>Election</option><option>Policy</option><option>Survey</option></Select></Field>
            <Field label="Mode" required htmlFor="ne-mode"><Select id="ne-mode"><option>Online — secret</option><option>Online — logged</option><option>Offline — secret</option></Select></Field>
            <Field label="Opens" required htmlFor="ne-open"><TextInput id="ne-open" type="date" /></Field>
            <Field label="Deadline" required htmlFor="ne-deadline"><TextInput id="ne-deadline" type="date" /></Field>
            <Field label="Subject / positions" required className="sm:col-span-2" htmlFor="ne-subject"><TextInput id="ne-subject" placeholder="President, Vice President, General Secretary" /></Field>
            <Field label="Eligibility" htmlFor="ne-elig" hint="Checked against active membership at open."><Select id="ne-elig"><option>All active members</option><option>Life members only</option><option>Chapter members only</option></Select></Field>
            <Field label="Access" htmlFor="ne-acc"><Select id="ne-acc"><option>Role: any · Batch: any · Chapter: any</option><option>Batch filter…</option><option>Chapter filter…</option></Select></Field>
            <Field label="Description" className="sm:col-span-2" htmlFor="ne-desc"><Textarea id="ne-desc" rows={3} /></Field>
          </div>
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== JOBS ADMIN =================== */

export function JobsAdminScreen() {
  const { toast, navigate, jobList, patchJob } = useApp();
  const [edit, setEdit] = useState<Job | null>(null);
  const columns: Column<Job>[] = [
    { key: "subject", label: "Job", sortable: true, sortValue: (r) => r.subject, render: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.subject}</span><span className="font-mono-technical text-[11px] text-[var(--st-muted)]">{r.id}</span></div>
        <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{r.designation} · {r.location}</p>
      </div>
    ) },
    { key: "company", label: "Company", render: (r) => <span className="text-[12.5px]">{companyById(r.companyId)?.name}</span> },
    { key: "level", label: "Level", render: (r) => <Pill tone="muted">{r.experienceLevel}</Pill> },
    { key: "apps", label: "Applications", align: "right", sortable: true, sortValue: (r) => r.applications, render: (r) => <button type="button" className="font-mono-technical text-[12.5px] font-bold underline" style={{ color: "var(--st-link)" }} onClick={() => navigate("/admin/network/applications")}>{r.applications}</button> },
    { key: "deadline", label: "Deadline", sortable: true, sortValue: (r) => r.deadline, render: (r) => <span className="text-[12.5px]">{r.deadline}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Jobs" description="Roles posted by verified companies and alumni. Pipeline: application → shortlist → interview → offer → appointment."
        breadcrumb={[{ label: "Programmes" }, { label: "Jobs" }]}
        actions={<><Btn variant="secondary" onClick={() => navigate("/admin/network/applications")}>Applications</Btn><Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New job form — company, salary range, skills, deadline")}>Post a job</Btn></>}>
        <DataTable ariaLabel="Jobs" rows={jobList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.subject} ${r.designation} ${r.skills.join(" ")}`.toLowerCase().includes(q)}
          filters={[
            { key: "status", label: "Status", options: ["open", "closing-soon", "closed", "draft"].map((s) => ({ value: s, label: s.replace(/-/g, " ") })), predicate: (r, v) => r.status === v },
            { key: "type", label: "Job type", options: ["Full-time", "Part-time", "Contract", "Internship"].map((t) => ({ value: t, label: t })), predicate: (r, v) => r.jobType === v },
          ]}
          onRowClick={(r) => setEdit(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit posting</MenuItem>
                <MenuItem icon={<ClipboardList size={14} />} onClick={() => { navigate("/admin/network/applications"); close(); }}>View pipeline</MenuItem>
                <MenuItem danger icon={<X size={14} />} onClick={() => { close(); patchJob(r.id, { status: "closed" }); toast("info", "Job closed — applicants notified"); }}>Close posting</MenuItem>
              </>)}
            </Menu>
          )} />

        <EntityEditModal entity={edit} title="Edit job posting" description={edit ? `${companyById(edit.companyId)?.name} · ${edit.location}` : ""}
          fields={[
            { key: "subject", label: "Role title", required: true, wide: true, placeholder: "e.g. Senior Platform Engineer" },
            { key: "designation", label: "Designation" },
            { key: "experienceLevel", label: "Level", type: "select", options: ["Entry", "Mid", "Senior", "Lead", "Executive"] },
            { key: "jobType", label: "Job type", type: "select", options: ["Full-time", "Part-time", "Contract", "Internship"] },
            { key: "employmentNature", label: "Work mode", type: "select", options: ["On-site", "Hybrid", "Remote"] },
            { key: "status", label: "Status", type: "select", options: ["open", "closing-soon", "closed", "draft"] },
            { key: "salaryMin", label: "Salary min", type: "number" },
            { key: "salaryMax", label: "Salary max", type: "number" },
            { key: "salaryCurrency", label: "Currency", type: "select", options: ["BDT", "USD", "AUD", "EUR", "GBP"] },
            { key: "negotiable", label: "Negotiable", type: "toggle" },
            { key: "skills", label: "Skills", hint: "Comma separated", wide: true, placeholder: "Go, Kubernetes, PostgreSQL" },
            { key: "location", label: "Location" },
            { key: "deadline", label: "Deadline", placeholder: "e.g. 30 Sep 2026" },
            { key: "industry", label: "Industry" },
            { key: "workDays", label: "Work days" },
            { key: "workHours", label: "Work hours" },
            { key: "description", label: "Description", type: "textarea", wide: true },
          ]}
          onClose={() => setEdit(null)}
          onSave={(patch) => { if (edit) patchJob(edit.id, patch); toast("success", `Job posting updated — “${patch.subject ?? edit?.subject}” saved`); }} />
        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Job record fields</p>
          <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">Subject, company, application link, experience level, designation, work days & hours, salary min/max with negotiability, attachments, skills, industry, type, employment nature, contact, deadline, description, salary range and location — each posting carries its own change log.</p>
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== APPLICATIONS PIPELINE =================== */

export function ApplicationsScreen() {
  const { applicationList, setApplicationStage, toast, navigate } = useApp();
  const [tab, setTab] = useState<"all" | "submitted" | "shortlisted" | "interview" | "offer" | "appointed">("all");
  const [sel, setSel] = useState<string | null>(null);
  const rows = applicationList.filter((a) => tab === "all" || a.stage === tab);
  const app = sel ? applicationList.find((a) => a.id === sel) : null;

  const STAGES = ["submitted", "shortlisted", "interview", "offer", "appointed"] as const;
  const advance = (id: string, dir: 1 | -1) => {
    const a = applicationList.find((x) => x.id === id);
    if (!a) return;
    const i = STAGES.indexOf(a.stage as typeof STAGES[number]);
    const next = STAGES[Math.min(Math.max(i + dir, 0), STAGES.length - 1)];
    setApplicationStage(id, next);
    toast("success", `Moved to ${next}`);
  };

  return (
    <AdminShell scope="network">
      <AdminPage title="Applications" description="The hiring pipeline for every posted role, with evaluations, interviews, offers and appointments."
        breadcrumb={[{ label: "Jobs", to: "/admin/network/jobs" }, { label: "Applications" }]}
        tabs={<SegTabs ariaLabel="Pipeline stage" value={tab} onChange={setTab} tabs={[{ key: "all", label: "All" }, ...STAGES.map((s) => ({ key: s, label: `${s[0].toUpperCase()}${s.slice(1)} (${applicationList.filter((a) => a.stage === s).length})` }))]} />}
        actions={<Btn variant="secondary" icon={<Download size={14} aria-hidden />} onClick={() => toast("success", "Pipeline exported (CSV)")}>Export</Btn>}>
        <Card className="!p-0" padding="0">
          {rows.map((a) => {
            const job = jobs.find((j) => j.id === a.jobId);
            const applicant = memberById(a.applicantId);
            return (
              <div key={a.id} className="flex flex-wrap items-center gap-3.5 border-b p-4 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <Avatar name={applicant?.name ?? "?"} hue={applicant?.hue ?? 140} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }} onClick={() => setSel(a.id)}>{applicant?.name}</button>
                    <StatusPill status={a.stage} />
                    {a.interview?.status === "scheduled" && <Pill tone="info" dot>Interview {a.interview.date}</Pill>}
                    {a.offerDate && <Pill tone="accent" dot>Offer sent</Pill>}
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{job?.subject} · {companyById(job?.companyId ?? "")?.name} · applied {a.submitted}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Btn variant="secondary" size="sm" onClick={() => advance(a.id, -1)} aria-label="Move back a stage">←</Btn>
                  <Btn variant="primary" size="sm" onClick={() => advance(a.id, 1)} disabled={a.stage === "appointed"}>Advance →</Btn>
                </div>
              </div>
            );
          })}
          {rows.length === 0 && <div className="p-6"><EmptyState icon={<ClipboardList size={18} />} title="No applications in this stage" body="Applications move here as recruiters advance them." /></div>}
        </Card>

        <Modal open={!!app} onClose={() => setSel(null)} title="Application detail" description={app ? `${memberById(app.applicantId)?.name} · ${jobs.find((j) => j.id === app.jobId)?.subject}` : ""} size="lg"
          footer={<><Btn variant="quiet" onClick={() => setSel(null)}>Close</Btn><Btn variant="secondary" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "CV downloaded")}>Download CV</Btn><Btn variant="primary" onClick={() => { setSel(null); toast("success", "Stage updated"); }}>Save changes</Btn></>}>
          {app && (
            <div className="flex flex-col gap-4">
              <KeyValue columns={2} items={[
                { k: "Stage", v: <StatusPill status={app.stage} /> },
                { k: "Rating", v: app.rating ? `${app.rating}/5` : "—" },
                { k: "CV", v: app.cv, mono: true },
                { k: "Submitted", v: app.submitted },
              ]} />
              <Field label="Cover letter" htmlFor="ap-cover"><Textarea id="ap-cover" defaultValue={app.coverLetter} rows={3} /></Field>
              {app.interview && (
                <div>
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Interview</p>
                  <KeyValue className="mt-2" columns={2} items={[
                    { k: "Date", v: app.interview.date }, { k: "Subject", v: app.interview.subject },
                    { k: "VC link", v: app.interview.vcLink, mono: true }, { k: "Status", v: app.interview.status },
                  ]} />
                </div>
              )}
              {app.evaluations && (
                <div>
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Evaluation sheet</p>
                  <div className="mt-2 flex flex-col gap-2">
                    {app.evaluations.map((ev, i) => (
                      <div key={i} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                        <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{ev.round}</span><span className="block text-[12px] text-[var(--st-text-2)]">{ev.note}</span></span>
                        <span className="font-mono-technical text-[14px] font-bold" style={{ color: ev.score > 80 ? "var(--st-success)" : ev.score > 60 ? "var(--st-warning)" : "var(--st-danger)" }}>{ev.score}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {app.offerDate && <Banner tone="success" title={`Offer letter sent ${app.offerDate}`}>Signed copy stored with the application. {app.appointmentDate ? `Appointed ${app.appointmentDate}.` : "Awaiting signature."}</Banner>}
              <Field label="Remarks" htmlFor="ap-remarks"><Textarea id="ap-remarks" defaultValue={app.remarks} rows={2} placeholder="Internal notes" /></Field>
            </div>
          )}
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

export const __govUnused = { ChevronRight, Gavel, Landmark, cx };
