"use client";

import React from "react";
import { CheckCircle2, Info, AlertTriangle, X } from "lucide-react";
import { useApp } from "./store";
import { cx } from "./ui";

export function Toaster() {
  const { toasts } = useApp();
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed bottom-[148px] right-4 z-[200] flex flex-col gap-2 md:bottom-24 md:right-6">
      {/* sits above the mobile bottom nav + chat launcher, and above the desktop chat launcher */}
      {toasts.map((t) => {
        const icon = t.tone === "success" ? <CheckCircle2 size={15} /> : t.tone === "danger" ? <AlertTriangle size={15} /> : <Info size={15} />;
        const color = t.tone === "success" ? "var(--st-success)" : t.tone === "danger" ? "var(--st-danger)" : "var(--st-accent)";
        return (
          <div key={t.id} className="anim-pop pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] p-3.5 shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)" }}>
            <span aria-hidden className="mt-0.5 shrink-0" style={{ color }}>{icon}</span>
            <p className="min-w-0 flex-1 text-[13px] font-medium" style={{ color: "var(--st-text)" }}>{t.text}</p>
          </div>
        );
      })}
    </div>
  );
}

export default Toaster;
