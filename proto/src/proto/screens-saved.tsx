"use client";

import React, { useState } from "react";
import { Bookmark, Trash2 } from "lucide-react";
import { useApp } from "./store";
import { SHARED_KIND_META } from "./chat";
import { Avatar, Btn, Card, EmptyState, Pill, SegTabs } from "./ui";
import { jobById, memberById } from "./data";
import { money } from "./ui";

/* =================== SAVED BODY (embedded in /me → Saved tab) =================== */

/** One saved list for every object — embedded as a tab of the /me account workspace. */
export function SavedBody() {
  const { savedList, toggleSaved, navigate, memberList, feedItems, articleList } = useApp();
  const [tab, setTab] = useState("all");

  const items = savedList.filter((s) => tab === "all" || s.kind === tab);
  const grouped: { key: string; label: string }[] = [
    { key: "all", label: `All (${savedList.length})` },
    { key: "job", label: `Jobs (${savedList.filter((s) => s.kind === "job").length})` },
    { key: "article", label: `Articles (${savedList.filter((s) => s.kind === "article").length})` },
    ...(["member", "event", "group", "company", "document", "form", "product", "cause", "committee"] as const)
      .filter((k) => savedList.some((s) => s.kind === k))
      .map((k) => ({ key: k as string, label: `${SHARED_KIND_META[k].label}s (${savedList.filter((s) => s.kind === k).length})` })),
  ];

  if (savedList.length === 0) {
    return (
      <Card>
        <EmptyState icon={<Bookmark size={22} aria-hidden />} title="Nothing saved yet"
          body="Tap the bookmark or star on any job, article, post, group or company — it lands here for later."
          action={<div className="flex gap-2"><Btn variant="primary" size="sm" onClick={() => navigate("/jobs")}>Browse jobs</Btn><Btn variant="secondary" size="sm" onClick={() => navigate("/articles")}>Read articles</Btn></div>} />
      </Card>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SegTabs ariaLabel="Saved kinds" value={tab} onChange={setTab} tabs={grouped.map((g) => ({ key: g.key, label: g.label }))} />
      <div className="flex flex-col gap-2.5">
        {items.map((s) => {
          const kindMeta = SHARED_KIND_META[s.kind];
          let title = s.refId;
          let meta = "";
          let hue = 140;
          if (s.kind === "job") {
            const j = jobById(s.refId);
            title = j?.subject ?? "Job removed";
            meta = j ? `${j.designation} · ${money(j.salaryMin)}–${money(j.salaryMax)}` : "";
          } else if (s.kind === "article") {
            const a = articleList.find((x) => x.id === s.refId);
            title = a?.title ?? "Article removed";
            meta = a ? `${memberById(a.authorId)?.name} · ${a.readMinutes} min read` : "";
            hue = 42;
          } else if (s.kind === "member") {
            const m = memberList.find((x) => x.id === s.refId);
            title = m?.name ?? "Member";
            meta = m?.headline ?? "";
            hue = m?.hue ?? 140;
          } else if (s.kind === "event") {
            const e = feedItems.find((f) => f.eventId === s.refId);
            title = e ? "Saved event" : "Event";
            meta = s.savedAt;
            hue = 25;
          }
          return (
            <Card key={s.id} padding="0" className="!p-0">
              <div className="flex items-center gap-3 p-3.5">
                {s.kind === "member"
                  ? <Avatar name={title} hue={hue} size={36} />
                  : (
                    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                      <kindMeta.icon size={15} />
                    </span>
                  )}
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(kindMeta.to(s.refId))}>
                  <p className="truncate text-[14px] font-semibold" style={{ color: "var(--st-text)" }}>{title}</p>
                  <p className="truncate text-[12px] text-[var(--st-text-2)]">{meta || kindMeta.label} · saved {s.savedAt}</p>
                </button>
                <Pill tone="muted">{kindMeta.label}</Pill>
                <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} aria-label={`Remove ${title} from saved items`}
                  onClick={() => toggleSaved(s.kind, s.refId)} />
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
