"use client";

import React, { useState } from "react";
import { Boxes, Calendar, CheckCircle2, ChevronRight, Download, EyeOff, FileSpreadsheet, Gift, MoreHorizontal, Pencil, Plus, Send, Sparkles, Trash2, Upload, Users, X } from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, KeyValue, Menu,
  MenuItem, Modal, PageHead, Pill, Progress, SegTabs, Select, StatusPill, TextInput, Textarea, Toggle, cx, money,
} from "./ui";
import {
  documents, events, extensions as extensionList, mentorshipOffers, pointLog, pointRules, products,
} from "./data";
import { EntityEditModal } from "./entity-edit";
import type { EventItem, Extension, Product, SiteVisibility } from "./types";

/* =================== EVENTS ADMIN =================== */

export function EventsAdminScreen() {
  const { toast, eventList, patchEvent, eventPaymentsFor, memberList, refundTxn, navigate } = useApp();
  const [newOpen, setNewOpen] = useState(false);
  const [edit, setEdit] = useState<EventItem | null>(null);
  const [manage, setManage] = useState<EventItem | null>(null);
  const columns: Column<EventItem>[] = [
    { key: "title", label: "Event", sortable: true, sortValue: (r) => r.title, render: (r) => (
      <div className="min-w-0">
        <span className="block font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span>
        <span className="block text-[11.5px] text-[var(--st-muted)]">{r.organizer}</span>
      </div>
    ) },
    { key: "date", label: "Date", sortable: true, sortValue: (r) => r.date, render: (r) => <span className="text-[12.5px]">{r.date}<br /><span className="text-[11.5px] text-[var(--st-muted)]">{r.time}</span></span> },
    { key: "format", label: "Format", render: (r) => <Pill tone="muted">{r.online ? "Online" : "In person"}</Pill> },
    { key: "tickets", label: "Tickets", render: (r) => <span className="text-[12.5px]">{r.tickets.length ? `${r.tickets.length} types` : "—"}</span> },
    { key: "attendance", label: "Registered", align: "right", sortable: true, sortValue: (r) => r.attendance, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.attendance}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ];
  return (
    <AdminShell scope="site">
      <AdminPage title="Events & tickets" description="Events with ticket types, fees, payment options and attendance."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setNewOpen(true)}>Create event</Btn>}>
        <DataTable ariaLabel="Events" rows={eventList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.title.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["upcoming", "live", "concluded", "cancelled"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setEdit(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit event</MenuItem>
                <MenuItem icon={<Users size={14} />} onClick={() => { setManage(r); close(); }}>Attendance & payments</MenuItem>
                <MenuItem danger icon={<X size={14} />} onClick={() => { close(); patchEvent(r.id, { status: "cancelled" }); toast("info", "Event cancelled — ticket holders notified"); }}>Cancel event</MenuItem>
              </>)}
            </Menu>
          )} />

        <EntityEditModal entity={edit} title="Edit event" description={edit ? `${edit.organizer} · ${edit.date}` : ""}
          fields={[
            { key: "title", label: "Event title", required: true, wide: true },
            { key: "organizer", label: "Organizer" },
            { key: "date", label: "Date", placeholder: "e.g. 14 Dec 2026" },
            { key: "time", label: "Time", placeholder: "18:30–21:30" },
            { key: "location", label: "Location", wide: true, placeholder: "Venue or VC link" },
            { key: "status", label: "Status", type: "select", options: ["upcoming", "live", "concluded", "cancelled"] },
            { key: "online", label: "Online (VC) format", type: "toggle" },
            { key: "attendance", label: "Registered", type: "number" },
            { key: "description", label: "Description", type: "textarea", wide: true },
          ]}
          onClose={() => setEdit(null)}
          onSave={(patch) => { if (edit) patchEvent(edit.id, patch); toast("success", `Event updated — "${patch.title ?? edit?.title}" saved`); }} />

        {/* attendance & payments management modal — the organiser cockpit */}
        <Modal open={!!manage} onClose={() => setManage(null)} size="lg" title={manage ? `Manage — ${manage.title}` : ""}
          description={manage ? `${manage.date} · ${manage.attendance} registered · ${manage.tickets.length} ticket types` : ""}
          footer={<>
            <Btn variant="quiet" onClick={() => setManage(null)}>Close</Btn>
            <Btn variant="secondary" icon={<Download size={13} aria-hidden />} onClick={() => { toast("success", "Attendance & payments CSV exported (event scope)"); }}>Export CSV</Btn>
            {manage && <Btn variant="primary" icon={<Send size={13} aria-hidden />} onClick={() => { toast("success", `Broadcast queued to ${manage.attendance} registrants — email + notification`); }}>Message attendees</Btn>}
          </>}>
          {manage && (() => {
            const payments = eventPaymentsFor(manage.id);
            const ticketRevenue = payments.filter((p) => p.kind === "event-ticket" && p.status === "paid").reduce((s, p) => s + p.amount, 0);
            const donations = payments.filter((p) => p.kind === "fundraiser" && p.status === "paid").reduce((s, p) => s + p.amount, 0);
            const attendees = (manage.attendees ?? []).map((mid) => memberList.find((m) => m.id === mid)).filter(Boolean);
            return (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: "Registered", value: String(manage.attendance) },
                    { label: "Ticket revenue", value: money(ticketRevenue) },
                    { label: manage.fundraising ? "Donations" : "Payment modes", value: manage.fundraising ? money(donations) : manage.paymentOptions.filter((p) => p !== "—").length.toString() },
                    { label: manage.fundraising ? "Fund progress" : "Free seats", value: manage.fundraising ? `${Math.round((manage.fundraising.raised / manage.fundraising.goal) * 100)}%` : String(manage.tickets.filter((t) => t.fee === 0).reduce((s, t) => s + t.left, 0)) },
                  ].map((s) => (
                    <div key={s.label} className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <p className="font-mono-technical text-[15px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{s.value}</p>
                      <p className="text-[11px] font-semibold text-[var(--st-text-2)]">{s.label}</p>
                    </div>
                  ))}
                </div>

                {manage.tickets.length > 0 && (
                  <div>
                    <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Ticket inventory</p>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {manage.tickets.map((t) => (
                        <div key={t.type} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                          <span className="min-w-0 flex-1 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{t.type}</span>
                          <span className="text-[12px] text-[var(--st-text-2)]">{t.fee === 0 ? "Free" : money(t.fee)}</span>
                          <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: t.left > 20 ? "var(--st-success)" : "var(--st-warning)" }}>{t.left} left</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Attendees (sample)</p>
                  <div className="mt-2 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
                    {attendees.slice(0, 6).map((m) => (
                      <div key={m!.id} className="flex items-center gap-2.5 py-2" style={{ borderColor: "var(--st-border)" }}>
                        <Avatar name={m!.name} hue={m!.hue} size={28} src={m!.avatarUrl} />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m!.name}</span>
                        <span className="truncate text-[11.5px] text-[var(--st-text-2)]">{m!.dept} · {m!.batch}</span>
                        <Pill tone={payments.some((p) => p.memberId === m!.id) ? "success" : "muted"}>{payments.some((p) => p.memberId === m!.id) ? "paid" : "RSVP"}</Pill>
                      </div>
                    ))}
                    {attendees.length === 0 && <p className="py-2 text-[12.5px] text-[var(--st-text-2)]">No attendee records yet — registrations sync from checkout.</p>}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Payments ({payments.length})</p>
                    <Btn variant="ghost-accent" size="sm" onClick={() => { navigate("/admin/payments"); setManage(null); }}>Full payments admin</Btn>
                  </div>
                  <div className="mt-2 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
                    {payments.slice(0, 8).map((p) => {
                      const payer = p.memberId ? memberList.find((m) => m.id === p.memberId) : null;
                      return (
                        <div key={p.id} className="flex flex-wrap items-center gap-3 py-2" style={{ borderColor: "var(--st-border)" }}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{p.purpose}{payer ? ` · ${payer.name}` : ""}</span>
                            <span className="block text-[11px] text-[var(--st-muted)]">{p.date} · {p.method} · {p.invoice}</span>
                          </span>
                          <Pill tone={p.status === "paid" ? "success" : p.status === "refunded" ? "muted" : "warning"}>{p.status}</Pill>
                          <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{money(p.amount)}</span>
                          {p.status === "paid" && <Btn variant="quiet" size="sm" onClick={() => { refundTxn(p.id); toast("info", `Refund started for ${p.invoice}`); }}>Refund</Btn>}
                        </div>
                      );
                    })}
                    {payments.length === 0 && <p className="py-2 text-[12.5px] text-[var(--st-text-2)]">No payments recorded for this event yet — they appear the moment anyone checks out.</p>}
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Payment options</p>
          <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">Each event chooses its payment modes; enabling <strong>Allow global payment option</strong> adds the association's bKash, card and bank accounts to the checkout automatically.</p>
        </Card>
      </AdminPage>
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Create event" size="lg"
        footer={<><Btn variant="quiet" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setNewOpen(false); toast("success", "Event created"); }}>Create event</Btn></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Event title" required className="sm:col-span-2" htmlFor="ev-title"><TextInput id="ev-title" placeholder="e.g. Dhaka Chapter — winter mixer" /></Field>
          <Field label="Organizer" required htmlFor="ev-org"><Select id="ev-org"><option>Dhaka Chapter Committee</option><option>RUAA Executive</option><option>Mentorship Programme</option></Select></Field>
          <Field label="Format" htmlFor="ev-fmt"><Select id="ev-fmt"><option>In person</option><option>Online (VC)</option></Select></Field>
          <Field label="Date" required htmlFor="ev-date"><TextInput id="ev-date" type="date" /></Field>
          <Field label="Time" htmlFor="ev-time"><TextInput id="ev-time" placeholder="18:30–21:30" /></Field>
          <Field label="Location" className="sm:col-span-2" htmlFor="ev-loc"><TextInput id="ev-loc" placeholder="Venue or VC link" /></Field>
          <Field label="Description" className="sm:col-span-2" htmlFor="ev-desc"><Textarea id="ev-desc" rows={3} /></Field>
          <div className="sm:col-span-2">
            <p className="mb-2 text-[12px] font-semibold text-[var(--st-text-2)]">Ticket types</p>
            <div className="flex flex-col gap-2">
              {[["Early bird", "500"], ["Standard", "700"]].map(([t, fee]) => (
                <div key={t} className="flex gap-2">
                  <TextInput defaultValue={t} aria-label="Ticket name" />
                  <TextInput defaultValue={fee} className="w-28 font-mono-technical" aria-label="Fee" placeholder="Fee" />
                  <IconButton label="Remove ticket" onClick={() => undefined}><X size={14} aria-hidden /></IconButton>
                </div>
              ))}
              <Btn variant="quiet" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => toast("info", "Ticket row added — name and fee are editable inline")}>Add ticket type</Btn>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Checkbox label="Allow global payment option (bKash, card, bank)" defaultChecked />
            <div className="flex gap-4">{["bKash", "Card", "Bank transfer"].map((m) => <Checkbox key={m} label={m} defaultChecked />)}</div>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}

/* =================== DOCUMENTS ADMIN =================== */

export function DocumentsAdminScreen() {
  const { toast } = useApp();
  const [maskEdit, setMaskEdit] = useState<string | null>(null);
  const columns: Column<(typeof documents)[0]>[] = [
    { key: "name", label: "Document", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${r.hue} 40% 42%)` }}>{r.kind}</span>
        <div className="min-w-0"><span className="block truncate font-mono-technical font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block text-[11.5px] text-[var(--st-muted)]">{r.size} · updated {r.updated}</span></div>
      </div>
    ) },
    { key: "category", label: "Category", render: (r) => <Pill tone="muted">{r.category}</Pill> },
    { key: "access", label: "Access", render: (r) => <Pill tone={r.access === "Public" ? "success" : r.access === "Members only" ? "info" : "warning"}>{r.access}</Pill> },
    { key: "mask", label: "Download", render: (r) => r.masked ? <Pill tone="warning" dot>Verified (mask email + phone)</Pill> : <span className="text-[12px] text-[var(--st-text-2)]">Direct</span> },
    { key: "downloads", label: "Downloads", align: "right", sortable: true, sortValue: (r) => r.downloads, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.downloads.toLocaleString()}</span> },
  ];
  return (
    <AdminShell scope="site">
      <AdminPage title="Documents" description="The document manager — media library as an explorer with public flags and download masking."
        actions={<Btn variant="primary" icon={<Upload size={14} aria-hidden />} onClick={() => toast("success", "Upload dialog")}>Upload</Btn>}>
        <DataTable ariaLabel="Documents" rows={documents} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.name.toLowerCase().includes(q)}
          filters={[{ key: "access", label: "Access", options: ["Public", "Members only", "Admins only"].map((a) => ({ value: a, label: a })), predicate: (r, v) => r.access === v }]}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setMaskEdit(r.id); close(); }}>Edit access & masking</MenuItem>
                <MenuItem icon={<Download size={14} />} onClick={() => { toast("success", "Downloaded"); close(); }}>Download</MenuItem>
                <MenuItem danger icon={<Trash2 size={14} />} onClick={close}>Delete</MenuItem>
              </>)}
            </Menu>
          )} />
        <Modal open={!!maskEdit} onClose={() => setMaskEdit(null)} title="Access & download masking" size="sm"
          footer={<><Btn variant="quiet" onClick={() => setMaskEdit(null)}>Cancel</Btn><Btn variant="primary" onClick={() => { setMaskEdit(null); toast("success", "Document settings saved"); }}>Save</Btn></>}>
          <div className="flex flex-col gap-3.5">
            <Field label="Access" htmlFor="doc-acc"><Select id="doc-acc"><option>Public</option><option>Members only</option><option>Admins only</option></Select></Field>
            <div className="flex items-center justify-between rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
              <div><p className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>Masked download</p><p className="text-[12px] text-[var(--st-text-2)]">Ask for a working email and phone before the file is released.</p></div>
              <Toggle small checked onChange={() => undefined} label="Masked download" />
            </div>
            <Banner tone="info">Masked downloads log the requester's contact details against the document and notify the owner (secretariat).</Banner>
          </div>
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== POINTS ADMIN =================== */

export function PointsAdminScreen() {
  const { toast } = useApp();
  const [tab, setTab] = useState<"rules" | "log" | "levels">("rules");
  const [rules, setRules] = useState(pointRules);
  return (
    <AdminShell scope="site">
      <AdminPage title="Points & levels" description="Hook-based pointing system with a full log. Points feed member levels and leaderboard badges."
        tabs={<SegTabs ariaLabel="Points tabs" value={tab} onChange={setTab} tabs={[{ key: "rules", label: `Hooks (${rules.length})` }, { key: "log", label: `Log (${pointLog.length})` }, { key: "levels", label: "Levels" }]} />}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New hook")}>Add hook</Btn>}>
        {tab === "rules" && (
          <Card className="!p-0" padding="0">
            {rules.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <Sparkles size={15} aria-hidden style={{ color: r.active ? "var(--st-accent)" : "var(--st-muted)" }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{r.event}</span>
                    <Pill tone="muted">{r.scope}</Pill>
                  </div>
                  <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">{r.hook}</span>
                </div>
                <Pill tone="accent">+{r.points}</Pill>
                <Toggle small checked={r.active} onChange={(v) => setRules(rules.map((x) => (x.id === r.id ? { ...x, active: v } : x)))} label={`${r.event} active`} />
                <IconButton label="Edit hook" onClick={() => toast("info", "Edit hook")}><Pencil size={14} aria-hidden /></IconButton>
              </div>
            ))}
          </Card>
        )}
        {tab === "log" && (
          <Card className="!p-0" padding="0">
            {pointLog.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <Avatar name={l.memberId} hue={140} size={30} />
                <div className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{l.object}</span>
                  <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">{l.hook} · {l.date}</span>
                </div>
                <Pill tone="success">+{l.points}</Pill>
              </div>
            ))}
          </Card>
        )}
        {tab === "levels" && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[["Bronze", 0, "New members"], ["Silver", 250, "Regulars"], ["Gold", 1000, "Contributors"], ["Platinum", 2000, "Community pillars"]].map(([name, min, note]) => (
              <Card key={name as string}>
                <div className="flex items-center justify-between"><Pill tone="accent" dot>{name}</Pill><span className="font-mono-technical text-[12px] text-[var(--st-muted)]">{(min as number).toLocaleString()}+</span></div>
                <p className="mt-2 text-[12.5px] text-[var(--st-text-2)]">{note}</p>
                <div className="mt-2"><Progress value={((min as number) / 2000) * 100} /></div>
              </Card>
            ))}
            <Banner tone="info" className="sm:col-span-2 lg:col-span-4" title="Levels are derived, not stored">A member's level is computed from their point total, so rule changes update badges immediately across profiles and the leaderboard.</Banner>
          </div>
        )}
      </AdminPage>
    </AdminShell>
  );
}

/* =================== MENTORSHIP ADMIN =================== */

export function MentorshipAdminScreen() {
  const { toast } = useApp();
  return (
    <AdminShell scope="network">
      <AdminPage title="Mentorship" description="Mentor offers, requests and completed sessions. Each completed session awards 25 points to both parties."
        breadcrumb={[{ label: "Programmes" }, { label: "Mentorship" }]}>
        <Card className="!p-0" padding="0">
          {mentorshipOffers.map((mo) => (
            <div key={mo.id} className="flex flex-wrap items-center gap-3.5 border-b p-4 last:border-0" style={{ borderColor: "var(--st-border)" }}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{mo.subject}</span>
                  <StatusPill status={mo.status} />
                </div>
                <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{mo.requirement}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{mo.areas.map((a) => <Pill key={a} tone="accent">{a}</Pill>)}</div>
              </div>
              <div className="text-right">
                <p className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{mo.taken}/{mo.slots}</p>
                <p className="text-[11.5px] text-[var(--st-muted)]">slots taken</p>
              </div>
              <Btn variant="secondary" size="sm" onClick={() => toast("info", "Mentor offer editor")}>Edit</Btn>
            </div>
          ))}
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== SHOP ADMIN =================== */

export function ShopAdminScreen() {
  const { toast, productList, patchProduct } = useApp();
  const [edit, setEdit] = useState<Product | null>(null);
  const columns: Column<Product>[] = [
    { key: "name", label: "Product", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <span className="flex items-center gap-2.5"><span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${r.hue} 42% 45%)` }}>{r.kind === "ticket" ? "🎟" : r.kind === "donation" ? "❤" : "🛍"}</span><span className="font-semibold">{r.name}</span></span>
    ) },
    { key: "kind", label: "Kind", render: (r) => <Pill tone="muted">{r.kind}</Pill> },
    { key: "price", label: "Price", align: "right", sortable: true, sortValue: (r) => r.price, render: (r) => <span className="font-mono-technical font-semibold" style={{ color: "var(--st-accent-strong)" }}>{money(r.price)}</span> },
    { key: "stock", label: "Stock", align: "right", render: (r) => <span className="font-mono-technical text-[12.5px]">{r.stock === "unlimited" ? "∞" : r.stock}</span> },
  ];
  return (
    <AdminShell scope="network">
      <AdminPage title="Shop & payments" description="Products, tickets and donations with the transactions that settle them."
        breadcrumb={[{ label: "Programmes" }, { label: "Shop" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New product")}>Add product</Btn>}>
        <DataTable ariaLabel="Products" rows={productList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.name.toLowerCase().includes(q)}
          filters={[{ key: "kind", label: "Kind", options: ["merch", "ticket", "digital", "donation"].map((k) => ({ value: k, label: k })), predicate: (r, v) => r.kind === v }]}
          onRowClick={(r) => setEdit(r)}
          rowActions={(r) => <IconButton label={`Edit ${r.name}`} onClick={() => setEdit(r)}><Pencil size={14} aria-hidden /></IconButton>} />

        <EntityEditModal entity={edit} title="Edit product" description={edit ? `${edit.kind} · ${edit.stock === "unlimited" ? "unlimited stock" : `${edit.stock} in stock`}` : ""}
          fields={[
            { key: "name", label: "Name", required: true, wide: true },
            { key: "kind", label: "Kind", type: "select", options: ["merch", "ticket", "digital", "donation"] },
            { key: "price", label: "Price (BDT)", type: "number" },
            { key: "stock", label: "Stock", hint: "Number or ‘unlimited’", placeholder: "unlimited" },
            { key: "description", label: "Description", type: "textarea", wide: true },
          ]}
          onClose={() => setEdit(null)}
          onSave={(patch) => {
            if (edit) patchProduct(edit.id, { ...patch, stock: patch.stock === "unlimited" || patch.stock === undefined ? "unlimited" : (Number(patch.stock) || 0) });
            toast("success", `Product updated — "${patch.name ?? edit?.name}" saved`);
          }} />
        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Recent transactions</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left">
              <thead><tr className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                {["Date", "Buyer", "Purpose", "Method", "Amount", "Status"].map((h) => <th key={h} className="px-3 py-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {[["12 Aug 2026", "Sofia Jensen", "Mid-year mixer ×2", "Card", "1200", "paid"], ["30 Apr 2026", "Sofia Jensen", "Membership renewal", "bKash", "4000", "paid"], ["18 Aug 2026", "Nadia Chowdhury", "Directory print", "Bank transfer", "500", "pending"]].map((r) => (
                  <tr key={r[1] + r[0]} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                    <td className="px-3 py-2 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r[0]}</td>
                    <td className="px-3 py-2 text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{r[1]}</td>
                    <td className="px-3 py-2 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r[2]}</td>
                    <td className="px-3 py-2 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r[3]}</td>
                    <td className="px-3 py-2 font-mono-technical text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{money(Number(r[4]))}</td>
                    <td className="px-3 py-2"><StatusPill status={r[5]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== EXTENSIONS (all scopes) =================== */

export function ExtensionsScreen({ scope, family }: { scope: "site" | "network" | "platform"; family: "plugin" | "theme" | "locale" }) {
  const { toast, patchExtension, navigate } = useApp();
  const [confirmAction, setConfirmAction] = useState<{ ext: Extension; action: string } | null>(null);
  const rows = extensionList.filter((e) => e.family === family);
  const scopeLabel = scope === "site" ? "this site" : scope === "network" ? "all sites in the network" : "the platform inventory";

  const columns: Column<Extension>[] = [
    { key: "name", label: "Name", sortable: true, sortValue: (r) => r.name, render: (r) => (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold" style={{ color: "var(--st-text)" }}>{r.name}</span>
          {r.navContribution && <Pill tone="muted">nav: {r.navContribution}</Pill>}
        </div>
        <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{r.description}</p>
      </div>
    ) },
    { key: "version", label: "Version", mono: true, render: (r) => <span className="font-mono-technical text-[12px]">{r.installedVersion ?? r.version}{r.updateVersion && <span className="text-[var(--st-warning)]"> → {r.updateVersion}</span>}</span> },
    ...(scope !== "platform" ? [{ key: "available", label: "Network availability", render: (r: Extension) => r.networkAvailable ? <Pill tone="success" dot>allowed</Pill> : <Pill tone="muted">not allowed</Pill> }] : [{ key: "inventory", label: "Inventory", render: (r: Extension) => <Pill tone={r.inventory === "available" ? "success" : "muted"}>{r.inventory}</Pill> }]),
    { key: "state", label: "State", render: (r) => <StatusPill status={r.siteState} /> },
    ...(family === "locale" ? [{ key: "coverage", label: "Coverage", render: (r: Extension) => <span className="flex items-center gap-2"><Progress value={r.coverage ?? 0} /><span className="font-mono-technical text-[11.5px]">{r.coverage}%</span></span> }] : []),
  ];

  const actionFor = (r: Extension): { label: string; action: string } => {
    if (scope === "platform") return { label: "Make available to networks", action: "publish" };
    if (scope === "network") return { label: r.networkAvailable ? "Revoke for sites" : "Allow for sites", action: r.networkAvailable ? "revoke" : "allow" };
    if (r.siteState === "not-installed") return { label: "Install", action: "install" };
    if (r.siteState === "update") return { label: `Update to ${r.updateVersion}`, action: "update" };
    if (r.siteState === "active") return { label: family === "theme" ? "Deactivate" : "Deactivate", action: "deactivate" };
    if (r.siteState === "error") return { label: "Resolve issue", action: "resolve" };
    return { label: family === "theme" ? "Activate" : "Activate", action: "activate" };
  };

  return (
    <AdminShell scope={scope}>
      <AdminPage
        title={family === "plugin" ? "Plugins" : family === "theme" ? "Themes" : "Languages"}
        description={
          family === "plugin"
            ? `Plugins extend sites and the network. Installing, updating and settings apply to ${scopeLabel}.`
            : family === "theme"
              ? `Presentation themes for public and member surfaces. The active theme renders the site; previews never publish.`
              : `Installed languages and locale coverage. Missing translations fall back to the primary language until saved.`
        }
        actions={scope === "site" && family === "theme" ? <Btn variant="secondary" onClick={() => navigate("/admin/customiser")}>Open customiser</Btn> : undefined}>
        <DataTable ariaLabel={`${family} list`} rows={rows} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.description}`.toLowerCase().includes(q)}
          filters={[
            { key: "state", label: "State", options: ["active", "inactive", "not-installed", "update", "error"].map((s) => ({ value: s, label: s.replace(/-/g, " ") })), predicate: (r, v) => r.siteState === v },
            ...(scope !== "site" ? [{ key: "inv", label: "Inventory", options: ["available", "coming-soon", "deprecated"].map((s) => ({ value: s, label: s })), predicate: (r: Extension, v: string) => r.inventory === v }] : []),
          ]}
          rowActions={(r) => {
            const a = actionFor(r);
            const needsConfirm = ["publish", "allow", "revoke", "deactivate", "update"].includes(a.action);
            return (
              <div className="flex items-center gap-1.5">
                {r.hasSettings && r.siteState !== "not-installed" && <IconButton label="Settings" onClick={() => toast("info", `${r.name} settings`)}><Pencil size={14} aria-hidden /></IconButton>}
                {needsConfirm ? (
                  <Btn variant={scope === "platform" || scope === "network" || r.siteState === "update" ? "secondary" : "secondary"} size="sm" onClick={() => setConfirmAction({ ext: r, action: a.action })}>{a.label}</Btn>
                ) : (
                  <Btn variant={a.action === "activate" || a.action === "install" || a.action === "resolve" ? "primary" : "secondary"} size="sm" onClick={() => { patchExtension(r.id, { siteState: r.siteState === "active" ? "inactive" : "active", installedVersion: r.version }); toast("success", `${r.name} ${a.label.toLowerCase()}${a.action === "activate" && r.navContribution ? ` — “${r.navContribution}” appears in site navigation` : ""}`); }}>{a.label}</Btn>
                )}
              </div>
            );
          }} />
        <Banner tone="info" title="Lifecycle is scoped">
          {scope === "platform" && "Platform inventory publishes extensions; networks then allow them for their sites."}
          {scope === "network" && "Allowing an extension makes it installable on this network's sites — each site activates it independently."}
          {scope === "site" && "You can only install or activate what the network allows. Settings stay with the site."}
        </Banner>
      </AdminPage>
      <ConfirmDialog open={!!confirmAction} onClose={() => setConfirmAction(null)}
        title={confirmAction?.action === "deactivate" ? `Deactivate ${confirmAction.ext.name}?` : confirmAction?.action === "update" ? `Update ${confirmAction.ext.name}?` : confirmAction ? `${confirmAction.ext.name}` : ""}
        confirmLabel={confirmAction ? confirmAction.action[0].toUpperCase() + confirmAction.action.slice(1) : ""}
        danger={confirmAction?.action === "revoke" || confirmAction?.action === "deactivate"}
        body={
          confirmAction?.action === "deactivate" ? "Member-facing features from this plugin pause immediately. Stored data and settings are kept."
          : confirmAction?.action === "update" ? `Updates from ${confirmAction.ext.installedVersion} to ${confirmAction.ext.updateVersion}. A rollback snapshot is kept for 14 days.`
          : confirmAction?.action === "allow" ? "Sites in this network can install and activate the extension. Site admins see it in their Extend screens."
          : confirmAction?.action === "revoke" ? "Sites can no longer activate it. Already-active sites keep running until they deactivate."
          : "Makes the extension available to every network in the inventory."
        }
        onConfirm={() => {
          if (!confirmAction) return;
          const { ext, action } = confirmAction;
          if (action === "allow" || action === "publish") patchExtension(ext.id, { networkAvailable: true });
          if (action === "revoke") patchExtension(ext.id, { networkAvailable: false });
          if (action === "deactivate") patchExtension(ext.id, { siteState: "inactive" });
          if (action === "update") patchExtension(ext.id, { siteState: "active", installedVersion: ext.updateVersion, updateVersion: undefined });
          toast("success", `${ext.name}: ${action} applied`);
        }} />
    </AdminShell>
  );
}

/* =================== SETTINGS SCREENS =================== */

const SETTINGS_SECTIONS: Record<string, { title: string; description: string; fields: { label: string; type: "text" | "select" | "toggle" | "textarea" | "number"; hint?: string; options?: string[]; value?: string }[] }> = {
  general: { title: "General", description: "Site identity and basics for the central community.", fields: [
    { label: "Site title", type: "text", value: "Riverside Alumni" },
    { label: "Tagline", type: "text", value: "The home of Riverside University alumni — 12,840 strong.", hint: "Shown in search results and link previews." },
    { label: "Site language", type: "select", options: ["English (United States)", "বাংলা (Bangla)"] },
    { label: "Timezone", type: "select", options: ["Asia/Dhaka (UTC+6)", "UTC", "Europe/London"] },
    { label: "Registration", type: "toggle", hint: "Open or close new member registration (secretariat duty)." },
  ]},
  discussion: { title: "Discussion", description: "Comments and community interaction.", fields: [
    { label: "Allow comments on posts", type: "toggle" },
    { label: "Hold new comments for moderation", type: "toggle", hint: "First-time commenters always wait for approval." },
    { label: "Close comments after", type: "select", options: ["Never", "30 days", "90 days"] },
  ]},
  privacy: { title: "Privacy", description: "What the public can see.", fields: [
    { label: "Search engine visibility", type: "select", options: ["Public — allow indexing", "Discourage indexing"] },
    { label: "Show member profiles publicly", type: "toggle", hint: "Off = directory visible to members only." },
    { label: "Profile visitor logging", type: "toggle", hint: "Members see who viewed their profile in the last 30 days." },
  ]},
};

/* ---------------- site visibility (public / restricted / masked) ---------------- */

const VIS_MODES: { key: SiteVisibility; title: string; desc: string; bullets: string[] }[] = [
  {
    key: "public",
    title: "Public",
    desc: "Anyone can browse the site and the public website. Members-only tools still require sign-in.",
    bullets: ["Directory cards mask contact details for visitors", "Governance minutes stay members-only", "Full SEO / share previews work"],
  },
  {
    key: "restricted",
    title: "Restricted",
    desc: "The whole site is members-only. Visitors get a plain sign-in wall — nothing else loads.",
    bullets: ["A visitor sees only the sign-in card", "Deep links resume after sign-in", "Good for private associations"],
  },
  {
    key: "masked",
    title: "Masked",
    desc: "Visitors see a blurred inert skeleton with a login modal above it. Real content is never sent to an unsigned browser — even devtools or HTML editing cannot recover it.",
    bullets: ["All layers masked + blur, sign-in modal on top", "No member data in the visitor DOM at all", "Strongest privacy — GDPR-safe by design"],
  },
];

function SitePrivacyControl() {
  const { site, siteVisibility, setSiteVisibility } = useApp();
  const current = siteVisibility(site.id);
  return (
    <Card>
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
          <EyeOff size={16} />
        </span>
        <div>
          <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Site visibility</p>
          <p className="text-[12px] text-[var(--st-text-2)]">Applies to {site.name} (all pages incl. the public website). Changes take effect immediately for visitors.</p>
        </div>
        <Pill tone={current === "public" ? "success" : current === "restricted" ? "warning" : "danger"} className="ml-auto capitalize">{current}</Pill>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {VIS_MODES.map((m) => {
          const active = current === m.key;
          return (
            <button key={m.key} type="button" aria-pressed={active} onClick={() => setSiteVisibility(site.id, m.key)}
              className="t-anim rounded-[var(--st-radius-card)] border p-4 text-left"
              style={{
                borderColor: active ? "var(--st-accent)" : "var(--st-border)",
                background: active ? "var(--st-accent-subtle)" : "var(--st-surface)",
                boxShadow: active ? "var(--st-shadow-md)" : undefined,
              }}>
              <div className="flex items-center justify-between">
                <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{m.title}</p>
                <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full border" style={{ borderColor: active ? "var(--st-accent)" : "var(--st-border-strong)", background: active ? "var(--st-accent)" : "transparent", color: "#fff" }}>
                  {active && <CheckCircle2 size={12} />}
                </span>
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{m.desc}</p>
              <ul className="mt-3 flex flex-col gap-1.5">
                {m.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-1.5 text-[11.5px]" style={{ color: "var(--st-muted)" }}>
                    <span aria-hidden className="mt-[5px] h-1 w-1 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} /> {b}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
      <div className="mt-4 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
        <p className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>Preview as a visitor</p>
        <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">Switch your persona to Visitor in the top-right member menu, then open any page to see the {current === "masked" ? "blur + modal" : current === "restricted" ? "sign-in wall" : "public view"} exactly as visitors do.</p>
      </div>
    </Card>
  );
}

export function SettingsScreen({ section, scope }: { section: string; scope: "site" | "network" | "platform" }) {
  const { toast } = useApp();
  const [dirty, setDirty] = useState(false);
  const conf = SETTINGS_SECTIONS[section] ?? { title: "Settings", description: "", fields: [] };
  return (
    <AdminShell scope={scope}>
      <AdminPage title={conf.title} description={conf.description}
        breadcrumb={[{ label: "Settings", to: scope === "site" ? "/admin/settings" : scope === "network" ? "/admin/network/settings" : "/admin/platform/settings" }, { label: conf.title }]}
        actions={<><Btn variant="secondary" size="sm" disabled={!dirty} onClick={() => setDirty(false)}>Discard</Btn><Btn variant="primary" size="sm" disabled={!dirty} onClick={() => { setDirty(false); toast("success", "Settings saved"); }}>Save settings</Btn></>}>
        {section === "privacy" && scope === "site" && <SitePrivacyControl />}
        <Card>
          <div className="grid gap-5 sm:grid-cols-2">
            {conf.fields.map((f) => (
              <div key={f.label} className={f.type === "textarea" ? "sm:col-span-2" : undefined}>
                {f.type === "toggle" ? (
                  <div className="flex items-center justify-between rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                    <div><p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{f.label}</p>{f.hint && <p className="text-[12px] text-[var(--st-text-2)]">{f.hint}</p>}</div>
                    <Toggle checked onChange={() => setDirty(true)} label={f.label} />
                  </div>
                ) : (
                  <Field label={f.label} htmlFor={`st-${f.label}`} hint={f.hint}>
                    {f.type === "select" ? <Select id={`st-${f.label}`} onChange={() => setDirty(true)}>{(f.options ?? []).map((o) => <option key={o}>{o}</option>)}</Select>
                    : f.type === "textarea" ? <Textarea id={`st-${f.label}`} rows={3} defaultValue={f.value} onChange={() => setDirty(true)} />
                    : <TextInput id={`st-${f.label}`} defaultValue={f.value} onChange={() => setDirty(true)} />}
                  </Field>
                )}
              </div>
            ))}
          </div>
        </Card>
        <Banner tone="info" title="Changes take effect on save">Each setting shows its consequence beside it — nothing changes until you save, and conflicting saves are detected rather than overwritten.</Banner>
      </AdminPage>
    </AdminShell>
  );
}

export const __opsUnused = { Boxes, Calendar, CheckCircle2, ChevronRight, FileSpreadsheet, Gift, KeyValue, Modal, Upload, cx, EmptyState };
