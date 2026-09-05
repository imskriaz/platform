"use client";

import React, { useEffect, useRef } from "react";
import { ExternalLink, Megaphone } from "lucide-react";
import { useApp } from "./store";
import { cx } from "./ui";
import type { AdPlacement } from "./types";

/* Sponsored placement card — one ad renders per placement per view.
 * Impressions register on mount; clicks navigate and register. */

export function AdSlot({ placement, compact = false, className }: { placement: AdPlacement; compact?: boolean; className?: string }) {
  const { adsForPlacement, registerAdEvent, navigate } = useApp();
  const seen = useRef<Set<string>>(new Set());
  const ads = adsForPlacement(placement);
  const ad = ads[0];

  useEffect(() => {
    if (ad && !seen.current.has(ad.id)) {
      seen.current.add(ad.id);
      registerAdEvent(ad.id, "impression");
    }
  }, [ad?.id, registerAdEvent]);

  if (!ad) return null;

  const go = () => {
    registerAdEvent(ad.id, "click");
    navigate(ad.ctaTarget);
  };

  return (
    <section aria-label="Sponsored" className={cx("overflow-hidden rounded-[var(--st-radius-card)] border", className)}
      style={{ borderColor: "var(--st-border)", background: `linear-gradient(135deg, hsl(${ad.hue} 55% 42% / 0.08), var(--st-surface))` }}>
      {!compact && (
        <div className="flex items-center gap-2 border-b px-3.5 py-2" style={{ borderColor: "var(--st-border)" }}>
          <Megaphone size={12} aria-hidden style={{ color: "var(--st-accent)" }} />
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Sponsored · {ad.advertiser}</p>
          <button type="button" onClick={go} className="t-anim ml-auto flex items-center gap-1 text-[11px] font-bold" style={{ color: "var(--st-accent-strong)" }}>
            {ad.cta} <ExternalLink size={10} aria-hidden />
          </button>
        </div>
      )}
      <button type="button" onClick={go} className="t-anim flex w-full items-center gap-3 p-3.5 text-left hover:bg-[var(--st-surface-2)]">
        <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-[19px]" style={{ background: `hsl(${ad.hue} 55% 42% / 0.15)` }}>
          {ad.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {compact && <span className="rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider" style={{ background: "var(--st-surface-2)", color: "var(--st-muted)" }}>Ad</span>}
            <span className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{ad.title}</span>
          </span>
          <span className="mt-0.5 block truncate text-[12px]" style={{ color: "var(--st-text-2)" }}>{ad.body}</span>
          {compact && (
            <span className="mt-1 flex items-center gap-1 text-[11.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>
              {ad.cta} <ExternalLink size={10} aria-hidden />
            </span>
          )}
        </span>
        <span className="hidden shrink-0 sm:block">
          <span className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-bold" style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text-2)" }}>
            {ad.cta}
          </span>
        </span>
      </button>
    </section>
  );
}
