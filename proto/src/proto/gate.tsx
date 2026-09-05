"use client";

import React, { useState } from "react";
import { EyeOff, GraduationCap, Lock, ShieldCheck, X } from "lucide-react";
import { useApp } from "./store";
import { Btn, Field, SegTabs, TextInput } from "./ui";

/* ============================================================
   Site privacy gates — "restricted" and "masked" private modes.

   RESTRICTED — the classic private site: visitors get a plain
   login wall; nothing else renders.

   MASKED — every layer is masked for visitors: the app renders an
   inert, blurred skeleton (zero real member data in the DOM) with
   a login modal floating above it. Because the real page tree is
   never mounted, a visitor editing the HTML / using devtools
   cannot recover the content — there is nothing to un-hide.
   ============================================================ */

/** Modal sign-in used by the masked gate. The only real form on the page. */
function GateLoginModal({ onClose }: { onClose: () => void }) {
  const { setPersona, toast, site } = useApp();
  const [mode, setMode] = useState<"signin" | "otp">("signin");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const valid = /.+@.+\..+/.test(email);

  const signIn = () => {
    toast("success", `Welcome back — ${site.name} is now unmasked for you`);
    setPersona("member");
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Sign in to reveal content"
      className="anim-pop relative w-[min(420px,calc(100vw-32px))] rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-6 shadow-[var(--st-shadow-lg)]"
      style={{ borderColor: "var(--st-border)" }}>
      <button type="button" aria-label="Close" onClick={onClose}
        className="t-anim absolute right-3.5 top-3.5 grid h-8 w-8 place-items-center rounded-full text-[var(--st-muted)] hover:bg-[var(--st-surface-2)] hover:text-[var(--st-text)]">
        <X size={16} aria-hidden />
      </button>

      <span aria-hidden className="grid h-11 w-11 place-items-center rounded-[12px] text-white"
        style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
        <GraduationCap size={20} />
      </span>
      <h2 className="mt-3 text-[19px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>
        Sign in to reveal {site.name}
      </h2>
      <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>
        This site is private — member content is masked for visitors and only loads after sign-in.
        Members get the directory, feed, jobs, governance and more.
      </p>

      <div className="mt-4">
        <SegTabs ariaLabel="Sign-in method" value={mode}
          tabs={[{ key: "signin", label: "Password" }, { key: "otp", label: "One-time code" }]}
          onChange={(k) => setMode(k as "signin" | "otp")} />
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <Field label="Member email" required htmlFor="mask-email">
          <TextInput id="mask-email" type="email" value={email} placeholder="you@ruaa.example"
            onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {mode === "otp" ? (
          <Field label="6-digit code" required htmlFor="mask-code" hint="Enter the 6-digit code sent to your email">
            <TextInput id="mask-code" value={code} placeholder="••••••" onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </Field>
        ) : (
          <Field label="Password" required htmlFor="mask-pass" hint="Enter your password to continue">
            <TextInput id="mask-pass" type="password" placeholder="••••••••" />
          </Field>
        )}
        <Btn variant="primary" block onClick={signIn}>Sign in & unmask</Btn>
        <p className="text-center text-[11.5px]" style={{ color: "var(--st-muted)" }}>
          Trouble signing in? <a href="#/login" className="font-semibold hover:underline" style={{ color: "var(--st-accent)" }}>Use the full sign-in page</a>
        </p>
      </div>
    </div>
  );
}

/** A neutral skeleton row — intentionally contains NO real data. */
function SkeletonLine({ w, h = 12, pill }: { w: string; h?: number; pill?: boolean }) {
  return (
    <div aria-hidden className={pill ? "mask-shimmer rounded-full" : "mask-shimmer rounded-[6px]"}
      style={{ width: w, height: pill ? h : h }} />
  );
}

/**
 * MASKED GATE — the whole app for visitors when the site is masked.
 * Inert skeleton (safe, data-free) + blur + login modal above.
 */
export function MaskedGate({ wide }: { wide?: boolean }) {
  const { site, navigate } = useApp();
  const [dismissed, setDismissed] = useState(false);

  return (
    <div className="st-surface relative min-h-screen">
      <a href="#main" className="skip-link">Skip to content</a>

      {/* ---------- masked header skeleton ---------- */}
      <header className="sticky top-0 z-30 w-full border-b backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 88%, transparent)" }}>
        <div className="mx-auto flex h-[var(--st-header-h)] max-w-[var(--st-wide-w)] items-center gap-3 px-[var(--st-gutter)] lg:px-6">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <GraduationCap size={19} />
          </span>
          <span className="hidden text-[15px] font-bold sm:block" style={{ color: "var(--st-text)" }}>{site.name}</span>
          <span aria-hidden className="h-6 w-px" style={{ background: "var(--st-border)" }} />
          <div className="hidden items-center gap-2 md:flex" aria-hidden>
            <SkeletonLine w="150px" h={34} pill />
          </div>
          <div className="ml-auto flex items-center gap-2" aria-hidden>
            {[0, 1, 2].map((i) => <SkeletonLine key={i} w="36px" h={36} pill />)}
          </div>
        </div>
      </header>

      {/* ---------- masked body: blurred, inert skeleton ---------- */}
      <main id="main" className="relative" aria-label="Masked content">
        <div className="mx-auto w-full px-[var(--st-gutter)] py-[var(--st-section-gap)] lg:px-6" style={{ maxWidth: wide ? "var(--st-wide-w)" : "var(--st-content-w)" }}>
          <div className="mask-layer select-none" aria-hidden="true">
            {/* fake layout blocks — widths/heights only, zero member data */}
            <div className="rounded-[var(--st-radius-card)] border p-5" style={{ borderColor: "var(--st-border)" }}>
              <div className="flex items-center gap-4">
                <SkeletonLine w="76px" h={76} pill />
                <div className="flex flex-1 flex-col gap-2.5">
                  <SkeletonLine w="62%" h={16} />
                  <SkeletonLine w="40%" h={12} />
                  <SkeletonLine w="78%" h={10} />
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {[0, 1, 2, 3].map((i) => <SkeletonLine key={i} w={`${64 + i * 22}px`} h={22} pill />)}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="flex flex-col gap-5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="rounded-[var(--st-radius-card)] border p-5" style={{ borderColor: "var(--st-border)" }}>
                    <div className="flex items-center gap-3">
                      <SkeletonLine w="40px" h={40} pill />
                      <div className="flex flex-1 flex-col gap-2">
                        <SkeletonLine w="34%" h={12} />
                        <SkeletonLine w="18%" h={9} />
                      </div>
                    </div>
                    <div className="mt-4 flex flex-col gap-2">
                      <SkeletonLine w="96%" h={11} />
                      <SkeletonLine w="88%" h={11} />
                      <SkeletonLine w="71%" h={11} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden flex-col gap-5 lg:flex">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="rounded-[var(--st-radius-card)] border p-4" style={{ borderColor: "var(--st-border)" }}>
                    <SkeletonLine w="52%" h={12} />
                    <div className="mt-3 flex flex-col gap-2">
                      <SkeletonLine w="92%" h={10} />
                      <SkeletonLine w="80%" h={10} />
                      <SkeletonLine w="86%" h={10} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* mask legend — visible above the blur, explains the state */}
          <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--st-section-gap)+8px)] flex justify-center">
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border bg-[var(--st-surface)] px-4 py-2 shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)" }}>
              <EyeOff size={14} aria-hidden style={{ color: "var(--st-accent)" }} />
              <span className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>All layers masked</span>
              <span className="hidden text-[12px] sm:inline" style={{ color: "var(--st-muted)" }}>— member content never loads for visitors</span>
            </div>
          </div>
        </div>

        {/* ---------- login modal above the blur ---------- */}
        {!dismissed && (
          <div className="fixed inset-0 z-[95] flex items-center justify-center p-4"
            style={{ background: "color-mix(in srgb, var(--st-scrim, rgba(0,0,0,0.45)) 55%, transparent)" }}>
            <GateLoginModal onClose={() => setDismissed(true)} />
          </div>
        )}
        {dismissed && (
          <div className="fixed inset-x-0 bottom-6 z-[90] flex justify-center px-4">
            <Btn variant="primary" icon={<Lock size={14} aria-hidden />} onClick={() => setDismissed(false)}>
              Sign in to unmask this site
            </Btn>
          </div>
        )}

        {/* screen-reader / SEO-safe fallback */}
        <p className="sr-only">
          {site.name} is a private community. Content is hidden until you sign in.
          <a href="#/login">Go to the sign-in page</a> or{" "}
          <button type="button" onClick={() => navigate("/login")}>open sign in</button>.
        </p>
      </main>

      {/* ---------- masked footer skeleton ---------- */}
      <footer className="mt-10 border-t" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }} aria-hidden="true">
        <div className="mx-auto flex max-w-[var(--st-wide-w)] flex-wrap items-center justify-between gap-3 px-[var(--st-gutter)] py-4 lg:px-6">
          <div className="flex items-center gap-2">
            <SkeletonLine w="110px" h={12} />
          </div>
          <div className="flex items-center gap-4">
            {[0, 1, 2, 3].map((i) => <SkeletonLine key={i} w={`${56 + i * 10}px`} h={10} />)}
          </div>
        </div>
      </footer>
    </div>
  );
}

/**
 * RESTRICTED GATE — plain private-site wall. No content, no skeleton:
 * just the lock, the pitch and the sign-in.
 */
export function RestrictedGate() {
  const { site, setPersona, navigate, network } = useApp();
  return (
    <div className="st-surface flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-7 shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)" }}>
        <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
          <Lock size={22} />
        </span>
        <h1 className="mt-4 text-[22px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>
          {site.name} is members-only
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>
          This community is private. The directory, feed, governance records and job board are
          available to signed-in members of {network.name} only.
        </p>
        <ul className="mt-4 flex flex-col gap-2 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>
          {["Members-only feed, groups and events", "Searchable alumni directory", "Governance minutes and voting", "Job board from member companies"].map((l) => (
            <li key={l} className="flex items-center gap-2">
              <ShieldCheck size={14} aria-hidden style={{ color: "var(--st-accent)" }} /> {l}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-col gap-2">
          <Btn variant="primary" block onClick={() => setPersona("member")}>Sign in as a member</Btn>
          <Btn variant="secondary" block onClick={() => navigate("/login")}>Use the sign-in page</Btn>
          <Btn variant="quiet" block onClick={() => navigate("/www/join")}>Not a member yet? Join the association</Btn>
        </div>
      </div>
    </div>
  );
}

export const __gateUnused = { ShieldCheck };
