"use client";

import React, { useEffect, useState } from "react";
import { AppProvider, useApp } from "@/proto/store";
import { Router } from "@/proto/router";
import { Toaster } from "@/proto/toaster";
import { Tooltip as Tt } from "@/proto/ui";

function Boot({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 250);
    return () => clearTimeout(t);
  }, []);
  if (!ready) {
    return (
      <div className="grid min-h-screen place-items-center" style={{ background: "var(--st-page)" }}>
        <div className="flex flex-col items-center gap-3">
          <span aria-hidden className="grid h-12 w-12 animate-pulse place-items-center rounded-2xl text-white" style={{ background: "linear-gradient(135deg, #0a66c2, #084f96)" }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/></svg>
          </span>
          <p className="text-[13px] font-semibold text-[var(--st-text-2)]">Riverside Alumni Platform</p>
          <span className="skeleton h-2 w-40" />
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

export default function Page() {
  return (
    <AppProvider>
      <Boot>
        <Router />
        <Toaster />
      </Boot>
    </AppProvider>
  );
}

void Tt;
void useApp;
