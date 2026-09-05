"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen, CheckCircle2, DollarSign, Eye, EyeOff, Gamepad2, Lightbulb, Megaphone, MoreHorizontal, Pencil, Play,
  Plus, RotateCcw, Sparkles, TrendingUp, Users, Wallet,
} from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import { ChartLine } from "./visuals";
import { Avatar, Btn, Card, EmptyState, Field, IconButton, KeyValue, Menu, MenuItem, Modal, Pill, SegTabs, Select, StatusPill, TextInput, Textarea, cx, money } from "./ui";
import { EntityEditModal } from "./entity-edit";
import { adRevenueSeries } from "./data";
import type { AdCampaign, Course, GameDef, PaymentTxn } from "./types";

/* =================== COURSES ADMIN =================== */

export function CoursesAdminScreen() {
  const { courseList, patchCourse, courseEnrollmentList, memberList, toast, navigate } = useApp();
  const [edit, setEdit] = useState<Course | null>(null);

  const stats = useMemo(() => ({
    published: courseList.filter((c) => c.status === "published").length,
    learners: courseList.reduce((s, c) => s + c.enrolled, 0),
    revenue: 0,
    certificates: courseEnrollmentList.filter((e) => e.status === "completed").length,
  }), [courseList, courseEnrollmentList]);

  const columns: Column<Course>[] = [
    { key: "title", label: "Course", sortable: true, sortValue: (r) => r.title, render: (r) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-[13px] font-bold text-white" style={{ background: `hsl(${r.hue} 50% 38%)` }}><BookOpen size={14} /></span>
        <div className="min-w-0">
          <span className="block truncate font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span>
          <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{r.category} · {r.level}</span>
        </div>
      </div>
    ) },
    { key: "instructor", label: "Instructor", render: (r) => {
      const m = memberList.find((x) => x.id === r.instructorId);
      return <span className="flex items-center gap-2 text-[12.5px]"><Avatar name={m?.name ?? "?"} hue={m?.hue ?? 140} size={22} src={m?.avatarUrl} />{m?.name ?? "—"}</span>;
    } },
    { key: "price", label: "Price", align: "right", sortable: true, sortValue: (r) => r.price, render: (r) => (
      <span className="text-[12.5px]">
        {r.price === 0 ? <Pill tone="success">Free</Pill> : money(r.price)}
        {r.pointsPrice > 0 && <span className="ml-1.5 text-[11px] text-[var(--st-muted)]">/ {r.pointsPrice} pts</span>}
      </span>
    ) },
    { key: "enrolled", label: "Learners", align: "right", sortable: true, sortValue: (r) => r.enrolled, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.enrolled.toLocaleString()}</span> },
    { key: "rating", label: "Rating", align: "right", sortable: true, sortValue: (r) => r.rating, render: (r) => <span className="text-[12.5px]">★ {r.rating} <span className="text-[11px] text-[var(--st-muted)]">({r.ratingCount})</span></span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "published" ? "live" : r.status} /> },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title="Courses" description="Alumni-taught courses: pricing, points enrollment, lessons and certificates."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "New course composer opens the lesson builder")}>Create course</Btn>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card><KeyValue items={[{ k: "Published courses", v: String(stats.published) }]} /></Card>
          <Card><KeyValue items={[{ k: "Total learners", v: stats.learners.toLocaleString() }]} /></Card>
          <Card><KeyValue items={[{ k: "Certificates issued", v: String(stats.certificates) }]} /></Card>
          <Card><KeyValue items={[{ k: "Enrollments (this site)", v: String(courseEnrollmentList.length) }]} /></Card>
        </div>
        <DataTable ariaLabel="Courses" rows={courseList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.title.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["published", "draft", "archived"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setEdit(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit course</MenuItem>
                <MenuItem icon={<Eye size={14} />} onClick={() => { navigate(`/courses/${r.id}`); close(); }}>View public page</MenuItem>
                {r.status === "published" ? (
                  <MenuItem icon={<EyeOff size={14} />} onClick={() => { patchCourse(r.id, { status: "draft" }); toast("info", `Unpublished "${r.title}"`); close(); }}>Unpublish</MenuItem>
                ) : (
                  <MenuItem icon={<CheckCircle2 size={14} />} onClick={() => { patchCourse(r.id, { status: "published" }); toast("success", `Published "${r.title}"`); close(); }}>Publish</MenuItem>
                )}
              </>)}
            </Menu>
          )} />
        <EntityEditModal entity={edit} title="Edit course" description={edit ? `${edit.category} · ${edit.level}` : ""}
          fields={[
            { key: "title", label: "Title", required: true, wide: true },
            { key: "subtitle", label: "Subtitle", wide: true },
            { key: "price", label: "Price (BDT)", type: "number" },
            { key: "pointsPrice", label: "Points price", type: "number" },
            { key: "level", label: "Level", type: "select", options: ["Beginner", "Intermediate", "Advanced"] },
            { key: "category", label: "Category" },
            { key: "rating", label: "Rating", type: "number" },
            { key: "enrolled", label: "Learners", type: "number" },
            { key: "status", label: "Status", type: "select", options: ["published", "draft", "archived"] },
            { key: "certificate", label: "Issues certificate", type: "toggle" },
            { key: "description", label: "Description", type: "textarea", wide: true },
          ]}
          onClose={() => setEdit(null)}
          onSave={(patch) => { if (edit) patchCourse(edit.id, patch); toast("success", `Course updated — "${patch.title ?? edit?.title}" saved`); }} />
      </AdminPage>
    </AdminShell>
  );
}

/* =================== GAMES ADMIN =================== */

export function GamesAdminScreen() {
  const { gameList, patchGame, addGame, gamePlayLogList, pointLogList, toast, gameIdeaList, setGameIdeaStatus, memberList } = useApp();
  const [edit, setEdit] = useState<GameDef | null>(null);
  const [tab, setTab] = useState<string>("games");
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState({ title: "", kind: "quiz" as GameDef["kind"], category: "Skill", description: "", difficulty: "Medium" as GameDef["difficulty"], pointsPerPlay: 15, pointsCap: 45 });
  const gamePointsPaid = pointLogList.filter((p) => p.hook === "game.played").reduce((s, p) => s + p.points, 0);
  const ideaOwner = (id: string) => memberList.find((m) => m.id === id);

  const columns: Column<GameDef>[] = [
    { key: "title", label: "Game", sortable: true, sortValue: (r) => r.title, render: (r) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-white" style={{ background: `hsl(${r.hue} 55% 40%)` }}><Gamepad2 size={14} /></span>
        <div className="min-w-0">
          <span className="block truncate font-semibold" style={{ color: "var(--st-text)" }}>{r.title}</span>
          <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{r.category} · {r.kind}</span>
        </div>
      </div>
    ) },
    { key: "difficulty", label: "Difficulty", render: (r) => <Pill tone={r.difficulty === "Easy" ? "success" : r.difficulty === "Medium" ? "warning" : "danger"}>{r.difficulty}</Pill> },
    { key: "points", label: "Points / cap", align: "right", render: (r) => <span className="text-[12.5px]">+{r.pointsPerPlay} / {r.pointsCap}<span className="text-[11px] text-[var(--st-muted)]"> per day</span></span> },
    { key: "plays", label: "Plays", align: "right", sortable: true, sortValue: (r) => r.plays, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.plays.toLocaleString()}</span> },
    { key: "likes", label: "Likes", align: "right", sortable: true, sortValue: (r) => r.likes, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.likes}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "live" ? "live" : "draft"} /> },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title="Games & Quizzes" description="Play-and-earn arcade: points per play, daily caps, member-submitted ideas."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setCreateOpen(true)}>Add game</Btn>}>
        <SegTabs ariaLabel="Games admin sections" value={tab} onChange={setTab} tabs={[
          { key: "games", label: "Games" },
          { key: "ideas", label: "Member ideas", },
        ]} />
        {tab === "ideas" ? (
          <Card className="!p-0" padding="0">
            {gameIdeaList.length === 0 && <div className="p-6"><EmptyState icon={<Lightbulb size={18} />} title="No ideas yet" body="Members suggest games and quizzes from the arcade — submissions land here for review." /></div>}
            {gameIdeaList.map((i) => {
              const owner = ideaOwner(i.submittedById);
              return (
                <div key={i.id} className="flex flex-wrap items-center gap-3 border-b p-3.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{i.title}</span>
                      <Pill tone="muted">{i.kind}</Pill>
                      <Pill tone="muted">{i.category}</Pill>
                      <StatusPill status={i.status === "new" ? "pending" : i.status === "approved" ? "live" : "trash"} />
                    </div>
                    <p className="mt-0.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{i.description}</p>
                    <p className="mt-1 text-[11.5px]" style={{ color: "var(--st-muted)" }}>By {owner?.name ?? "Member"} · {i.date} · +5 pts awarded</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {i.status !== "approved" && <Btn variant="secondary" size="sm" onClick={() => { setGameIdeaStatus(i.id, "approved"); toast("success", `Idea "${i.title}" approved — queue it in the builder`); }}>Approve</Btn>}
                    {i.status !== "declined" && <Btn variant="quiet" size="sm" onClick={() => { setGameIdeaStatus(i.id, "declined"); toast("info", `Idea "${i.title}" declined`); }}>Decline</Btn>}
                  </div>
                </div>
              );
            })}
          </Card>
        ) : (
          <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card><KeyValue items={[{ k: "Live games", v: String(gameList.filter((g) => g.status === "live").length) }]} /></Card>
            <Card><KeyValue items={[{ k: "Total plays", v: gameList.reduce((s, g) => s + g.plays, 0).toLocaleString() }]} /></Card>
            <Card><KeyValue items={[{ k: "Plays this session", v: String(gamePlayLogList.length) }]} /></Card>
            <Card><KeyValue items={[{ k: "Ideas awaiting review", v: String(gameIdeaList.filter((i) => i.status === "new").length) }]} /></Card>
          </div>
        <DataTable ariaLabel="Games" rows={gameList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.title.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: [{ value: "live", label: "Live" }, { value: "soon", label: "Coming soon" }], predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setEdit(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit game</MenuItem>
                {r.status === "live"
                  ? <MenuItem icon={<EyeOff size={14} />} onClick={() => { patchGame(r.id, { status: "soon" }); toast("info", `"${r.title}" hidden from the arcade`); close(); }}>Hide from arcade</MenuItem>
                  : <MenuItem icon={<Play size={14} />} onClick={() => { patchGame(r.id, { status: "live" }); toast("success", `"${r.title}" is live in the arcade`); close(); }}>Make live</MenuItem>}
              </>)}
            </Menu>
          )} />
        <EntityEditModal entity={edit} title="Edit game" description={edit ? `${edit.category} · ${edit.kind}` : ""}
          fields={[
            { key: "title", label: "Title", required: true, wide: true },
            { key: "description", label: "Description", type: "textarea", wide: true },
            { key: "category", label: "Category" },
            { key: "difficulty", label: "Difficulty", type: "select", options: ["Easy", "Medium", "Hard"] },
            { key: "pointsPerPlay", label: "Points per play", type: "number" },
            { key: "pointsCap", label: "Daily points cap", type: "number" },
            { key: "status", label: "Status", type: "select", options: ["live", "soon"] },
          ]}
          onClose={() => setEdit(null)}
          onSave={(patch) => { if (edit) { patchGame(edit.id, patch); toast("success", `Game updated — "${patch.title ?? edit.title}" saved`); setEdit(null); } }} />
          <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add a game or quiz" description="Creates a draft — it stays hidden until you make it live." size="sm"
            footer={<>
              <Btn variant="quiet" onClick={() => setCreateOpen(false)}>Cancel</Btn>
              <Btn variant="primary" disabled={!draft.title.trim() || !draft.description.trim()}
                onClick={() => { addGame({ ...draft, title: draft.title.trim(), description: draft.description.trim() }); setCreateOpen(false); setDraft({ ...draft, title: "", description: "" }); setTab("games"); }}>Create draft</Btn>
            </>}>
            <div className="flex flex-col gap-3.5">
              <Field label="Title" required htmlFor="ga-title"><TextInput id="ga-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Chapter Geography Quiz" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type" htmlFor="ga-kind"><Select id="ga-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as GameDef["kind"] })}>
                  {["quiz", "trivia", "memory", "word", "reaction", "typing", "chess"].map((k) => <option key={k} value={k}>{k}</option>)}
                </Select></Field>
                <Field label="Category" htmlFor="ga-cat"><Select id="ga-cat" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                  {["Skill", "Brain", "Skill duels", "Alumni trivia"].map((c) => <option key={c} value={c}>{c}</option>)}
                </Select></Field>
              </div>
              <Field label="Description" required htmlFor="ga-desc"><Textarea id="ga-desc" rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="What it trains and how a round plays…" /></Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Difficulty" htmlFor="ga-diff"><Select id="ga-diff" value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as GameDef["difficulty"] })}>
                  {["Easy", "Medium", "Hard"].map((d) => <option key={d} value={d}>{d}</option>)}
                </Select></Field>
                <Field label="Points / play" htmlFor="ga-pts"><TextInput id="ga-pts" type="number" value={draft.pointsPerPlay} onChange={(e) => setDraft({ ...draft, pointsPerPlay: Number(e.target.value) })} /></Field>
                <Field label="Daily cap" htmlFor="ga-cap"><TextInput id="ga-cap" type="number" value={draft.pointsCap} onChange={(e) => setDraft({ ...draft, pointsCap: Number(e.target.value) })} /></Field>
              </div>
            </div>
          </Modal>
          </>
        )}
      </AdminPage>
    </AdminShell>
  );
}

/* =================== ADS ADMIN =================== */

export function AdsAdminScreen() {
  const { adList, patchAd, toast } = useApp();
  const [edit, setEdit] = useState<AdCampaign | null>(null);

  const totalImpressions = adList.reduce((s, a) => s + a.impressions, 0);
  const totalClicks = adList.reduce((s, a) => s + a.clicks, 0);
  const totalSpent = adList.reduce((s, a) => s + a.spent, 0);
  const ctr = totalImpressions ? ((totalClicks / totalImpressions) * 100).toFixed(2) : "0";

  const columns: Column<AdCampaign>[] = [
    { key: "advertiser", label: "Campaign", sortable: true, sortValue: (r) => r.advertiser, render: (r) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-[14px]" style={{ background: `hsl(${r.hue} 55% 42% / 0.15)` }}>{r.emoji}</span>
        <div className="min-w-0">
          <span className="block truncate font-semibold" style={{ color: "var(--st-text)" }}>{r.advertiser}</span>
          <span className="block truncate text-[11.5px] text-[var(--st-muted)]">{r.title}</span>
        </div>
      </div>
    ) },
    { key: "placement", label: "Placement", render: (r) => <Pill tone="muted">{r.placement}</Pill> },
    { key: "impressions", label: "Impr.", align: "right", sortable: true, sortValue: (r) => r.impressions, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.impressions.toLocaleString()}</span> },
    { key: "clicks", label: "Clicks", align: "right", sortable: true, sortValue: (r) => r.clicks, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.clicks.toLocaleString()}</span> },
    { key: "ctr", label: "CTR", align: "right", render: (r) => <span className="text-[12.5px]">{r.impressions ? ((r.clicks / r.impressions) * 100).toFixed(2) : "0"}%</span> },
    { key: "spent", label: "Spent", align: "right", sortable: true, sortValue: (r) => r.spent, render: (r) => <span className="text-[12.5px]">{money(Math.round(r.spent))}<span className="ml-1 text-[11px] text-[var(--st-muted)]">/ {money(r.budget)}</span></span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "active" ? "live" : r.status === "paused" ? "pending" : "ended"} /> },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title="Ads & sponsorships" description="Revenue from sponsored placements across the member app and the public website."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("info", "Campaign builder: pick placement, audience and budget")}>New campaign</Btn>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card><KeyValue items={[{ k: "Impressions (all)", v: totalImpressions.toLocaleString() }]} /></Card>
          <Card><KeyValue items={[{ k: "Clicks", v: totalClicks.toLocaleString() }]} /></Card>
          <Card><KeyValue items={[{ k: "CTR", v: `${ctr}%` }]} /></Card>
          <Card><KeyValue items={[{ k: "Ad revenue", v: money(Math.round(totalSpent)) }]} /></Card>
        </div>

        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Revenue mix — ads vs events vs courses vs shop vs memberships</p>
          <div className="mt-2">
            <ChartLine data={adRevenueSeries} xKey="month" height={210}
              series={[
                { key: "ads", label: "Ads", tone: "accent" },
                { key: "events", label: "Events", tone: "success" },
                { key: "courses", label: "Courses", tone: "warning" },
                { key: "shop", label: "Shop", tone: "danger" },
                { key: "memberships", label: "Memberships" },
              ]} />
          </div>
          <p className="mt-1.5 text-[11.5px] text-[var(--st-muted)]">Ads are the fastest-growing line: CPM placements on jobs, events, the feed and the public site. Points payouts for games are funded partly by this revenue in the live product.</p>
        </Card>

        <DataTable ariaLabel="Ad campaigns" rows={adList} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => `${r.advertiser} ${r.title}`.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["active", "paused", "ended", "draft"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setEdit(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit campaign</MenuItem>
                {r.status === "active" ? (
                  <MenuItem icon={<EyeOff size={14} />} onClick={() => { patchAd(r.id, { status: "paused" }); toast("info", `"${r.advertiser}" paused — impressions stop`); close(); }}>Pause</MenuItem>
                ) : (
                  <MenuItem icon={<Play size={14} />} onClick={() => { patchAd(r.id, { status: "active" }); toast("success", `"${r.advertiser}" activated`); close(); }}>Activate</MenuItem>
                )}
              </>)}
            </Menu>
          )} />

        <EntityEditModal entity={edit} title="Edit ad campaign" description={edit ? `${edit.advertiser} · ${edit.placement}` : ""}
          fields={[
            { key: "advertiser", label: "Advertiser", required: true },
            { key: "title", label: "Headline", required: true, wide: true },
            { key: "body", label: "Body copy", type: "textarea", wide: true },
            { key: "cta", label: "CTA label" },
            { key: "placement", label: "Placement", type: "select", options: ["feed-top", "sidebar", "events", "jobs", "directory", "public-hero", "public-mid", "public-footer", "messages"] },
            { key: "cpm", label: "CPM (BDT)", type: "number" },
            { key: "budget", label: "Budget (BDT)", type: "number" },
            { key: "status", label: "Status", type: "select", options: ["active", "paused", "ended", "draft"] },
          ]}
          onClose={() => setEdit(null)}
          onSave={(patch) => { if (edit) patchAd(edit.id, patch); toast("success", `Campaign updated — "${patch.advertiser ?? edit?.advertiser}" saved`); }} />
      </AdminPage>
    </AdminShell>
  );
}

/* =================== PAYMENTS ADMIN (unified, cross-module) =================== */

const KIND_LABEL: Record<PaymentTxn["kind"], string> = {
  membership: "Membership",
  "event-ticket": "Event ticket",
  donation: "Donation",
  shop: "Shop order",
  fee: "Fee / redeem",
  course: "Course",
  fundraiser: "Fundraiser",
  ad: "Ad invoice",
};

export function PaymentsAdminScreen() {
  const { txnList, refundTxn, eventList, courseList, memberList, productList, toast } = useApp();
  const [detail, setDetail] = useState<PaymentTxn | null>(null);
  const [tab, setTab] = useState<"all" | "event-ticket" | "course" | "fundraiser" | "shop" | "membership" | "ad">("all");

  const rows = useMemo(() => (tab === "all" ? txnList : txnList.filter((t) => t.kind === tab)), [txnList, tab]);
  const paid = rows.filter((t) => t.status === "paid");
  const gross = paid.reduce((s, t) => s + t.amount, 0);
  const refunded = rows.filter((t) => t.status === "refunded").reduce((s, t) => s + t.amount, 0);

  const linkedEntity = (t: PaymentTxn) => {
    if (!t.refId) return null;
    const ev = eventList.find((e) => e.id === t.refId);
    if (ev) return { label: ev.title, kind: "Event" };
    const c = courseList.find((x) => x.id === t.refId);
    if (c) return { label: c.title, kind: "Course" };
    const p = productList.find((x) => x.id === t.refId);
    if (p) return { label: p.name, kind: "Shop item" };
    return null;
  };

  const columns: Column<PaymentTxn>[] = [
    { key: "date", label: "Date", sortable: true, sortValue: (r) => r.date, render: (r) => <span className="text-[12.5px]">{r.date}</span> },
    { key: "purpose", label: "Purpose", render: (r) => {
      const linked = linkedEntity(r);
      const member = r.memberId ? memberList.find((m) => m.id === r.memberId) : null;
      return (
        <div className="min-w-0">
          <span className="block truncate font-semibold" style={{ color: "var(--st-text)" }}>{r.purpose}</span>
          <span className="block truncate text-[11.5px] text-[var(--st-muted)]">
            {linked ? `${linked.kind}: ${linked.label}` : "—"}
            {member ? ` · ${member.name}` : ""}
          </span>
        </div>
      );
    } },
    { key: "kind", label: "Module", render: (r) => <Pill tone="muted">{KIND_LABEL[r.kind]}</Pill> },
    { key: "method", label: "Method", render: (r) => <span className="text-[12.5px]">{r.method}</span> },
    { key: "amount", label: "Amount", align: "right", sortable: true, sortValue: (r) => r.amount, render: (r) => <span className="font-mono-technical text-[12.5px]">{money(r.amount)}</span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "paid" ? "live" : r.status === "pending" ? "pending" : r.status === "failed" ? "ended" : "ended"} /> },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title="Payments" description="Every money flow in one ledger: memberships, tickets, courses, donations, shop orders and ad invoices."
        tabs={<SegTabs value={tab} onChange={(v) => setTab(v)} tabs={[
          { key: "all", label: "All" },
          { key: "event-ticket", label: "Event tickets" },
          { key: "fundraiser", label: "Fundraising" },
          { key: "course", label: "Courses" },
          { key: "shop", label: "Shop" },
          { key: "membership", label: "Memberships" },
          { key: "ad", label: "Ads" },
        ]} />}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card><KeyValue items={[{ k: "Transactions (view)", v: String(rows.length) }]} /></Card>
          <Card><KeyValue items={[{ k: "Gross paid", v: money(gross) }]} /></Card>
          <Card><KeyValue items={[{ k: "Refunded", v: money(refunded) }]} /></Card>
          <Card><KeyValue items={[{ k: "Pending", v: String(rows.filter((t) => t.status === "pending").length) }]} /></Card>
        </div>

        <DataTable ariaLabel="Payments" rows={rows} columns={columns} getRowId={(r) => r.id}
          search={(r, q) => r.purpose.toLowerCase().includes(q)}
          filters={[{ key: "status", label: "Status", options: ["paid", "pending", "failed", "refunded"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v }]}
          onRowClick={(r) => setDetail(r)}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (<>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { setDetail(r); close(); }}>View receipt</MenuItem>
                {r.status === "paid" && (
                  <MenuItem danger icon={<RotateCcw size={14} />} onClick={() => { refundTxn(r.id); close(); }}>Refund</MenuItem>
                )}
              </>)}
            </Menu>
          )} />

        <Modal open={!!detail} onClose={() => setDetail(null)} title="Payment receipt" size="md"
          footer={<><Btn variant="quiet" onClick={() => setDetail(null)}>Close</Btn>{detail?.status === "paid" && <Btn variant="secondary" icon={<RotateCcw size={14} aria-hidden />} onClick={() => { refundTxn(detail.id); setDetail(null); }}>Refund transaction</Btn>}</>}>
          {detail && (() => {
            const member = detail.memberId ? memberList.find((m) => m.id === detail.memberId) : null;
            const linked = linkedEntity(detail);
            return (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-10 w-10 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
                      <DollarSign size={18} aria-hidden />
                    </span>
                    <div>
                      <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{detail.purpose}</p>
                      <p className="text-[11.5px] text-[var(--st-muted)]">{detail.invoice} · {detail.date}</p>
                    </div>
                  </div>
                  <p className="font-mono-technical text-[18px] font-bold" style={{ color: "var(--st-text)" }}>{money(detail.amount)}</p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                  <KeyValue items={[{ k: "Module", v: KIND_LABEL[detail.kind] }]} />
                  <KeyValue items={[{ k: "Method", v: detail.method }]} />
                  <KeyValue items={[{ k: "Status", v: detail.status[0].toUpperCase() + detail.status.slice(1) }]} />
                  <KeyValue items={[{ k: "Payer", v: member ? member.name : detail.anonymous ? "Anonymous donor" : "Association invoice" }]} />
                  {linked && <div className="col-span-2"><KeyValue items={[{ k: "Linked entity", v: `${linked.kind} — ${linked.label}` }]} /></div>}
                  {detail.message && <div className="col-span-2"><KeyValue items={[{ k: "Donor note", v: detail.message }]} /></div>}
                </div>
                {detail.kind === "event-ticket" && (
                  <p className="text-[11.5px] leading-snug text-[var(--st-muted)]">Cross-module: this payment appears on the event's Payments tab in Events admin, updates the ticket inventory, and credits the buyer's attendance.</p>
                )}
                {detail.kind === "course" && (
                  <p className="text-[11.5px] leading-snug text-[var(--st-muted)]">Cross-module: course payments auto-enroll the learner and unlock all lessons.</p>
                )}
                {detail.kind === "fundraiser" && (
                  <p className="text-[11.5px] leading-snug text-[var(--st-muted)]">Cross-module: donations roll into the event's fundraising progress bar and donor wall.</p>
                )}
              </div>
            );
          })()}
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}
