"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, Pill, Progress, TextInput, Toggle, cx, inputBase } from "./ui";
import { PhotoUploadModal } from "./media";

const GOALS = [
  { key: "network", label: "Find batchmates & grow my network" },
  { key: "jobs", label: "Hire or get hired through the job board" },
  { key: "mentor", label: "Mentor or find a mentor" },
  { key: "volunteer", label: "Volunteer for the association" },
  { key: "governance", label: "Follow & take part in governance" },
  { key: "fundraise", label: "Support causes & fundraising" },
];

const SUGGESTED_SKILLS = ["Product design", "Figma", "Accessibility", "Research", "SQL", "Python", "Cloud architecture", "Leadership", "Public speaking", "Project management"];

const STEPS = [
  { key: "welcome", label: "Welcome" },
  { key: "basics", label: "Basics" },
  { key: "education", label: "Education & work" },
  { key: "skills", label: "Skills & interests" },
  { key: "photo", label: "Photo" },
  { key: "privacy", label: "Privacy & alerts" },
  { key: "done", label: "All set" },
] as const;

export function OnboardingScreen() {
  const { currentMember, patchMember, navigate, toast, profileScore, finishOnboarding, setOnboardedStep, setNotifPref, notifPrefs, locale } = useApp();
  const [step, setStep] = useState(0);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [goals, setGoals] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>(currentMember?.skills ?? []);
  const [skillDraft, setSkillDraft] = useState("");
  const [privacy, setPrivacy] = useState({ discoverable: true, showEmail: false, showPhone: false });
  const [channels, setChannels] = useState({ inApp: true, push: true, email: true, sms: false, whatsapp: false });
  const m = currentMember;

  const [form, setForm] = useState({
    name: m?.name ?? "", headline: m?.headline ?? "", city: m?.city ?? "", pronouns: m?.pronouns ?? "",
    batch: m?.batch ?? "", dept: m?.dept ?? "", company: m?.company === "—" ? "" : m?.company ?? "", roleTitle: m?.roleTitle === "—" ? "" : m?.roleTitle ?? "",
    bio: m?.bio ?? "",
  });

  const bn = locale === "bn";
  const t = (en: string, bnn: string) => (bn ? bnn : en);

  const stepValid = useMemo(() => {
    if (step === 1) return form.name.trim().length > 1 && form.headline.trim().length > 3;
    if (step === 2) return form.batch.trim().length > 0 && form.dept.trim().length > 0;
    if (step === 3) return skills.length >= 1;
    return true;
  }, [step, form, skills]);

  const next = () => {
    if (step === 1) {
      patchMember(m!.id, { name: form.name.trim(), headline: form.headline.trim(), city: form.city.trim(), pronouns: form.pronouns.trim() || undefined, bio: form.bio.trim() || undefined });
      setOnboardedStep("basics");
    }
    if (step === 2) {
      patchMember(m!.id, { batch: form.batch.trim(), dept: form.dept.trim(), company: form.company.trim() || "—", roleTitle: form.roleTitle.trim() || "—" });
      setOnboardedStep("education");
    }
    if (step === 3) {
      patchMember(m!.id, { skills });
      setOnboardedStep("skills");
    }
    if (step === 4) setOnboardedStep("photo");
    if (step === 5) {
      setNotifPref("messages", "in-app", channels.inApp);
      setNotifPref("messages", "push", channels.push);
      setNotifPref("messages", "email", channels.email);
      setNotifPref("messages", "sms", channels.sms);
      setNotifPref("messages", "whatsapp", channels.whatsapp);
      setOnboardedStep("privacy");
      finishOnboarding();
    }
    if (step === 6) { navigate("/"); return; }
    setStep((s) => Math.min(6, s + 1));
    window.scrollTo({ top: 0 });
  };

  const back = () => { setStep((s) => Math.max(0, s - 1)); window.scrollTo({ top: 0 }); };

  const toggleGoal = (k: string) => setGoals((g) => (g.includes(k) ? g.filter((x) => x !== k) : [...g, k]));
  const toggleSkill = (s: string) => setSkills((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]));
  const addSkill = () => {
    const s = skillDraft.trim();
    if (s && !skills.includes(s)) setSkills((list) => [...list, s]);
    setSkillDraft("");
  };

  if (!m) {
    return (
      <div className="st-surface grid min-h-screen place-items-center p-6">
        <Btn variant="primary" onClick={() => navigate("/login")}>Sign in to start onboarding</Btn>
      </div>
    );
  }

  return (
    <div className="st-surface min-h-screen">
      {/* progress header */}
      <div className="sticky top-0 z-30 border-b backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 92%, transparent)" }}>
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 lg:px-6">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[9px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <Sparkles size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{t("Set up your profile", "প্রোফাইল সেটআপ")}</p>
            <div className="mt-1.5 flex items-center gap-2">
              <Progress value={((step + 1) / STEPS.length) * 100} />
              <span className="shrink-0 text-[11px] font-semibold text-[var(--st-muted)]">{step + 1}/{STEPS.length}</span>
            </div>
          </div>
          <button type="button" className="text-[12px] font-semibold text-[var(--st-muted)] hover:text-[var(--st-text)]" onClick={() => { toast("info", "You can finish this anytime from your profile"); navigate("/"); }}>
            {t("Skip for now", "পরে করব")}
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-8 lg:grid-cols-[1fr_240px] lg:px-6">
        <div className="min-w-0">
          {/* step chips */}
          <div className="mb-5 flex flex-wrap gap-1.5">
            {STEPS.map((s, i) => (
              <span key={s.key} className={cx("rounded-full px-2.5 py-1 text-[11px] font-semibold")}
                style={i < step ? { background: "var(--st-success-subtle, rgba(22,163,74,.12))", color: "var(--st-success)" }
                  : i === step ? { background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                    : { background: "var(--st-surface-2)", color: "var(--st-muted)" }}>
                {i < step ? "✓ " : ""}{s.label}
              </span>
            ))}
          </div>

          {step === 0 && (
            <section aria-labelledby="ob-welcome">
              <h1 id="ob-welcome" className="text-[24px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>
                {t(`Welcome, ${m.name.split(" ")[0]}!`, `স্বাগতম, ${m.name.split(" ")[0]}!`)}
              </h1>
              <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--st-text-2)]">
                {t("Let's set up your profile so batchmates can find you and you can use everything the association offers. It takes about two minutes.",
                  "প্রোফাইল সম্পূর্ণ করুন যাতে ব্যাচমেটরা আপনাকে খুঁজে পায়। মাত্র দুই মিনিট লাগবে।")}
              </p>
              <p className="mt-6 text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{t("What brings you here?", "আপনি কী জন্য এসেছেন?")}</p>
              <div className="mt-2.5 flex flex-col gap-2">
                {GOALS.map((g) => (
                  <button key={g.key} type="button" onClick={() => toggleGoal(g.key)}
                    className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] border px-3.5 text-left text-[13.5px] font-semibold"
                    style={goals.includes(g.key)
                      ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                      : { borderColor: "var(--st-border-strong)", color: "var(--st-text)" }}>
                    <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border"
                      style={goals.includes(g.key) ? { background: "var(--st-accent)", borderColor: "var(--st-accent)", color: "#fff" } : { borderColor: "var(--st-border-strong)" }}>
                      {goals.includes(g.key) ? <CheckCircle2 size={13} /> : null}
                    </span>
                    {g.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {step === 1 && (
            <section aria-labelledby="ob-basics">
              <h1 id="ob-basics" className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{t("The basics", "মৌলিক তথ্য")}</h1>
              <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">{t("This is what people see first — make the headline say what you actually do.", "এটাই সবাই প্রথমে দেখবে।")}</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block sm:col-span-2"><span className="mb-1.5 block text-[12.5px] font-semibold">Name</span>
                  <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-11" /></label>
                <label className="block sm:col-span-2"><span className="mb-1.5 block text-[12.5px] font-semibold">Headline</span>
                  <TextInput value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} placeholder="e.g. Product designer at Northbridge · CSE '15" className="h-11" /></label>
                <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">City</span>
                  <TextInput value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="h-11" /></label>
                <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">Pronouns (optional)</span>
                  <TextInput value={form.pronouns} onChange={(e) => setForm({ ...form, pronouns: e.target.value })} placeholder="she/her, he/him…" className="h-11" /></label>
                <label className="block sm:col-span-2"><span className="mb-1.5 block text-[12.5px] font-semibold">About (a sentence or two)</span>
                  <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={cx(inputBase, "resize-none py-2.5")} />
                </label>
              </div>
            </section>
          )}

          {step === 2 && (
            <section aria-labelledby="ob-edu">
              <h1 id="ob-edu" className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{t("Education & work", "শিক্ষা ও কাজ")}</h1>
              <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">{t("Your batch and department power the directory filters and batch leaderboards.", "ব্যাচ ও ডিপার্টমেন্ট ডিরেক্টরি ফিল্টারে ব্যবহৃত হবে।")}</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">Batch year</span>
                  <TextInput value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} placeholder="2015" className="h-11" /></label>
                <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">Department</span>
                  <TextInput value={form.dept} onChange={(e) => setForm({ ...form, dept: e.target.value })} placeholder="CSE" className="h-11" /></label>
                <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">Current company</span>
                  <TextInput value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Northbridge Digital" className="h-11" /></label>
                <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">Role title</span>
                  <TextInput value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} placeholder="Senior Product Designer" className="h-11" /></label>
              </div>
            </section>
          )}

          {step === 3 && (
            <section aria-labelledby="ob-skills">
              <h1 id="ob-skills" className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{t("Skills & interests", "দক্ষতা ও আগ্রহ")}</h1>
              <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">{t("Skills drive job matches and mentorship suggestions. Add at least one.", "দক্ষতা জব ম্যাচ ও মেন্টরশিপ সাজেশনে ব্যবহৃত হয়।")}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {skills.map((s) => (
                  <button key={s} type="button" onClick={() => toggleSkill(s)} className="t-anim rounded-full px-3 py-1.5 text-[12.5px] font-semibold"
                    style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }} aria-label={`Remove ${s}`}>
                    {s} ×
                  </button>
                ))}
              </div>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addSkill(); }}>
                <TextInput value={skillDraft} onChange={(e) => setSkillDraft(e.target.value)} placeholder="Add a skill and press Enter" className="h-11" />
                <Btn variant="secondary" onClick={addSkill}>Add</Btn>
              </form>
              <p className="mt-5 text-[12px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>{t("Suggested for your profile", "আপনার জন্য সাজেস্টেড")}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SUGGESTED_SKILLS.filter((s) => !skills.includes(s)).map((s) => (
                  <button key={s} type="button" onClick={() => toggleSkill(s)} className="t-anim rounded-full border px-3 py-1.5 text-[12.5px] font-semibold"
                    style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
                    + {s}
                  </button>
                ))}
              </div>
            </section>
          )}

          {step === 4 && (
            <section aria-labelledby="ob-photo">
              <h1 id="ob-photo" className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{t("Add a photo", "ছবি যোগ করুন")}</h1>
              <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">{t("Profiles with photos get 7× more profile views. You can zoom and rotate after choosing.", "ছবি থাকলে প্রোফাইল ভিউ বহুগুণ বাড়ে।")}</p>
              <div className="mt-6 flex flex-col items-center gap-4">
                <button type="button" onClick={() => setPhotoOpen(true)} className="t-anim group relative rounded-full" aria-label="Upload profile photo">
                  <Avatar name={m.name} hue={m.hue} size={132} src={m.avatarUrl} />
                  <span className="absolute inset-0 grid place-items-center rounded-full text-[12px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100"
                    style={{ background: "rgba(15,23,42,.45)" }}>{m.avatarUrl ? "Change" : "Upload"}</span>
                </button>
                <Btn variant="primary" onClick={() => setPhotoOpen(true)}>{m.avatarUrl ? "Change photo" : "Upload photo"}</Btn>
                {m.avatarUrl && <Pill tone="success" dot>{t("Photo set — +25 points", "ছবি সেট — +25 পয়েন্ট")}</Pill>}
              </div>
            </section>
          )}

          {step === 5 && (
            <section aria-labelledby="ob-privacy">
              <h1 id="ob-privacy" className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{t("Privacy & alerts", "প্রাইভেসি ও অ্যালার্ট")}</h1>
              <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">{t("Choose who can reach you and how. You can change everything later in Settings.", "পরে সেটিংস থেকে সব বদলাতে পারবেন।")}</p>
              <div className="mt-5 flex flex-col gap-2">
                <Toggle label="Let batchmates discover me in People you may know" checked={privacy.discoverable} onChange={(v) => setPrivacy({ ...privacy, discoverable: v })} />
                <Toggle label="Show my email on my profile" checked={privacy.showEmail} onChange={(v) => setPrivacy({ ...privacy, showEmail: v })} />
                <Toggle label="Show my phone on my profile" checked={privacy.showPhone} onChange={(v) => setPrivacy({ ...privacy, showPhone: v })} />
              </div>
              <p className="mt-6 text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{t("How should we notify you about messages?", "মেসেজের নোটিফিকেশন কীভাবে পাবেন?")}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {(Object.keys(channels) as (keyof typeof channels)[]).map((ch) => (
                  <button key={ch} type="button" onClick={() => setChannels({ ...channels, [ch]: !channels[ch] })}
                    className="t-anim rounded-full border px-3 py-1.5 text-[12.5px] font-semibold capitalize"
                    style={channels[ch]
                      ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }
                      : { borderColor: "var(--st-border-strong)", color: "var(--st-muted)" }}>
                    {ch === "inApp" ? "In app" : ch === "whatsapp" ? "WhatsApp" : ch}
                  </button>
                ))}
              </div>
            </section>
          )}

          {step === 6 && (
            <section aria-labelledby="ob-done" className="text-center">
              <span aria-hidden className="mx-auto grid h-16 w-16 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent)" }}>
                <CheckCircle2 size={30} />
              </span>
              <h1 id="ob-done" className="mt-4 text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{t("You're all set!", "সব রেডি!")}</h1>
              <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-[var(--st-text-2)]">
                {t("Your profile is complete, your goals are saved, and +100 points landed in your account. The community is one tap away.",
                  "আপনার প্রোফাইল সম্পূর্ণ, +100 পয়েন্ট যোগ হয়েছে।")}
              </p>
              <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-2">
                <div className="flex min-w-0 items-baseline justify-between gap-2 rounded-[var(--st-radius-card)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[11px] font-semibold text-[var(--st-muted)]">Profile</p>
                  <p className="font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{profileScore.score}%</p>
                </div>
                <div className="flex min-w-0 items-baseline justify-between gap-2 rounded-[var(--st-radius-card)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[11px] font-semibold text-[var(--st-muted)]">Skills</p>
                  <p className="font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{skills.length}</p>
                </div>
                <div className="flex min-w-0 items-baseline justify-between gap-2 rounded-[var(--st-radius-card)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="text-[11px] font-semibold text-[var(--st-muted)]">Points</p>
                  <p className="font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-accent-strong)" }}>+100</p>
                </div>
              </div>
              <div className="mt-7 flex flex-wrap justify-center gap-2">
                <Btn variant="primary" onClick={next}>{t("Go to my feed", "ফিডে যান")}</Btn>
                <Btn variant="secondary" onClick={() => navigate("/rewards")}>{t("See rewards", "রিওয়ার্ড দেখুন")}</Btn>
                <Btn variant="quiet" onClick={() => navigate("/directory")}>{t("Find batchmates", "ব্যাচমেট খুঁজুন")}</Btn>
              </div>
            </section>
          )}

          {/* footer nav */}
          {step < 6 && (
            <div className="mt-8 flex items-center justify-between gap-3 border-t pt-5" style={{ borderColor: "var(--st-border)" }}>
              <Btn variant="quiet" icon={<ChevronLeft size={15} />} disabled={step === 0} onClick={back}>Back</Btn>
              <Btn variant="primary" disabled={!stepValid} onClick={next}>
                {step === 5 ? "Finish setup" : "Continue"} <ChevronRight size={15} />
              </Btn>
            </div>
          )}
        </div>

        {/* side completeness meter */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-[var(--st-radius-card)] border p-4" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
            <p className="text-[12px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>Profile completeness</p>
            <div className="mt-2 flex items-center gap-2">
              <Progress value={profileScore.score} tone={profileScore.score >= 85 ? "success" : "accent"} />
              <span className="text-[12px] font-bold" style={{ color: "var(--st-text)" }}>{profileScore.score}%</span>
            </div>
            <ul className="mt-3 flex flex-col gap-1.5">
              {profileScore.missing.slice(0, 6).map((miss) => (
                <li key={miss.key} className="text-[12px] text-[var(--st-text-2)]">• {miss.label}</li>
              ))}
              {profileScore.missing.length === 0 && <li className="text-[12px] font-semibold" style={{ color: "var(--st-success)" }}>Everything's filled in ✓</li>}
            </ul>
            <p className="mt-4 border-t pt-3 text-[11.5px] leading-relaxed text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>
              Complete profiles rank higher in search, unlock mentorship, and earn points.
            </p>
          </div>
        </aside>
      </div>

      <PhotoUploadModal open={photoOpen} onClose={() => setPhotoOpen(false)} kind="avatar" />
    </div>
  );
}
