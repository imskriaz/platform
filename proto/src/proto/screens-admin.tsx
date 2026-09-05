"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, Clock, Eye, EyeOff, FileText, Grid2X2,
  IdCard, Image as ImageIcon, LayoutList, ListChecks, Loader2, MessageSquare, MoreHorizontal, Pencil,
  Plus, RotateCcw, Save, Search, Send, Star, Trash2, Undo2, Upload, UserCheck, Users, X, Zap,
} from "lucide-react";
import { useApp } from "./store";
import { AdminPage, AdminShell } from "./admin-shell";
import { DataTable, type Column } from "./table";
import {
  Avatar, Banner, Btn, Card, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, KeyValue,
  Menu, MenuItem, Modal, PageHead, Pill, Progress, SegTabs, Select, StatusPill, TextInput, Textarea,
  Toggle, Tooltip, cx, money,
} from "./ui";
import { categories, comments, content as seedContent, media, memberById, members, pointRules, tags } from "./data";
import { EntityEditModal } from "./entity-edit";
import type { Block, ContentItem } from "./types";

/* =================== SITE DASHBOARD =================== */

function Metric({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: string }) {
  return (
    <Card>
      <p className="flex min-w-0 items-baseline justify-between gap-2">
        <span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{label}</span>
        <span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">{hint}</span>
      </p>
      <p className="mt-1.5 font-mono-technical text-[26px] font-bold leading-none" style={{ color: tone ?? "var(--st-text)" }}>{value}</p>
    </Card>
  );
}

export function SiteDashboardScreen() {
  const { navigate, content, memberList, taskList, site } = useApp();
  const [metricsFailed, setMetricsFailed] = useState(false);
  const published = content.filter((c) => c.status === "published").length;
  const drafts = content.filter((c) => c.status === "draft").length;
  const pendingMembers = memberList.filter((m) => m.status === "pending").length;
  const pendingComments = comments.filter((c) => c.status === "pending").length;
  const failed = taskList.filter((t) => t.status === "failed").length;

  return (
    <AdminShell scope="site">
      <AdminPage
        title={`${site.name} — dashboard`}
        description="Content, people and moderation at a glance for the central community site."
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate("/admin/posts/new")}>New post</Btn>}
      >
        {metricsFailed ? (
          <Banner tone="danger" title="Metrics are unavailable right now" action={<Btn variant="secondary" size="sm" onClick={() => setMetricsFailed(false)}>Retry</Btn>}>
            The statistics service didn't respond. Content lists below still work.
          </Banner>
        ) : (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Metric label="Published content" value={String(published)} hint="posts and pages live on the site" />
            <Metric label="Network members" value={(memberList.length * 1070).toLocaleString()} hint="across the whole association" />
            <Metric label="Pending approvals" value={String(pendingMembers + pendingComments)} hint={`${pendingMembers} members · ${pendingComments} comments`} tone={pendingMembers + pendingComments > 0 ? "var(--st-warning)" : undefined} />
            <Metric label="Failed tasks" value={String(failed)} hint="retry from Platform → task queue" tone={failed > 0 ? "var(--st-danger)" : undefined} />
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Quick actions</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[
                ["Posts", "/admin/posts", FileText], ["Pages", "/admin/pages", FileText],
                ["Media", "/admin/media", ImageIcon], ["Members", "/admin/members", Users],
                ["ID cards", "/admin/id-cards", IdCard], ["Settings", "/admin/settings", Zap],
              ].map(([label, to, Icon]) => (
                <Btn key={label as string} variant="secondary" onClick={() => navigate(to as string)} icon={<Icon size={14} aria-hidden className="shrink-0" />}>{label as string}</Btn>
              ))}
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Recent activity</p>
              <Btn variant="quiet" size="sm" onClick={() => navigate("/admin/comments")}>Moderation queue</Btn>
            </div>
            <div className="mt-3 flex flex-col gap-2.5">
              {[["Elena Vasquez published “Jobs board: 6 open roles”", "30 Aug"], ["Sofia Jensen submitted “Print fair 2026 recap” for review", "26 Aug"], ["3 new membership applications await approval", "today"], ["Election 2026 gazette published to all members", "28 Jun"]].map(([t, d]) => (
                <div key={t} className="flex items-start gap-2.5 text-[12.5px]">
                  <span aria-hidden className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />
                  <span className="min-w-0 flex-1" style={{ color: "var(--st-text-2)" }}>{t}</span>
                  <span className="shrink-0 text-[11px] text-[var(--st-muted)]">{d}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Content status</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {(["published", "draft", "scheduled", "pending"] as const).map((st) => {
              const n = content.filter((c) => c.status === st).length;
              return (
                <div key={st}>
                  <div className="flex items-center justify-between text-[12.5px]">
                    <StatusPill status={st} />
                    <span className="font-mono-technical font-bold" style={{ color: "var(--st-text)" }}>{n}</span>
                  </div>
                  <div className="mt-1.5"><Progress value={(n / content.length) * 100} tone={st === "published" ? "success" : st === "draft" ? "warning" : "accent"} /></div>
                </div>
              );
            })}
          </div>
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== POSTS / PAGES LISTS =================== */

export function PostsListScreen({ kind }: { kind: "post" | "page" }) {
  const { content, navigate, deleteContent, toast } = useApp();
  const [confirmTrash, setConfirmTrash] = useState<ContentItem | null>(null);
  const rows = content.filter((c) => c.type === kind);

  const columns: Column<ContentItem>[] = [
    {
      key: "title", label: "Title", sortable: true, sortValue: (r) => r.title,
      render: (r) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="text-left font-semibold hover:underline" style={{ color: "var(--st-text)" }} onClick={() => navigate(`/admin/${kind === "post" ? "posts" : "pages"}/${r.id}`)}>{r.title}</button>
            {r.translations?.bn && r.translations.bn.state === "fallback" && <Tooltip label="Bangla translation not saved — English fallback showing"><span><Pill tone="warning">bn ↩</Pill></span></Tooltip>}
          </div>
          <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">/{r.slug}</p>
        </div>
      ),
    },
    { key: "author", label: "Author", sortable: true, sortValue: (r) => memberById(r.authorId)?.name ?? "", render: (r) => <span className="flex items-center gap-2"><Avatar name={memberById(r.authorId)?.name ?? "?"} hue={memberById(r.authorId)?.hue ?? 140} size={22} /><span className="text-[12.5px]">{memberById(r.authorId)?.name}</span></span> },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
    ...(kind === "post" ? [{ key: "categories", label: "Categories", render: (r: ContentItem) => <span className="text-[12px] text-[var(--st-text-2)]">{r.categories.join(", ") || "—"}</span> }] : []),
    ...(kind === "post" ? [{ key: "comments", label: "Comments", align: "right" as const, sortable: true, sortValue: (r: ContentItem) => r.comments, render: (r: ContentItem) => <span className="font-mono-technical text-[12.5px]">{r.comments}</span> }] : []),
    { key: "views", label: "Views", align: "right", sortable: true, sortValue: (r) => r.views, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.views.toLocaleString()}</span> },
    { key: "date", label: "Date", sortable: true, sortValue: (r) => r.date, render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.date.replace("scheduled for ", "→ ")}</span> },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage
        title={kind === "post" ? "Posts" : "Pages"}
        description={kind === "post" ? "All posts including drafts, scheduled and pending review. Dynamic post types use this same template." : "Static pages of the site — about, membership, conduct and more."}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate(`/admin/${kind === "post" ? "posts" : "pages"}/new`)}>Add new</Btn>}
      >
        <DataTable
          ariaLabel={`${kind} list`}
          rows={rows}
          columns={columns}
          getRowId={(r) => r.id}
          search={(r, q) => `${r.title} ${r.slug} ${memberById(r.authorId)?.name}`.toLowerCase().includes(q)}
          filters={[
            { key: "status", label: "Status", options: ["published", "draft", "scheduled", "pending", "trash"].map((s) => ({ value: s, label: s.replace(/\b\w/g, (c) => c.toUpperCase()) })), predicate: (r, v) => r.status === v },
            ...(kind === "post" ? [{ key: "cat", label: "Category", options: categories.map((c) => ({ value: c.name, label: c.name })), predicate: (r: ContentItem, v: string) => r.categories.includes(v) }] : []),
          ]}
          bulkActions={(sel, clear) => (
            <>
              <Btn variant="secondary" size="sm" onClick={() => { toast("info", `${sel.length} items moved to trash`); sel.forEach((id) => { const it = rows.find((r) => r.id === id); if (it) deleteContent(id); }); clear(); }}>Move to trash</Btn>
              <Btn variant="secondary" size="sm" onClick={() => { toast("success", `${sel.length} items published`); clear(); }}>Publish</Btn>
            </>
          )}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (
                <>
                  <MenuItem icon={<Pencil size={14} />} onClick={() => { navigate(`/admin/${kind === "post" ? "posts" : "pages"}/${r.id}`); close(); }}>Edit</MenuItem>
                  <MenuItem icon={<Eye size={14} />} onClick={() => { navigate(`/${kind}/${r.id}`); close(); }}>View</MenuItem>
                  <MenuItem icon={<Send size={14} />} onClick={() => { close(); }}>Duplicate</MenuItem>
                  {r.status === "trash" && <MenuItem icon={<Undo2 size={14} />} onClick={() => { close(); }}>Restore</MenuItem>}
                  <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { setConfirmTrash(r); close(); }}>Trash</MenuItem>
                </>
              )}
            </Menu>
          )}
          mobileCard={(r) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="text-left text-[14px] font-bold" style={{ color: "var(--st-text)" }} onClick={() => navigate(`/admin/${kind === "post" ? "posts" : "pages"}/${r.id}`)}>{r.title}</button>
                <StatusPill status={r.status} />
              </div>
              <p className="text-[12px] text-[var(--st-muted)]">{memberById(r.authorId)?.name} · {r.date}</p>
            </div>
          )}
          emptyTitle={`No ${kind}s yet`}
          emptyBody={kind === "post" ? "Publish your first post to start the feed." : "Pages like About and Membership live here."}
        />
      </AdminPage>
      <ConfirmDialog open={!!confirmTrash} onClose={() => setConfirmTrash(null)} danger confirmLabel="Move to trash"
        title={`Trash “${confirmTrash?.title}”?`}
        body="The item stays recoverable in trash for 30 days. Published links will return 404 immediately."
        onConfirm={() => { deleteContent(confirmTrash!.id); toast("info", "Moved to trash"); }} />
    </AdminShell>
  );
}

export function TaxonomyScreen({ tax }: { tax: "categories" | "tags" }) {
  const data = tax === "categories" ? categories : tags;
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <AdminShell scope="site">
      <AdminPage title={tax === "categories" ? "Post categories" : "Post tags"} description={tax === "categories" ? "Group posts into browsable archives. Deleting a category keeps its posts." : "Free-form tags applied across posts."}
        breadcrumb={[{ label: "Posts", to: "/admin/posts" }, { label: tax === "categories" ? "Categories" : "Tags" }]}
        actions={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} disabled={!name.trim()} onClick={() => { setName(""); }}>Add {tax === "categories" ? "category" : "tag"}</Btn>}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <DataTable
            ariaLabel={`${tax} list`}
            rows={data}
            getRowId={(r) => r.id}
            columns={[
              { key: "name", label: "Name", sortable: true, sortValue: (r) => r.name, render: (r) => edit === r.id ? <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-8" /> : <span className="font-semibold">{r.name}</span> },
              { key: "slug", label: "Slug", mono: true, render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">/{r.slug}</span> },
              { key: "count", label: "Posts", align: "right", sortable: true, sortValue: (r) => r.count, render: (r) => <span className="font-mono-technical">{r.count}</span> },
              { key: "desc", label: "Description", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.description || "—"}</span> },
            ]}
            rowActions={(r) => <IconButton label={`Edit ${r.name}`} onClick={() => { setEdit(r.id); setName(r.name); }}><Pencil size={14} aria-hidden /></IconButton>}
          />
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Add {tax === "categories" ? "category" : "tag"}</p>
            <div className="mt-3 flex flex-col gap-3">
              <Field label="Name" htmlFor="tax-name"><TextInput id="tax-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tax === "categories" ? "e.g. Fundraising" : "e.g. reunion"} /></Field>
              {tax === "categories" && <Field label="Description" htmlFor="tax-desc"><Textarea id="tax-desc" rows={2} placeholder="Shown on the archive page" /></Field>}
              <Btn variant="primary" block disabled={!name.trim()}>Add</Btn>
            </div>
          </Card>
        </div>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== BLOCK EDITOR =================== */

const BLOCK_LABEL: Record<Block["type"], string> = {
  paragraph: "Paragraph", heading: "Heading", image: "Image", quote: "Quote", list: "List",
  columns: "Columns", "embed-unknown": "Unknown block", button: "Button", spacer: "Spacer",
};

export function BlocksView({ blocks }: { blocks: Block[] }) {
  return (
    <div className="flex flex-col gap-4">
      {blocks.map((b) => {
        switch (b.type) {
          case "heading": return <h2 key={b.id} className="text-[21px] font-bold" style={{ color: "var(--st-text)" }}>{b.text}</h2>;
          case "paragraph": return <p key={b.id} className="text-[15px] leading-[1.75]" style={{ color: "var(--st-text)" }}>{b.text}</p>;
          case "list": return (
            <ul key={b.id} className="flex flex-col gap-1.5 pl-1">
              {b.items?.map((it, i) => (
                <li key={i} className="flex gap-2.5 text-[14.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} /> {it}
                </li>
              ))}
            </ul>
          );
          case "quote": return (
            <blockquote key={b.id} className="rounded-[var(--st-radius-ctl)] border-l-4 p-4" style={{ borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)" }}>
              <p className="text-[15px] italic leading-relaxed" style={{ color: "var(--st-text)" }}>“{b.text}”</p>
              {b.label && <footer className="mt-1.5 text-[12.5px] font-semibold" style={{ color: "var(--st-text-2)" }}>— {b.label}</footer>}
            </blockquote>
          );
          case "image": return (
            <figure key={b.id}>
              <div className="grid h-56 place-items-center rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                <ImageIcon size={26} aria-hidden style={{ color: "var(--st-muted)" }} />
              </div>
              <figcaption className="mt-1.5 text-center font-mono-technical text-[11.5px]" style={{ color: "var(--st-muted)" }}>{b.mediaName}</figcaption>
            </figure>
          );
          case "embed-unknown": return (
            <div key={b.id} className="flex items-center gap-3.5 rounded-[var(--st-radius-ctl)] border border-dashed p-4" style={{ borderColor: "var(--st-warning)", background: "var(--st-warning-subtle)" }}>
              <AlertTriangle size={17} aria-hidden style={{ color: "var(--st-warning)" }} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{b.label ?? "Unknown block"}</p>
                <p className="font-mono-technical text-[11.5px] text-[var(--st-text-2)]">{b.unknown}</p>
              </div>
              <Pill tone="warning" dot>Plugin block not active</Pill>
            </div>
          );
          default: return null;
        }
      })}
      {blocks.length === 0 && <p className="text-[14px] italic text-[var(--st-muted)]">No blocks yet — start writing in the editor.</p>}
    </div>
  );
}

export function EditorScreen({ id, kind }: { id: string; kind: "post" | "page" }) {
  const { content, upsertContent, navigate, toast, conflictFor, setConflictFor } = useApp();
  const isNew = id === "new";
  const existing = content.find((c) => c.id === id);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [excerpt, setExcerpt] = useState(existing?.excerpt ?? "");
  const [blocks, setBlocks] = useState<Block[]>(existing?.blocks ?? [{ id: "b1", type: "paragraph", text: "" }]);
  const [status, setStatus] = useState<ContentItem["status"]>(existing?.status ?? "draft");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [validateError, setValidateError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [inspectorBlock, setInspectorBlock] = useState<string | null>("b1");
  const [trashConfirm, setTrashConfirm] = useState(false);
  const [published, setPublished] = useState(false);

  const withBlocks = (arr: Block[]) => { setBlocks(arr); setDirty(true); };

  const updateBlock = (bid: string, patch: Partial<Block>) => withBlocks(blocks.map((b) => (b.id === bid ? { ...b, ...patch } : b)));
  const removeBlock = (bid: string) => withBlocks(blocks.filter((b) => b.id !== bid));
  const duplicateBlock = (bid: string) => {
    const i = blocks.findIndex((b) => b.id === bid);
    if (i === -1) return;
    const copy = { ...blocks[i], id: `b${Date.now()}` };
    withBlocks([...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)]);
  };
  const moveBlock = (bid: string, dir: -1 | 1) => {
    const i = blocks.findIndex((b) => b.id === bid);
    const j = i + dir;
    if (i === -1 || j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    withBlocks(next);
  };

  const save = (asStatus?: ContentItem["status"]) => {
    if (!title.trim()) { setValidateError("Add a title before saving."); return; }
    setValidateError(null);
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      setSaved(true);
      setDirty(false);
      const st = asStatus ?? status;
      if (asStatus) setStatus(asStatus);
      if (asStatus === "published") setPublished(true);
      upsertContent({
        id: existing?.id ?? `c-${Date.now()}`, type: kind, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "untitled",
        excerpt, status: st, authorId: existing?.authorId ?? "m-005", date: st === "published" ? new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : existing?.date ?? "now",
        categories: existing?.categories ?? [], tags: existing?.tags ?? [], comments: existing?.comments ?? 0, locale: existing?.locale ?? "en",
        blocks, wordCount: blocks.reduce((s, b) => s + (b.text?.split(/\s+/).length ?? 0), 0), views: existing?.views ?? 0,
        featured: existing?.featured, translations: existing?.translations,
      });
      toast("success", asStatus === "published" ? "Published — live on the site" : st === "scheduled" ? "Scheduled" : "Draft saved");
    }, 800);
  };

  /* conflict flow: editing an existing item shows conflict banner via toolbar */
  const showConflict = conflictFor === (existing?.id ?? null);

  const primaryAction = status === "published" ? { label: "Update", act: () => save() } : status === "scheduled" ? { label: "Reschedule", act: () => save() } : { label: "Publish", act: () => save("published") };

  return (
    <AdminShell scope="site">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Btn variant="quiet" size="sm" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => navigate(`/admin/${kind === "post" ? "posts" : "pages"}`)}>{kind === "post" ? "Posts" : "Pages"}</Btn>
            <ChevronRight size={14} aria-hidden className="text-[var(--st-muted)]" />
            <h1 className="truncate text-[18px] font-bold" style={{ color: "var(--st-text)" }}>{isNew ? `New ${kind}` : title}</h1>
            {dirty && <Pill tone="warning" dot>Unsaved</Pill>}
            {saving && <Pill tone="info" dot>Saving…</Pill>}
            {saved && !dirty && <Pill tone="success" dot>Saved</Pill>}
            <StatusPill status={status} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="secondary" size="sm" icon={<Eye size={14} aria-hidden />} onClick={() => setPreviewOpen(true)}>Preview</Btn>
            <Btn variant="secondary" size="sm" onClick={() => save()} loading={saving} disabled={!dirty}>Save draft</Btn>
            <Btn variant="primary" size="sm" onClick={primaryAction.act} loading={saving}>{primaryAction.label}</Btn>
            {!isNew && status !== "trash" && (
              <Menu trigger={<IconButton label="More actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
                {(close) => (
                  <>
                    <MenuItem icon={<Clock size={14} />} onClick={() => { setStatus("scheduled"); setDirty(true); close(); }}>Schedule…</MenuItem>
                    <MenuItem icon={<Send size={14} />} onClick={() => { close(); }}>Submit for review</MenuItem>
                    <MenuItem icon={<FileText size={14} />} onClick={() => { close(); }}>Import from Markdown</MenuItem>
                    <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { setTrashConfirm(true); close(); }}>Move to trash</MenuItem>
                  </>
                )}
              </Menu>
            )}
          </div>
        </div>

        {published && <Banner tone="success" title="Published" onDismiss={() => setPublished(false)}>This {kind} is live. <button type="button" className="font-semibold underline" style={{ color: "var(--st-link)" }} onClick={() => navigate(`/${kind}/${existing?.id ?? ""}`)}>Open the public page</button></Banner>}
        {validateError && <Banner tone="danger" title="Validation failed" onDismiss={() => setValidateError(null)}>{validateError}</Banner>}
        {showConflict && (
          <Banner tone="warning" title="Another revision was detected"
            action={<div className="flex gap-2">
              <Btn variant="secondary" size="sm" onClick={() => { setConflictFor(null); toast("info", "Reloaded the newer revision — your edits were kept in a recovery copy"); }}>Reload theirs</Btn>
              <Btn variant="secondary" size="sm" onClick={() => { setConflictFor(null); toast("info", "Your version kept; the other revision is in the history"); }}>Keep mine</Btn>
            </div>}>
            {memberById("m-004")?.name} saved a change 2 minutes ago. Compare, reload theirs, or keep yours — nothing is overwritten silently. <button type="button" className="font-semibold underline" style={{ color: "var(--st-link)" }} onClick={() => toast("info", "Revision compare — 2 versions, 6 lines differ")}>Compare revisions</button>
          </Banner>
        )}

        {/* toolbar: mobile panel chooser */}
        <div className="lg:hidden">
          <SegTabs ariaLabel="Editor panel" value={null as never} onChange={() => undefined} tabs={[]} />
          <EditorMobilePanelChooser />
        </div>

        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)_280px]">
          {/* inserter */}
          <Card className="hidden lg:flex lg:flex-col" padding="0">
            <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Insert a block</p>
            <div className="flex flex-col gap-1 p-2">
              {(["paragraph", "heading", "image", "quote", "list"] as Block["type"][]).map((t) => (
                <button key={t} type="button" onClick={() => { withBlocks([...blocks, { id: `b${Date.now()}`, type: t, text: t === "heading" ? "New heading" : t === "quote" ? "Quote text" : t === "list" ? { items: ["First item"] } as never : "" }]); }}
                  className="t-anim flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5 text-left text-[13px] font-semibold hover:border-[var(--st-accent)]"
                  style={{ borderColor: "var(--st-border)", color: "var(--st-text)" }}>
                  <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>+</span>
                  {BLOCK_LABEL[t]}
                </button>
              ))}
            </div>
            <div className="border-t p-3" style={{ borderColor: "var(--st-border)" }}>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Plugin blocks</p>
              <div className="mt-2 flex flex-col gap-1.5 text-[12px] text-[var(--st-text-2)]">
                <span className="flex items-center gap-1.5"><Pill tone="muted">Events</Pill> requires Events plugin</span>
                <span className="flex items-center gap-1.5"><Pill tone="muted">Form</Pill> requires Forms</span>
              </div>
            </div>
          </Card>

          {/* canvas */}
          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <Field label="Title" htmlFor="ed-title" className="mb-0">
                <TextInput id="ed-title" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} placeholder={`${kind === "post" ? "Post" : "Page"} title`} className="!h-11 !text-[17px] !font-bold" invalid={!!validateError} />
              </Field>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--st-muted)]">
                <span className="font-mono-technical">ruaa.org/{kind === "post" ? "posts" : ""}/{title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30) || "slug"}</span>
                <button type="button" className="font-semibold" style={{ color: "var(--st-link)" }} onClick={() => toast("info", "Permalink editor — slug changes redirect the old URL for 90 days")}>Edit permalink</button>
              </div>
              {existing?.translations?.bn && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                  <Pill tone={existing.translations.bn.state === "saved" ? "success" : "warning"}>বাংলা</Pill>
                  <span className="min-w-0 flex-1 truncate text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{existing.translations.bn.state === "fallback" ? "Showing English fallback (read-only) until the translation is saved" : existing.translations.bn.title}</span>
                  {existing.translations.bn.state === "fallback" && <Btn variant="quiet" size="sm" onClick={() => toast("info", "Bangla translation started — editors get the string table in the language pack")}>Translate</Btn>}
                </div>
              )}
            </Card>

            <Card padding="0">
              <div className="flex items-center justify-between border-b px-3.5 py-2" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Content canvas</p>
                <div className="flex items-center gap-1">
                  <IconButton label="Undo" onClick={() => toast("info", "Undo")}><RotateCcw size={14} aria-hidden /></IconButton>
                  <IconButton label="Redo" onClick={() => toast("info", "Redo")}><Undo2 size={14} aria-hidden /></IconButton>
                  <IconButton label="Markdown import" onClick={() => toast("info", "Markdown import dialog")}><FileText size={14} aria-hidden /></IconButton>
                </div>
              </div>
              <div className="flex flex-col gap-3 p-3.5">
                {blocks.map((b, i) => (
                  <div key={b.id} className={cx("t-anim rounded-[var(--st-radius-ctl)] border p-3.5", inspectorBlock === b.id ? "border-[var(--st-accent)]" : "border-[var(--st-border)]")}
                    style={{ background: inspectorBlock === b.id ? "var(--st-accent-subtle)" : "var(--st-surface)" }}
                    onClick={() => setInspectorBlock(b.id)}>
                    {b.type === "paragraph" && <Textarea rows={3} value={b.text} onChange={(e) => updateBlock(b.id, { text: e.target.value })} placeholder="Write, or press + to insert a block…" className="!border-transparent !bg-transparent !px-0" />}
                    {b.type === "heading" && <TextInput value={b.text} onChange={(e) => updateBlock(b.id, { text: e.target.value })} placeholder="Heading" className="!h-10 !text-[16px] !font-bold !border-transparent !bg-transparent !px-0" />}
                    {b.type === "quote" && (
                      <div className="flex flex-col gap-2">
                        <Textarea rows={2} value={b.text} onChange={(e) => updateBlock(b.id, { text: e.target.value })} placeholder="Quote" />
                        <TextInput value={b.label} onChange={(e) => updateBlock(b.id, { label: e.target.value })} placeholder="Attribution" className="h-8" />
                      </div>
                    )}
                    {b.type === "list" && (
                      <div className="flex flex-col gap-2">
                        {(b.items ?? []).map((it, j) => (
                          <div key={j} className="flex gap-2">
                            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />
                            <TextInput value={it} onChange={(e) => { const items = [...(b.items ?? [])]; items[j] = e.target.value; updateBlock(b.id, { items }); }} className="h-8" />
                          </div>
                        ))}
                        <Btn variant="quiet" size="sm" icon={<Plus size={12} aria-hidden />} onClick={() => updateBlock(b.id, { items: [...(b.items ?? []), "New item"] })}>Add item</Btn>
                      </div>
                    )}
                    {b.type === "image" && (
                      <button type="button" onClick={(e) => e.stopPropagation()} className="flex w-full flex-col items-center gap-2 rounded-[var(--st-radius-ctl)] border border-dashed p-6 hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }}>
                        <ImageIcon size={22} aria-hidden style={{ color: "var(--st-muted)" }} />
                        <span className="text-[12.5px] font-semibold text-[var(--st-text-2)]">Choose from media library</span>
                      </button>
                    )}
                    {b.type === "embed-unknown" && (
                      <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <AlertTriangle size={15} aria-hidden style={{ color: "var(--st-warning)" }} />
                        <span className="min-w-0 flex-1 text-[12.5px] text-[var(--st-text-2)]">Stored as <span className="font-mono-technical">{b.unknown}</span> — the block plugin is inactive. Content is preserved.</span>
                      </div>
                    )}
                    <div className="mt-2 flex items-center gap-1 opacity-60 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                      <span className="mr-1 text-[11px] font-semibold text-[var(--st-muted)]">{i + 1}. {BLOCK_LABEL[b.type]}</span>
                      <IconButton label="Move up" onClick={() => moveBlock(b.id, -1)}><ChevronRight size={13} aria-hidden className="-rotate-90" /></IconButton>
                      <IconButton label="Move down" onClick={() => moveBlock(b.id, 1)}><ChevronRight size={13} aria-hidden className="rotate-90" /></IconButton>
                      <IconButton label="Duplicate" onClick={() => duplicateBlock(b.id)}><Plus size={13} aria-hidden /></IconButton>
                      <IconButton label="Delete block" onClick={() => removeBlock(b.id)}><X size={13} aria-hidden /></IconButton>
                    </div>
                  </div>
                ))}
                <button type="button" onClick={() => withBlocks([...blocks, { id: `b${Date.now()}`, type: "paragraph", text: "" }])}
                  className="flex items-center justify-center gap-2 rounded-[var(--st-radius-ctl)] border border-dashed py-3 text-[13px] font-semibold text-[var(--st-text-2)] hover:border-[var(--st-accent)] hover:text-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }}>
                  <Plus size={14} aria-hidden /> Add block
                </button>
              </div>
            </Card>
          </div>

          {/* inspector + publish panel */}
          <div className="flex flex-col gap-4">
            <Card padding="0">
              <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Publish</p>
              <div className="flex flex-col gap-3.5 p-3.5">
                <div>
                  <p className="mb-1.5 text-[12px] font-semibold text-[var(--st-text-2)]">Status</p>
                  <Select value={status} onChange={(e) => { setStatus(e.target.value as ContentItem["status"]); setDirty(true); }}>
                    {["draft", "pending", "published", "scheduled", "trash"].map((s) => <option key={s} value={s}>{s.replace(/\b\w/g, (c) => c.toUpperCase())}</option>)}
                  </Select>
                </div>
                {kind === "post" && (
                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-[var(--st-text-2)]">Categories</p>
                    <div className="flex flex-col gap-2">
                      {categories.slice(0, 4).map((c) => <Checkbox key={c.id} label={c.name} defaultChecked={existing?.categories.includes(c.name)} onChange={() => setDirty(true)} />)}
                    </div>
                  </div>
                )}
                {kind === "page" && (
                  <Field label="Parent page" htmlFor="ed-parent"><Select id="ed-parent"><option value="">(no parent)</option>{seedContent.filter((c) => c.type === "page").map((c) => <option key={c.id}>{c.title}</option>)}</Select></Field>
                )}
                <Field label="Excerpt" htmlFor="ed-exc"><Textarea id="ed-exc" rows={2} value={excerpt} onChange={(e) => { setExcerpt(e.target.value); setDirty(true); }} placeholder="Shown in archives and search" /></Field>
                <div>
                  <p className="mb-1.5 text-[12px] font-semibold text-[var(--st-text-2)]">Featured media</p>
                  <button type="button" onClick={() => toast("info", "Media library — pick from 24 uploaded images or upload a new one")} className="flex w-full items-center gap-2.5 rounded-[var(--st-radius-ctl)] border border-dashed p-2.5 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border-strong)" }}>
                    <ImageIcon size={16} aria-hidden style={{ color: "var(--st-muted)" }} />
                    <span className="text-[12.5px] font-semibold text-[var(--st-text-2)]">{existing?.featured ? existing.featured : "Set featured image"}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--st-text-2)]">Language</span>
                  <Pill tone="muted">{existing?.locale === "bn" ? "বাংলা" : "English"}</Pill>
                </div>
                <Btn variant="primary" block onClick={primaryAction.act} loading={saving}>{primaryAction.label}</Btn>
                <p className="text-center text-[11.5px] text-[var(--st-muted)]">Autosave runs every 30 s while you edit</p>
              </div>
            </Card>

            <Card padding="0">
              <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Inspector</p>
              <div className="flex flex-col gap-3.5 p-3.5">
                {blocks.find((b) => b.id === inspectorBlock) ? (
                  <>
                    <p className="text-[12px] text-[var(--st-text-2)]">Selected: <span className="font-semibold">{BLOCK_LABEL[blocks.find((b) => b.id === inspectorBlock)!.type]}</span></p>
                    {blocks.find((b) => b.id === inspectorBlock)?.type === "heading" && (
                      <Field label="Level" htmlFor="ins-level"><Select id="ins-level" defaultValue="2">{[2, 3, 4].map((l) => <option key={l} value={l}>H{l}</option>)}</Select></Field>
                    )}
                    {blocks.find((b) => b.id === inspectorBlock)?.type === "paragraph" && (
                      <div className="flex flex-col gap-2">
                        <Toggle checked label="Drop cap" onChange={() => setDirty(true)} small />
                        <Toggle checked={false} label="Small text" onChange={() => setDirty(true)} small />
                      </div>
                    )}
                    <Field label="Block anchor" htmlFor="ins-anchor" hint="Deep-link target (optional)."><TextInput id="ins-anchor" placeholder="e.g. workshops-list" className="h-8 font-mono-technical" /></Field>
                  </>
                ) : <p className="text-[12.5px] text-[var(--st-muted)]">Select a block in the canvas to edit its settings.</p>}
              </div>
            </Card>

            <Card padding="0">
              <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Revisions</p>
              <div className="flex flex-col gap-2 p-3.5">
                {[["Current (you)", "just now"], ["Priya Rahman", "2 min ago"], ["Autosave", "12 min ago"]].map(([who, when], i) => (
                  <div key={i} className="flex items-center justify-between text-[12px]">
                    <span className="font-medium" style={{ color: "var(--st-text-2)" }}>{who}</span>
                    <span className="text-[var(--st-muted)]">{when}</span>
                  </div>
                ))}
                <Btn variant="secondary" size="sm" block className="mt-1" onClick={() => toast("info", "Revision compare — 2 versions, 6 lines differ")}>Compare revisions</Btn>
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* preview modal */}
      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Preview" description="Draft preview — never publishes. Only you can see this." size="xl"
        footer={<><Btn variant="quiet" onClick={() => setPreviewOpen(false)}>Close</Btn><Btn variant="primary" onClick={() => { setPreviewOpen(false); save("published"); }}>Publish now</Btn></>}>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <SegTabs ariaLabel="Preview device" tabs={[{ key: "desktop", label: "Desktop" }, { key: "tablet", label: "Tablet" }, { key: "mobile", label: "Mobile" }]} value={previewMode} onChange={setPreviewMode} />
            <Pill tone="warning" dot>Draft preview</Pill>
          </div>
          <div className="mx-auto w-full transition-all" style={{ maxWidth: previewMode === "desktop" ? "100%" : previewMode === "tablet" ? 640 : 360 }}>
            <div className="rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
              <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--st-border-strong)" }} />
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--st-border-strong)" }} />
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--st-border-strong)" }} />
                <span className="mx-auto font-mono-technical text-[11px] text-[var(--st-muted)]">ruaa.org/{kind === "post" ? "posts/" : ""}{title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "untitled"}</span>
              </div>
              <div className="p-5">
                <h1 className="text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{title || "Untitled"}</h1>
                <div className="mt-3"><BlocksView blocks={blocks} /></div>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={trashConfirm} onClose={() => setTrashConfirm(false)} danger confirmLabel="Move to trash"
        title="Move this to trash?" body={`“${title}” stays recoverable for 30 days. Published links return 404 immediately.`}
        onConfirm={() => { toast("info", "Moved to trash"); navigate(`/admin/${kind === "post" ? "posts" : "pages"}`); }} />
    </AdminShell>
  );
}

function EditorMobilePanelChooser() {
  const [panel, setPanel] = useState<"inserter" | "canvas" | "inspector">("canvas");
  return (
    <SegTabs ariaLabel="Editor panel chooser" value={panel} onChange={setPanel} tabs={[{ key: "inserter", label: "Insert" }, { key: "canvas", label: "Write" }, { key: "inspector", label: "Settings" }]} />
  );
}

/* =================== MEDIA =================== */

export function MediaScreen() {
  const { toast } = useApp();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadDone, setUploadDone] = useState(false);
  const filtered = media.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()));
  const item = selected ? media.find((m) => m.id === selected) : null;

  return (
    <AdminShell scope="site">
      <AdminPage title="Media" description="Images and files used across posts, pages and the directory."
        actions={<Btn variant="primary" icon={<Upload size={14} aria-hidden />} loading={uploading} onClick={() => { setUploading(true); setUploadDone(false); setTimeout(() => { setUploading(false); setUploadDone(true); toast("success", "2 files uploaded"); }, 1100); }}>Upload</Btn>}>
        {uploadDone && <Banner tone="danger" title="1 file couldn't be uploaded" onDismiss={() => setUploadDone(false)}>mixer-booths-final.jpg exceeds the 8 MB limit. <button className="font-semibold underline" style={{ color: "var(--st-link)" }} onClick={() => { setUploadDone(false); toast("success", "Re-uploaded at 6.2 MB — compression applied"); }}>Retry with a smaller version</button></Banner>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search media" className="pl-9" aria-label="Search media" />
          </div>
          <SegTabs ariaLabel="Media view" tabs={[{ key: "grid", label: "Grid" }, { key: "list", label: "List" }]} value={view} onChange={setView} />
        </div>

        <div className="rounded-[var(--st-radius-card)] border-2 border-dashed p-8 text-center" style={{ borderColor: "var(--st-border-strong)" }}>
          <Upload size={22} aria-hidden className="mx-auto" style={{ color: "var(--st-muted)" }} />
          <p className="mt-2 text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>Drop files to upload</p>
          <p className="text-[12px] text-[var(--st-text-2)]">Images up to 8 MB · PDF, DOCX, XLSX up to 20 MB</p>
        </div>

        {view === "grid" ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((m) => (
              <button key={m.id} type="button" onClick={() => setSelected(m.id)} className="t-anim group flex flex-col overflow-hidden rounded-[var(--st-radius-ctl)] border hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
                <span className="grid h-28 place-items-center" style={{ background: `linear-gradient(135deg, hsl(${m.hue} 36% 88%), hsl(${(m.hue + 40) % 360} 30% 92%))` }}>
                  {m.type === "image" ? <ImageIcon size={26} aria-hidden style={{ color: `hsl(${m.hue} 30% 40%)` }} /> : <FileText size={26} aria-hidden style={{ color: `hsl(${m.hue} 30% 40%)` }} />}
                </span>
                <span className="truncate px-2.5 py-2 text-left font-mono-technical text-[11.5px] font-medium" style={{ color: "var(--st-text)" }}>{m.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <Card className="!p-0" padding="0">
            {filtered.map((m) => (
              <button key={m.id} type="button" onClick={() => setSelected(m.id)} className="flex w-full flex-wrap items-center gap-3.5 border-b p-3.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: `hsl(${m.hue} 36% 90%)` }}>
                  {m.type === "image" ? <ImageIcon size={16} aria-hidden style={{ color: `hsl(${m.hue} 30% 40%)` }} /> : <FileText size={16} aria-hidden style={{ color: `hsl(${m.hue} 30% 40%)` }} />}
                </span>
                <span className="min-w-0 flex-1"><span className="block truncate font-mono-technical text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span><span className="block text-[12px] text-[var(--st-text-2)]">{m.dimensions} · {m.size}</span></span>
                <span className="hidden text-[12px] text-[var(--st-text-2)] sm:block">{m.uploadedBy} · {m.uploaded}</span>
                <span className="hidden max-w-[160px] truncate text-[12px] text-[var(--st-muted)] md:block">Used in: {m.usedIn}</span>
              </button>
            ))}
          </Card>
        )}

        <Modal open={!!item} onClose={() => setSelected(null)} title="Asset details" size="md"
          footer={<><Btn variant="quiet" onClick={() => setSelected(null)}>Close</Btn><Btn variant="secondary" onClick={() => { setSelected(null); toast("info", "Opened image editor"); }}>Edit image</Btn><Btn variant="danger" onClick={() => { setSelected(null); toast("info", "Deleted (still referenced items keep a copy)"); }}>Delete</Btn></>}>
          {item && (
            <div className="flex flex-col gap-4">
              <div className="grid h-40 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: `linear-gradient(135deg, hsl(${item.hue} 36% 88%), hsl(${(item.hue + 40) % 360} 30% 92%))` }}>
                {item.type === "image" ? <ImageIcon size={34} aria-hidden style={{ color: `hsl(${item.hue} 30% 40%)` }} /> : <FileText size={34} aria-hidden style={{ color: `hsl(${item.hue} 30% 40%)` }} />}
              </div>
              <KeyValue columns={2} items={[
                { k: "File", v: item.name, mono: true },
                { k: "Type", v: item.type },
                { k: "Dimensions", v: item.dimensions, mono: true },
                { k: "Size", v: item.size, mono: true },
                { k: "Uploaded", v: `${item.uploaded} by ${item.uploadedBy}` },
                { k: "Used in", v: item.usedIn },
              ]} />
              <Field label="Alt text" htmlFor="md-alt" hint="Required for accessibility on public pages."><TextInput id="md-alt" defaultValue={item.alt} /></Field>
            </div>
          )}
        </Modal>
      </AdminPage>
    </AdminShell>
  );
}

/* =================== COMMENTS =================== */

export function CommentsScreen() {
  const { commentList, setCommentStatus, toast } = useApp();
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "spam" | "trash">("all");
  const rows = commentList.filter((c) => filter === "all" || c.status === filter);

  return (
    <AdminShell scope="site">
      <AdminPage title="Comments" description="Moderation queue for member and visitor comments."
        actions={<Pill tone="warning" dot>{commentList.filter((c) => c.status === "pending").length} pending</Pill>}>
        <Tabs2 value={filter} onChange={setFilter} />
        <Card className="!p-0" padding="0">
          {rows.map((c) => (
            <div key={c.id} className="flex flex-wrap items-start gap-3.5 border-b p-4 last:border-0" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={c.author} hue={c.hue} size={38} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{c.author}</span>
                  <StatusPill status={c.status} />
                  <span className="text-[11.5px] text-[var(--st-muted)]">{c.date}</span>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{c.body}</p>
                <p className="mt-1.5 text-[12px] text-[var(--st-muted)]">on <span className="font-semibold" style={{ color: "var(--st-link)" }}>{c.postTitle}</span> · {c.replies} replies</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {c.status !== "approved" && <Btn variant="secondary" size="sm" icon={<UserCheck size={13} aria-hidden />} onClick={() => { setCommentStatus(c.id, "approved"); toast("success", "Comment approved"); }}>Approve</Btn>}
                {c.status !== "spam" && <Btn variant="quiet" size="sm" onClick={() => { setCommentStatus(c.id, "spam"); toast("info", "Marked as spam"); }}>Spam</Btn>}
                {c.status !== "trash" && <Btn variant="quiet" size="sm" onClick={() => { setCommentStatus(c.id, "trash"); toast("info", "Moved to trash"); }}>Trash</Btn>}
              </div>
            </div>
          ))}
          {rows.length === 0 && <div className="p-6"><EmptyState icon={<MessageSquare size={18} />} title="Nothing in this queue" body="New comments land here as they arrive." /></div>}
        </Card>
        <Banner tone="info">Bulk moderation and keyboard shortcuts (j/k, a/s/t) are available in the full queue view.</Banner>
      </AdminPage>
    </AdminShell>
  );
}

function Tabs2({ value, onChange }: { value: string; onChange: (v: never) => void }) {
  const counts: Record<string, number> = {
    all: comments.length, pending: comments.filter((c) => c.status === "pending").length,
    approved: comments.filter((c) => c.status === "approved").length, spam: comments.filter((c) => c.status === "spam").length,
    trash: comments.filter((c) => c.status === "trash").length,
  };
  return (
    <div role="tablist" aria-label="Comment filters" className="flex flex-wrap gap-1 border-b" style={{ borderColor: "var(--st-border)" }}>
      {(["all", "pending", "approved", "spam", "trash"] as const).map((k) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k as never)}
          className="t-anim -mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[13px] font-semibold"
          style={{ borderColor: value === k ? "var(--st-accent)" : "transparent", color: value === k ? "var(--st-accent-strong)" : "var(--st-text-2)" }}>
          {k[0].toUpperCase() + k.slice(1)} <Pill tone={k === "pending" ? "warning" : "muted"}>{counts[k]}</Pill>
        </button>
      ))}
    </div>
  );
}

/* =================== MEMBERS (site admin) =================== */

export function MembersAdminScreen() {
  const { memberList, patchMember, toast, navigate } = useApp();
  const [confirmApprove, setConfirmApprove] = useState<string[] | null>(null);
  const [edit, setEdit] = useState<(typeof memberList)[0] | null>(null);

  const columns: Column<(typeof memberList)[0]>[] = [
    {
      key: "name", label: "Member", sortable: true, sortValue: (r) => r.name,
      render: (r) => (
        <button type="button" className="flex min-w-0 items-center gap-2.5 text-left" onClick={() => navigate(`/member/${r.id}`)}>
          <Avatar name={r.name} hue={r.hue} size={32} />
          <span className="min-w-0"><span className="block truncate font-semibold hover:underline" style={{ color: "var(--st-text)" }}>{r.name}</span><span className="block truncate text-[12px] text-[var(--st-muted)]">{r.email}</span></span>
        </button>
      ),
    },
    { key: "batch", label: "Batch / Dept", sortable: true, sortValue: (r) => r.batch, render: (r) => <span className="text-[12.5px]">{r.dept} · {r.batch}</span> },
    { key: "type", label: "Member type", render: (r) => <Pill tone="muted">{r.memberType}</Pill> },
    { key: "membership", label: "Membership", render: (r) => <StatusPill status={r.membershipStatus} /> },
    { key: "status", label: "Account", render: (r) => <StatusPill status={r.status} /> },
    { key: "points", label: "Points", align: "right", sortable: true, sortValue: (r) => r.points, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.points}</span> },
    { key: "last", label: "Last active", render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.lastActive}</span> },
  ];

  return (
    <AdminShell scope="site">
      <AdminPage title="Members" description="Approve registrations, manage this site's members and issue ID cards."
        actions={<><Btn variant="secondary" icon={<IdCard size={14} aria-hidden />} onClick={() => navigate("/admin/id-cards")}>ID cards</Btn><Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => toast("success", "3 invites queued — each link is single-use and expires in 7 days")}>Invite member</Btn></>}>
        <DataTable
          ariaLabel="Members list"
          rows={memberList}
          columns={columns}
          getRowId={(r) => r.id}
          search={(r, q) => `${r.name} ${r.email} ${r.company} ${r.dept} ${r.batch} ${r.city}`.toLowerCase().includes(q)}
          filters={[
            { key: "status", label: "Account status", options: ["active", "invited", "suspended", "pending"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v },
            { key: "mtype", label: "Member type", options: ["Life member", "Annual member", "Organization member", "Youth member"].map((s) => ({ value: s, label: s })), predicate: (r, v) => r.memberType === v },
            { key: "chapter", label: "Chapter", options: ["Dhaka", "North America", "Europe"].map((s) => ({ value: s, label: s })), predicate: (r, v) => r.chapter === v },
          ]}
          bulkActions={(sel, clear) => (
            <>
              <Btn variant="primary" size="sm" icon={<UserCheck size={13} aria-hidden />} onClick={() => setConfirmApprove(sel)}>Approve membership</Btn>
              <Btn variant="secondary" size="sm" icon={<IdCard size={13} aria-hidden />} onClick={() => { toast("info", `${sel.length} ID cards queued for rendering`); clear(); }}>Issue ID cards</Btn>
              <Btn variant="secondary" size="sm" onClick={() => { toast("success", "Welcome email sent"); clear(); }}>Send welcome email</Btn>
            </>
          )}
          rowActions={(r) => (
            <Menu trigger={<IconButton label="Row actions"><MoreHorizontal size={15} aria-hidden /></IconButton>}>
              {(close) => (
                <>
                  <MenuItem icon={<Eye size={14} />} onClick={() => { navigate(`/member/${r.id}`); close(); }}>View profile</MenuItem>
                  <MenuItem icon={<Pencil size={14} />} onClick={() => { setEdit(r); close(); }}>Edit member</MenuItem>
                  {r.status === "pending" && <MenuItem icon={<UserCheck size={14} />} onClick={() => { patchMember(r.id, { status: "active", membershipStatus: "active" }); toast("success", `${r.name} approved`); close(); }}>Approve</MenuItem>}
                  <MenuItem icon={<IdCard size={14} />} onClick={() => { toast("info", "ID card queued"); close(); }}>Issue ID card</MenuItem>
                  <MenuItem icon={<Star size={14} />} onClick={() => { setEdit(r); close(); }}>Adjust points</MenuItem>
                  <MenuItem danger icon={<X size={14} />} onClick={() => { patchMember(r.id, { status: "suspended" }); toast("info", "Suspended — they can't sign in"); close(); }}>Suspend</MenuItem>
                </>
              )}
            </Menu>
          )}
          mobileCard={(r) => (
            <div className="flex items-center gap-3">
              <Avatar name={r.name} hue={r.hue} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{r.name}</p>
                <p className="truncate text-[12px] text-[var(--st-text-2)]">{r.dept} · {r.batch} · {r.memberType}</p>
              </div>
              <StatusPill status={r.status} />
            </div>
          )}
        />
      </AdminPage>
      <EntityEditModal entity={edit} title="Edit member" description={edit ? `${edit.dept} · ${edit.batch} · ${edit.memberType}` : ""}
        fields={[
          { key: "name", label: "Full name", required: true },
          { key: "email", label: "Email", required: true },
          { key: "phone", label: "Phone" },
          { key: "headline", label: "Headline", wide: true },
          { key: "company", label: "Company" },
          { key: "roleTitle", label: "Role title" },
          { key: "city", label: "City" },
          { key: "country", label: "Country" },
          { key: "dept", label: "Department", type: "select", options: ["CSE", "EEE", "CE", "ME", "BBA", "English", "Sociology"] },
          { key: "batch", label: "Batch" },
          { key: "chapter", label: "Chapter", type: "select", options: ["Dhaka", "North America", "Europe"] },
          { key: "memberType", label: "Member type", type: "select", options: ["Life member", "Annual member", "Organization member", "Youth member"] },
          { key: "membershipStatus", label: "Membership", type: "select", options: ["active", "expiring", "pending", "lapsed"] },
          { key: "status", label: "Account", type: "select", options: ["active", "invited", "suspended", "pending"] },
          { key: "points", label: "Points", type: "number" },
          { key: "skills", label: "Skills", hint: "Comma separated", wide: true },
        ]}
        onClose={() => setEdit(null)}
        onSave={(patch) => { if (edit) patchMember(edit.id, patch); toast("success", `Member updated — "${patch.name ?? edit?.name}" saved`); }} />
      <ConfirmDialog open={!!confirmApprove} onClose={() => setConfirmApprove(null)} confirmLabel="Approve"
        title={`Approve ${confirmApprove?.length ?? 0} member${confirmApprove?.length === 1 ? "" : "s"}?`}
        body="Approval grants member access, adds them to the directory, and queues a welcome email and ID card."
        onConfirm={() => { confirmApprove?.forEach((id) => patchMember(id, { status: "active", membershipStatus: "active" })); toast("success", `${confirmApprove?.length} members approved`); }} />
    </AdminShell>
  );
}

/* =================== ID CARDS =================== */

export function IdCardsScreen() {
  const { memberList, toast } = useApp();
  const [batchSize, setBatchSize] = useState(25);
  const [rendering, setRendering] = useState(false);
  const eligible = memberList.filter((m) => m.status === "active");
  return (
    <AdminShell scope="site">
      <AdminPage title="Member ID cards" description="Issue, refresh and bulk-download member ID cards. Cards auto-refresh after renewal."
        breadcrumb={[{ label: "Members", to: "/admin/members" }, { label: "ID cards" }]}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Card><p className="flex min-w-0 items-baseline justify-between gap-2"><span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Issued</span><span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">currently valid</span></p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-text)" }}>{(eligible.length * 1057).toLocaleString()}</p></Card>
          <Card><p className="flex min-w-0 items-baseline justify-between gap-2"><span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Expiring in 30 days</span><span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">refresh after renewal</span></p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-warning)" }}>311</p></Card>
          <Card><p className="flex min-w-0 items-baseline justify-between gap-2"><span className="shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Render queue</span><span className="min-w-0 truncate text-[11px] text-[var(--st-muted)]">nothing pending</span></p><p className="mt-1.5 font-mono-technical text-[24px] font-bold" style={{ color: "var(--st-text)" }}>0</p></Card>
        </div>
        <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Bulk download</p>
          <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">Export a ZIP of ID cards for a chapter, member type or batch. Cards render server-side; large batches run as a background task you can monitor in the platform task queue.</p>
          <div className="mt-3.5 flex flex-wrap items-end gap-3">
            <Field label="Chapter" htmlFor="idc-ch"><Select id="idc-ch"><option>All chapters</option><option>Dhaka</option><option>North America</option><option>Europe</option></Select></Field>
            <Field label="Member type" htmlFor="idc-mt"><Select id="idc-mt"><option>All types</option><option>Life member</option><option>Annual member</option><option>Organization member</option></Select></Field>
            <Field label="Batch size" htmlFor="idc-bn"><TextInput id="idc-bn" type="number" value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} className="font-mono-technical w-24" /></Field>
            <Btn variant="primary" loading={rendering} onClick={() => { setRendering(true); setTimeout(() => { setRendering(false); toast("success", `${batchSize} cards queued — task k-8804`); }, 900); }}>Queue batch ({batchSize})</Btn>
          </div>
        </Card>
        <Card className="!p-0" padding="0">
          <p className="border-b p-3.5 text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Recent issues</p>
          {memberList.slice(0, 6).map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-3 border-b px-3.5 py-2.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={m.name} hue={m.hue} size={32} />
              <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{m.name}</span><span className="block font-mono-technical text-[11.5px] text-[var(--st-muted)]">RUAA-{m.id.slice(2).padStart(5, "0")}-{m.batch}</span></span>
              <Pill tone={m.membershipStatus === "active" ? "success" : "warning"}>{m.memberType}</Pill>
              <Btn variant="secondary" size="sm" onClick={() => toast("success", "Card downloaded")}>Download</Btn>
            </div>
          ))}
        </Card>
      </AdminPage>
    </AdminShell>
  );
}

export const __adminUnused = { CheckCircle2, Clock, Grid2X2, LayoutList, Loader2, money, pointRules, useMemo, Save, Search };
