"use client";

import React, { useMemo, useState } from "react";
import { Briefcase, CheckCircle2, ClipboardList, FileWarning, Flag, Plus, Users } from "lucide-react";
import { useApp } from "./store";
import { useAccess, FeatureLock } from "./access";
import { Avatar, Btn, Card, EmptyState, Field, KeyValue, Modal, Pill, Select, StatusPill, Textarea } from "./ui";
import { openCreate } from "./create-flows";
import type { Application, ComplianceFlag, Job } from "./types";
import { EntityEditModal } from "./entity-edit";

/* ============================================================
   HR desk — the employer/HR representative workspace.
   One place to post roles, follow applicants and file the
   compliance notes that keep the hiring pool trustworthy
   (flags subtract points from the member's balance).
   ============================================================ */

const STAGE_ORDER: Application["stage"][] = ["submitted", "shortlisted", "interview", "offer", "appointed", "rejected", "withdrawn"];

const COMPLIANCE_REASONS: { value: ComplianceFlag["reason"]; penalty: number; hint: string }[] = [
  { value: "Interview no-show", penalty: 30, hint: "Confirmed and did not attend" },
  { value: "Left role early", penalty: 50, hint: "Quit within weeks or without notice" },
  { value: "Offer declined late", penalty: 15, hint: "Accepted, then backed out late" },
  { value: "Misconduct", penalty: 75, hint: "Behaviour issue on record" },
  { value: "Document issue", penalty: 20, hint: "Papers or claims did not verify" },
];

export function HrDeskGate() {
  /* tabs render their own gate — a locked tab shows the lock, not a broken page */
  const access = useAccess();
  if (!access.can("jobs.hr-desk")) return <FeatureLock feature="jobs.hr-desk" />;
  return <HrDeskBody />;
}

export function HrDeskBody() {
  const { jobList, applicationList, memberList, currentMember, companyList, patchJob, setApplicationStage, complianceFlagList, addComplianceFlag, setComplianceFlagStatus, toast, navigate } = useApp();
  const [openJob, setOpenJob] = useState<string | null>(null);
  const [editJob, setEditJob] = useState<Job | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);

  /* my posts: roles I posted or that belong to my company */
  const myCompanyId = useMemo(() => companyList.find((c) => currentMember && c.name === currentMember.company)?.id, [companyList, currentMember]);
  const myPosts = useMemo(() => jobList.filter((j) => currentMember && (j.postedBy === currentMember.id || (myCompanyId && j.companyId === myCompanyId))), [jobList, currentMember, myCompanyId]);
  const myPostIds = useMemo(() => new Set(myPosts.map((j) => j.id)), [myPosts]);

  const applicantsOf = (jobId: string) => applicationList.filter((a) => a.jobId === jobId).map((a) => ({ ...a, member: memberList.find((m) => m.id === a.applicantId) }));
  const totalApplicants = applicationList.filter((a) => myPostIds.has(a.jobId)).length;
  const interviews = applicationList.filter((a) => myPostIds.has(a.jobId) && a.stage === "interview").length;
  const myFlags = complianceFlagList.filter((f) => currentMember && (f.reporterId === currentMember.id || (myCompanyId && f.companyId === myCompanyId)));

  const advance = (a: Application, dir: 1 | -1) => {
    const i = STAGE_ORDER.indexOf(a.stage);
    const next = STAGE_ORDER[Math.min(STAGE_ORDER.length - 1, Math.max(0, i + dir))];
    if (next === a.stage) return;
    setApplicationStage(a.id, next);
    toast("success", `Applicant moved to ${next}`);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* stat band */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{myPosts.length}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Roles posted</span></Card>
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{totalApplicants}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Applicants</span></Card>
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-text)" }}>{interviews}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">At interview</span></Card>
        <Card className="flex items-baseline gap-2.5"><span className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-warning)"}}>{myFlags.filter((f) => f.status === "active").length}</span><span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--st-text-2)]">Active notes</span></Card>
      </div>

      {/* my roles + inline applicant pipeline */}
      <Card className="!p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div className="flex items-center gap-2">
            <Briefcase size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Roles I manage</p>
          </div>
          <Btn variant="primary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => openCreate("job")}>Post a role</Btn>
        </div>

        {myPosts.length === 0 && (
          <div className="p-6"><EmptyState icon={<Briefcase size={18} />} title="No roles posted yet" body="Post your first role — it appears in the job board and your company page within minutes."
            action={<Btn variant="primary" size="sm" onClick={() => openCreate("job")}>Post a role</Btn>} /></div>
        )}

        {myPosts.map((j) => {
          const apps = applicantsOf(j.id);
          const expanded = openJob === j.id;
          return (
            <div key={j.id} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
              <div className="flex flex-wrap items-center gap-3 p-3.5">
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => navigate(`/jobs/${j.id}`)} className="t-anim text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{j.subject}</button>
                  <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">
                    {companyList.find((c) => c.id === j.companyId)?.name} · deadline {j.deadline} · <span className="font-mono-technical">{j.applications}</span> applicants
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusPill status={j.status === "open" ? "live" : j.status === "closing-soon" ? "expiring" : "closed"} />
                  <Btn variant="secondary" size="sm" onClick={() => setOpenJob(expanded ? null : j.id)}>{expanded ? "Hide applicants" : `Applicants (${apps.length})`}</Btn>
                  <Btn variant="quiet" size="sm" onClick={() => setEditJob(j)}>Edit</Btn>
                </div>
              </div>

              {expanded && (
                <div className="bg-[var(--st-surface-2)] px-3.5 pb-3.5">
                  {apps.length === 0 ? (
                    <EmptyState icon={<Users size={16} />} title="No applicants yet" body="Applications land here as members apply." />
                  ) : apps.map((a) => (
                    <div key={a.id} className="mt-2.5 flex flex-wrap items-center gap-3 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
                      <Avatar name={a.member?.name ?? "Member"} hue={a.member?.hue ?? 140} size={36} src={a.member?.avatarUrl} />
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => navigate(`/member/${a.member?.id}`)} className="t-anim text-[13px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{a.member?.name ?? "Member"}</button>
                        <p className="truncate text-[11.5px] text-[var(--st-text-2)]">{a.member?.headline ?? a.cv} · applied {a.submitted}</p>
                      </div>
                      <Pill tone={a.stage === "appointed" ? "success" : a.stage === "rejected" || a.stage === "withdrawn" ? "danger" : a.stage === "interview" || a.stage === "offer" ? "warning" : "muted"}>{a.stage}</Pill>
                      <div className="flex shrink-0 items-center gap-1">
                        <Btn variant="quiet" size="sm" onClick={() => advance(a, -1)} aria-label={`Move ${a.member?.name} back one stage`}>←</Btn>
                        <Btn variant="secondary" size="sm" onClick={() => advance(a, 1)} icon={<CheckCircle2 size={12} aria-hidden />}>Advance</Btn>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </Card>

      {/* compliance notes */}
      <Card className="!p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div className="flex items-center gap-2">
            <ClipboardList size={15} aria-hidden style={{ color: "var(--st-warning)" }} />
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Compliance notes</p>
          </div>
          <Btn variant="secondary" size="sm" icon={<Flag size={13} aria-hidden />} onClick={() => setFlagOpen(true)}>File a note</Btn>
        </div>
        <p className="px-3.5 pt-3 text-[12px] leading-relaxed text-[var(--st-text-2)]">
          Notes are shared with the association's hiring committee. Active notes subtract points from the member's balance and stay on record —
          dismiss a note and the deduction is already logged; review resolves the case.
        </p>
        {myFlags.length === 0 && (
          <div className="p-6"><EmptyState icon={<FileWarning size={18} />} title="No notes filed" body="When an interview is missed or a role is left early, file a note so other employers can rely on the record." /></div>
        )}
        {myFlags.map((f) => {
          const member = memberList.find((m) => m.id === f.memberId);
          return (
            <div key={f.id} className="flex flex-wrap items-center gap-3 border-t p-3.5" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={member?.name ?? "Member"} hue={member?.hue ?? 140} size={36} src={member?.avatarUrl} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => navigate(`/member/${member?.id}`)} className="t-anim text-[13px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{member?.name ?? "Member"}</button>
                  <Pill tone="warning">{f.reason}</Pill>
                  <StatusPill status={f.status === "active" ? "pending" : f.status === "reviewed" ? "live" : "dismissed"} />
                </div>
                <p className="mt-0.5 text-[12px] text-[var(--st-text-2)]">{f.note}</p>
                <p className="mt-1 text-[11px] text-[var(--st-muted)]">{companyList.find((c) => c.id === f.companyId)?.name} · {f.date} · <span className="font-mono-technical">−{f.pointsPenalty} pts</span></p>
              </div>
              <div className="flex shrink-0 gap-2">
                {f.status === "active" && <Btn variant="secondary" size="sm" onClick={() => { setComplianceFlagStatus(f.id, "reviewed"); toast("success", "Note reviewed — case resolved"); }}>Review</Btn>}
                {f.status !== "dismissed" && <Btn variant="quiet" size="sm" onClick={() => { setComplianceFlagStatus(f.id, "dismissed"); toast("info", "Note dismissed"); }}>Dismiss</Btn>}
              </div>
            </div>
          );
        })}
      </Card>

      <EntityEditModal entity={editJob} title="Edit role" description={editJob ? `${editJob.designation} · ${companyList.find((c) => c.id === editJob.companyId)?.name}` : ""}
        fields={[
          { key: "subject", label: "Role title", required: true, wide: true },
          { key: "description", label: "Description", type: "textarea", wide: true },
          { key: "deadline", label: "Deadline" },
          { key: "status", label: "Status", type: "select", options: ["open", "closing-soon", "closed"] },
        ]}
        onClose={() => setEditJob(null)}
        onSave={(patch) => { if (editJob) { patchJob(editJob.id, patch); toast("success", `Role updated — "${patch.subject ?? editJob.subject}" saved`); setEditJob(null); } }} />

      {flagOpen && <ComplianceModal companyId={myCompanyId ?? companyList[0]?.id ?? "co-05"} onClose={() => setFlagOpen(false)} onSubmit={(v) => { addComplianceFlag(v); setFlagOpen(false); }} />}
    </div>
  );
}

function ComplianceModal({ companyId, onClose, onSubmit }: {
  companyId: string;
  onClose: () => void;
  onSubmit: (v: { memberId: string; companyId: string; reason: ComplianceFlag["reason"]; note: string; pointsPenalty: number }) => void;
}) {
  const { memberList } = useApp();
  const [memberId, setMemberId] = useState("");
  const [reason, setReason] = useState<ComplianceFlag["reason"]>("Interview no-show");
  const [note, setNote] = useState("");
  const chosen = COMPLIANCE_REASONS.find((r) => r.value === reason)!;
  const member = memberList.find((m) => m.id === memberId);

  return (
    <Modal open onClose={onClose} title="File a compliance note" description="Notes are visible to the hiring committee. Active notes subtract points from the member's balance." size="sm"
      footer={<>
        <Btn variant="quiet" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" disabled={!memberId || !note.trim()} onClick={() => onSubmit({ memberId, companyId, reason, note: note.trim(), pointsPenalty: chosen.penalty })}>
          File note (−{chosen.penalty} pts)
        </Btn>
      </>}>
      <div className="flex flex-col gap-3.5">
        <Field label="Member" required htmlFor="cf-member" hint="Search the directory — type a name">
          <Select id="cf-member" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">Choose a member…</option>
            {memberList.filter((m) => m.status === "active").map((m) => <option key={m.id} value={m.id}>{m.name} — {m.headline}</option>)}
          </Select>
        </Field>
        {member && (
          <KeyValue columns={2} items={[
            { k: "Level", v: member.level },
            { k: "Points", v: member.points.toLocaleString(), mono: true },
          ]} />
        )}
        <Field label="Reason" htmlFor="cf-reason" hint={chosen.hint}>
          <Select id="cf-reason" value={reason} onChange={(e) => setReason(e.target.value as ComplianceFlag["reason"])}>
            {COMPLIANCE_REASONS.map((r) => <option key={r.value} value={r.value}>{r.value} (−{r.penalty} pts)</option>)}
          </Select>
        </Field>
        <Field label="What happened" required htmlFor="cf-note" hint="Facts only — the member can respond through support">
          <Textarea id="cf-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Confirmed for the 10:00 panel, did not join and did not reply to two follow-ups." />
        </Field>
      </div>
    </Modal>
  );
}
