"use client";

import React, { useMemo, useState } from "react";
import {
  BadgeCheck, Building2, CheckCircle2, Eye, GraduationCap, Lock, Mail, Phone, ScanSearch, ShieldCheck, UserRound, Users2, X,
} from "lucide-react";
import { SiteShell } from "./site-shell";
import { Banner, Btn, Card, Field, Menu, MenuItem, OtpCells, PasswordInput, Pill, SegTabs, Select, TextInput, cx } from "./ui";
import { useApp } from "./store";
import { BUTEX_LABEL, campuses, DEPT_FULL } from "./data";
import type { RegistrationCheck } from "./types";

/* ============================================================
   Create an account — my.tecnaa.org-parity registration with
   campus-database roll verification (BUTEX-synced records)
   ============================================================ */

type ProfileType = "alumni" | "student";
type PrivacyLevel = "public" | "members" | "connections" | "me";

const PRIVACY_LABEL: Record<PrivacyLevel, string> = {
  public: "Public", members: "All members", connections: "My connections", me: "Only me",
};

function PrivacyMenu({ value, onChange, label }: { value: PrivacyLevel; onChange: (v: PrivacyLevel) => void; label: string }) {
  return (
    <Menu align="end" width={190} trigger={
      <button type="button" className="t-anim flex items-center gap-1 rounded-[var(--st-radius-ctl)] border px-2 py-1 text-[11.5px] font-semibold text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }} aria-label={`Who can see ${label}`}>
        <Eye size={11} aria-hidden /> {PRIVACY_LABEL[value]}
      </button>
    }>
      {(close) => (
        <div className="p-1.5">
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Who can see this field?</p>
          {(Object.keys(PRIVACY_LABEL) as PrivacyLevel[]).map((lv) => (
            <MenuItem key={lv} icon={value === lv ? <CheckCircle2 size={13} aria-hidden /> : <span className="w-[13px]" aria-hidden />} onClick={() => { onChange(lv); close(); }}>
              {PRIVACY_LABEL[lv]}
            </MenuItem>
          ))}
        </div>
      )}
    </Menu>
  );
}

export function RegisterScreen() {
  const { checkRegistration, setPersona, toast, navigate, resultRecords, registrationChecks } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [profileType, setProfileType] = useState<ProfileType>("alumni");
  const [campusId, setCampusId] = useState("c-1");
  const [roll, setRoll] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [check, setCheck] = useState<RegistrationCheck | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("+880");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwShown, setPwShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<{ name: PrivacyLevel; email: PrivacyLevel; phone: PrivacyLevel }>({ name: "public", email: "members", phone: "connections" });

  const campus = campuses.find((c) => c.id === campusId) ?? campuses[0];
  const myChecks = useMemo(() => registrationChecks.filter((c) => c.campusId === campusId).slice(0, 3), [registrationChecks, campusId]);

  const verifyRoll = () => {
    const needle = roll.trim();
    if (!needle) { setError("Enter your roll number first"); return; }
    setVerifying(true);
    setError(null);
    setTimeout(() => {
      const result = checkRegistration(needle, campusId);
      setCheck(result);
      setVerifying(false);
      if (result.found) {
        setName(result.name ?? "");
        toast("success", `Verified against the campus database — ${result.batch} batch, ${result.dept}`);
      } else {
        toast("info", "No matching record yet - you can still continue with manual review");
      }
    }, 900);
  };

  const validEmail = /.+@.+\..+/.test(email);
  const validPhone = phone.replace(/\D/g, "").length >= 10;
  const validPw = password.length >= 6 && password === confirm;

  const advance2 = () => {
    if (!name.trim()) { setError("Enter your full name"); return; }
    if (!validEmail) { setError("Enter a valid email address"); return; }
    if (!validPhone) { setError("Enter a valid phone number"); return; }
    setError(null);
    setStep(2);
  };

  const createAccount = () => {
    if (!validPw) { setError("Passwords must match and be 6+ characters"); setPwShown(true); return; }
    setError(null);
    setStep(3);
    setTimeout(() => {
      setPersona("member");
      toast("success", "Account created — welcome to Riverside Alumni");
      navigate("/onboarding");
    }, 1200);
  };

  return (
    <SiteShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-5">
        {/* head */}
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white shadow-lg" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <GraduationCap size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>Create an account</h1>
            <p className="mt-0.5 text-[13px] text-[var(--st-text-2)]">One account for the directory, jobs, groups and your member card — verified against the campus registry.</p>
          </div>
          <Pill tone="accent" dot><ShieldCheck size={11} aria-hidden className="mr-1" />Roll-verified</Pill>
        </div>

        {/* stepper */}
        <div className="flex items-center gap-2" aria-label="Registration progress">
          {[
            { n: 1, label: "Identity & verification" },
            { n: 2, label: "Security" },
            { n: 3, label: "Done" },
          ].map((s, i) => (
            <React.Fragment key={s.n}>
              <span className={cx("flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold", step >= s.n ? "" : "")}
                style={step >= s.n
                  ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                  : { borderColor: "var(--st-border)", color: "var(--st-muted)" }}>
                <span className="grid h-4 w-4 place-items-center rounded-full font-mono-technical text-[10px] font-bold text-white" style={{ background: step >= s.n ? "var(--st-accent)" : "var(--st-border-strong)" }}>{s.n}</span>
                {s.label}
              </span>
              {i < 2 && <span aria-hidden className="h-px flex-1" style={{ background: "var(--st-border)" }} />}
            </React.Fragment>
          ))}
        </div>

        <Card>
          {/* ---------------- step 1: identity & verification ---------------- */}
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <Field label="Profile type" required hint="Alumni graduated from a Riverside campus; students are currently enrolled.">
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { key: "alumni", label: "Alumni", sub: "Graduated from Riverside", icon: Users2 },
                    { key: "student", label: "Student", sub: "Currently enrolled", icon: UserRound },
                  ] as Array<{ key: ProfileType; label: string; sub: string; icon: React.ElementType }>).map((t) => (
                    <button key={t.key} type="button" onClick={() => setProfileType(t.key)} aria-pressed={profileType === t.key}
                      className={cx("t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-3 text-left", profileType === t.key ? "" : "hover:bg-[var(--st-surface-2)]")}
                      style={profileType === t.key
                        ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }
                        : { borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: profileType === t.key ? "var(--st-accent)" : "var(--st-surface-2)", color: profileType === t.key ? "#fff" : "var(--st-text-2)" }}>
                        <t.icon size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{t.label}</span>
                        <span className="block text-[11.5px] text-[var(--st-text-2)]">{t.sub}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Campus" required htmlFor="reg-campus" hint={`${campus.code} · ${campus.district} · ${campus.students.toLocaleString()} students · batches ${campus.batches[0]}–${campus.batches[campus.batches.length - 1]}`}>
                <Select id="reg-campus" value={campusId} onChange={(e) => { setCampusId(e.target.value); setCheck(null); }}>
                  {campuses.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.district}</option>)}
                </Select>
              </Field>

              {/* roll verification — the campus-database gate */}
              <div className="rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: check?.found ? "var(--st-success)" : "var(--st-border)", background: check?.found ? "var(--st-success-subtle, var(--st-surface-2))" : "var(--st-surface)" }}>
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>
                    <ScanSearch size={14} aria-hidden style={{ color: "var(--st-accent-strong)" }} />
                    Roll verification
                  </p>
                  {check && <Pill tone={check.found ? "success" : "warning"} dot>{check.found ? "Verified" : "Not found"}</Pill>}
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--st-text-2)]">
                  We check your roll against the campus database synced from {BUTEX_LABEL.split(" —")[0]}. Verified rolls unlock the batch wall, transcript card and instant member ID.
                </p>
                <div className="mt-2.5 flex gap-2">
                  <TextInput value={roll} onChange={(e) => { setRoll(e.target.value); setCheck(null); }} placeholder="e.g. 2015/038" className="font-mono-technical" aria-label="Campus roll number" />
                  <Btn variant="secondary" loading={verifying} onClick={verifyRoll}>Verify roll</Btn>
                </div>
                {check && (
                  <div className="anim-pop mt-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: check.found ? "var(--st-success)" : "var(--st-warn, #b45309)" }}>
                    {check.found ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <BadgeCheck size={17} aria-hidden style={{ color: "var(--st-success)" }} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{check.name ?? name} — matched</p>
                          <p className="text-[12px] text-[var(--st-text-2)]">
                            {DEPT_FULL[check.dept ?? ""] ?? check.dept} · {check.batch} intake · CGPA {check.cgpa?.toFixed(2)}
                            {check.graduated ? " · graduated" : " · ongoing"} · checked {check.checkedAt}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5">
                        <X size={16} aria-hidden style={{ color: "var(--st-warn, #b45309)" }} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>No record for “{check.rollNo}” at {campus.shortName}</p>
                          <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--st-text-2)]">
                            The registry may not have your batch synced yet ({resultRecords.length} records published). You can still continue — the verification desk reviews your documents within 2 working days.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {myChecks.length > 1 && (
                  <p className="mt-2 text-[11px] text-[var(--st-muted)]">Recent checks on this campus: {myChecks.map((c) => c.rollNo).join(" · ")}</p>
                )}
              </div>

              {/* name + email + phone with privacy pickers */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>Full name <span aria-hidden style={{ color: "var(--st-warn, #b45309)" }}>*</span></span>
                  <PrivacyMenu value={privacy.name} onChange={(v) => setPrivacy((p) => ({ ...p, name: v }))} label="full name" />
                </div>
                <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="As printed on your marksheet" aria-label="Full name" />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>Email <span aria-hidden style={{ color: "var(--st-warn, #b45309)" }}>*</span></span>
                  <PrivacyMenu value={privacy.email} onChange={(v) => setPrivacy((p) => ({ ...p, email: v }))} label="email" />
                </div>
                <div className="relative">
                  <Mail size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
                  <TextInput value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="you@example.com" className="!pl-9" aria-label="Email address" />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>Phone <span aria-hidden style={{ color: "var(--st-warn, #b45309)" }}>*</span></span>
                  <PrivacyMenu value={privacy.phone} onChange={(v) => setPrivacy((p) => ({ ...p, phone: v }))} label="phone" />
                </div>
                <div className="flex gap-2">
                  <Select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country code" className="w-[110px] shrink-0">
                    <option value="+880">🇧🇩 +880</option>
                    <option value="+91">🇮🇳 +91</option>
                    <option value="+1">🇺🇸 +1</option>
                    <option value="+44">🇬🇧 +44</option>
                    <option value="+61">🇦🇺 +61</option>
                  </Select>
                  <div className="relative flex-1">
                    <Phone size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
                    <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="1711 000009" className="!pl-9 font-mono-technical" aria-label="Phone number" />
                  </div>
                </div>
              </div>

              {error && <Banner tone="danger" title={error}>Fix the field and continue.</Banner>}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-[var(--st-text-2)]">Already registered? <button type="button" className="font-semibold" style={{ color: "var(--st-link)" }} onClick={() => navigate("/login")}>Sign in instead</button></p>
                <Btn variant="primary" onClick={advance2}>Continue</Btn>
              </div>
            </div>
          )}

          {/* ---------------- step 2: security ---------------- */}
          {step === 2 && (
            <div className="flex flex-col gap-4">
              <Field label="Password" required htmlFor="reg-pw" hint="6+ characters. Use a passcode you don't reuse.">
                <PasswordInput id="reg-pw" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              </Field>
              <Field label="Confirm password" required htmlFor="reg-pw2" hint={confirm ? (password === confirm ? "Passwords match." : "Doesn't match yet.") : undefined} error={pwShown && password !== confirm ? "Passwords don't match" : undefined}>
                <PasswordInput id="reg-pw2" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </Field>
              <Banner tone="info" title="What happens next">
                <span className="text-[12.5px] leading-relaxed">
                  {check?.found
                    ? "Your roll is verified — the profile is created instantly with batch, department and CGPA pre-filled from the campus database."
                    : "Your account starts unverified: you'll get full access after the verification desk matches your documents (usually within 2 working days)."}
                  {" "}A six-digit code confirms your phone on first sign-in.
                </span>
              </Banner>
              {error && <Banner tone="danger" title={error}>Fix the passwords and try again.</Banner>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Btn variant="quiet" onClick={() => setStep(1)}>Back</Btn>
                <Btn variant="primary" loading={false} onClick={createAccount} disabled={!password || !confirm}>Create account</Btn>
              </div>
            </div>
          )}

          {/* ---------------- step 3: creating ---------------- */}
          {step === 3 && (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <span aria-hidden className="grid h-14 w-14 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                <CheckCircle2 size={26} />
              </span>
              <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>Creating your account…</p>
              <p className="max-w-sm text-[12.5px] text-[var(--st-text-2)]">Claiming your record, issuing the member ID and preparing onboarding.</p>
            </div>
          )}
        </Card>

        <p className="text-center text-[11.5px] text-[var(--st-muted)]">
          Registration is protected: rolls are checked against the campus database synced from BUTEX result sheets; document review backs everything up.
        </p>
      </div>
    </SiteShell>
  );
}
