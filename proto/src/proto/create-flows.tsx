"use client";

/**
 * Member-facing create flows.
 *
 * Every "create" action in the member area opens a real frontend form here —
 * no detour through the admin panel. A tiny module-level bus lets any button
 * (header Create menu, section subheaders, screen toolbars, empty states)
 * open the right modal without prop drilling:
 *
 *   openCreate("event") / openCreate("job") / closeCreate()
 *
 * <CreateFlows /> is mounted once in SiteShell and renders the active modal.
 */

import React, { useEffect, useState } from "react";
import {
  BookOpen, Briefcase, Building2, Calendar, Download, FileText, FolderOpen, Handshake, Upload,
} from "lucide-react";
import { useApp } from "./store";
import { ImageAttachButton } from "./media";
import { Banner, Btn, Checkbox, Field, Modal, Pill, Select, Textarea, TextInput, money } from "./ui";
import type { Company, Course, CourseLevel, DocumentItem, EventKind, Job, JobType, PageKind } from "./types";

/* ---------------- tiny bus ---------------- */

export type CreateKind = "event" | "job" | "group" | "company" | "page" | "document" | "course" | "mentorship" | "statement";

let current: CreateKind | null = null;
let listeners: ((k: CreateKind | null) => void)[] = [];

export function openCreate(kind: CreateKind) {
  current = kind;
  listeners.forEach((l) => l(current));
}
export function closeCreate() {
  current = null;
  listeners.forEach((l) => l(current));
}
function useCreateKind() {
  const [kind, setKind] = useState<CreateKind | null>(current);
  useEffect(() => {
    listeners.push(setKind);
    return () => { listeners = listeners.filter((l) => l !== setKind); };
  }, []);
  return [kind, setKind] as const;
}

/* ---------------- shared bits ---------------- */

const DEPTS = ["CSE", "EEE", "CE", "ME", "BBA", "English", "Sociology"];
const CITIES = ["Dhaka", "Chattogram", "Sylhet", "Khulna", "Rajshahi", "Toronto", "New York", "London", "Berlin", "Singapore"];

function todayISO(offsetDays = 14) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

/** header strip used inside create modals — who it lands with / where it appears */
function FlowHint({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-[var(--st-radius-ctl)] border px-3 py-2 text-[12px] font-medium text-[var(--st-text-2)]"
      style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
      <span aria-hidden className="shrink-0" style={{ color: "var(--st-accent)" }}>{icon}</span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/* ================= event ================= */

const EVENT_KINDS: { key: EventKind; label: string }[] = [
  { key: "meetup", label: "Meetup" }, { key: "reunion", label: "Reunion" }, { key: "webinar", label: "Webinar" },
  { key: "workshop", label: "Workshop" }, { key: "cultural", label: "Cultural" }, { key: "sports", label: "Sports" },
  { key: "fundraiser", label: "Fundraiser" }, { key: "volunteer", label: "Volunteer" },
];

function CreateEventModal() {
  const { addEvent, navigate, toast, signedIn, awardPoints, site, currentMember } = useApp();
  const [f, setF] = useState({
    title: "", kind: "meetup" as EventKind, date: todayISO(21), time: "18:00", location: "", online: false,
    description: "", capacity: 80, ticketType: "General", fee: 0,
  });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.title.trim()) { setErr("Give the event a title."); return; }
    if (!f.online && !f.location.trim()) { setErr("Add a venue, or tick “Online event”."); return; }
    const id = addEvent({
      title: f.title.trim(), kind: f.kind, date: f.date, time: f.time,
      location: f.online ? "Online (VC)" : f.location.trim(), online: f.online,
      description: f.description.trim() || "Details to follow — watch this space.",
      organizer: currentMember?.name ?? `${site.name} committee`,
      organizerId: currentMember?.id, category: EVENT_KINDS.find((k) => k.key === f.kind)?.label,
      attendees: [],
    });
    if (signedIn) awardPoints("event.host", 15, "hosting an event");
    toast("success", `“${f.title.trim()}” published — it is live on the events board`);
    closeCreate();
    navigate(`/events/${id}`);
  };
  return (
    <Modal open onClose={closeCreate} title="Host an event" description={`Proposed for ${site.name} — the secretariat reviews venue & budget, community sees it right away.`} size="lg"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<Calendar size={14} aria-hidden />}>Publish event</Btn></>}>
      <div className="flex flex-col gap-4">
        <Field label="Event title" required htmlFor="ce-title" error={err?.includes("title") ? err : undefined}>
          <TextInput id="ce-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Summer Mixer at the Lakeside Terrace" autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind" htmlFor="ce-kind">
            <Select id="ce-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as EventKind })}>
              {EVENT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </Select>
          </Field>
          <Field label="Format" htmlFor="ce-format">
            <div className="flex h-[var(--st-ctl-h)] items-center gap-4">
              <Checkbox label="Online (VC)" checked={f.online} onChange={(e) => setF({ ...f, online: e.target.checked, location: e.target.checked ? "" : f.location })} />
            </div>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" required htmlFor="ce-date"><TextInput id="ce-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Start time" htmlFor="ce-time"><TextInput id="ce-time" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
          <Field label="Capacity" htmlFor="ce-cap" hint="RSVPs close at this number"><TextInput id="ce-cap" type="number" min={5} max={5000} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) || 0 })} /></Field>
        </div>
        <Field label="Venue" htmlFor="ce-loc" error={err?.includes("venue") ? err : undefined} hint={f.online ? "Online event — venue not needed" : "Where should everyone show up?"}>
          <TextInput id="ce-loc" value={f.location} disabled={f.online} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder={f.online ? "Online (VC)" : "e.g. Riverside Convention Hall, Banani"} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ticket type" htmlFor="ce-ticket" hint="Leave the fee at 0 for free entry">
            <Select id="ce-ticket" value={f.ticketType} onChange={(e) => setF({ ...f, ticketType: e.target.value })}>
              {["General", "Member", "Couple", "Student", "VIP"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Ticket fee (BDT)" htmlFor="ce-fee"><TextInput id="ce-fee" type="number" min={0} value={f.fee} onChange={(e) => setF({ ...f, fee: Number(e.target.value) || 0 })} className="font-mono-technical" /></Field>
        </div>
        <Field label="Description" htmlFor="ce-desc" hint="What happens, who should come, what to bring">
          <Textarea id="ce-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Agenda, guests, dress code…" rows={4} />
        </Field>
        <FlowHint icon={<Calendar size={13} aria-hidden />}>Goes live instantly with RSVPs {f.online ? "over VC" : "at the venue"}{f.fee > 0 ? ` · ${money(f.fee)} tickets settle through checkout` : " · free entry"}</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= job ================= */

function CreateJobModal() {
  const { addJob, navigate, toast, companyList, signedIn, awardPoints, site } = useApp();
  const [f, setF] = useState({
    subject: "", companyId: "", designation: "", jobType: "Full-time" as JobType, experienceLevel: "Mid" as Job["experienceLevel"],
    employmentNature: "On-site" as Job["employmentNature"], salaryMin: 60000, salaryMax: 120000, salaryCurrency: "BDT",
    negotiable: true, skills: "", location: "Dhaka", deadline: todayISO(30), description: "", applicationLink: "",
  });
  const [err, setErr] = useState<string | null>(null);
  const meCompanies = companyList;
  const submit = () => {
    if (!f.subject.trim()) { setErr("Give the role a subject."); return; }
    if (!f.companyId) { setErr("Pick the hiring company."); return; }
    if (!f.designation.trim()) { setErr("What is the designation?"); return; }
    const id = addJob({
      subject: f.subject.trim(), companyId: f.companyId, designation: f.designation.trim(),
      jobType: f.jobType, experienceLevel: f.experienceLevel, employmentNature: f.employmentNature,
      industry: meCompanies.find((c) => c.id === f.companyId)?.categories[0] ?? "Software",
      workDays: "Sun–Thu", workHours: "9:00–18:00",
      salaryMin: f.salaryMin, salaryMax: f.salaryMax, salaryCurrency: f.salaryCurrency, negotiable: f.negotiable,
      skills: f.skills.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8),
      location: f.location, deadline: f.deadline, description: f.description.trim() || "Full JD attached in the hiring pack.",
      applicationLink: f.applicationLink.trim() || undefined,
    });
    if (signedIn) awardPoints("job.post", 20, "posting a job");
    toast("success", `Role published to ${site.name} members`);
    closeCreate();
    navigate(`/jobs/${id}`);
  };
  return (
    <Modal open onClose={closeCreate} title="Post a job" description="Roles from member companies reach every chapter — applications land in your inbox." size="lg"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<Briefcase size={14} aria-hidden />}>Publish role</Btn></>}>
      <div className="flex flex-col gap-4">
        <Field label="Role subject" required htmlFor="cj-subject" error={err?.includes("subject") ? err : undefined}>
          <TextInput id="cj-subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="e.g. Senior Frontend Engineer — Payments" autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Hiring company" required htmlFor="cj-company" error={err?.includes("company") ? err : undefined}>
            <Select id="cj-company" value={f.companyId} onChange={(e) => setF({ ...f, companyId: e.target.value })}>
              <option value="">Pick a company…</option>
              {meCompanies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Designation" required htmlFor="cj-desig" error={err?.includes("designation") ? err : undefined}>
            <TextInput id="cj-desig" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="e.g. Engineer II" />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type" htmlFor="cj-type">
            <Select id="cj-type" value={f.jobType} onChange={(e) => setF({ ...f, jobType: e.target.value as JobType })}>
              {["Full-time", "Part-time", "Contract", "Internship"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Level" htmlFor="cj-level">
            <Select id="cj-level" value={f.experienceLevel} onChange={(e) => setF({ ...f, experienceLevel: e.target.value as Job["experienceLevel"] })}>
              {["Entry", "Mid", "Senior", "Lead", "Executive"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Work mode" htmlFor="cj-mode">
            <Select id="cj-mode" value={f.employmentNature} onChange={(e) => setF({ ...f, employmentNature: e.target.value as Job["employmentNature"] })}>
              {["On-site", "Hybrid", "Remote"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid items-end gap-4 sm:grid-cols-4">
          <Field label="Salary min" htmlFor="cj-smin"><TextInput id="cj-smin" type="number" min={0} value={f.salaryMin} onChange={(e) => setF({ ...f, salaryMin: Number(e.target.value) || 0 })} className="font-mono-technical" /></Field>
          <Field label="Salary max" htmlFor="cj-smax"><TextInput id="cj-smax" type="number" min={0} value={f.salaryMax} onChange={(e) => setF({ ...f, salaryMax: Number(e.target.value) || 0 })} className="font-mono-technical" /></Field>
          <Field label="Currency" htmlFor="cj-cur">
            <Select id="cj-cur" value={f.salaryCurrency} onChange={(e) => setF({ ...f, salaryCurrency: e.target.value })}>
              {["BDT", "USD", "EUR", "GBP", "SGD"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Checkbox label="Negotiable" checked={f.negotiable} onChange={(e) => setF({ ...f, negotiable: e.target.checked })} className="pb-2" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Location" htmlFor="cj-loc"><TextInput id="cj-loc" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
          <Field label="Apply by" htmlFor="cj-dl"><TextInput id="cj-dl" type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></Field>
          <Field label="Skills" htmlFor="cj-skills" hint="Comma separated — up to 8"><TextInput id="cj-skills" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} placeholder="React, TypeScript, SQL" /></Field>
        </div>
        <Field label="Role summary" htmlFor="cj-desc"><Textarea id="cj-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Mission, team, day-to-day…" rows={4} /></Field>
        <Field label="Application link (optional)" htmlFor="cj-link" hint="Leave empty to collect applications in-platform"><TextInput id="cj-link" value={f.applicationLink} onChange={(e) => setF({ ...f, applicationLink: e.target.value })} placeholder="https://…" /></Field>
        <FlowHint icon={<Briefcase size={13} aria-hidden />}>Candidates apply in-platform with CV-bank profiles · you screen, shortlist and schedule interviews from the same thread.</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= group ================= */

function CreateGroupModal() {
  const { addGroup, navigate, toast, signedIn, awardPoints, createGroupChat } = useApp();
  const [f, setF] = useState({ name: "", category: "Affinity", privacy: "Members only" as "Public" | "Members only", description: "" });
  const [photo, setPhoto] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.name.trim()) { setErr("Name your group first."); return; }
    if (!f.description.trim()) { setErr("Add a one-line description so people know what it is about."); return; }
    /* the website group AND its linked chat room are created together */
    const groupId = addGroup({ name: f.name.trim(), category: f.category, privacy: f.privacy, description: f.description.trim(), photoUrl: photo ?? undefined });
    if (signedIn) awardPoints("group.create", 10, "creating a group");
    createGroupChat(f.name.trim(), [], { description: f.description.trim(), groupId });
    toast("success", `“${f.name.trim()}” created with its chat room — invite classmates from the group page`);
    closeCreate();
    navigate("/network/groups");
  };
  return (
    <Modal open onClose={closeCreate} title="Create a group" description="Departments, circles, squads — public groups anyone can find, member groups stay invite-first." size="md"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<FolderOpen size={14} aria-hidden />}>Create group</Btn></>}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[var(--st-radius-ctl)] text-white"
            style={{ background: `linear-gradient(135deg, hsl(210 45% 40%), hsl(200 50% 30%))` }}>
            {photo ? <img src={photo} alt="Group photo preview" className="h-full w-full object-cover" /> : <FolderOpen size={22} />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Group photo <span className="font-normal text-[var(--st-muted)]">· optional</span></p>
            <div className="flex items-center gap-2">
              <ImageAttachButton label="Upload a group photo" onImage={(url) => setPhoto(url)} />
              {photo && (
                <button type="button" onClick={() => setPhoto(null)} className="t-anim text-[11.5px] font-semibold text-[var(--st-danger)] hover:underline">
                  Remove photo
                </button>
              )}
            </div>
          </div>
        </div>
        <Field label="Group name" required htmlFor="cg-name" error={err?.includes("name") ? err : undefined}>
          <TextInput id="cg-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Batch 2009 Football Squad" autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="cg-cat">
            <Select id="cg-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {["Department", "Affinity", "Career", "Social", "Service"].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Privacy" htmlFor="cg-priv" hint="Who can see posts">
            <Select id="cg-priv" value={f.privacy} onChange={(e) => setF({ ...f, privacy: e.target.value as "Public" | "Members only" })}>
              <option value="Public">Public — anyone can find & read</option>
              <option value="Members only">Members only — join to read</option>
            </Select>
          </Field>
        </div>
        <Field label="Description" required htmlFor="cg-desc" error={err?.includes("description") ? err : undefined}>
          <Textarea id="cg-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What the group does and who belongs" rows={3} />
        </Field>
        <FlowHint icon={<FolderOpen size={13} aria-hidden />}>You are the organiser. A linked chat room opens in messaging — invite members and it all stays in sync.</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= company ================= */

function CreateCompanyModal() {
  const { addCompany, navigate, toast, signedIn, awardPoints, currentMember } = useApp();
  const [f, setF] = useState({
    name: "", kind: "business" as PageKind, categories: "Software", city: "Dhaka", address: "",
    website: "", email: "", phone: "", contactPerson: "", contactPosition: "", contactType: "Alumnus",
    description: "", tagline: "", size: "Startup" as NonNullable<Company["size"]>,
  });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.name.trim()) { setErr("Company name is required."); return; }
    if (!f.email.trim() || !/.+@.+\..+/.test(f.email)) { setErr("Add a valid contact email."); return; }
    const id = addCompany({
      name: f.name.trim(), kind: f.kind, categories: f.categories.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4),
      city: f.city, address: f.address.trim() || `${f.city}, Bangladesh`, phone: f.phone.trim(), email: f.email.trim(),
      website: f.website.trim(), contactPerson: f.contactPerson.trim() || "Directory desk",
      contactPosition: f.contactPosition.trim() || "HR", contactType: f.contactType,
      description: f.description.trim() || "A new page in the alumni network.", tagline: f.tagline.trim() || f.categories.split(",")[0]?.trim(), size: f.size,
      roles: [{ memberId: currentMember?.id ?? "m-009", role: "admin", since: "Sep 2026", active: true }],
      followers: [], pagePosts: [], photos: [], cta: "follow",
    });
    if (signedIn) awardPoints("company.add", 10, "creating a page");
    toast("success", `${f.name.trim()} created — verification is pending and you are its admin`);
    closeCreate();
    navigate(`/pages/${id}`);
  };
  return (
    <Modal open onClose={closeCreate} title="Create a page" description="One public page for a business, institute, vendor, brand, community or public figure." size="lg"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<Building2 size={14} aria-hidden />}>Create page</Btn></>}>
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Page name" required htmlFor="cc-name" error={err?.includes("name") ? err : undefined}>
            <TextInput id="cc-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Rivercloud Systems" autoFocus />
          </Field>
          <Field label="Page kind" htmlFor="cc-kind">
            <Select id="cc-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PageKind })}>
              <option value="business">Business — employer or startup</option>
              <option value="company">Company — legacy employer</option>
              <option value="institute">Institute — academic</option>
              <option value="vendor">Vendor — supplier</option>
              <option value="brand">Brand — product or publication</option>
              <option value="community">Community — club or nonprofit</option>
              <option value="public-figure">Public figure — notable alumnus</option>
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Categories" htmlFor="cc-cats" hint="Comma separated"><TextInput id="cc-cats" value={f.categories} onChange={(e) => setF({ ...f, categories: e.target.value })} placeholder="Software, Fintech" /></Field>
          <Field label="City" htmlFor="cc-city">
            <Select id="cc-city" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>{CITIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
          <Field label="Size" htmlFor="cc-size">
            <Select id="cc-size" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value as NonNullable<Company["size"]> })}>
              {["Startup", "Small", "Mid-size", "Large", "Enterprise"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Website" htmlFor="cc-web"><TextInput id="cc-web" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://…" /></Field>
          <Field label="Contact email" required htmlFor="cc-email" error={err?.includes("email") ? err : undefined}><TextInput id="cc-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="hr@company.com" /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Contact person" htmlFor="cc-person"><TextInput id="cc-person" value={f.contactPerson} onChange={(e) => setF({ ...f, contactPerson: e.target.value })} placeholder="Full name" /></Field>
          <Field label="Position" htmlFor="cc-pos"><TextInput id="cc-pos" value={f.contactPosition} onChange={(e) => setF({ ...f, contactPosition: e.target.value })} placeholder="HR lead" /></Field>
          <Field label="Contact is" htmlFor="cc-ctype">
            <Select id="cc-ctype" value={f.contactType} onChange={(e) => setF({ ...f, contactType: e.target.value })}>
              {["Alumnus", "Member company", "External"].map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Tagline" htmlFor="cc-tag"><TextInput id="cc-tag" value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} placeholder="What this page is, in one line" /></Field>
        <Field label="Description" htmlFor="cc-desc"><Textarea id="cc-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What this page represents and who it serves…" rows={3} /></Field>
        <FlowHint icon={<Building2 size={13} aria-hidden />}>New pages start pending verification with you as admin. Existing company-linked jobs, finance and products continue to use the same record.</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= document upload ================= */

const DOC_KINDS: DocumentItem["kind"][] = ["PDF", "DOCX", "XLSX", "ZIP"];

function UploadDocumentModal() {
  const { addDocument, toast, signedIn, awardPoints } = useApp();
  const [f, setF] = useState({ name: "", kind: "PDF" as DocumentItem["kind"], category: "Member guides", access: "Members only" as DocumentItem["access"], note: "" });
  const [fileName, setFileName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!fileName) { setErr("Pick a file to upload."); return; }
    const name = f.name.trim() || fileName;
    addDocument({ name, kind: f.kind, category: f.category, access: f.access });
    if (signedIn) awardPoints("doc.upload", 5, "uploading a document");
    toast("success", `“${name}” uploaded — visible under ${f.category}`);
    closeCreate();
  };
  return (
    <Modal open onClose={closeCreate} title="Upload a document" description="Minutes, guides, forms — members-only files stay behind the sign-in gate." size="md"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<Upload size={14} aria-hidden />}>Upload</Btn></>}>
      <div className="flex flex-col gap-4">
        <label className="t-anim flex cursor-pointer flex-col items-center gap-2 rounded-[var(--st-radius-card)] border border-dashed p-6 text-center hover:border-[var(--st-accent)]"
          style={{ borderColor: err ? "var(--st-danger)" : "var(--st-border-strong)" }}>
          <Upload size={22} aria-hidden style={{ color: "var(--st-accent)" }} />
          <span className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{fileName || "Choose a file to upload"}</span>
          <span className="text-[11.5px] text-[var(--st-muted)]">PDF, DOCX, XLSX or ZIP · up to 25 MB</span>
          <input type="file" className="sr-only" accept=".pdf,.doc,.docx,.xls,.xlsx,.zip"
            onChange={(e) => { const file = e.target.files?.[0]; setFileName(file ? file.name : ""); if (file) setErr(null); }} />
        </label>
        {err && <p role="alert" className="text-[12px] font-medium text-[var(--st-danger)]">{err}</p>}
        <Field label="Display name" htmlFor="cd-name" hint="Defaults to the file name"><TextInput id="cd-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Reunion 2027 planning pack" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind" htmlFor="cd-kind">
            <Select id="cd-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as DocumentItem["kind"] })}>{DOC_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</Select>
          </Field>
          <Field label="Category" htmlFor="cd-cat">
            <Select id="cd-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {["Governance", "Finance", "Events", "Member guides"].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Who can download" htmlFor="cd-access">
          <Select id="cd-access" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value as DocumentItem["access"] })}>
            <option value="Public">Public — anyone with the link</option>
            <option value="Members only">Members only</option>
          </Select>
        </Field>
        <FlowHint icon={<FileText size={13} aria-hidden />}>Your name is attached as uploader · sensitive files can be masked behind verified download later.</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= course ================= */

function CreateCourseModal() {
  const { addCourse, navigate, toast, signedIn, awardPoints } = useApp();
  const [f, setF] = useState({
    title: "", subtitle: "", category: "Career", level: "Beginner" as CourseLevel,
    description: "", outcomes: "", prerequisites: "", price: 0, pointsPrice: 0, durationMinutes: 120, tags: "",
  });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.title.trim()) { setErr("Title the course."); return; }
    if (!f.subtitle.trim()) { setErr("Add a one-line subtitle."); return; }
    const id = addCourse({
      title: f.title.trim(), subtitle: f.subtitle.trim(), category: f.category, level: f.level,
      description: f.description.trim() || "A practical short course — first lesson is a free preview.",
      outcomes: f.outcomes.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6),
      prerequisites: f.prerequisites.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4),
      price: f.price, pointsPrice: f.pointsPrice, durationMinutes: f.durationMinutes,
      tags: f.tags.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6),
    });
    if (signedIn) awardPoints("course.teach", 30, "publishing a course");
    toast("success", "Course published — the first module is live, add more from the course page");
    closeCreate();
    navigate(`/courses/${id}`);
  };
  return (
    <Modal open onClose={closeCreate} title="Teach a course" description="Alumni-taught short courses — publish module by module, learners pay with bKash or points." size="lg"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<BookOpen size={14} aria-hidden />}>Publish course</Btn></>}>
      <div className="flex flex-col gap-4">
        <Field label="Course title" required htmlFor="ccr-title" error={err?.includes("Title") ? err : undefined}>
          <TextInput id="ccr-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Shipping your first mobile app" autoFocus />
        </Field>
        <Field label="Subtitle" required htmlFor="ccr-sub" error={err?.includes("subtitle") ? err : undefined}>
          <TextInput id="ccr-sub" value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} placeholder="One line a learner sees on the card" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category" htmlFor="ccr-cat">
            <Select id="ccr-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {["Career", "Technology", "Business", "Design", "Writing", "Life"].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Level" htmlFor="ccr-level">
            <Select id="ccr-level" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as CourseLevel })}>
              {["Beginner", "Intermediate", "Advanced"].map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Total length (min)" htmlFor="ccr-dur"><TextInput id="ccr-dur" type="number" min={15} step={15} value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: Number(e.target.value) || 0 })} className="font-mono-technical" /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Price (BDT)" htmlFor="ccr-price" hint="0 = free"><TextInput id="ccr-price" type="number" min={0} value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) || 0 })} className="font-mono-technical" /></Field>
          <Field label="Points price" htmlFor="ccr-pts" hint="0 = cash only"><TextInput id="ccr-pts" type="number" min={0} value={f.pointsPrice} onChange={(e) => setF({ ...f, pointsPrice: Number(e.target.value) || 0 })} className="font-mono-technical" /></Field>
        </div>
        <Field label="Description" htmlFor="ccr-desc"><Textarea id="ccr-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} placeholder="Who it is for and what they walk away with" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Outcomes" htmlFor="ccr-out" hint="Comma separated"><TextInput id="ccr-out" value={f.outcomes} onChange={(e) => setF({ ...f, outcomes: e.target.value })} placeholder="Ship an app, read metrics, price it" /></Field>
          <Field label="Prerequisites" htmlFor="ccr-pre" hint="Comma separated"><TextInput id="ccr-pre" value={f.prerequisites} onChange={(e) => setF({ ...f, prerequisites: e.target.value })} placeholder="A laptop, basic JS" /></Field>
        </div>
        <Field label="Tags" htmlFor="ccr-tags"><TextInput id="ccr-tags" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="mobile, indie, shipping" /></Field>
        <FlowHint icon={<BookOpen size={13} aria-hidden />}>A starter module with a free-preview lesson is created for you — add lessons anytime.</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= mentorship offer ================= */

function CreateMentorshipModal() {
  const { addMentorshipOffer, toast, signedIn, awardPoints, currentMember } = useApp();
  const [f, setF] = useState({ subject: "", requirement: "", areas: "Career", slots: 3, attachment: "" });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.subject.trim()) { setErr("What will you mentor on?"); return; }
    if (!f.requirement.trim()) { setErr("Tell mentees what you expect from them."); return; }
    addMentorshipOffer({
      subject: f.subject.trim(), requirement: f.requirement.trim(),
      areas: f.areas.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4),
      slots: Math.max(1, Math.min(10, f.slots)), attachment: f.attachment.trim() || undefined,
    });
    if (signedIn) awardPoints("mentor.offer", 10, "offering mentorship");
    toast("success", "Mentorship offer live — requests land in your inbox");
    closeCreate();
  };
  return (
    <Modal open onClose={closeCreate} title="Create a mentorship offer" description={`Offered by ${currentMember?.name ?? "you"} — 25 points per completed session plus a mentee rating.`} size="md"
      footer={<><Btn variant="quiet" onClick={closeCreate}>Cancel</Btn><Btn variant="primary" onClick={submit} icon={<Handshake size={14} aria-hidden />}>Publish offer</Btn></>}>
      <div className="flex flex-col gap-4">
        <Field label="Mentorship subject" required htmlFor="cm-sub" error={err?.includes("mentor on") ? err : undefined}>
          <TextInput id="cm-sub" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="e.g. Breaking into product management" autoFocus />
        </Field>
        <Field label="What mentees should bring" required htmlFor="cm-req" error={err?.includes("expect") ? err : undefined}>
          <Textarea id="cm-req" value={f.requirement} onChange={(e) => setF({ ...f, requirement: e.target.value })} rows={3} placeholder="Preparation, commitment, what a session covers" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Areas" htmlFor="cm-areas" hint="Comma separated"><TextInput id="cm-areas" value={f.areas} onChange={(e) => setF({ ...f, areas: e.target.value })} placeholder="Career, Cloud, Governance" /></Field>
          <Field label="Slots this quarter" htmlFor="cm-slots" hint="1–10 sessions"><TextInput id="cm-slots" type="number" min={1} max={10} value={f.slots} onChange={(e) => setF({ ...f, slots: Number(e.target.value) || 1 })} className="font-mono-technical" /></Field>
        </div>
        <Field label="Attachment (optional)" htmlFor="cm-att" hint="A reading list or worksheet link"><TextInput id="cm-att" value={f.attachment} onChange={(e) => setF({ ...f, attachment: e.target.value })} placeholder="https://…" /></Field>
        <FlowHint icon={<Handshake size={13} aria-hidden />}>Mentees request from your offer card · you confirm, meet, and mark the session done to earn points.</FlowHint>
      </div>
    </Modal>
  );
}

/* ================= payments statement ================= */

function StatementModal() {
  const { txnList, currentMember, invoiceList, toast } = useApp();
  const [year, setYear] = useState<string>("2026");
  const years = Array.from(new Set([...txnList.map((t) => t.date.slice(-4)), "2026"])).sort((a, b) => Number(b) - Number(a));
  const mine = txnList.filter((t) => t.memberId === (currentMember?.id ?? "m-009") && t.date.includes(year));
  const total = mine.reduce((s, t) => s + t.amount, 0);
  return (
    <Modal open onClose={closeCreate} title="Payments statement" description="Everything you paid in the selected year — download or share with finance." size="md"
      footer={<>
        <Btn variant="quiet" onClick={closeCreate}>Close</Btn>
        <Btn variant="secondary" icon={<Download size={14} aria-hidden />} onClick={() => toast("success", `Statement ${year} — PDF downloaded`)}>Download PDF</Btn>
      </>}>
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Statement year" htmlFor="st-year">
            <Select id="st-year" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
          </Field>
          <div className="flex flex-col justify-end gap-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Total paid</p>
            <p className="font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(total)}</p>
          </div>
        </div>
        <div className="overflow-hidden rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
          {mine.slice(0, 8).map((t) => (
            <div key={t.id} className="flex items-center gap-3 border-b px-3.5 py-2.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
              <Pill tone="muted">{t.kind}</Pill>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--st-text-2)]">{t.date} · {t.method}</span>
              <span className="font-mono-technical shrink-0 text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{money(t.amount)}</span>
            </div>
          ))}
          {mine.length === 0 && <p className="px-3.5 py-6 text-center text-[12.5px] text-[var(--st-muted)]">No payments recorded in {year}.</p>}
        </div>
        {invoiceList.filter((i) => i.issued.includes(year)).length > 0 && (
          <Banner tone="info">{invoiceList.filter((i) => i.issued.includes(year)).length} invoice{invoiceList.filter((i) => i.issued.includes(year)).length > 1 ? "s" : ""} from {year} are attached as PDFs in the download.</Banner>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- host ---------------- */

/** Renders the active create modal. Mount once per shell. */
export function CreateFlows() {
  const [kind] = useCreateKind();
  if (!kind) return null;
  return (
    <>
      {kind === "event" && <CreateEventModal />}
      {kind === "job" && <CreateJobModal />}
      {kind === "group" && <CreateGroupModal />}
      {(kind === "company" || kind === "page") && <CreateCompanyModal />}
      {kind === "document" && <UploadDocumentModal />}
      {kind === "course" && <CreateCourseModal />}
      {kind === "mentorship" && <CreateMentorshipModal />}
      {kind === "statement" && <StatementModal />}
    </>
  );
}
