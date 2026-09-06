"use client";

import React, { useMemo, useState } from "react";
import { Check, Download, FileText, Share2, Sparkles } from "lucide-react";
import { useApp } from "./store";
import { useAccess, LockChip } from "./access";
import { Avatar, Btn, Card, EmptyState, Pill, Toggle } from "./ui";
import type { Member, ResumeTemplate } from "./types";

/* ============================================================
   Profile-built resume. The profile IS the record — when the
   member enables the resume, their profile data renders as a
   CV in one of three templates, downloads cleanly (browser
   print → PDF), and feeds the CV bank (default template).
   ============================================================ */

export const RESUME_TEMPLATES: { key: ResumeTemplate; label: string; blurb: string; minLevel?: "Bronze" | "Silver" | "Gold" }[] = [
  { key: "classic", label: "Classic", blurb: "Serif headings, quiet rules — the safe choice for formal sectors" },
  { key: "modern", label: "Modern", blurb: "Accent bar, bold titles — tech and design roles", minLevel: "Silver" },
  { key: "compact", label: "Compact", blurb: "One dense page — senior profiles with long histories", minLevel: "Silver" },
];

interface ResumeData {
  member: Member;
  experience: { title: string; company: string; from: string; to: string; type: string; note?: string }[];
  education: { school: string; degree: string; years: string }[];
  skills: string[];
}

function resumeDataFor(member: Member, experience: ResumeData["experience"]): ResumeData {
  return {
    member,
    experience,
    education: [{ school: "Riverside University", degree: `${member.dept} · Class of ${member.batch}`, years: member.batch }],
    skills: member.skills,
  };
}

/* ---------------- download: open a print window with the rendered resume ---------------- */

export function downloadResume(data: ResumeData, template: ResumeTemplate) {
  const m = data.member;
  const exp = data.experience.map((e) => `
    <div class="exp">
      <div class="row"><strong>${e.title}</strong><span>${e.from} – ${e.to}</span></div>
      <div class="dim">${e.company} · ${e.type}</div>
      ${e.note ? `<div class="note">${e.note}</div>` : ""}
    </div>`).join("");
  const edu = data.education.map((e) => `
    <div class="exp">
      <div class="row"><strong>${e.school}</strong><span>${e.years}</span></div>
      <div class="dim">${e.degree}</div>
    </div>`).join("");
  const skills = data.skills.map((s) => `<span class="skill">${s}</span>`).join("");

  const css = {
    classic: `body{font-family:Georgia,'Times New Roman',serif;color:#1a1a1a}h1{font-size:26px;letter-spacing:.5px}h2{font-size:13px;letter-spacing:2px;text-transform:uppercase;border-bottom:1px solid #999;padding-bottom:4px;margin-top:22px}.skill{border:1px solid #999;border-radius:3px}`,
    modern: `body{font-family:-apple-system,'Segoe UI',Arial,sans-serif;color:#111}h1{font-size:24px}h1::after{content:"";display:block;width:64px;height:4px;background:#7c5cd6;margin-top:6px;border-radius:2px}h2{font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#7c5cd6;margin-top:22px}.skill{background:#f0ebfa;color:#5b3fa8}`,
    compact: `body{font-family:Arial,sans-serif;color:#111;font-size:11.5px}h1{font-size:20px}h2{font-size:11px;letter-spacing:1px;text-transform:uppercase;margin-top:14px;margin-bottom:4px}.exp{margin-bottom:6px}.skill{border:1px solid #bbb;font-size:10px}`,
  }[template];

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${m.name} — Resume</title>
  <style>
    @page { margin: 14mm; }
    body { max-width: 720px; margin: 0 auto; padding: 24px; line-height: 1.45; }
    ${css}
    .row{display:flex;justify-content:space-between;gap:12px}
    .dim{color:#666;font-size:12px}
    .note{color:#444;font-size:12px;margin-top:2px}
    .exp{margin-bottom:10px}
    .skills{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
    .skill{padding:2px 8px;border-radius:10px;font-size:11.5px}
    .head{display:flex;gap:16px;align-items:center}
    .meta{color:#666;font-size:12px}
    .headtext{flex:1}
  </style></head><body>
    <div class="head">
      <div class="headtext">
        <h1>${m.name}</h1>
        <div class="meta">${m.headline}</div>
        <div class="meta">${m.city}, ${m.country} · ${m.email} · ${m.phone}</div>
      </div>
    </div>
    ${m.bio ? `<h2>Summary</h2><p>${m.bio}</p>` : ""}
    <h2>Experience</h2>${exp}
    <h2>Education</h2>${edu}
    <h2>Skills</h2><div class="skills">${skills}</div>
    <p class="meta" style="margin-top:26px">References and verified records available through the ${"RUAA"} CV bank.</p>
  </body></html>`;

  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch { /* user can print manually */ } }, 350);
  return true;
}

/* ---------------- the /me?tab=profile&view=resume workspace ---------------- */

export function ResumeTab() {
  const { currentMember, patchMember, toast, experienceList } = useApp();
  const access = useAccess();
  const m = currentMember;
  const [template, setTemplate] = useState<ResumeTemplate>(m?.resume?.template ?? "classic");
  const [enabled, setEnabled] = useState(!!m?.resume?.enabled);

  const myExperience = useMemo(() => (m ? experienceList.filter((e) => e.memberId === m.id).map(({ title, company, from, to, type, note }) => ({ title, company, from, to, type, note })) : []), [experienceList, m]);
  if (!m) return <EmptyState title="Sign in first" body="Your resume builds from your profile." />;

  const data = resumeDataFor(m, myExperience);
  const canPremium = access.can("resume.premium-templates");

  const save = (nextTemplate: ResumeTemplate, nextEnabled: boolean) => {
    patchMember(m.id, { resume: { enabled: nextEnabled, template: nextTemplate, updated: "Just now" } });
    toast("success", nextEnabled
      ? `Resume ${nextEnabled ? "shared in the CV bank" : ""} — the ${RESUME_TEMPLATES.find((t) => t.key === nextTemplate)?.label} template is your default`
      : "Resume saved privately — not shared in the CV bank");
  };

  const pickTemplate = (key: ResumeTemplate) => {
    const t = RESUME_TEMPLATES.find((x) => x.key === key)!;
    if (t.minLevel && !canPremium) return;
    setTemplate(key);
    save(key, enabled);
  };

  const doDownload = () => {
    const ok = downloadResume(data, template);
    if (ok) toast("success", "Resume opened in print view — choose “Save as PDF” to download");
    else toast("danger", "Pop-up blocked — allow pop-ups to download your resume");
  };

  return (
    <div className="flex flex-col gap-4">
      {/* template picker */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Choose a design</p>
            <p className="mt-0.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>Your profile fills it in — experience, education, skills and summary.</p>
          </div>
          {!canPremium && <LockChip label="Modern & Compact need Silver" />}
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {RESUME_TEMPLATES.map((t) => {
            const locked = !!t.minLevel && !canPremium;
            const active = template === t.key;
            return (
              <button key={t.key} type="button" disabled={locked} onClick={() => pickTemplate(t.key)}
                className="t-anim flex flex-col rounded-[var(--st-radius-ctl)] border p-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
                style={{ borderColor: active ? "var(--st-accent)" : "var(--st-border-strong)", background: active ? "var(--st-accent-subtle)" : "var(--st-surface)" }}>
                <span className="flex items-center gap-1.5">
                  {/* mini preview strip */}
                  <span aria-hidden className="flex h-9 w-7 shrink-0 flex-col gap-[3px] rounded-[4px] border p-[3px]" style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)" }}>
                    <span className="h-[3px] rounded-full" style={{ background: t.key === "classic" ? "var(--st-text-2)" : "var(--st-accent)" }} />
                    <span className="h-[2px] rounded-full" style={{ background: "var(--st-border-strong)" }} />
                    <span className="h-[2px] w-2/3 rounded-full" style={{ background: "var(--st-border-strong)" }} />
                    <span className="h-[2px] rounded-full" style={{ background: "var(--st-border-strong)" }} />
                    <span className="h-[2px] w-3/4 rounded-full" style={{ background: "var(--st-border-strong)" }} />
                  </span>
                  <span className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{t.label}{locked && <LockChip />}</span>
                </span>
                <span className="mt-1.5 block text-[11.5px] leading-snug" style={{ color: "var(--st-text-2)" }}>{t.blurb}</span>
                {active && <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold" style={{ color: "var(--st-accent-strong)" }}><Check size={11} aria-hidden /> Default for CV bank</span>}
              </button>
            );
          })}
        </div>
      </Card>

      {/* actions */}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Share in the CV bank</p>
          <p className="mt-0.5 max-w-md text-[12.5px]" style={{ color: "var(--st-text-2)" }}>
            Recruiters searching the CV bank see this resume — your contact details stay masked until you approve a request.
          </p>
        </div>
        <Toggle checked={enabled} onChange={(v) => { setEnabled(v); save(template, v); }} label="Share my profile as a resume" />
      </Card>

      <div className="flex flex-wrap gap-2">
        <Btn variant="primary" icon={<Download size={14} aria-hidden />} onClick={doDownload}>Download resume (PDF)</Btn>
        <Btn variant="secondary" icon={<Share2 size={14} aria-hidden />} onClick={() => save(template, enabled)}>Save as CV bank default</Btn>
      </div>

      {/* live preview */}
      <Card className="!p-0" padding="0">
        <div className="flex items-center justify-between border-b p-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div className="flex items-center gap-2">
            <FileText size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Preview — {RESUME_TEMPLATES.find((t) => t.key === template)?.label}</p>
          </div>
          <Pill tone="muted">Auto-filled from your profile</Pill>
        </div>
        <div className="p-5">
          <ResumePreview data={data} template={template} />
        </div>
      </Card>

      {myExperience.length === 0 && (
        <Card>
          <EmptyState icon={<Sparkles size={18} />} title="Add experience to fill your resume" body="Your roles, education and skills live on your profile — the resume pulls from there."
            action={<Btn variant="secondary" size="sm" onClick={() => window.location.hash = "/me?tab=profile"}>Edit profile</Btn>} />
        </Card>
      )}
    </div>
  );
}

/* in-app preview — a light sketch of the chosen template */
function ResumePreview({ data, template }: { data: ResumeData; template: ResumeTemplate }) {
  const m = data.member;
  const serif = template === "classic";
  return (
    <div className={template === "compact" ? "text-[12px]" : "text-[13px]"} style={{ fontFamily: serif ? "Georgia, 'Times New Roman', serif" : undefined, color: "var(--st-text)" }}>
      <div className="flex items-center gap-4">
        <Avatar name={m.name} hue={m.hue} size={template === "compact" ? 40 : 56} src={m.avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-tight" style={{ fontSize: template === "compact" ? 16 : 19 }}>{m.name}</p>
          <p className="mt-0.5 truncate" style={{ color: "var(--st-text-2)" }}>{m.headline}</p>
          <p className="mt-0.5 truncate text-[11.5px]" style={{ color: "var(--st-muted)" }}>{m.city}, {m.country} · {m.email}</p>
        </div>
        {template === "modern" && <span aria-hidden className="h-12 w-1 rounded-full" style={{ background: "var(--st-accent)" }} />}
      </div>
      {m.bio && <p className="mt-3 leading-relaxed" style={{ color: "var(--st-text-2)" }}>{m.bio}</p>}
      {data.experience.length > 0 && (
        <>
          <p className="mt-4 border-b pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ borderColor: "var(--st-border)", color: template === "modern" ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>Experience</p>
          {data.experience.map((e, i) => (
            <div key={i} className="mt-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-bold">{e.title}</p>
                <p className="shrink-0 font-mono-technical text-[11px]" style={{ color: "var(--st-muted)" }}>{e.from} – {e.to}</p>
              </div>
              <p className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{e.company} · {e.type}</p>
              {e.note && <p className="mt-0.5 text-[11.5px]" style={{ color: "var(--st-muted)" }}>{e.note}</p>}
            </div>
          ))}
        </>
      )}
      <p className="mt-4 border-b pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ borderColor: "var(--st-border)", color: template === "modern" ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>Education</p>
      {data.education.map((e, i) => (
        <div key={i} className="mt-2.5">
          <p className="font-bold">{e.school}</p>
          <p className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{e.degree}</p>
        </div>
      ))}
      <p className="mt-4 border-b pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ borderColor: "var(--st-border)", color: template === "modern" ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>Skills</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {data.skills.map((s) => <Pill key={s} tone={template === "modern" ? "accent" : "muted"}>{s}</Pill>)}
      </div>
    </div>
  );
}
