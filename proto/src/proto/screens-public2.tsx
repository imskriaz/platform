"use client";

import React, { useMemo, useState } from "react";
import { BadgeCheck, Banknote, Bell, Bookmark, Briefcase, Building2, Calendar, CheckCircle2, ChevronRight, Clock, Download, Eye, FileCheck2, FileText, Gift, GraduationCap, HandCoins, Handshake, IdCard, Mail, MapPin, MessageSquare, Package, Phone, Plus, Printer, Search, Share2, ShieldCheck, Sliders, Sparkles, Star, ThumbsUp, Trash2, TrendingUp, Upload, UserPlus, UserRound, Users, Video, Wallet, X } from "lucide-react";
import { useApp } from "./store";
import { SiteShell, frameShadow } from "./site-shell";
import { openCreate } from "./create-flows";
import { MapPanel, SchematicMap } from "./map";
import { AdSlot } from "./ads";
import { JobRow } from "./screens-public";
import { SavedBody } from "./screens-saved";
import {
  Accordion, Avatar, Banner, Btn, Card, Checkbox, ConfirmDialog, Crumbs, Divider, EmptyState, Field, KeyValue,
  Modal, PageHead, Pill, Progress, Radio, Rating, SegTabs, Select, Sheet, StatusPill, Tabs, TextInput,
  Textarea, Tooltip, Toggle, cx, money,
} from "./ui";
import {
  activityLog, companies, companyById, events, jobById, jobs, memberById,
  membershipPlans, paymentTxns, pointRules, products, profileVisitors, salaryBands,
} from "./data";
import type { DocumentItem, MentorshipOffer, Product } from "./types";
import { ChartBars } from "./visuals";
import { HrDeskGate } from "./screens-hr";
import { useAccess } from "./access";
import { ResumeTab } from "./resume";
import { ObjectSettingsGear } from "./object-settings";
import { ConditionPills, conditionBlockCopy, evalConditions } from "./conditions";
import { SettingsBody } from "./screens-settings";

/* =================== JOBS BOARD =================== */

export function JobsScreen() {
  const { navigate, applicationList, currentMember, query, signedIn, toast, jobAlertList, addJobAlert, toggleJobAlert, removeJobAlert, simulateJobAlertMatch , toggleSaved, isSaved, jobList, companyList } = useApp();
  const access = useAccess();
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertForm, setAlertForm] = useState({ name: "", keywords: "", frequency: "instant" as "instant" | "daily" | "weekly" });
  const type = query.type ?? "";
  const level = query.level ?? "";
  const mode = query.mode ?? "";
  const q = (query.q ?? "").toLowerCase();
  const mapOpen = query.map === "1";
  const hrView = query.tab === "hr";
  /* store-backed company lookup so freshly added companies resolve too */
  const cById = (id: string) => companyList.find((c) => c.id === id);

  const filtered = jobList.filter((j) => {
    if (j.status === "closed") return false;
    if (q && !`${j.subject} ${j.designation} ${j.skills.join(" ")} ${cById(j.companyId)?.name}`.toLowerCase().includes(q)) return false;
    if (type && j.jobType !== type) return false;
    if (level && j.experienceLevel !== level) return false;
    if (mode && j.employmentNature !== mode) return false;
    return true;
  });

  const myApps = applicationList.filter((a) => a.applicantId === (currentMember?.id ?? "m-009"));
  const pins = filtered.map((j) => ({ id: j.id, x: j.map.x, y: j.map.y, label: j.designation, sub: `${cById(j.companyId)?.name} · ${j.location}`, hue: cById(j.companyId)?.hue ?? 200 }));

  /* compact contract: the subheader owns context (section, search, filters, map, actions) — no PageHead row, no search row, no filter rail */
  return (
    <SiteShell wide>
      {/* HR reps get their desk as a tab on the same page — one concern, one place */}
      {access.isHr && (
        <div className="mb-3">
          <SegTabs ariaLabel="Jobs view" value={hrView ? "hr" : "board"} onChange={(v) => navigate(v === "hr" ? "/jobs?tab=hr" : "/jobs")}
            tabs={[{ key: "board", label: "Job board" }, { key: "hr", label: "HR desk" }]} />
        </div>
      )}
      {hrView ? (
        <HrDeskGate />
      ) : (
      <>
      {mapOpen && <div className="mb-4"><MapPanel pins={pins} title="Where the jobs are" defaultOpen height={320} ariaLabel="Job locations" /></div>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* job list (LinkedIn cards) — filters live in the subheader */}
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-[13px] text-[var(--st-text-2)]" role="status">
            <span className="font-semibold" style={{ color: "var(--st-text)" }}>{filtered.length}</span> open roles · {jobList.filter((j) => j.status === "closing-soon").length} closing soon
          </p>
          {filtered.map((j) => {
            const company = cById(j.companyId);
            const applied = myApps.some((a) => a.jobId === j.id);
            return (
              <Card key={j.id} hoverable onClick={() => navigate(`/jobs/${j.id}`)} className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
                  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[15px] font-bold text-white" style={{ background: `hsl(${company?.hue ?? 200} 40% 45%)` }}>{company?.logo}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-bold leading-tight hover:underline" style={{ color: "var(--st-link)" }}>{j.subject}</h2>
                      {j.status === "closing-soon" && <Pill tone="warning" dot>Closing soon</Pill>}
                      {company?.contactType === "Alumnus" && <Pill tone="muted">Community</Pill>}
                    </div>
                    <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <p className="min-w-0 truncate text-[13px] font-medium text-[var(--st-text-2)]">{company?.name} · {j.location}</p>
                      <p className="min-w-0 basis-auto font-mono-technical text-[13px] font-bold sm:shrink-0" style={{ color: "var(--st-accent-strong)" }}>
                        {money(j.salaryMin, j.salaryCurrency)} – {money(j.salaryMax, j.salaryCurrency)}{j.negotiable ? " · negotiable" : ""}
                      </p>
                    </div>
                    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5 gap-y-1 text-[11.5px] text-[var(--st-muted)]">
                      {j.skills.slice(0, 4).map((s) => <Pill key={s} tone="muted">{s}</Pill>)}
                      <span>Posted {j.posted} · {j.experienceLevel} · {j.jobType} · {j.employmentNature} · {j.applications} applicants</span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2 sm:flex-col sm:items-end">
                  <Btn variant={applied ? "secondary" : "primary"} size="sm" onClick={() => navigate(`/jobs/${j.id}`)} icon={applied ? <CheckCircle2 size={13} aria-hidden /> : undefined}>
                    {applied ? "Applied" : "Apply"}
                  </Btn>
                  <Tooltip label={isSaved("job", j.id) ? "Saved — click to unsave" : "Save this job"} side="bottom">
                    <button type="button" aria-label="Save job" aria-pressed={isSaved("job", j.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSaved("job", j.id);
                      }}
                      className="t-anim grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--st-surface-2)]"
                      style={{ color: isSaved("job", j.id) ? "var(--st-warning)" : "var(--st-muted)" }}>
                      <Star size={15} aria-hidden className={isSaved("job", j.id) ? "fill-current" : ""} />
                    </button>
                  </Tooltip>
                </div>
              </Card>
            );
          })}
          {filtered.length === 0 && <EmptyState title="No jobs match" body="Try clearing a filter, or save a search alert to be notified."
            action={<span className="flex flex-wrap gap-2">
              <Btn variant="secondary" size="sm" onClick={() => navigate("/jobs")}>Clear filters</Btn>
              {signedIn && <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("job")}>Post a job</Btn>}
            </span>} />}
        </div>

        {/* right rail */}
        <aside className="hidden flex-col gap-4 xl:flex xl:sticky xl:top-[calc(var(--st-header-h)+88px)] xl:max-h-[calc(100dvh-var(--st-header-h)-104px)] xl:self-start xl:overflow-y-auto no-scrollbar">
          <Card padding="14px">
            <div className="flex min-w-0 items-baseline justify-between gap-x-2">
              <p className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Salary landscape</p>
              <p className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">Open roles by monthly pay band (BDT)</p>
            </div>
            <div className="mt-2">
              <ChartBars data={salaryBands} xKey="band" series={[{ key: "jobs", label: "Open roles" }]} height={132} legend={false} />
            </div>
          </Card>
          <Card padding="14px">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Job alerts</p>
              <Btn variant="ghost-accent" size="sm" icon={<Bell size={12} aria-hidden />} onClick={() => signedIn ? setAlertOpen(true) : navigate("/login")}>New alert</Btn>
            </div>
            {jobAlertList.length === 0 && <p className="mt-2 text-[12.5px] text-[var(--st-text-2)]">Create an alert and we'll notify you the moment a matching role is posted.</p>}
            <div className="mt-2.5 flex flex-col gap-2.5">
              {jobAlertList.map((a) => (
                <div key={a.id} className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.active ? "var(--st-success-dot)" : "var(--st-muted)" }} />
                    <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{a.name}</p>
                    <button type="button" aria-label={a.active ? "Pause alert" : "Resume alert"} onClick={() => toggleJobAlert(a.id)}
                      className="t-anim text-[11px] font-bold" style={{ color: a.active ? "var(--st-success)" : "var(--st-muted)" }}>
                      {a.active ? "on" : "paused"}
                    </button>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[var(--st-muted)]">{a.keywords.join(", ")} · {a.frequency}{a.lastMatch ? ` · last match ${a.lastMatch}` : ""}</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="flex gap-2">
                      <button type="button" className="t-anim text-[11px] font-semibold hover:underline" style={{ color: "var(--st-accent-strong)" }} onClick={() => simulateJobAlertMatch(a.id)}>Simulate match</button>
                      <button type="button" className="t-anim text-[11px] font-semibold hover:underline" style={{ color: "var(--st-danger)" }} onClick={() => removeJobAlert(a.id)}>Remove</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card padding="14px">
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">My applications</p>
            {myApps.length === 0 ? (
              <p className="mt-2 text-[12.5px] text-[var(--st-text-2)]">You haven't applied yet. Applications show here with their stage.</p>
            ) : (
              <div className="mt-2.5 flex flex-col gap-2.5">
                {myApps.slice(0, 5).map((a) => {
                  const job = jobList.find((x) => x.id === a.jobId);
                  return (
                    <div key={a.id} className="flex items-center gap-2.5">
                      <Briefcase size={14} aria-hidden style={{ color: "var(--st-accent)" }} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{job?.subject} <span className="font-normal text-[11.5px] text-[var(--st-muted)]">· applied {a.submitted}</span></span></span>
                      <StatusPill status={a.stage} />
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          <Card padding="14px">
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Hiring companies</p>
            <div className="mt-2.5 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
              {companies.filter((c) => c.kind === "company").slice(0, 5).map((c) => (
                <button key={c.id} type="button" onClick={() => navigate(`/companies/${c.id}`)} className="t-anim flex items-center gap-2.5 py-2.5 text-left hover:opacity-80">
                  <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)] text-[12px] font-bold text-white" style={{ background: `hsl(${c.hue} 40% 45%)` }}>{c.logo}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{c.name} <span className="font-normal text-[11.5px] text-[var(--st-muted)]">· {jobList.filter((j) => j.companyId === c.id && j.status !== "closed").length} open</span></span></span>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      {/* create alert modal */}
      <Modal open={alertOpen} onClose={() => setAlertOpen(false)} title="Create a job alert" description="We'll match new postings against your keywords and notify you by your chosen channels." size="sm">
        <div className="flex flex-col gap-3.5">
          <Field label="Alert name" required><TextInput value={alertForm.name} onChange={(e) => setAlertForm({ ...alertForm, name: e.target.value })} placeholder="e.g. Design roles (remote)" /></Field>
          <Field label="Keywords" required hint="Comma separated — matched against titles and skills">
            <TextInput value={alertForm.keywords} onChange={(e) => setAlertForm({ ...alertForm, keywords: e.target.value })} placeholder="design, figma, research" />
          </Field>
          <Field label="Frequency">
            <Select value={alertForm.frequency} onChange={(e) => setAlertForm({ ...alertForm, frequency: e.target.value as "instant" | "daily" | "weekly" })}>
              <option value="instant">Instant — the moment a job posts</option>
              <option value="daily">Daily digest</option>
              <option value="weekly">Weekly digest</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn variant="quiet" onClick={() => setAlertOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!alertForm.name.trim() || !alertForm.keywords.trim()} onClick={() => {
            addJobAlert({
              name: alertForm.name.trim(),
              keywords: alertForm.keywords.split(",").map((k) => k.trim()).filter(Boolean),
              frequency: alertForm.frequency,
              channels: ["in-app", "email"],
            });
            setAlertForm({ name: "", keywords: "", frequency: "instant" });
            setAlertOpen(false);
          }}>Create alert</Btn>
        </div>
      </Modal>
      </>
      )}
    </SiteShell>
  );
}

/* =================== JOB DETAIL + APPLY =================== */

export function JobDetailScreen({ id }: { id: string }) {
  const { navigate, signedIn, currentMember, addApplication, toast, applicationList, openChatWith, startCall, shareJobCard, awardPoints, memberList, toggleSaved, isSaved, jobList, companyList, patchJob, persona } = useApp();
  const job = jobList.find((j) => j.id === id);
  const [applyOpen, setApplyOpen] = useState(false);
  const [cover, setCover] = useState("");
  const [cvName, setCvName] = useState("sofia-jensen-cv-2026.pdf");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareQuery, setShareQuery] = useState("");

  if (!job) return <SiteShell><EmptyState title="Job not found" body="This posting was removed or expired." action={<Btn variant="primary" size="sm" onClick={() => navigate("/jobs")}>Back to jobs</Btn>} /></SiteShell>;

  const company = companyList.find((c) => c.id === job.companyId);
  const poster = memberById(job.postedBy);
  const already = applicationList.some((a) => a.jobId === job.id && a.applicantId === (currentMember?.id ?? "m-009"));
  const similar = jobList.filter((j) => j.id !== job.id && j.status !== "closed").slice(0, 3);

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        {/* back */}
        <button type="button" onClick={() => navigate("/jobs")} className="t-anim flex w-fit items-center gap-1.5 text-[13px] font-semibold text-[var(--st-text-2)] hover:text-[var(--st-accent)]">
          <ChevronRight size={14} aria-hidden className="rotate-180" /> Back to job board
        </button>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-5">
            {/* title header (LinkedIn) */}
            <Card>
              <div className="flex items-start gap-4">
                <span aria-hidden className="grid h-13 w-13 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] p-3.5 text-[18px] font-bold text-white" style={{ background: `hsl(${company?.hue ?? 200} 40% 45%)`, width: 56, height: 56 }}>{company?.logo}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{job.subject}</h1>
                    {job.status === "closing-soon" && <Pill tone="warning" dot>Closes {job.deadline}</Pill>}
                    {job.status === "closed" && <Pill tone="muted">Closed</Pill>}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-[var(--st-text-2)]">
                    <button type="button" onClick={() => navigate(`/companies/${company?.id}`)} className="t-anim font-bold hover:underline" style={{ color: "var(--st-link)" }}>{company?.name}</button>
                    <span className="flex items-center gap-1"><MapPin size={13} aria-hidden /> {job.location}</span>
                    <span className="flex items-center gap-1"><Clock size={13} aria-hidden /> Posted {job.posted}</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <Pill tone="accent">{job.jobType}</Pill>
                    <Pill tone="accent">{job.employmentNature}</Pill>
                    <Pill tone="muted">{job.experienceLevel} level</Pill>
                    <Pill tone="muted">{job.industry}</Pill>
                    {company?.contactType === "Alumnus" && <Pill tone="success" dot>Posted by an alum</Pill>}
                  </div>
                </div>
              </div>

              {/* apply box (LinkedIn) */}
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4" style={{ borderColor: "var(--st-border)" }}>
                <span className="text-[13px] text-[var(--st-text-2)]"><strong style={{ color: "var(--st-text)" }}>{job.applications}</strong> applicants</span>
                <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>
                  {money(job.salaryMin, job.salaryCurrency)} – {money(job.salaryMax, job.salaryCurrency)}{job.negotiable ? " · negotiable" : ""}
                </span>
                <span className="ml-auto flex flex-wrap items-center gap-2">
                  <Btn variant="primary" disabled={!signedIn || already || job.status === "closed"} onClick={() => setApplyOpen(true)} icon={<Briefcase size={14} aria-hidden />}>
                    {already ? "Applied" : job.status === "closed" ? "Closed" : signedIn ? "Easy apply" : "Sign in to apply"}
                  </Btn>
                  <Btn variant="secondary" icon={<Star size={14} aria-hidden />} aria-pressed={isSaved("job", job.id)}
                    onClick={() => toggleSaved("job", job.id)}>{isSaved("job", job.id) ? "Saved" : "Save"}</Btn>
                  <Btn variant="secondary" icon={<Share2 size={14} aria-hidden />} disabled={!signedIn} onClick={() => setShareOpen(true)}>Send in message</Btn>
                  <ObjectSettingsGear kind="job" entity={job}
                    canManage={!!currentMember && (job.postedBy === currentMember.id || persona !== "visitor" && persona !== "member" && persona !== "hr")}
                    onPatch={(patch) => patchJob(job.id, patch)} label={`${job.designation} settings`} />
                </span>
              </div>
              {already && <div className="mt-3"><Banner tone="success" title="Application submitted">You applied on {applicationList.find((a) => a.jobId === job.id && a.applicantId === (currentMember?.id ?? "m-009"))?.submitted}. Track its stage in My applications.</Banner></div>}
            </Card>

            {/* about the job */}
            <Card>
              <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>About the job</h2>
              <p className="mt-2.5 text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>{job.description}</p>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {[
                  ["Salary", `${money(job.salaryMin, job.salaryCurrency)} – ${money(job.salaryMax, job.salaryCurrency)}${job.negotiable ? " (negotiable)" : ""}`, Banknote],
                  ["Schedule", `${job.workDays} · ${job.workHours}`, Clock],
                  ["Location", `${job.location} · ${job.employmentNature}`, MapPin],
                  ["Apply before", job.deadline, Calendar],
                ].map(([label, value, Icon]) => {
                  const Ico = Icon as React.ElementType;
                  return (
                    <div key={label as string} className="flex items-start gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                        <Ico size={14} />
                      </span>
                      <span>
                        <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{label as string}</span>
                        <span className="mt-0.5 block font-mono-technical text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{value as string}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4">
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Skills</p>
                <div className="mt-2 flex flex-wrap gap-1.5">{job.skills.map((s) => <Pill key={s}>{s}</Pill>)}</div>
                <p className="mt-2 text-[12px] text-[var(--st-muted)]">Applicants matching 3+ of these skills rank higher in the review queue.</p>
              </div>
            </Card>

            {/* hiring team */}
            {poster && (
              <Card>
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Meet the hiring team</h2>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <button type="button" onClick={() => navigate(`/member/${poster.id}`)} className="t-anim flex items-center gap-3 text-left hover:opacity-90">
                    <Avatar name={poster.name} hue={poster.hue} size={56} ring />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{poster.name}</span>
                      <span className="block text-[12.5px] text-[var(--st-text-2)]">{poster.roleTitle} · {poster.company}</span>
                      <span className="mt-0.5 block text-[11.5px] text-[var(--st-muted)]">Posted this role · replies within 2 days</span>
                    </span>
                  </button>
                  {signedIn && (
                    <div className="ml-auto flex flex-wrap gap-2">
                      <Btn variant="primary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => openChatWith(poster.id, { label: `From job · ${job.designation}`, to: `/jobs/${job.id}` })}>
                        Message {poster.name.split(" ")[0]}
                      </Btn>
                      <Btn variant="secondary" size="sm" icon={<Video size={13} aria-hidden />} onClick={() => startCall(poster.id, "video")}>Video call</Btn>
                    </div>
                  )}
                </div>
              </Card>
            )}

            {/* company about */}
            <Card>
              <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>About {company?.name}</h2>
              <p className="mt-2.5 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{company?.description}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--st-text-2)]">
                <span className="flex items-center gap-1"><MapPin size={12} aria-hidden /> {company?.address}</span>
                <span className="flex items-center gap-1"><Users size={12} aria-hidden /> {company?.associatedMembers} alumni work here</span>
              </div>
              <Btn variant="ghost-accent" size="sm" className="mt-3" onClick={() => navigate(`/companies/${company?.id}`)}>See the company page →</Btn>
            </Card>
          </div>

          {/* right rail */}
          <aside className="flex flex-col gap-5 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Location</p>
              <div className="mt-2.5">
                <SchematicMap pins={[{ id: job.id, x: job.map.x, y: job.map.y, label: company?.name ?? "Office", sub: job.location, hue: company?.hue }]} height={200} zoomable={false} ariaLabel="Job location" />
              </div>
              <p className="mt-2 text-[12.5px] text-[var(--st-text-2)]">{job.employmentNature} · {job.location}</p>
            </Card>
            {job.applicationLink && (
              <Card>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">External link</p>
                <p className="mt-1.5 text-[12.5px] text-[var(--st-text-2)]">This employer also accepts applications on their own site.</p>
                <Btn variant="secondary" size="sm" block className="mt-2.5" icon={<Upload size={13} aria-hidden />} onClick={() => toast("info", `Opens ${job.applicationLink} in a new tab — applications there sync weekly`)}>Open application link</Btn>
              </Card>
            )}
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Similar jobs</p>
              <div className="mt-2.5 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
                {similar.map((j) => (
                  <button key={j.id} type="button" onClick={() => navigate(`/jobs/${j.id}`)} className="t-anim flex items-start gap-2.5 py-2.5 text-left hover:opacity-80">
                  <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[11px] font-bold text-white" style={{ background: `hsl(${companyList.find((c) => c.id === j.companyId)?.hue ?? 200} 40% 45%)` }}>{companyList.find((c) => c.id === j.companyId)?.logo ?? "—"}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{j.subject}</span>
                      <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{companyList.find((c) => c.id === j.companyId)?.name} · {j.location}</span>
                    </span>
                  </button>
                ))}
              </div>
              <Btn variant="ghost-accent" size="sm" block className="mt-2" onClick={() => navigate("/jobs")}>See all jobs</Btn>
            </Card>
          </aside>
        </div>
      </div>

      {/* apply modal */}
      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title={`Easy apply — ${job.designation}`} description={`Your profile and CV are attached to this application for ${company?.name}.`} size="lg"
        footer={<>
          <Btn variant="quiet" onClick={() => setApplyOpen(false)}>Cancel</Btn>
          <Btn variant="primary" loading={sending} disabled={cover.trim().length < 20} onClick={() => {
            setSending(true);
            setTimeout(() => { setSending(false); setApplyOpen(false); setDone(true); addApplication(job.id, currentMember?.id ?? "m-009", cvName, cover); awardPoints("job.application", 10, "Job application submitted"); toast("success", "Application submitted"); }, 900);
          }}>Submit application</Btn>
        </>}>
        {done ? <Banner tone="success" title="Application submitted">Track progress from My applications.</Banner> : (
          <div className="flex flex-col gap-4">
            {cover.trim().length > 0 && cover.trim().length < 20 && <Banner tone="warning" title="Cover letter is too short">Employers see this first — aim for 2–3 sentences on why this role fits.</Banner>}
            <div className="flex items-center gap-3.5 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={currentMember?.name ?? "You"} hue={currentMember?.hue ?? 52} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{currentMember?.name}</p>
                <p className="text-[12.5px] text-[var(--st-text-2)]">{currentMember?.headline}</p>
              </div>
              <Pill tone="success" dot>Profile complete</Pill>
            </div>
            <Field label="CV / résumé" required hint="PDF or DOCX, max 5 MB. Your stored CV is used by default.">
              <div className="flex items-center justify-between gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border-strong)" }}>
                <span className="flex min-w-0 items-center gap-2.5"><FileText size={16} aria-hidden style={{ color: "var(--st-accent)" }} /><span className="truncate font-mono-technical text-[12.5px]" style={{ color: "var(--st-text)" }}>{cvName}</span></span>
                <Btn variant="quiet" size="sm" onClick={() => setCvName(cvName === "sofia-jensen-cv-2026.pdf" ? "sofia-jensen-cv-v2.pdf" : "sofia-jensen-cv-2026.pdf")}>Replace</Btn>
              </div>
            </Field>
            <Field label="Cover letter" required hint={`${cover.trim().length}/600 characters · minimum 20`}>
              <Textarea value={cover} maxLength={600} onChange={(e) => setCover(e.target.value)} placeholder={`Why ${company?.name}? What have you shipped that fits this role?`} />
            </Field>
            <Checkbox label="Share my peer ratings and profile with this employer" defaultChecked />
            <Banner tone="info">Applications are visible to the job poster and the jobs review team. You can withdraw at any time.</Banner>
          </div>
        )}
      </Modal>

      {/* share job into a chat */}
      <Modal open={shareOpen} onClose={() => setShareOpen(false)} title="Send this job in a message" description="The job card lands in the chat — they can open it and apply in one tap." size="sm">
        <div className="relative">
          <Search size={13} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
          <input autoFocus value={shareQuery} onChange={(e) => setShareQuery(e.target.value)} placeholder="Search members…" aria-label="Search members to share with"
            className="t-anim h-10 w-full rounded-[var(--st-radius-ctl)] border pl-8 pr-3 text-[13px] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
        </div>
        <div className="mt-3 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {memberList.filter((m) => m.id !== currentMember?.id && m.status === "active" && `${m.name} ${m.headline}`.toLowerCase().includes(shareQuery.toLowerCase())).slice(0, 8).map((m) => (
            <button key={m.id} type="button" onClick={() => {
              shareJobCard(m.id, job.id, { label: `Job share · ${job.designation}`, to: `/jobs/${job.id}` });
              setShareOpen(false);
              setShareQuery("");
            }} className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]">
              <Avatar name={m.name} hue={m.hue} size={34} />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{m.headline}</span>
              </span>
            </button>
          ))}
        </div>
        {poster && (
          <div className="mt-2 border-t pt-2.5" style={{ borderColor: "var(--st-border)" }}>
            <button type="button" onClick={() => { shareJobCard(poster.id, job.id, { label: `Job share · ${job.designation}`, to: `/jobs/${job.id}` }); setShareOpen(false); }}
              className="t-anim flex w-full items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]">
              <Avatar name={poster.name} hue={poster.hue} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{poster.name} <span className="font-normal text-[var(--st-muted)]">· job poster</span></span>
                <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{poster.headline}</span>
              </span>
            </button>
          </div>
        )}
      </Modal>
    </SiteShell>
  );
}

/* =================== EVENTS =================== */

export function EventsScreen() {
  const { navigate, eventList, setEventRsvp, signedIn, currentMember, toast, query, buyTicket } = useApp();
  const filter = query.when === "Past" ? "past" : "upcoming";
  const [rsvpModal, setRsvpModal] = useState<string | null>(null);
  const [ticketType, setTicketType] = useState("");
  const [ticketQty, setTicketQty] = useState(1);
  const [detail, setDetail] = useState<string | null>(null);

  const list = eventList.filter((e) => filter === "upcoming" ? e.status === "upcoming" : e.status === "concluded");
  const pins = list.filter((e) => !e.online).map((e) => ({ id: e.id, x: e.map.x, y: e.map.y, lat: e.lat, lng: e.lng, label: e.title, sub: e.location, hue: 260, kind: "event" as const }));
  const ev = detail ? eventList.find((e) => e.id === detail) : null;
  const memberCtx = { member: signedIn ? currentMember : null };
  const rsvpEvent = eventList.find((e) => e.id === rsvpModal);
  const selectedTicket = rsvpEvent?.tickets.find((t) => t.type === ticketType);
  const selectedTicketResult = evalConditions(selectedTicket?.conditions, { ...memberCtx, seatsLeft: selectedTicket?.left, heldCount: Math.max(0, ticketQty - 1) });

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-4">
        <AdSlot placement="events" />
        <MapPanel pins={pins} title="Event venues" defaultOpen={false} height={320} ariaLabel="Event locations" />
        <p className="text-[13px] text-[var(--st-text-2)]" role="status">{list.length} {filter} events · {eventList.filter((e) => e.online).length} online</p>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {list.map((e) => (
            <Card key={e.id} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-bold leading-tight hover:underline" style={{ color: "var(--st-link)" }}><button type="button" onClick={() => navigate(`/events/${e.id}`)}>{e.title}</button></h2>
                    {e.kind === "fundraiser" && <Pill tone="accent" dot>Fundraiser</Pill>}
                    {e.kind === "workshop" && <Pill tone="muted">Workshop</Pill>}
                    {e.kind === "cultural" && <Pill tone="muted">Cultural</Pill>}
                    <StatusPill status={e.status} />
                  </div>
                  <p className="mt-1 text-[12.5px] text-[var(--st-text-2)]">by {e.organizer}</p>
                </div>
                <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] border text-center" style={{ borderColor: "var(--st-border-strong)" }}>
                  <span className="text-[10px] font-bold uppercase" style={{ color: "var(--st-accent)" }}>{new Date(e.date).toLocaleString("en", { month: "short" })}</span>
                  <span className="font-mono-technical -mt-0.5 text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{e.date.split(" ")[0]}</span>
                </span>
              </div>
              <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{e.description}</p>
              {e.fundraising && (
                /* one-line pointer only — campaigns live on /fundraising (their own concern) */
                <button type="button" onClick={() => navigate("/fundraising")}
                  className="t-anim flex w-full items-center gap-2 rounded-[var(--st-radius-ctl)] border px-3 py-2 text-left text-[12px] font-semibold"
                  style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                  <HandCoins size={13} aria-hidden className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{e.fundraising.recipient} — {money(e.fundraising.raised)} of {money(e.fundraising.goal)}</span>
                  <span className="font-mono-technical shrink-0">{Math.round((e.fundraising.raised / e.fundraising.goal) * 100)}%</span>
                </button>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--st-text-2)]">
                <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> {e.date} · {e.time}</span>
                <span className="flex items-center gap-1"><MapPin size={12} aria-hidden /> {e.online ? "Online" : e.location}</span>
                <span className="flex items-center gap-1"><Users size={12} aria-hidden /> {e.attendance} attending</span>
              </div>
              {e.tickets.length > 0 && (
                <div className="-mt-1.5 flex flex-wrap gap-1.5">
                  {e.tickets.map((t) => <Pill key={t.type} tone={t.fee === 0 ? "success" : "accent"}>{t.type} · {t.fee === 0 ? "Free" : money(t.fee)}</Pill>)}
                </div>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
                {e.rsvp === null ? (
                  <>
                    <Btn variant="primary" size="sm" disabled={!signedIn} onClick={() => { setRsvpModal(e.id); setTicketType(e.tickets.find((t) => evalConditions(t.conditions, { ...memberCtx, seatsLeft: t.left }).ok)?.type ?? e.tickets[0]?.type ?? ""); setTicketQty(1); }}>Get tickets</Btn>
                    {e.fundraising && <Btn variant="ghost-accent" size="sm" onClick={() => navigate(`/events/${e.id}?tab=fundraising`)}>Donate</Btn>}
                    <Btn variant="secondary" size="sm" onClick={() => { setEventRsvp(e.id, "maybe"); toast("info", "Marked as maybe"); }}>Maybe</Btn>
                  </>
                ) : (
                  <>
                    <Pill tone={e.rsvp === "yes" ? "success" : "warning"} dot>You're {e.rsvp === "yes" ? "going" : e.rsvp === "maybe" ? "a maybe" : "not going"}</Pill>
                    <Btn variant="quiet" size="sm" onClick={() => setEventRsvp(e.id, null)}>Change</Btn>
                  </>
                )}
                <Btn variant="ghost-accent" size="sm" className="ml-auto" onClick={() => setDetail(e.id)}>Details</Btn>
              </div>
            </Card>
          ))}
          {list.length === 0 && (
            <div className="lg:col-span-2">
              <EmptyState title="No events here yet" body={filter === "past" ? "Past events move to the archive once concluded." : "Nothing on the calendar — host the first one."}
                action={filter === "upcoming" && signedIn ? <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("event")}>Host an event</Btn> : undefined} />
            </div>
          )}
        </div>
      </div>

      {/* event detail modal */}
      <Modal open={!!ev} onClose={() => setDetail(null)} title={ev?.title ?? ""} description={`${ev?.date} · ${ev?.time}`} size="lg"
        footer={<><Btn variant="quiet" onClick={() => setDetail(null)}>Close</Btn>{ev && ev.status === "upcoming" && <Btn variant="primary" onClick={() => { setDetail(null); setRsvpModal(ev.id); setTicketType(ev.tickets.find((t) => evalConditions(t.conditions, { ...memberCtx, seatsLeft: t.left }).ok)?.type ?? ev.tickets[0]?.type ?? ""); }}>Get tickets</Btn>}</>}>
        {ev && (
          <div className="flex flex-col gap-4">
            <KeyValue columns={2} items={[
              { k: "Organiser", v: ev.organizer },
              { k: "Format", v: ev.online ? "Online (VC)" : "In person" },
              { k: "Location", v: ev.location },
              { k: "Attendance", v: `${ev.attendance} registered` },
            ]} />
            <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{ev.description}</p>
            {ev.tickets.length > 0 && (
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Tickets</p>
                <div className="mt-2 flex flex-col gap-2">
                  {ev.tickets.map((t) => (
                    <div key={t.type} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                      <span className="min-w-0 flex-1 text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{t.type} <span className="font-normal text-[12px] text-[var(--st-text-2)]">· {t.left > 0 ? `${t.left} left` : "Sold out"}</span>{t.description && <span className="mt-0.5 block text-[11.5px] font-normal text-[var(--st-muted)]">{t.description}</span>}</span>
                      <ConditionPills rules={t.conditions} ctx={{ ...memberCtx, seatsLeft: t.left }} compact />
                      <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{t.fee === 0 ? "Free" : money(t.fee)}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[12px] text-[var(--st-muted)]">Payment options: {ev.globalPayment ? "Global options available (bKash, card, bank)" : ev.paymentOptions.join(", ")}</p>
              </div>
            )}
            <Banner tone="info" title="Attendance is logged">Check-in at the event earns 15 points and appears in your activity log.</Banner>
          </div>
        )}
      </Modal>

      {/* RSVP / checkout modal — paid tickets go to the shared cart */}
      <Modal open={!!rsvpModal} onClose={() => setRsvpModal(null)} title="Get tickets" description="Paid tickets join the shared cart with shop orders and course seats." size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setRsvpModal(null)}>Cancel</Btn>
          <Btn variant="primary" disabled={!selectedTicket || !selectedTicketResult.ok} onClick={() => {
            const id = rsvpModal!;
            const selected = eventList.find((x) => x.id === id)?.tickets.find((t) => t.type === ticketType);
            if (!selected || !evalConditions(selected.conditions, { ...memberCtx, seatsLeft: selected.left, heldCount: Math.max(0, ticketQty - 1) }).ok) return;
            buyTicket(id, ticketType, selected && selected.fee === 0 ? 1 : ticketQty);
            setEventRsvp(id, "yes");
            setRsvpModal(null);
          }}>{(ticketType && eventList.find((x) => x.id === rsvpModal)?.tickets.find((t) => t.type === ticketType)?.fee) ? "Add to cart" : "Reserve seat"}</Btn>
        </>}>
        {rsvpModal && (() => {
          const e = eventList.find((x) => x.id === rsvpModal)!;
          const selected = e.tickets.find((t) => t.type === ticketType);
          const fee = selected?.fee ?? 0;
          return (
            <div className="flex flex-col gap-3.5">
              <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{e.title}</p>
              <Field label="Ticket type" htmlFor="tk-type">
                <Select id="tk-type" value={ticketType} onChange={(ev2) => setTicketType(ev2.target.value)}>
                  {e.tickets.map((t) => {
                    const available = evalConditions(t.conditions, { ...memberCtx, seatsLeft: t.left }).ok;
                    return <option key={t.type} value={t.type} disabled={!available}>{t.type} — {t.fee === 0 ? "Free" : money(t.fee)}{available ? "" : " (not eligible)"}</option>;
                  })}
                </Select>
              </Field>
              {selected && <ConditionPills rules={selected.conditions} ctx={{ ...memberCtx, seatsLeft: selected.left, heldCount: Math.max(0, ticketQty - 1) }} />}
              {!selectedTicketResult.ok && <Banner tone="warning" title="This ticket is unavailable">{conditionBlockCopy(selectedTicketResult.failed)}</Banner>}
              {fee > 0 && (
                <Field label="How many seats" htmlFor="tk-qty">
                  <div className="flex items-center gap-2">
                    <Btn variant="secondary" size="sm" onClick={() => setTicketQty((q) => Math.max(1, q - 1))} aria-label="Fewer seats">−</Btn>
                    <span className="w-8 text-center font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{ticketQty}</span>
                    <Btn variant="secondary" size="sm" onClick={() => setTicketQty((q) => Math.min(8, q + 1))} aria-label="More seats">+</Btn>
                    <span className="ml-auto font-mono-technical text-[13.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(fee * ticketQty)}</span>
                  </div>
                </Field>
              )}
              <Field label="Phone (for the ticket)" htmlFor="tk-phone"><TextInput id="tk-phone" defaultValue="+880 1711 000009" /></Field>
              {fee > 0 ? (
                <Banner tone="info" title="Shared checkout">These tickets go to your cart — pay everything together with bKash, card or bank transfer. Inventory updates and the payment lands in the organiser's event ledger.</Banner>
              ) : (
                <Banner tone="success" title="Free reservation">Your seat is reserved instantly and shows on the event's attendance list.</Banner>
              )}
            </div>
          );
        })()}
      </Modal>
    </SiteShell>
  );
}

/* =================== MENTORSHIP =================== */

export function MentorshipScreen() {
  const { navigate, signedIn, toast, mentorshipOfferList } = useApp();
  const [requested, setRequested] = useState<string | null>(null);
  return (
    <SiteShell wide>
      <div className="flex flex-col gap-4">
        {mentorshipOfferList.map((mo) => {
          const mentor = memberById(mo.mentorId);
          return (
            <Card key={mo.id} hoverable onClick={() => navigate(`/mentorship/${mo.id}`)}>
              <div className="flex flex-wrap items-start gap-4">
                <span className="rounded-full shrink-0" style={frameShadow(mentor?.highlight)}>
                  <Avatar name={mentor?.name ?? ""} hue={mentor?.hue ?? 168} size={52} src={mentor?.avatarUrl} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="text-[16px] font-bold hover:underline" style={{ color: "var(--st-text)" }} onClick={(e) => { e.stopPropagation(); navigate(`/member/${mo.mentorId}`); }}>{mentor?.name}</button>
                    <Pill tone={mo.status === "open" ? "success" : mo.status === "full" ? "warning" : "muted"} dot>{mo.status === "open" ? `${mo.slots - mo.taken} of ${mo.slots} slots open` : mo.status === "full" ? "Fully booked" : "Closed"}</Pill>
                  </div>
                  <p className="mt-1 text-[14px] font-semibold hover:underline" style={{ color: "var(--st-link)" }}>{mo.subject}</p>
                  <p className="mt-1 text-[13px] text-[var(--st-text-2)]">{mo.requirement}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {mo.areas.map((a) => <Pill key={a} tone="accent">{a}</Pill>)}
                    {mentor?.rating && <span className="flex items-center gap-1.5"><Rating value={mentor.rating} /><span className="text-[12px] text-[var(--st-text-2)]">peer rating</span></span>}
                  </div>
                  {requested === mo.id && <div className="mt-3" onClick={(e) => e.stopPropagation()}><Banner tone="success" title="Request sent" onDismiss={() => setRequested(null)}>Your note went to {mentor?.name.split(" ")[0]}'s inbox. Mentors confirm within a week.</Banner></div>}
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <Btn variant={mo.status === "open" ? "primary" : "secondary"} disabled={mo.status !== "open" || !signedIn || requested === mo.id}
                    onClick={() => { setRequested(mo.id); toast("success", "Mentorship request sent"); }}>Request session</Btn>
                </div>
              </div>
            </Card>
          );
        })}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Become a mentor</p>
              <p className="mt-1 text-[13px] text-[var(--st-text-2)]">Offer 2–4 sessions a quarter. Each completed session earns 25 points and a mentee rating.</p>
            </div>
            <Btn variant="primary" icon={<Handshake size={14} aria-hidden />} disabled={!signedIn}
              onClick={() => openCreate("mentorship")}>Create an offer</Btn>
          </div>
        </Card>
      </div>
    </SiteShell>
  );
}

/* =================== MENTORSHIP OFFER DETAIL =================== */

/** Every listing item has its own page — mentorship cards link here for the
 *  full offer, mentor context and the request flow. */
export function MentorshipOfferDetailScreen({ id }: { id: string }) {
  const { mentorshipOfferList, navigate, signedIn, toast, openChatWith } = useApp();
  const offer = mentorshipOfferList.find((o) => o.id === id);
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState("");

  if (!offer) {
    return (
      <SiteShell>
        <EmptyState icon={<Handshake size={18} />} title="Offer not found" body="This mentorship offer closed or was removed."
          action={<Btn variant="primary" size="sm" onClick={() => navigate("/mentorship")}>Back to mentorship</Btn>} />
      </SiteShell>
    );
  }

  const mentor = memberById(offer.mentorId);
  const otherOffers = mentorshipOfferList.filter((o) => o.id !== offer.id && o.mentorId === offer.mentorId);
  const relatedOffers = mentorshipOfferList.filter((o) => o.id !== offer.id && o.mentorId !== offer.mentorId && o.status === "open").slice(0, 3);
  const slotsLeft = offer.slots - offer.taken;

  return (
    <SiteShell wide>
      <Crumbs items={[{ label: "Mentorship", to: "/mentorship" }, { label: offer.subject }]} />
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* offer header */}
          <Card>
            <div className="flex flex-wrap items-start gap-4">
              <button type="button" onClick={() => navigate(`/member/${offer.mentorId}`)} className="shrink-0 rounded-full" style={frameShadow(mentor?.highlight)}>
                <Avatar name={mentor?.name ?? "Mentor"} hue={mentor?.hue ?? 168} size={56} src={mentor?.avatarUrl} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[19px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{offer.subject}</h1>
                  <Pill tone={offer.status === "open" ? "success" : offer.status === "full" ? "warning" : "muted"} dot>
                    {offer.status === "open" ? `${slotsLeft} of ${offer.slots} slots open` : offer.status === "full" ? "Fully booked" : "Closed"}
                  </Pill>
                </div>
                <p className="mt-1 text-[13px] text-[var(--st-text-2)]">
                  Mentored by <button type="button" className="font-semibold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => navigate(`/member/${offer.mentorId}`)}>{mentor?.name ?? "an alum"}</button>
                  {mentor?.company ? ` · ${mentor.company}` : ""}
                </p>
                {mentor?.rating && <span className="mt-1 flex items-center gap-1.5"><Rating value={mentor.rating} /><span className="text-[11.5px] text-[var(--st-text-2)]">peer rating</span></span>}
              </div>
            </div>
            <p className="mt-3.5 text-[13.5px] leading-relaxed text-[var(--st-text-2)]">{offer.requirement}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {offer.areas.map((a) => <Pill key={a} tone="accent">{a}</Pill>)}
            </div>
          </Card>

          {/* how it works */}
          <Card>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>How a session works</p>
            <ol className="mt-2.5 flex flex-col gap-2.5 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
              <li className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono-technical text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>1</span>Send a short note with your goal — mentors confirm within a week.</li>
              <li className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono-technical text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>2</span>Agree a 45-minute call or meetup slot in the chat.</li>
              <li className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono-technical text-[10px] font-bold text-white" style={{ background: "var(--st-accent)" }}>3</span>After the session both sides rate each other — completed sessions earn the mentor 25 points.</li>
            </ol>
          </Card>

          {/* other offers by this mentor — links only, data lives on /mentorship */}
          {otherOffers.length > 0 && (
            <div>
              <p className="mb-2.5 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>More from {mentor?.name.split(" ")[0]}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {otherOffers.map((o) => (
                  <Card key={o.id} hoverable onClick={() => navigate(`/mentorship/${o.id}`)} className="flex min-w-0 flex-col gap-1.5 !p-3.5">
                    <span className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{o.subject}</span>
                    <span className="text-[11.5px] text-[var(--st-text-2)]">{o.status === "open" ? `${o.slots - o.taken} of ${o.slots} slots open` : o.status === "full" ? "Fully booked" : "Closed"}</span>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {relatedOffers.length > 0 && (
            <div>
              <p className="mb-2.5 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Other open mentorship</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {relatedOffers.map((o) => {
                  const m = memberById(o.mentorId);
                  return (
                    <Card key={o.id} hoverable onClick={() => navigate(`/mentorship/${o.id}`)} className="flex min-w-0 items-center gap-3 !p-3">
                      <Avatar name={m?.name ?? "Mentor"} hue={m?.hue ?? 168} size={36} src={m?.avatarUrl} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{o.subject}</span>
                        <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m?.name}</span>
                      </span>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* request rail */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Request a session</p>
            {!sent ? (
              <>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">One or two lines about your goal — what you want out of the 45 minutes.</p>
                <div className="mt-3">
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I'm moving into product management and want to sanity-check my first 90 days plan…" aria-label="Note to the mentor" />
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  <Btn variant="primary" disabled={!signedIn || offer.status !== "open" || note.trim().length < 10}
                    onClick={() => { setSent(true); toast("success", `Request sent to ${mentor?.name.split(" ")[0]} — you'll hear back within a week`); }}>
                    Send request
                  </Btn>
                  <Btn variant="secondary" disabled={!signedIn} icon={<MessageSquare size={14} aria-hidden />}
                    onClick={() => openChatWith(offer.mentorId, { label: `About: ${offer.subject}`, to: `/mentorship/${offer.id}` })}>
                    Message {mentor?.name.split(" ")[0]}
                  </Btn>
                </div>
                {!signedIn && <Banner tone="info" title="Sign in first">Mentorship is a member benefit — visitors can browse the offers.</Banner>}
              </>
            ) : (
              <div className="mt-3 flex flex-col items-center gap-2 py-4 text-center">
                <CheckCircle2 size={32} aria-hidden style={{ color: "var(--st-success)" }} />
                <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Request sent</p>
                <p className="max-w-[240px] text-[12px] text-[var(--st-text-2)]">Your note is in {mentor?.name.split(" ")[0]}'s inbox. Mentors confirm within a week — the thread opens in your chat.</p>
                <Btn variant="quiet" size="sm" onClick={() => { setSent(false); setNote(""); }}>Send another</Btn>
              </div>
            )}
          </Card>
          <Card>
            <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>Session policy</p>
            <ul className="mt-2 flex flex-col gap-1.5 text-[12px] leading-relaxed text-[var(--st-text-2)]">
              <li className="flex gap-2"><span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Free for members — mentors volunteer 2–4 sessions a quarter.</li>
              <li className="flex gap-2"><span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />No-shows are flagged by mentors — it affects your community points.</li>
            </ul>
          </Card>
        </div>
      </div>
    </SiteShell>
  );
}

/* =================== DOCUMENTS =================== */

export function DocumentsScreen() {
  const { signedIn, toast, query, documentList, navigate } = useApp();
  const category = query.category ?? "";
  const [gateDoc, setGateDoc] = useState<string | null>(null);
  const [gate, setGate] = useState({ email: "", phone: "", agree: false });
  const [gateError, setGateError] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState<string | null>(null);

  const list = documentList.filter((d) => (!category || d.category === category) && (d.access !== "Admins only"));
  const doc = gateDoc ? documentList.find((d) => d.id === gateDoc) : null;

  const requestDownload = (d: DocumentItem) => {
    if (d.masked) { setGateDoc(d.id); setGate({ email: "", phone: "", agree: false }); setGateError(null); return; }
    setDownloaded(d.id); toast("success", `Downloading ${d.name}`);
  };

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-4">
        <Card className="!p-0" padding="0">
          {list.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-3.5 border-b p-4 last:border-0" style={{ borderColor: "var(--st-border)" }}>
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${d.hue} 40% 42%)` }}>{d.kind}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {/* every listing item links to its own page */}
                  <button type="button" onClick={() => navigate(`/documents/${d.id}`)} className="t-anim truncate font-mono-technical text-left text-[13.5px] font-semibold hover:underline" style={{ color: "var(--st-text)" }}>{d.name}</button>
                  {d.masked && <Pill tone="warning" dot>Verified download</Pill>}
                </div>
                <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{d.category} · {d.size} · updated {d.updated} · {d.downloads.toLocaleString()} downloads</p>
              </div>
              <Pill tone={d.access === "Public" ? "success" : "info"}>{d.access}</Pill>
              <div className="flex shrink-0 items-center gap-1.5">
                <Btn variant="secondary" size="sm" icon={<Download size={13} aria-hidden />} disabled={!signedIn && d.access === "Members only"}
                  onClick={() => requestDownload(d)}>
                  {downloaded === d.id ? "Downloaded" : d.masked ? "Request download" : "Download"}
                </Btn>
                <Btn variant="quiet" size="sm" aria-label={`Open ${d.name} details`} title="Details" icon={<ChevronRight size={14} aria-hidden />} onClick={() => navigate(`/documents/${d.id}`)} />
              </div>
            </div>
          ))}
          {list.length === 0 && (
            <div className="p-6">
              <EmptyState title="No documents" body="Nothing published in this category yet — share minutes, a guide or a form."
                action={signedIn ? <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("document")}>Upload a document</Btn> : undefined} />
            </div>
          )}
        </Card>

        <Banner tone="info" title="Download masking">Documents marked “Verified download” ask for a working email and phone before the file is released — this keeps the donor pack traceable without an account.</Banner>
      </div>

      <Modal open={!!doc} onClose={() => setGateDoc(null)} title="Verified download" description={doc?.name} size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setGateDoc(null)}>Cancel</Btn>
          <Btn variant="primary" disabled={!gate.agree || !gate.email || !gate.phone} onClick={() => {
            if (!/.+@.+\..+/.test(gate.email)) { setGateError("Enter a valid email address"); return; }
            if (gate.phone.replace(/\D/g, "").length < 10) { setGateError("Enter a valid phone number"); return; }
            setGateDoc(null); setDownloaded(doc!.id); toast("success", "Download unlocked — check your inbox");
          }}>Unlock download</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <Banner tone="info">Your contact details are recorded with this download and shared with the document owner (the secretariat).</Banner>
          <Field label="Email address" required htmlFor="gd-email" error={gateError?.includes("email") ? gateError : undefined}>
            <TextInput id="gd-email" type="email" value={gate.email} onChange={(e) => setGate({ ...gate, email: e.target.value })} placeholder="you@example.com" invalid={!!gateError?.includes("email")} />
          </Field>
          <Field label="Phone" required htmlFor="gd-phone" error={gateError?.includes("phone") ? gateError : undefined}>
            <TextInput id="gd-phone" inputMode="tel" value={gate.phone} onChange={(e) => setGate({ ...gate, phone: e.target.value })} placeholder="+880 17xx xxxxxx" className="font-mono-technical" invalid={!!gateError?.includes("phone")} />
          </Field>
          <Checkbox label="I agree that my contact details are shared with the document owner" checked={gate.agree} onChange={(e) => setGate({ ...gate, agree: e.target.checked })} />
        </div>
      </Modal>
    </SiteShell>
  );
}

/* =================== DOCUMENT DETAIL =================== */

/** Every listing item has its own page — the document row links here for
 *  preview meta, traceable download and related files. */
export function DocumentDetailScreen({ id }: { id: string }) {
  const { documentList, signedIn, toast, navigate, toggleSaved, isSaved } = useApp();
  const doc = documentList.find((d) => d.id === id);
  const [downloaded, setDownloaded] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [gate, setGate] = useState({ email: "", phone: "", agree: false });
  const [gateError, setGateError] = useState<string | null>(null);

  if (!doc) {
    return (
      <SiteShell>
        <EmptyState icon={<FileText size={18} />} title="Document not found" body="This file was removed or the link expired."
          action={<Btn variant="primary" size="sm" onClick={() => navigate("/documents")}>Back to documents</Btn>} />
      </SiteShell>
    );
  }

  const owner = doc.ownerId ? memberById(doc.ownerId) : undefined;
  const related = documentList.filter((d) => d.id !== doc.id && d.category === doc.category && d.access !== "Admins only").slice(0, 4);
  const saved = isSaved?.("document", doc.id) ?? false;

  const download = () => {
    if (doc.masked) { setGateOpen(true); return; }
    setDownloaded(true);
    toast("success", `Downloading ${doc.name}`);
  };

  return (
    <SiteShell wide>
      <Crumbs items={[{ label: "Documents", to: "/documents" }, { label: doc.name }]} />
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* header card */}
          <Card>
            <div className="flex flex-wrap items-start gap-4">
              <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[15px] font-bold text-white" style={{ background: `hsl(${doc.hue} 40% 42%)` }}>{doc.kind}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-mono-technical text-[18px] font-bold" style={{ color: "var(--st-text)" }}>{doc.name}</h1>
                  {doc.masked && <Pill tone="warning" dot>Verified download</Pill>}
                </div>
                <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">
                  {doc.category} · {doc.size} · updated {doc.updated} · {doc.downloads.toLocaleString()} downloads
                </p>
              </div>
              <Pill tone={doc.access === "Public" ? "success" : "info"}>{doc.access}</Pill>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Btn variant="primary" size="sm" icon={<Download size={13} aria-hidden />} onClick={download} disabled={!signedIn && doc.access === "Members only"}>
                {downloaded ? "Downloaded" : doc.masked ? "Request download" : "Download"}
              </Btn>
              <Btn variant="secondary" size="sm" icon={<Share2 size={13} aria-hidden />} onClick={() => toast("info", "Share link copied — send it in a message from the chat rail")}>Share</Btn>
              <Btn variant="quiet" size="sm" icon={<Bookmark size={13} aria-hidden />} onClick={() => { toggleSaved?.("document", doc.id); toast(saved ? "info" : "success", saved ? "Removed from your items" : "Saved to your items"); }}>
                {saved ? "Saved" : "Save"}
              </Btn>
            </div>
          </Card>

          {/* about this file */}
          <Card>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>About this document</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--st-text-2)]">
              {doc.origin === "member"
                ? `Shared by ${owner?.name ?? "a member"} — association records stay the single source; this page links back to the owner's profile.`
                : `An official ${doc.category.toLowerCase()} record of the association. Downloads are counted and, for verified files, contact details are recorded so the owner can trace who received the pack.`}
            </p>
            <dl className="mt-3">
              <KeyValue columns={2} items={[
                { k: "File type", v: doc.kind },
                { k: "Category", v: doc.category },
                { k: "Size", v: doc.size },
                { k: "Last updated", v: doc.updated },
              ]} />
            </dl>
          </Card>

          {/* related — data lives on /documents, these are only links */}
          {related.length > 0 && (
            <div>
              <p className="mb-2.5 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>More in {doc.category}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {related.map((d) => (
                  <Card key={d.id} hoverable onClick={() => navigate(`/documents/${d.id}`)} className="flex items-center gap-3 !p-3.5">
                    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[12px] font-bold text-white" style={{ background: `hsl(${d.hue} 40% 42%)` }}>{d.kind}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono-technical text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{d.name}</span>
                      <span className="block text-[11.5px] text-[var(--st-text-2)]">{d.size} · {d.downloads.toLocaleString()} downloads</span>
                    </span>
                    <ChevronRight size={15} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* side rail — owner + policy */}
        <div className="flex flex-col gap-4">
          {owner && (
            <Card hoverable onClick={() => navigate(`/member/${owner.id}`)} className="flex items-center gap-3">
              <Avatar name={owner.name} hue={owner.hue} size={44} src={owner.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{owner.name}</p>
                <p className="truncate text-[11.5px] text-[var(--st-text-2)]">Shared this file</p>
              </div>
              <ChevronRight size={15} aria-hidden className="text-[var(--st-muted)]" />
            </Card>
          )}
          <Card>
            <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>Download policy</p>
            <ul className="mt-2 flex flex-col gap-1.5 text-[12px] leading-relaxed text-[var(--st-text-2)]">
              <li className="flex gap-2"><span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Public files release instantly; members-only files need a signed-in account.</li>
              <li className="flex gap-2"><span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Verified downloads record your email and phone with the owner.</li>
            </ul>
          </Card>
        </div>
      </div>

      {/* verified-download gate (same flow as the list) */}
      <Modal open={gateOpen} onClose={() => setGateOpen(false)} title="Verified download" description={doc.name} size="sm"
        footer={<>
          <Btn variant="quiet" onClick={() => setGateOpen(false)}>Cancel</Btn>
          <Btn variant="primary" disabled={!gate.agree || !gate.email || !gate.phone} onClick={() => {
            if (!/.+@.+\..+/.test(gate.email)) { setGateError("Enter a valid email address"); return; }
            if (gate.phone.replace(/\D/g, "").length < 10) { setGateError("Enter a valid phone number"); return; }
            setGateOpen(false); setDownloaded(true); toast("success", "Download unlocked — check your inbox");
          }}>Unlock download</Btn>
        </>}>
        <div className="flex flex-col gap-3.5">
          <Banner tone="info">Your contact details are recorded with this download and shared with the document owner (the secretariat).</Banner>
          <Field label="Email address" required htmlFor="dd-email" error={gateError?.includes("email") ? gateError : undefined}>
            <TextInput id="dd-email" type="email" value={gate.email} onChange={(e) => setGate({ ...gate, email: e.target.value })} placeholder="you@example.com" invalid={!!gateError?.includes("email")} />
          </Field>
          <Field label="Phone" required htmlFor="dd-phone" error={gateError?.includes("phone") ? gateError : undefined}>
            <TextInput id="dd-phone" inputMode="tel" value={gate.phone} onChange={(e) => setGate({ ...gate, phone: e.target.value })} placeholder="+880 17xx xxxxxx" className="font-mono-technical" invalid={!!gateError?.includes("phone")} />
          </Field>
          <Checkbox label="I agree that my contact details are shared with the document owner" checked={gate.agree} onChange={(e) => setGate({ ...gate, agree: e.target.checked })} />
        </div>
      </Modal>
    </SiteShell>
  );
}

/* =================== SHOP & CART =================== */

/* =================== SHOP + CART DRAWER (cart is a layer, not a page) =================== */
export function ShopScreen() {
  const { addToCart, navigate, cart, toast, productList, query } = useApp();
  const cartOpen = query.cart === "1";
  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  return (
    <SiteShell wide>
      {/* one-row toolbar: cart state + open-cart action live with the grid */}
      <div className="mb-4 flex min-h-11 flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] text-[var(--st-text-2)]">Merch, event tickets, course seats and donations — one checkout for everything.</p>
        <Btn variant={cartCount ? "primary" : "secondary"} size="sm" className="shrink-0" icon={<Gift size={13} aria-hidden />} onClick={() => navigate("/shop?cart=1")}>
          Cart{cartCount > 0 ? ` · ${cartCount}` : ""}
        </Btn>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {productList.map((p) => (
          <Card key={p.id} hoverable onClick={() => navigate(`/shop/${p.id}`)} className="flex flex-col gap-3">
            <div className="grid h-32 place-items-center rounded-[var(--st-radius-ctl)] text-[26px] font-bold text-white" style={{ background: `linear-gradient(135deg, hsl(${p.hue} 42% 46%), hsl(${(p.hue + 30) % 360} 38% 34%))` }}>
              {p.kind === "ticket" ? "🎟" : p.kind === "donation" ? "❤" : p.kind === "digital" ? "⬇" : "🛍"}
            </div>
            <div>
              <h2 className="text-[15px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{p.name}</h2>
              <p className="mt-1 line-clamp-2 text-[13px] text-[var(--st-text-2)]">{p.description}</p>
            </div>
            <div className="mt-auto flex items-center justify-between border-t pt-3" style={{ borderColor: "var(--st-border)" }}>
              <span className="font-mono-technical text-[15px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(p.price)}</span>
              <div className="flex items-center gap-2">
                {p.stock !== "unlimited" && <Pill tone="muted">{p.stock} left</Pill>}
                <Btn variant="secondary" size="sm" onClick={(e) => { e.stopPropagation(); addToCart(p.id); toast("success", "Added to cart"); }}>Add to cart</Btn>
              </div>
            </div>
          </Card>
        ))}
      </div>
      <CartSheet open={cartOpen} onClose={() => navigate("/shop")} />
    </SiteShell>
  );
}

/** Layered cart: a right-side sheet over the shop — review, pay and confirm without losing the page. */
function CartSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cart, removeCartLine, setCartQty, clearCart, checkoutCart, navigate, txnList } = useApp();
  const [method, setMethod] = useState("bKash");
  const [placing, setPlacing] = useState(false);
  const [invoice, setInvoice] = useState<string | null>(null);
  const lines = cart;
  const merch = lines.filter((l) => l.kind === "product");
  const delivery = merch.length ? 120 : 0;
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const total = subtotal + delivery;

  const close = () => { setInvoice(null); onClose(); };

  return (
    <Sheet open={open} onClose={close} title={invoice ? "Payment confirmed" : `Your cart · ${lines.length} line${lines.length === 1 ? "" : "s"}`}
      footer={!invoice && lines.length > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <Btn variant="quiet" size="sm" onClick={clearCart}>Clear</Btn>
          <Btn variant="primary" loading={placing}
            onClick={() => {
              setPlacing(true);
              const before = txnList.length;
              setTimeout(() => {
                checkoutCart(method);
                setPlacing(false);
                setInvoice(`INV-2026-${1200 + before}`);
              }, 700);
            }}>Pay {money(total)}</Btn>
        </div>
      ) : undefined}>
      {invoice ? (
        <div className="flex flex-col items-center py-6 text-center">
          <CheckCircle2 size={40} aria-hidden className="mx-auto" style={{ color: "var(--st-success)" }} />
          <p className="mt-3 text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Payment confirmed</p>
          <p className="mt-1.5 max-w-xs text-[13px]" style={{ color: "var(--st-text-2)" }}>
            Receipt {invoice} is in your payment history. Tickets and course access are already unlocked — physical items post within 5 working days.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Btn variant="secondary" size="sm" onClick={close}>Keep shopping</Btn>
            <Btn variant="primary" size="sm" onClick={() => { close(); navigate("/me?tab=membership&view=payments"); }}>View payment history</Btn>
          </div>
        </div>
      ) : lines.length === 0 ? (
        <EmptyState icon={<Gift size={18} />} title="Your cart is empty" body="Merch, event tickets, course seats and donations land here." action={<Btn variant="primary" size="sm" onClick={close}>Browse the shop</Btn>} />
      ) : (
        <div className="flex flex-col gap-3">
          {lines.map((l) => (
            <div key={l.key} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[16px] font-bold text-white" style={{ background: `hsl(${l.hue ?? 170} 42% 46%)` }}>
                {l.kind === "ticket" ? "🎟" : l.kind === "course" ? "🎓" : l.kind === "donation" ? "❤" : "🛍"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{l.label}</p>
                <p className="text-[11.5px]" style={{ color: "var(--st-text-2)" }}>
                  <Pill tone="muted">{l.kind === "product" ? "Shop" : l.kind === "ticket" ? "Event ticket" : l.kind === "course" ? "Course seat" : "Donation"}</Pill>
                  {l.sub && <span className="ml-1.5">{l.sub}</span>}
                </p>
              </div>
              <span className="flex items-center gap-1">
                <Btn variant="quiet" size="sm" aria-label="Decrease quantity" onClick={() => setCartQty(l.key, l.qty - 1)}>−</Btn>
                <Pill tone="muted">Qty {l.qty}</Pill>
                {l.kind !== "donation" && <Btn variant="quiet" size="sm" aria-label="Increase quantity" onClick={() => setCartQty(l.key, l.qty + 1)}>+</Btn>}
              </span>
              <span className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{money(l.unit * l.qty)}</span>
              <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} onClick={() => removeCartLine(l.key)} aria-label={`Remove ${l.label}`} />
            </div>
          ))}
          <div className="rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            <dl className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[12.5px]"><dt className="text-[var(--st-text-2)]">Subtotal</dt><dd className="font-mono-technical font-semibold" style={{ color: "var(--st-text)" }}>{money(subtotal)}</dd></div>
              <div className="flex justify-between text-[12.5px]"><dt className="text-[var(--st-text-2)]">Delivery {merch.length ? "(merch)" : "(nothing to post)"}</dt><dd className="font-mono-technical font-semibold" style={{ color: "var(--st-text)" }}>{money(delivery)}</dd></div>
              <div className="flex justify-between border-t pt-1.5 text-[14px]" style={{ borderColor: "var(--st-border)" }}><dt className="font-bold" style={{ color: "var(--st-text)" }}>Total</dt><dd className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(total)}</dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["bKash", "Card", "Bank transfer"].map((m) => (
                <button key={m} type="button" onClick={() => setMethod(m)}
                  className="t-anim rounded-full border px-3 py-1.5 text-[12px] font-semibold"
                  style={method === m ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
                  {m}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-[var(--st-muted)]">Receipts land in your payment history — one checkout for shop, tickets, courses & donations.</p>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* =================== PRODUCT DETAIL =================== */

/** Every listing item has its own page — shop cards link here instead of
 *  cramming purchase decisions into a grid tile. */
export function ProductDetailScreen({ id }: { id: string }) {
  const { productList, addToCart, navigate, toast, signedIn, query } = useApp();
  const product = productList.find((p) => p.id === id);
  const cartOpen = query.cart === "1";
  const [added, setAdded] = useState(false);

  if (!product) {
    return (
      <SiteShell>
        <EmptyState icon={<Gift size={18} />} title="Item not found" body="This item sold out or was removed from the shop."
          action={<Btn variant="primary" size="sm" onClick={() => navigate("/shop")}>Back to the shop</Btn>} />
      </SiteShell>
    );
  }

  const KIND_META: Record<Product["kind"], { label: string; note: string; icon: string }> = {
    merch: { label: "Merch", note: "Posted to your address within 5 working days", icon: "🛍" },
    ticket: { label: "Event ticket", note: "QR ticket unlocks instantly after checkout", icon: "🎟" },
    digital: { label: "Digital", note: "Download link unlocks instantly after checkout", icon: "⬇" },
    donation: { label: "Donation", note: "Receipt lands in your payment history — tax deductible", icon: "❤" },
  };
  const meta = KIND_META[product.kind];
  const related = productList.filter((p) => p.id !== product.id && p.kind === product.kind).slice(0, 3);
  const lowStock = product.stock !== "unlimited" && product.stock <= 5;

  const add = (thenOpenCart: boolean) => {
    addToCart(product.id);
    setAdded(true);
    toast("success", `${product.name} added to your cart`);
    if (thenOpenCart) navigate("/shop?cart=1");
  };

  return (
    <SiteShell wide>
      <Crumbs items={[{ label: "Shop", to: "/shop" }, { label: product.name }]} />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* visual + identity */}
          <Card className="overflow-hidden !p-0" padding="0">
            <div className="grid h-56 place-items-center text-[54px] font-bold text-white sm:h-64" style={{ background: `linear-gradient(135deg, hsl(${product.hue} 42% 46%), hsl(${(product.hue + 30) % 360} 38% 34%))` }}>
              {meta.icon}
            </div>
            <div className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{product.name}</h1>
                <Pill tone="accent">{meta.label}</Pill>
                {lowStock && <Pill tone="warning" dot>Only {product.stock} left</Pill>}
              </div>
              <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-[var(--st-text-2)]">{product.description}</p>
            </div>
          </Card>

          {/* what you get */}
          <Card>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Good to know</p>
            <ul className="mt-2 flex flex-col gap-1.5 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
              <li className="flex gap-2"><ShieldCheck size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-success)" }} />{meta.note}.</li>
              <li className="flex gap-2"><Wallet size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-accent)" }} />One checkout covers shop, event tickets, course seats and donations.</li>
              {product.stock === "unlimited"
                ? <li className="flex gap-2"><Package size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-muted)" }} />Always in stock — digital fulfilment, no waiting.</li>
                : <li className="flex gap-2"><Package size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-muted)" }} />{product.stock} in stock right now.</li>}
            </ul>
          </Card>

          {/* related — same-kind items, only links */}
          {related.length > 0 && (
            <div>
              <p className="mb-2.5 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>More {meta.label.toLowerCase()}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {related.map((p) => (
                  <Card key={p.id} hoverable onClick={() => navigate(`/shop/${p.id}`)} className="flex flex-col gap-2 !p-3">
                    <span aria-hidden className="grid h-20 place-items-center rounded-[var(--st-radius-ctl)] text-[24px] font-bold text-white" style={{ background: `linear-gradient(135deg, hsl(${p.hue} 42% 46%), hsl(${(p.hue + 30) % 360} 38% 34%))` }}>
                      {KIND_META[p.kind].icon}
                    </span>
                    <span className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{p.name}</span>
                    <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(p.price)}</span>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* buy rail */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <p className="font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{money(product.price)}</p>
            <p className="mt-1 text-[12px] text-[var(--st-muted)]">{product.kind === "donation" ? "Choose your amount at checkout" : "Including all taxes"}</p>
            <div className="mt-4 flex flex-col gap-2">
              <Btn variant="primary" icon={<Gift size={14} aria-hidden />} onClick={() => add(true)}>
                {product.kind === "donation" ? "Donate now" : "Buy now"}
              </Btn>
              <Btn variant="secondary" onClick={() => add(false)} disabled={added && product.kind === "donation"}>
                {added ? "Add another" : "Add to cart"}
              </Btn>
            </div>
          </Card>
          <Card>
            <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>Why buy from the association shop?</p>
            <ul className="mt-2 flex flex-col gap-1.5 text-[12px] leading-relaxed text-[var(--st-text-2)]">
              <li className="flex gap-2"><span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Every purchase funds alumni programmes — the ledger shows where it goes.</li>
              <li className="flex gap-2"><span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Member-run: stock and fulfilment handled by the chapters, not a warehouse.</li>
            </ul>
            {!signedIn && <Banner tone="info" title="Members only">Sign in to add items to the cart — visitors can browse everything.</Banner>}
          </Card>
        </div>
      </div>
      <CartSheet open={cartOpen} onClose={() => navigate(`/shop/${id}`)} />
    </SiteShell>
  );
}

/* =================== NOTIFICATIONS =================== */

export function NotificationsScreen() {
  const { noticeList, markNoticeRead, markAllNoticesRead, t, navigate, realtimeNotifications } = useApp();
  const [filter, setFilter] = useState<"all" | "unread" | "mentions" | "jobs" | "governance" | "payments">("all");
  const t9 = (k: string) => t(k).text;
  const list = noticeList.filter((n) => {
    if (filter === "unread") return !n.read;
    if (filter === "mentions") return n.kind === "mention" || n.kind === "reply";
    if (filter === "jobs") return n.kind === "job";
    if (filter === "governance") return n.kind === "governance";
    if (filter === "payments") return n.kind === "payment" || n.kind === "rewards";
    return true;
  });

  return (
    <SiteShell wide>
      <PageHead title={t9("notifications.title")} description={t9("notifications.description")}
        action={
          <div className="flex gap-2">
            <Btn variant="secondary" size="sm" onClick={() => navigate("/me?tab=settings&sec=notifications")} icon={<Sliders size={13} aria-hidden />}>Notification settings</Btn>
            <Btn variant="secondary" size="sm" onClick={markAllNoticesRead}>Mark all read</Btn>
          </div>
        } />
      <div className="flex flex-col gap-4">
        {realtimeNotifications && (
          <Banner tone="info" title="Live">
            Realtime events stream in as they happen — job alert matches, invitation accepts, event reminders and minutes land here and in the bell.
          </Banner>
        )}
        <SegTabs ariaLabel="Notification filter" value={filter} onChange={setFilter}
          tabs={[
            { key: "all", label: t9("notifications.all") },
            { key: "unread", label: `${t9("notifications.unread")} (${noticeList.filter((n) => !n.read).length})` },
            { key: "mentions", label: "Mentions" },
            { key: "jobs", label: "Jobs" },
            { key: "governance", label: "Governance" },
            { key: "payments", label: "Payments" },
          ]} />
        <Card className="!p-0" padding="0">
          {list.map((n) => (
            <button key={n.id} type="button" onClick={() => markNoticeRead(n.id)}
              className="t-anim flex w-full items-start gap-3.5 border-b p-4 text-left last:border-0 hover:bg-[var(--st-surface-2)]"
              style={{ borderColor: "var(--st-border)", background: n.read ? undefined : "var(--st-accent-subtle)" }}>
              <Avatar name={n.title.split(" ")[0]} hue={n.hue} size={40} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold" style={{ color: n.read ? "var(--st-text-2)" : "var(--st-text)" }}>{n.title}</p>
                <p className="mt-0.5 text-[13px] text-[var(--st-text-2)]">{n.body}</p>
                <p className="mt-1 flex items-center gap-2 text-[11.5px] text-[var(--st-muted)]">
                  {n.date}
                  <Pill tone="muted">{n.kind}</Pill>
                </p>
              </div>
              {!n.read && <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />}
            </button>
          ))}
          {list.length === 0 && <div className="p-6"><EmptyState icon={<Bell size={18} />} title="Inbox zero" body="You're all caught up. New replies, mentions and governance notices appear here." /></div>}
        </Card>
      </div>
    </SiteShell>
  );
}

/* =================== /me ACCOUNT =================== */

/* =================== MY ACCOUNT — the single account workspace =================== */

/** /me is the single personal workspace. Top-level modes stay compact; each mode
 * exposes its related pages through URL-backed side navigation. */
export function MyAccountScreen() {
  const { currentMember, navigate, noticeList, query, applicationList, txnList, savedList } = useApp();
  const m = currentMember;

  if (!m) return <SiteShell><EmptyState title="Sign in first" body="The account workspace is for signed-in members." action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>} /></SiteShell>;

  const myAppCount = applicationList.filter((a) => a.applicantId === (m?.id ?? "m-009")).length;
  const mySavedCount = savedList.filter((s) => s.memberId === (m?.id ?? "m-009")).length;
  const myTxnCount = txnList.filter((t) => t.memberId === (m?.id ?? "m-009")).length;
  type AccountTab = "profile" | "membership" | "activity" | "settings";
  type AccountView = "overview" | "resume" | "card" | "payments" | "applications" | "saved" | "timeline";
  const tab: AccountTab = (["profile", "membership", "activity", "settings"] as AccountTab[]).includes(query.tab as AccountTab) ? query.tab as AccountTab : "profile";
  const defaults: Record<AccountTab, AccountView | "settings"> = { profile: "overview", membership: "overview", activity: "timeline", settings: "settings" };
  const allowed: Record<AccountTab, string[]> = { profile: ["overview", "resume"], membership: ["overview", "card", "payments"], activity: ["applications", "saved", "timeline"], settings: ["settings"] };
  const view = allowed[tab].includes(query.view) ? query.view as AccountView : defaults[tab];
  const setTab = (next: AccountTab) => navigate(next === "settings" ? "/me?tab=settings" : `/me?tab=${next}&view=${defaults[next]}`);
  const sideItems = tab === "profile" ? [{ key: "overview", label: "Profile" }, { key: "resume", label: "Resume" }]
    : tab === "membership" ? [{ key: "overview", label: "Membership" }, { key: "card", label: "Member card" }, { key: "payments", label: `Payments (${myTxnCount})` }]
    : tab === "activity" ? [{ key: "timeline", label: "Activity" }, { key: "applications", label: `Applications (${myAppCount})` }, { key: "saved", label: `Saved (${mySavedCount})` }]
    : [];

  return (
    <SiteShell wide>
      <p className="text-[13px] text-[var(--st-text-2)]" role="status"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span> · {m.memberType} · {m.points} points ({m.level})</p>
      <Tabs ariaLabel="Account sections" value={tab} onChange={setTab} tabs={[{ key: "profile", label: "Profile" }, { key: "membership", label: "Membership" }, { key: "activity", label: "My activity" }, { key: "settings", label: "Settings" }]} />
      <div className={cx("mt-4 grid grid-cols-1 gap-5", tab === "settings" ? "lg:grid-cols-1" : "lg:grid-cols-[220px_minmax(0,1fr)]")}>
        {tab !== "settings" && <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
          <Card><nav aria-label={`${tab} pages`} className="flex gap-1 overflow-x-auto lg:flex-col">{sideItems.map((item) => <button key={item.key} type="button" aria-current={view === item.key ? "page" : undefined} onClick={() => navigate(`/me?tab=${tab}&view=${item.key}`)} className={cx("flex shrink-0 items-center justify-between rounded-[var(--st-radius-ctl)] px-3 py-2 text-left text-[13px] font-semibold", view === item.key ? "bg-[var(--st-accent-subtle)] text-[var(--st-accent-strong)]" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}>{item.label}</button>)}</nav></Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Notifications</p>
            <div className="mt-2.5 flex flex-col gap-2.5">
              {noticeList.filter((n) => !n.read).slice(0, 4).map((n) => (
                <div key={n.id} className="flex items-start gap-2.5">
                  <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />
                  <span className="flex min-w-0 flex-1 items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{n.title}</span><span className="shrink-0 text-[11.5px] text-[var(--st-muted)]">{n.date}</span></span>
                </div>
              ))}
            </div>
            <Btn variant="ghost-accent" size="sm" className="mt-2.5" onClick={() => navigate("/notifications")}>Open inbox</Btn>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Points & level</p>
            <p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{m.points}</p>
            <Pill tone="accent" dot>{m.level}</Pill>
            <div className="mt-3"><Progress value={Math.min((m.points / 1000) * 100, 100)} /></div>
            <p className="mt-1.5 text-[11.5px] text-[var(--st-muted)]">{Math.max(0, 1000 - (m.points % 1000))} points to the next milestone</p>
            <Btn variant="ghost-accent" size="sm" className="mt-2.5" onClick={() => navigate("/rewards")}>Open Points & awards</Btn>
          </Card>
        </aside>}
        <div className="flex min-w-0 flex-col gap-4">
          {tab === "profile" && view === "overview" && <ProfileTab />}
          {tab === "profile" && view === "resume" && <ResumeTab />}
          {tab === "membership" && view === "overview" && <MembershipTab />}
          {tab === "membership" && view === "card" && <IdCardTab />}
          {tab === "membership" && view === "payments" && <PaymentsTab />}
          {tab === "activity" && view === "timeline" && <ActivityTab />}
          {tab === "activity" && view === "applications" && <MyApplicationsTab />}
          {tab === "activity" && view === "saved" && <SavedBody />}
          {tab === "settings" && <SettingsBody key={query.sec ?? "settings"} initialSection={query.sec} />}
        </div>
      </div>
    </SiteShell>
  );
}

function ProfileTab() {
  const { currentMember, toast, patchMember, navigate, openChatWith, profileScore, experienceList } = useApp();
  const m = currentMember;
  const [sec, setSec] = useState<string>("basics");
  const toggle = (k: string) => setSec((c) => (c === k ? "" : k));
  const [form, setForm] = useState({
    name: m?.name ?? "", headline: m?.headline ?? "", bio: m?.bio ?? "", phone: m?.phone ?? "",
    pronouns: m?.pronouns ?? "", city: m?.city ?? "", skills: (m?.skills ?? []).join(", "),
  });
  const [openToWork, setOpenToWork] = useState(!!m?.openToWork);
  const [willingToMentor, setWillingToMentor] = useState(!!m?.willingToMentor);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: string) => { setForm((f) => ({ ...f, [k]: v })); setDirty(true); };
  const myExp = m ? experienceList.filter((e) => e.memberId === m.id) : [];

  const save = () => {
    if (!m) return;
    if (!form.name.trim() || !form.headline.trim()) { toast("danger", "Name and headline are required"); return; }
    setSaving(true);
    setTimeout(() => {
      patchMember(m.id, {
        name: form.name.trim(), headline: form.headline.trim(), bio: form.bio, phone: form.phone,
        pronouns: form.pronouns || undefined, city: form.city,
        skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
        openToWork, willingToMentor,
      });
      setSaving(false); setDirty(false);
      toast("success", "Profile saved — updates are live on your public profile");
    }, 700);
  };

  if (!m) return null;

  return (
    <div className="flex flex-col gap-3">
      {/* builder header: completeness meter + save state */}
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={m.name} hue={m.hue} size={52} src={m.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</p>
            <p className="truncate text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{m.headline}</p>
          </div>
          <div className="w-full sm:w-44">
            <div className="flex items-baseline justify-between text-[11px] font-semibold" style={{ color: "var(--st-muted)" }}>
              <span>Completeness</span><span className="font-mono-technical">{profileScore.score}%</span>
            </div>
            <Progress value={profileScore.score} tone={profileScore.score > 80 ? "success" : "accent"} />
            {dirty && <p className="mt-1.5"><Pill tone="warning" dot>Unsaved changes</Pill></p>}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Btn variant="primary" loading={saving} disabled={!dirty} onClick={save}>Save changes</Btn>
          {dirty && <Btn variant="quiet" onClick={() => { setForm({ name: m.name, headline: m.headline, bio: m.bio ?? "", phone: m.phone, pronouns: m.pronouns ?? "", city: m.city, skills: (m.skills ?? []).join(", ") }); setDirty(false); }}>Discard</Btn>}
          <Btn variant="secondary" size="sm" onClick={() => navigate(`/member/${m.id}`)}>View public profile</Btn>
          <Btn variant="ghost-accent" size="sm" onClick={() => navigate("/me?tab=profile&view=resume")}>Build resume from this</Btn>
        </div>
      </Card>

      {/* builder sections — accordion: one open, compact */}
      <Accordion title="Basics" hint="Name, headline and about" icon={UserRound} open={sec === "basics"} onToggle={() => toggle("basics")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required htmlFor="pf-name"><TextInput id="pf-name" value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Headline" required htmlFor="pf-headline" hint="Shown under your name everywhere."><TextInput id="pf-headline" value={form.headline} onChange={(e) => set("headline", e.target.value)} /></Field>
          <Field label="About" className="sm:col-span-2" htmlFor="pf-bio"><Textarea id="pf-bio" value={form.bio} onChange={(e) => set("bio", e.target.value)} rows={4} /></Field>
        </div>
      </Accordion>

      <Accordion title="Contact & identity" hint="Phone, pronouns, city" icon={Phone} open={sec === "contact"} onToggle={() => toggle("contact")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" htmlFor="pf-phone" hint="Visible to members only."><TextInput id="pf-phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} className="font-mono-technical" /></Field>
          <Field label="Pronouns" htmlFor="pf-pron"><Select id="pf-pron" value={form.pronouns} onChange={(e) => set("pronouns", e.target.value)}><option value="">Not set</option><option>she/her</option><option>he/him</option><option>they/them</option></Select></Field>
          <Field label="City" htmlFor="pf-city"><TextInput id="pf-city" value={form.city} onChange={(e) => set("city", e.target.value)} /></Field>
        </div>
      </Accordion>

      <Accordion title="Skills & availability" hint={`${(m.skills ?? []).length} skills · work & mentoring`} icon={Sparkles} open={sec === "skills"} onToggle={() => toggle("skills")}>
        <Field label="Skills" htmlFor="pf-skills" hint="Comma separated — powers directory search and job matching.">
          <TextInput id="pf-skills" value={form.skills} onChange={(e) => set("skills", e.target.value)} placeholder="Product design, Figma, Research" />
        </Field>
        <div className="mt-4 flex flex-col gap-3">
          <Toggle label="Open to work — recruiters and members see the green frame" checked={openToWork} onChange={(v) => { setOpenToWork(v); setDirty(true); }} />
          <Toggle label="Willing to mentor — appears in mentorship searches" checked={willingToMentor} onChange={(v) => { setWillingToMentor(v); setDirty(true); }} />
        </div>
      </Accordion>

      <Accordion title={`Experience (${myExp.length})`} hint="Roles build your resume automatically" icon={Briefcase} open={sec === "experience"} onToggle={() => toggle("experience")}
        meta={<Pill tone="muted">Resume</Pill>}>
        {myExp.length === 0 ? (
          <EmptyState icon={<Briefcase size={16} />} title="No roles yet" body="Add your roles on the public profile page — they flow into your resume." action={<Btn variant="secondary" size="sm" onClick={() => navigate(`/member/${m.id}`)}>Add experience</Btn>} />
        ) : (
          <div className="flex flex-col gap-2.5">
            {myExp.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{e.title}</p>
                  <p className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{e.company} · {e.type}</p>
                </div>
                <span className="font-mono-technical text-[11.5px]" style={{ color: "var(--st-muted)" }}>{e.from} – {e.to}</span>
              </div>
            ))}
            <Btn variant="secondary" size="sm" onClick={() => navigate(`/member/${m.id}`)}>Manage experience</Btn>
          </div>
        )}
      </Accordion>

      <Banner tone="info">Completing your profile earns 50 points once. Fields marked members-only stay hidden from the public directory.</Banner>
    </div>
  );
}

function MembershipTab() {
  const { currentMember, toast } = useApp();
  const [renewing, setRenewing] = useState(false);
  const m = currentMember!;
  const conditionCtx = { member: m };
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Current membership</p>
            <p className="mt-1.5 text-[18px] font-bold" style={{ color: "var(--st-text)" }}>{m.plan}</p>
            <p className="text-[13px] text-[var(--st-text-2)]">Member since {m.since} · {m.membershipStatus === "active" ? "renews" : "expires"} {m.expires}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusPill status={m.membershipStatus} />
            <Btn variant={m.membershipStatus === "expiring" ? "primary" : "secondary"} size="sm" loading={renewing} onClick={() => { setRenewing(true); setTimeout(() => { setRenewing(false); toast("success", "Renewal confirmed for 2026–27"); }, 800); }}>
              {m.membershipStatus === "expiring" ? "Renew now" : "Extend membership"}
            </Btn>
          </div>
        </div>
      </Card>
      <Card>
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Plans</p>
        <div className="mt-3 flex flex-col gap-2.5">
          {membershipPlans.map((p) => {
            const result = evalConditions(p.conditions, conditionCtx);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: p.name === m.plan ? "var(--st-accent)" : "var(--st-border)", opacity: result.ok ? 1 : 0.78 }}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{p.name}</p>
                    {p.name === m.plan && <Pill tone="accent">Your plan</Pill>}
                    {p.status === "draft" && <Pill tone="muted">Draft</Pill>}
                    <ConditionPills rules={p.conditions} ctx={conditionCtx} compact />
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[var(--st-text-2)]">{p.description}</p>
                  {!result.ok && p.name !== m.plan && <p className="mt-1 text-[11.5px]" style={{ color: "var(--st-warning)" }}>{conditionBlockCopy(result.failed)}</p>}
                </div>
                <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{p.price}</span>
                {p.name !== m.plan && p.status === "active" && <Btn variant="secondary" size="sm" disabled={!result.ok} onClick={() => toast("info", `Switch to ${p.name} — prorated from today, confirmation lands in your inbox`)}>Switch</Btn>}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function PaymentsTab() {
  const { toast, txnList, invoiceList, currentMember, payInvoice, paymentMethodList } = useApp();
  const [openInvoice, setOpenInvoice] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState("");
  const [otp, setOtp] = useState("");
  const [wallet, setWallet] = useState("");
  const myInvoices = invoiceList.filter((i) => i.memberId === (currentMember?.id ?? "m-009"));
  const dueTotal = myInvoices.filter((i) => i.status !== "paid" && i.status !== "void").reduce((s, i) => s + i.lines.reduce((x, l) => x + l.qty * l.unit, 0), 0);
  const invoice = myInvoices.find((i) => i.id === openInvoice) ?? null;

  const totals = invoice ? { subtotal: invoice.lines.reduce((s, l) => s + l.qty * l.unit, 0), tax: 0 } : { subtotal: 0, tax: 0 };

  const startPay = (kind: string) => {
    setPayMethod(kind);
    setOtp("");
    setWallet(kind === "bKash" || kind === "Nagad" ? "" : "");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <p className="font-mono-technical text-[19px] font-bold" style={{ color: dueTotal > 0 ? "var(--st-warning)" : "var(--st-success)" }}>{money(dueTotal)}</p>
          <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Outstanding <span className="font-normal text-[11px] text-[var(--st-muted)]">· {myInvoices.filter((i) => i.status !== "paid" && i.status !== "void").length} open</span></p>
        </div>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <p className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-text)" }}>{money(txnList.reduce((s, t) => s + (t.status === "paid" ? t.amount : 0), 0))}</p>
          <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--text-2, var(--st-text-2))]">Paid lifetime <span className="font-normal text-[11px] text-[var(--st-muted)]">· {txnList.filter((t) => t.status === "paid").length} receipts</span></p>
        </div>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <p className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-text)" }}>{paymentMethodList.length}</p>
          <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Payment methods <span className="font-normal text-[11px] text-[var(--st-muted)]">· {paymentMethodList.map((m) => m.kind).join(" · ")}</span></p>
        </div>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <p className="font-mono-technical text-[19px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{txnList.filter((t) => t.method === "Points").length}</p>
          <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Point redeems <span className="font-normal text-[11px] text-[var(--st-muted)]">· see Rewards ledger</span></p>
        </div>
      </div>

      {/* invoices */}
      <Card className="!p-0" padding="0">
        <div className="flex items-center justify-between p-4">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Invoices</p>
          <div className="flex gap-2">
            <Btn variant="secondary" size="sm" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "Statement PDF generated — Jan 2024 to Sep 2026")}>Statement</Btn>
            <Btn variant="secondary" size="sm" icon={<Printer size={13} aria-hidden />} onClick={() => toast("success", "Receipts bundle queued — one zip")}>Export receipts</Btn>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left">
            <thead><tr className="border-y" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
              {["Invoice", "Issued", "Due", "Purpose", "Amount", "Status", ""].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {myInvoices.map((iv) => {
                const total = iv.lines.reduce((s, l) => s + l.qty * l.unit, 0);
                return (
                  <tr key={iv.id} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                    <td className="px-4 py-2.5 font-mono-technical text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{iv.number}</td>
                    <td className="px-4 py-2.5 text-[13px]" style={{ color: "var(--st-text-2)" }}>{iv.issued}</td>
                    <td className="px-4 py-2.5 text-[13px]" style={{ color: "var(--st-text-2)" }}>{iv.due}</td>
                    <td className="px-4 py-2.5 text-[13px]" style={{ color: "var(--st-text)" }}>{iv.purpose}</td>
                    <td className="px-4 py-2.5 font-mono-technical text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{money(total)}</td>
                    <td className="px-4 py-2.5"><StatusPill status={iv.status === "paid" ? "paid" : iv.status === "overdue" ? "failed" : iv.status === "sent" ? "pending" : iv.status} /></td>
                    <td className="px-4 py-2.5">
                      <div className="flex gap-1.5">
                        <Btn variant="quiet" size="sm" onClick={() => setOpenInvoice(iv.id)}>View</Btn>
                        {iv.status !== "paid" && iv.status !== "void" && (
                          <Btn variant="primary" size="sm" onClick={() => { setPaying(iv.id); startPay(paymentMethodList.find((m) => m.isDefault)?.kind ?? "bKash"); }}>Pay</Btn>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* transactions */}
      <Card className="!p-0" padding="0">
        <p className="p-4 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Payment history</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead><tr className="border-y" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
              {["Date", "Purpose", "Method", "Amount", "Status", "Invoice"].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {txnList.map((tx) => (
                <tr key={tx.id} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <td className="px-4 py-2.5 text-[13px]" style={{ color: "var(--st-text)" }}>{tx.date}</td>
                  <td className="px-4 py-2.5 text-[13px]" style={{ color: "var(--st-text)" }}>{tx.purpose}</td>
                  <td className="px-4 py-2.5 text-[13px]" style={{ color: "var(--st-text-2)" }}>{tx.method}</td>
                  <td className="px-4 py-2.5 font-mono-technical text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{money(tx.amount)}</td>
                  <td className="px-4 py-2.5"><StatusPill status={tx.status} /></td>
                  <td className="px-4 py-2.5 font-mono-technical text-[12px]" style={{ color: "var(--st-muted)" }}>{tx.invoice}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* invoice detail modal (print-style) */}
      <Modal open={!!invoice} onClose={() => setOpenInvoice(null)} title={`Invoice ${invoice?.number ?? ""}`} description={`${invoice?.purpose ?? ""} · issued ${invoice?.issued ?? ""}`} size="md"
        footer={<>
          <Btn variant="quiet" onClick={() => toast("success", "Invoice PDF download started")}>Download PDF</Btn>
          <Btn variant="quiet" onClick={() => toast("success", "Invoice link copied — send it to your finance team")}>Copy link</Btn>
          {invoice && invoice.status !== "paid" && invoice.status !== "void" && (
            <Btn variant="primary" onClick={() => { setPaying(invoice.id); startPay(paymentMethodList.find((m) => m.isDefault)?.kind ?? "bKash"); setOpenInvoice(null); }}>Pay now</Btn>
          )}
        </>}>
        {invoice && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Riverside University Alumni Association</p>
                <p className="text-[11.5px] text-[var(--st-text-2)]">Alumni House, University Road, Dhaka · office@ruaa.example</p>
              </div>
              <StatusPill status={invoice.status === "paid" ? "paid" : invoice.status === "overdue" ? "failed" : "pending"} />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div><p className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Billed to</p><p className="mt-0.5 text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{currentMember?.name}</p><p className="text-[11.5px] text-[var(--st-text-2)]">{currentMember?.email}</p></div>
              <div><p className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Invoice no.</p><p className="mt-0.5 font-mono-technical text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{invoice.number}</p></div>
              <div><p className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Due date</p><p className="mt-0.5 text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{invoice.due}</p></div>
            </div>
            <table className="w-full text-left">
              <thead><tr className="border-y" style={{ borderColor: "var(--st-border)" }}>
                {["Description", "Qty", "Unit", "Amount"].map((h) => <th key={h} className="py-2 text-[10.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {invoice.lines.map((l) => (
                  <tr key={l.label} className="border-b" style={{ borderColor: "var(--st-border)" }}>
                    <td className="py-2.5 pr-3 text-[13px]" style={{ color: "var(--st-text)" }}>{l.label}</td>
                    <td className="py-2.5 pr-3 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{l.qty}</td>
                    <td className="py-2.5 pr-3 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{money(l.unit)}</td>
                    <td className="py-2.5 font-mono-technical text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{money(l.qty * l.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-auto w-full max-w-[220px]">
              <div className="flex justify-between py-1 text-[12.5px]"><span style={{ color: "var(--st-text-2)" }}>Subtotal</span><span className="font-mono-technical" style={{ color: "var(--st-text)" }}>{money(totals.subtotal)}</span></div>
              <div className="flex justify-between py-1 text-[12.5px]"><span style={{ color: "var(--st-text-2)" }}>Tax ({invoice.taxRate}%)</span><span className="font-mono-technical" style={{ color: "var(--st-text)" }}>{money(totals.tax)}</span></div>
              <div className="flex justify-between border-t py-1.5 text-[13.5px] font-bold" style={{ borderColor: "var(--st-border)" }}><span style={{ color: "var(--st-text)" }}>Total due</span><span className="font-mono-technical" style={{ color: "var(--st-accent-strong)" }}>{money(totals.subtotal + totals.tax)}</span></div>
            </div>
            {invoice.txnId && <p className="text-[11px] text-[var(--st-muted)]">Paid via {invoice.method} · receipt {invoice.txnId}</p>}
          </div>
        )}
      </Modal>

      {/* pay flow modal */}
      <Modal open={!!paying} onClose={() => setPaying(null)} title="Pay invoice" description={`${invoice?.number ?? ""} — ${invoice ? money(invoice.lines.reduce((s, l) => s + l.qty * l.unit, 0)) : ""}`} size="sm">
        {paying && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-2">
              {["bKash", "Nagad", "Card", "Bank transfer"].map((kind) => (
                <button key={kind} type="button" onClick={() => startPay(kind)}
                  className="t-anim flex min-h-[52px] flex-col items-start justify-center gap-0.5 rounded-[var(--st-radius-ctl)] border px-3 py-2 text-left"
                  style={payMethod === kind ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" } : { borderColor: "var(--st-border-strong)" }}>
                  <span className="text-[13px] font-bold" style={{ color: payMethod === kind ? "var(--st-accent-strong)" : "var(--st-text)" }}>{kind}</span>
                  <span className="text-[10.5px] text-[var(--st-muted)]">{kind === "bKash" || kind === "Nagad" ? "mobile wallet" : kind === "Card" ? "Visa · Mastercard" : "direct deposit"}</span>
                </button>
              ))}
            </div>
            {(payMethod === "bKash" || payMethod === "Nagad") && (
              <>
                <Field label={`${payMethod} wallet number`} required>
                  <TextInput value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="01XXXXXXXXX" inputMode="numeric" />
                </Field>
                <Field label="Verification code" hint="4 digits — sent to your wallet">
                  <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="••••"
                    aria-label="Verification code" className="t-anim h-11 w-full rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] px-3 text-center font-mono-technical text-[16px] tracking-[0.4em] focus:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }} />
                </Field>
              </>
            )}
            {payMethod === "Card" && (
              <div className="flex flex-col gap-2.5 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                {paymentMethodList.filter((m) => m.kind === "Card").map((m) => (
                  <p key={m.id} className="flex items-center justify-between text-[13px]"><span className="font-semibold" style={{ color: "var(--st-text)" }}>{m.label}</span><span className="text-[11.5px] text-[var(--st-muted)]">{m.detail}</span></p>
                ))}
                <p className="text-[11.5px] text-[var(--st-muted)]">3-D Secure confirmation appears after you continue.</p>
              </div>
            )}
            {payMethod === "Bank transfer" && (
              <div className="rounded-[var(--st-radius-ctl)] border border-dashed p-3.5" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>Association account</p>
                <p className="mt-1 font-mono-technical text-[12px] text-[var(--st-text-2)]">RUAA Main · City Bank, Gulshan</p>
                <p className="font-mono-technical text-[12px] text-[var(--st-text-2)]">1402 0000 5512 8</p>
                <p className="mt-1.5 text-[11.5px] text-[var(--st-muted)]">Mark the invoice number as reference — reconciliation takes one working day.</p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Btn variant="quiet" onClick={() => setPaying(null)}>Cancel</Btn>
              <Btn variant="primary" disabled={(payMethod === "bKash" || payMethod === "Nagad") && (wallet.length < 11 || otp.length < 4)}
                onClick={() => { payInvoice(paying, payMethod); setPaying(null); }}>
                {payMethod === "Bank transfer" ? "Confirm transfer" : `Pay ${invoice ? money(invoice.lines.reduce((s, l) => s + l.qty * l.unit, 0)) : ""}`}
              </Btn>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function IdCardTab() {
  const { currentMember, toast } = useApp();
  const m = currentMember!;
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Digital member ID card</p>
        <div className="mt-4 flex justify-center">
          <div className="relative w-full max-w-[380px] overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border-strong)", background: "linear-gradient(160deg, var(--st-surface), var(--st-accent-subtle))" }}>
            <div className="flex items-center justify-between border-b p-4" style={{ borderColor: "var(--st-border)" }}>
              <span className="flex items-center gap-2"><GraduationCap size={16} aria-hidden style={{ color: "var(--st-accent)" }} /><span className="text-[12px] font-bold uppercase tracking-wider" style={{ color: "var(--st-text)" }}>RUAA member card</span></span>
              <span className="font-mono-technical text-[11px]" style={{ color: "var(--st-muted)" }}>2026–27</span>
            </div>
            <div className="flex gap-4 p-5">
              <Avatar name={m.name} hue={m.hue} size={72} />
              <div className="min-w-0">
                <p className="text-[17px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{m.name}</p>
                <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{m.headline}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Pill tone="accent">{m.memberType}</Pill>
                  <Pill tone="muted">{m.dept} · {m.batch}</Pill>
                </div>
                <p className="mt-2 font-mono-technical text-[11.5px]" style={{ color: "var(--st-muted)" }}>ID RUAA-{m.id.slice(2).padStart(5, "0")}-{m.batch}</p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t p-4" style={{ borderColor: "var(--st-border)" }}>
              <span className="text-[11px]" style={{ color: "var(--st-muted)" }}>Valid until 14 Sep 2027 · verify at ruaa.org/verify</span>
              <span aria-hidden className="font-mono-technical text-[10px] tracking-widest" style={{ color: "var(--st-muted)" }}>||||||| || ||||</span>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Btn variant="primary" size="sm" icon={<Download size={13} aria-hidden />} onClick={() => toast("success", "ID card downloaded (PDF)")}>Download card</Btn>
          <Btn variant="secondary" size="sm" icon={<Printer size={13} aria-hidden />} onClick={() => toast("info", "Print view opened")}>Print</Btn>
        </div>
      </Card>
      <Banner tone="info">Bulk issuance and expiry refresh run from Site administration → ID cards. Cards auto-refresh after renewal.</Banner>
    </div>
  );
}

function ActivityTab() {
  const { currentMember, navigate } = useApp();
  const mine = activityLog.filter((a) => a.memberId === currentMember?.id);
  return (
    <div className="flex flex-col gap-4">
      <Card className="!p-0" padding="0">
        <div className="p-4"><p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Your activity log</p></div>
        {mine.length === 0 ? <div className="p-6 pt-0"><EmptyState title="No activity yet" body="Profile edits, applications, downloads and votes appear here." /></div> : (
          <div className="flex flex-col">
            {mine.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 border-t px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <Clock size={14} aria-hidden style={{ color: "var(--st-muted)" }} />
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium" style={{ color: "var(--st-text)" }}>{a.action} — <span className="font-mono-technical text-[12px] text-[var(--st-text-2)]">{a.object}</span></span><span className="block text-[11.5px] text-[var(--st-muted)]">{a.date} · IP {a.ip}</span></span>
              </div>
            ))}
          </div>
        )}
      </Card>
      {/* profile visitors live with activity — one tab, one story */}
      <Card>
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Profile visitors (30 days)</p>
        <div className="mt-3 flex flex-col gap-2">
          {profileVisitors.map((v) => {
            const mem = memberById(v.memberId);
            return (
              <button key={v.id} type="button" onClick={() => navigate(`/member/${v.memberId}`)} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                <Avatar name={mem?.name ?? ""} hue={mem?.hue ?? 140} size={36} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{mem?.name}</span><span className="block truncate text-[12px] text-[var(--st-text-2)]">{mem?.headline}</span></span>
                <span className="text-right"><span className="block text-[12px] text-[var(--st-text-2)]">{v.visitedAt}</span>{v.count > 1 && <span className="block text-[11px] text-[var(--st-muted)]">{v.count} views</span>}</span>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function MyApplicationsTab() {
  const { applicationList, navigate, currentMember, jobAlertList, openChatWith, jobList, companyList } = useApp();
  const mine = applicationList.filter((a) => a.applicantId === (currentMember?.id ?? "m-009"));
  return (
    <div className="flex flex-col gap-4">
      <Card className="!p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">My applications · {mine.length} total</p>
          <Btn variant="secondary" size="sm" onClick={() => navigate("/jobs")}>Browse jobs</Btn>
        </div>
        {mine.length === 0 ? (
          <div className="p-6 pt-0"><EmptyState icon={<Briefcase size={18} />} title="No applications yet" body="Apply with your profile and stored CV from any open role." action={<Btn variant="primary" size="sm" onClick={() => navigate("/jobs")}>Browse jobs</Btn>} /></div>
        ) : (
          <div className="flex flex-col">
            {mine.map((a) => {
              const job = jobList.find((x) => x.id === a.jobId);
              const poster = memberById(job?.postedBy ?? "");
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-3 border-t px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
                  <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${companyList.find((c) => c.id === job?.companyId)?.hue ?? 200} 40% 45%)` }}>{companyList.find((c) => c.id === job?.companyId)?.logo ?? "—"}</span>
                  <span className="min-w-0 flex-1">
                    <button type="button" className="block text-left text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }} onClick={() => navigate(`/jobs/${a.jobId}`)}>{job?.subject}</button>
                    <span className="block text-[12px] text-[var(--st-text-2)]">Applied {a.submitted} · {a.cv}</span>
                    {a.interview?.status === "scheduled" && (
                      <span className="mt-1 flex items-center gap-1 text-[11.5px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>
                        <Calendar size={11} aria-hidden /> Interview {a.interview.date} · {a.interview.subject}
                      </span>
                    )}
                    {a.interview?.status === "scheduled" && (
                      <span className="mt-1 flex flex-wrap gap-2">
                        <button type="button" className="t-anim text-[11.5px] font-semibold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => window.open(a.interview?.vcLink, "_blank")}>Join VC room</button>
                        {poster && <button type="button" className="t-anim text-[11.5px] font-semibold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => openChatWith(poster.id, { label: `About application · ${job?.subject}`, to: `/jobs/${a.jobId}` })}>Message poster</button>}
                      </span>
                    )}
                    {a.evaluations && a.evaluations.length > 0 && (
                      <span className="mt-1 block text-[11px] text-[var(--st-muted)]">
                        {a.evaluations.map((e) => `${e.round}: ${e.score}`).join(" · ")}
                      </span>
                    )}
                  </span>
                  <StatusPill status={a.stage} />
                </div>
              );
            })}
          </div>
        )}
      </Card>
      {jobAlertList.length > 0 && (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Active job alerts</p>
            <Btn variant="quiet" size="sm" onClick={() => navigate("/jobs")}>Manage alerts</Btn>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {jobAlertList.map((al) => (
              <Pill key={al.id} tone={al.active ? "accent" : "muted"} dot>{al.name} · {al.frequency}</Pill>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export const __unusedPublic2 = { BadgeCheck, Banknote, Building2, Calendar, ChevronRight, Divider, Eye, FileCheck2, IdCard, Mail, MapPin, Share2, ThumbsUp, TrendingUp, Upload, UserPlus, Video, Wallet, X, pointRules, useMemo };
