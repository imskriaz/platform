"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUp, ArrowDown, BookOpen, Clock, Eye, Heart, MessageSquare, Minus, Newspaper, PenSquare, Plus, Send, Share2, Sparkles, Trash2,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { ShareWithMemberButton } from "./chat";

import {
  Avatar, Banner, Btn, Card, Crumbs, EmptyState, Field, Modal, PageHead, Pill, SegTabs, SectionHead, TextInput, Textarea, UploadDropzone, cx, readImageFile,
} from "./ui";
import { memberById } from "./data";
import type { Article, ArticleBlock, ArticleBlockKind } from "./types";

/* =================== /articles — the reading room =================== */

function coverGradient(article: Article): string {
  const hues = [168, 210, 285, 12, 52, 190, 355];
  const h = hues[Math.abs(article.id.length * 7 + article.title.length) % hues.length];
  return `linear-gradient(135deg, hsl(${h} 55% 42%), hsl(${(h + 40) % 360} 60% 30%))`;
}

function ArticleCard({ article, wide }: { article: Article; wide?: boolean }) {
  const { navigate, memberList } = useApp();
  const author = memberList.find((m) => m.id === article.authorId) ?? memberById(article.authorId);
  return (
    <Card className={cx("group !p-0 t-anim")} padding="0">
      <button type="button" onClick={() => navigate(`/articles/${article.id}`)} className="block w-full text-left" aria-label={`Read ${article.title}`}>
        <div className="relative h-32 overflow-hidden" style={{ background: article.coverUrl ? undefined : coverGradient(article) }}>
          {article.coverUrl && <img src={article.coverUrl} alt="" aria-hidden className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />}
          {!article.coverUrl && (
            <span aria-hidden className="absolute bottom-3 right-3 grid h-9 w-9 place-items-center rounded-[10px] bg-white/15 text-white backdrop-blur-sm">
              <Newspaper size={16} />
            </span>
          )}
          <div className="absolute left-3 top-3 flex gap-1.5">
            {article.status === "draft" && <Pill tone="warning" dot>Draft</Pill>}
            {article.featured && <Pill tone="accent" dot>Featured</Pill>}
          </div>
        </div>
        <div className="p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">{article.topic}</p>
          <h3 className={cx("mt-1 font-bold leading-snug", wide ? "text-[17px]" : "text-[15.5px]")} style={{ color: "var(--st-text)" }}>{article.title}</h3>
          <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--st-text-2)]">{article.excerpt}</p>
          <div className="mt-3 flex items-center gap-2.5">
            <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 140} size={26} src={author?.avatarUrl} />
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{author?.name}</span>
            <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--st-muted)]"><Clock size={11} aria-hidden /> {article.readMinutes} min</span>
            <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--st-muted)]"><Heart size={11} aria-hidden /> {article.likes}</span>
            <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--st-muted)]"><MessageSquare size={11} aria-hidden /> {article.comments.length}</span>
          </div>
        </div>
      </button>
    </Card>
  );
}

export function ArticlesScreen() {
  const { articleList, navigate, signedIn, query, currentMember } = useApp();
  const q = (query.q ?? "").toLowerCase();
  const topic = query.topic ?? "";
  const sort = query.sort ?? "";
  const mine = articleList.filter((a) => currentMember && a.authorId === currentMember.id);
  const published = articleList.filter((a) => a.status === "published");
  const filtered = published
    .filter((a) => (!q || `${a.title} ${a.excerpt} ${a.tags.join(" ")}`.toLowerCase().includes(q))
      && (!topic || a.topic === topic)
      && (!signedIn || true))
    .sort((a, b) => sort === "Most liked" ? b.likes - a.likes : sort === "Most discussed" ? b.comments.length - a.comments.length : 0);
  const featured = filtered.find((a) => a.featured) ?? filtered[0];
  const rest = filtered.filter((a) => a !== featured);
  const topics = [...new Set(articleList.map((a) => a.topic))];

  return (
    <SiteShell wide>
      {mine.length > 0 && (
        <Card className="mb-5">
          <SectionHead title="Your desk" hint={`Drafts and published pieces (${mine.length})`} />
          <div className="flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
            {mine.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <Avatar name={a.title.slice(0, 2)} hue={42} size={30} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(`/articles/${a.id}`)}>
                  <p className="truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{a.title}</p>
                  <p className="text-[11.5px] text-[var(--st-muted)]">{a.status === "draft" ? `Draft · last edited ${a.publishedAt === "—" ? "today" : a.publishedAt}` : `Published ${a.publishedAt} · ${a.likes} likes`}</p>
                </button>
                <Pill tone={a.status === "draft" ? "warning" : "success"} dot>{a.status}</Pill>
                <Btn variant="quiet" size="sm" icon={<PenSquare size={13} aria-hidden />} onClick={() => navigate(`/articles/${a.id}/edit`)}>Edit</Btn>
              </div>
            ))}
          </div>
        </Card>
      )}

      {featured && (
        <div className="mb-5">
          <SectionHead title="Featured read" hint="Editor's pick from this month" />
          <ArticleCard article={featured} wide />
        </div>
      )}

      {rest.length === 0 && !featured ? (
        <EmptyState icon={<Newspaper size={22} aria-hidden />} title="No articles yet"
          body={q || topic ? "Nothing matches those filters — try clearing them." : "Be the first to publish — write something the network will remember."}
          action={signedIn ? <Btn variant="primary" size="sm" icon={<PenSquare size={13} aria-hidden />} onClick={() => navigate("/articles/new")}>Write the first article</Btn> : undefined} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rest.map((a) => <ArticleCard key={a.id} article={a} />)}
        </div>
      )}

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
            <Sparkles size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Publishing pays</p>
            <p className="text-[12.5px] text-[var(--st-text-2)]">Each published article earns +50 points, a badge tick on your profile, and a card in the community feed. Topics in rotation: {topics.join(" · ")}.</p>
          </div>
        </div>
      </Card>
    </SiteShell>
  );
}

/* =================== /articles/:id — the reading view =================== */

export function ArticleDetailScreen({ id }: { id: string }) {
  const { articleList, navigate, likeArticle, commentArticle, signedIn, currentMember, toast } = useApp();
  const [comment, setComment] = useState("");
  const [photoModal, setPhotoModal] = useState(false);
  const article = articleList.find((a) => a.id === id);

  if (!article) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-md py-16">
          <EmptyState icon={<Newspaper size={22} aria-hidden />} title="Article not found" body="This story may have been unpublished." action={<Btn variant="primary" onClick={() => navigate("/articles")}>All articles</Btn>} />
        </div>
      </SiteShell>
    );
  }

  const author = memberById(article.authorId);
  const isMine = currentMember?.id === article.authorId;
  const related = articleList.filter((a) => a.id !== article.id && a.status === "published" && (a.topic === article.topic || a.authorId === article.authorId)).slice(0, 2);
  const initialsOf = (name: string) => name.split(" ").map((w) => w[0]).join("");

  return (
    <SiteShell wide>
      <div className="mb-4"><Crumbs items={[{ label: "Articles", to: "/articles" }, { label: article.title }]} /></div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <Card className="!p-0" padding="0">
            <div className="relative h-44 sm:h-56" style={{ background: article.coverUrl ? undefined : coverGradient(article) }}>
              {article.coverUrl && <img src={article.coverUrl} alt="" aria-hidden className="h-full w-full object-cover" />}
              <div className="absolute left-4 top-4 flex gap-1.5">
                <Pill tone="accent" dot>{article.topic}</Pill>
                {article.status === "draft" && <Pill tone="warning" dot>Draft — only you see this</Pill>}
              </div>
            </div>
            <div className="p-5 sm:p-7">
              <h1 className="text-[24px] font-bold leading-tight sm:text-[28px]" style={{ color: "var(--st-text)" }}>{article.title}</h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--st-text-2)]">{article.excerpt}</p>

              <div className="mt-5 flex flex-wrap items-center gap-3 border-y py-3.5" style={{ borderColor: "var(--st-border)" }}>
                <button type="button" className="t-anim flex items-center gap-2.5 text-left" onClick={() => navigate(`/member/${article.authorId}`)}>
                  <span className="rounded-full" style={{ boxShadow: "0 0 0 2px var(--st-surface), 0 0 0 3.5px hsl(42 60% 45%)" }}>
                    <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 42} size={44} src={author?.avatarUrl} />
                  </span>
                  <span>
                    <span className="block text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{author?.name}</span>
                    <span className="block text-[12px] text-[var(--st-text-2)]">{author?.headline}</span>
                  </span>
                </button>
                <div className="ml-auto flex flex-wrap items-center gap-3 text-[12px] text-[var(--st-muted)]">
                  <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> {article.readMinutes} min read</span>
                  <span className="flex items-center gap-1"><Eye size={12} aria-hidden /> {article.publishedAt}</span>
                </div>
              </div>

              {/* body blocks */}
              <div className="mt-5 flex flex-col gap-4">
                {article.body.map((b) => (
                  <ArticleBlockView key={b.id} block={b} />
                ))}
              </div>

              {/* tags */}
              <div className="mt-6 flex flex-wrap gap-1.5">
                {article.tags.map((t) => <Pill key={t} tone="muted">#{t}</Pill>)}
              </div>

              {/* engage bar */}
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t pt-4" style={{ borderColor: "var(--st-border)" }}>
                <Btn variant={article.liked ? "primary" : "secondary"} size="sm" icon={<Heart size={13} aria-hidden />} onClick={() => { if (!signedIn) { navigate("/login"); return; } likeArticle(article.id); }}>
                  {article.liked ? "Liked" : "Like"} · {article.likes}
                </Btn>
                <Btn variant="secondary" size="sm" icon={<MessageSquare size={13} aria-hidden />} onClick={() => { document.getElementById("article-comments")?.scrollIntoView({ behavior: "smooth" }); }}>
                  Comments · {article.comments.length}
                </Btn>
                <ShareWithMemberButton kind="article" id={article.id} size="sm" contextLabel={`Article share · ${article.title}`} />
                <Btn variant="quiet" size="sm" icon={<Send size={13} aria-hidden />} onClick={() => { void navigator.clipboard?.writeText(`https://ruaa.example/articles/${article.id}`).catch(() => undefined); toast("success", "Article link copied"); }}>
                  Copy link
                </Btn>
                {isMine && <Btn variant="ghost-accent" size="sm" icon={<PenSquare size={13} aria-hidden />} className="ml-auto" onClick={() => navigate(`/articles/${article.id}/edit`)}>Edit</Btn>}
              </div>
            </div>
          </Card>

          {/* comments */}
          <Card id="article-comments" className="mt-5">
            <SectionHead title={`Comments (${article.comments.length})`} hint="Join the conversation — keep it kind and specific." />
            {signedIn ? (
              <div className="mt-3 flex gap-2.5">
                <Avatar name={currentMember?.name ?? ""} hue={currentMember?.hue ?? 42} size={34} src={currentMember?.avatarUrl} />
                <div className="flex-1">
                  <Textarea rows={2} value={comment} placeholder="Add a comment…" aria-label="Add a comment"
                    onChange={(e) => setComment(e.target.value)} />
                  <div className="mt-2 flex justify-end">
                    <Btn variant="primary" size="sm" disabled={!comment.trim()} onClick={() => { commentArticle(article.id, comment.trim()); setComment(""); }}>Comment</Btn>
                  </div>
                </div>
              </div>
            ) : (
              <Banner tone="info" title="Sign in to comment">Comments are a members-only conversation.</Banner>
            )}
            <div className="mt-4 flex flex-col gap-4">
              {article.comments.map((c) => {
                const cm = memberById(c.authorId);
                return (
                  <div key={c.id} className="flex gap-2.5">
                    <Avatar name={cm?.name ?? initialsOf(c.authorId)} hue={cm?.hue ?? 140} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="text-[13.5px] font-bold hover:underline" style={{ color: "var(--st-text)" }} onClick={() => navigate(`/member/${c.authorId}`)}>{cm?.name ?? "Member"}</button>
                        <span className="text-[11.5px] text-[var(--st-muted)]">{c.at}</span>
                      </div>
                      <p className="mt-0.5 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text)" }}>{c.text}</p>
                    </div>
                  </div>
                );
              })}
              {article.comments.length === 0 && <p className="py-4 text-center text-[12.5px] text-[var(--st-muted)]">No comments yet — start the thread.</p>}
            </div>
          </Card>
        </div>

        {/* right rail */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
          <Card>
            <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => navigate(`/member/${article.authorId}`)}>
              <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 42} size={52} src={author?.avatarUrl} />
              <span className="min-w-0">
                <span className="block text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{author?.name}</span>
                <span className="block truncate text-[12px] text-[var(--st-text-2)]">{author?.headline}</span>
                <span className="mt-0.5 block text-[11.5px] text-[var(--st-muted)]">{author?.points ?? 0} pts · {author?.level}</span>
              </span>
            </button>
            <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">{author?.bio ?? "Writes about the craft behind the community."}</p>
            <div className="mt-3 flex gap-2">
              <ShareWithMemberButton kind="member" id={article.authorId} size="sm" label="Share profile" variant="secondary" contextLabel={`Author profile · ${author?.name}`} />
              <Btn variant="ghost-accent" size="sm" onClick={() => navigate(`/member/${article.authorId}`)}>View profile</Btn>
            </div>
          </Card>

          {related.length > 0 && (
            <Card>
              <SectionHead title="More like this" hint="Same topic or author" />
              <div className="mt-2 flex flex-col gap-3">
                {related.map((a) => (
                  <button key={a.id} type="button" onClick={() => navigate(`/articles/${a.id}`)} className="t-anim flex items-start gap-2.5 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]">
                    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: coverGradient(a) }}>
                      <Newspaper size={14} />
                    </span>
                    <span className="min-w-0">
                      <span className="block line-clamp-2 text-[12.5px] font-semibold leading-snug" style={{ color: "var(--st-text)" }}>{a.title}</span>
                      <span className="mt-0.5 block text-[11px] text-[var(--st-muted)]">{memberById(a.authorId)?.name} · {a.readMinutes} min</span>
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <SectionHead title="About articles" hint="How publishing works here" />
            <ul className="mt-2 flex flex-col gap-2 text-[12.5px] text-[var(--st-text-2)]">
              {["+50 points per published article", "Your pieces list on your profile's Articles tab", "Any object on the platform can be shared into a chat", "Community reports moderate all content"].map((li) => (
                <li key={li} className="flex items-start gap-2">
                  <span aria-hidden className="mt-[6px] h-1 w-1 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} /> {li}
                </li>
              ))}
            </ul>
            <Btn variant="secondary" size="sm" block className="mt-3" icon={<PenSquare size={13} aria-hidden />} onClick={() => navigate("/articles/new")}>Start writing</Btn>
          </Card>
        </aside>
      </div>
    </SiteShell>
  );
}

function ArticleBlockView({ block }: { block: ArticleBlock }) {
  if (block.kind === "h") return <h2 className="text-[19px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{block.text}</h2>;
  if (block.kind === "quote") return (
    <blockquote className="border-l-[3px] pl-4 text-[17px] font-medium italic leading-relaxed" style={{ borderColor: "var(--st-accent)", color: "var(--st-text-2)" }}>
      “{block.text}”
    </blockquote>
  );
  if (block.kind === "li") return (
    <p className="flex items-start gap-2.5 text-[15px] leading-relaxed" style={{ color: "var(--st-text)" }}>
      <span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />
      {block.text}
    </p>
  );
  if (block.kind === "img") return (
    <figure className="flex flex-col gap-2">
      <img src={block.url} alt={block.caption ?? "Article illustration"} className="max-h-96 w-full rounded-[var(--st-radius-ctl)] border object-cover" style={{ borderColor: "var(--st-border)" }} />
      {block.caption && <figcaption className="text-[12px] text-[var(--st-muted)]">{block.caption}</figcaption>}
    </figure>
  );
  return <p className="text-[15.5px] leading-[1.75]" style={{ color: "var(--st-text)" }}>{block.text}</p>;
}

/** generic image picker used for article covers and inline images */
function ImagePickerModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (url: string) => void }) {
  const { toast } = useApp();
  return (
    <Modal open={open} onClose={onClose} size="sm" title="Choose an image" description="JPEG or PNG up to 5 MB — it becomes part of the article.">
      <UploadDropzone hint="Drop a picture here, or click to browse"
        onFile={async (f) => {
          if (f.size > 5 * 1024 * 1024) { toast("danger", "That image is over 5 MB — try a smaller one"); return; }
          const url = await readImageFile(f);
          onPick(url);
          onClose();
        }} />
    </Modal>
  );
}

/* =================== /articles/new + /articles/:id/edit — the editor =================== */

const BLOCK_LABELS: Record<ArticleBlockKind, { label: string; hint: string }> = {
  p: { label: "Paragraph", hint: "Body text" },
  h: { label: "Heading", hint: "Section break" },
  quote: { label: "Quote", hint: "A line that deserves air" },
  li: { label: "List item", hint: "Bulleted point" },
  img: { label: "Image", hint: "Uploaded picture + caption" },
};

export function ArticleEditorScreen({ id }: { id: string }) {
  const { articleList, publishArticle, patchArticle, navigate, signedIn, currentMember, toast } = useApp();
  const editing = id !== "new" ? articleList.find((a) => a.id === id) : undefined;
  const [title, setTitle] = useState(editing?.title ?? "");
  const [excerpt, setExcerpt] = useState(editing?.excerpt ?? "");
  const [topic, setTopic] = useState(editing?.topic ?? "Career mentorship");
  const [tags, setTags] = useState(editing?.tags.join(", ") ?? "");
  const [cover, setCover] = useState<string | undefined>(editing?.coverUrl);
  const [blocks, setBlocks] = useState<ArticleBlock[]>(editing?.body ?? [{ id: `ab-${Date.now()}`, kind: "p", text: "" }]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [photoModal, setPhotoModal] = useState(false);
  const [imgTarget, setImgTarget] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  if (!signedIn || !currentMember) {
    return <SiteShell><div className="mx-auto max-w-md py-16"><EmptyState title="Sign in to write" body="Articles are published by members." action={<Btn variant="primary" onClick={() => navigate("/login")}>Sign in</Btn>} /></div></SiteShell>;
  }

  const words = blocks.reduce((s, b) => s + (b.text ? b.text.split(/\s+/).length : 0), 0);
  const readMinutes = Math.max(1, Math.round(words / 200));
  const valid = title.trim().length > 4 && excerpt.trim().length > 10 && blocks.some((b) => (b.text ?? "").trim().length > 20);

  const setBlock = (bid: string, patch: Partial<ArticleBlock>) => {
    setBlocks((list) => list.map((b) => b.id === bid ? { ...b, ...patch } : b));
    setDirty(true);
  };
  const addBlock = (kind: ArticleBlockKind) => {
    setBlocks((list) => [...list, { id: `ab-${Date.now()}-${list.length}`, kind, text: "" }]);
    setDirty(true);
  };
  const moveBlock = (idx: number, dir: -1 | 1) => {
    setBlocks((list) => {
      const next = [...list];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return list;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setDirty(true);
  };
  const removeBlock = (bid: string) => {
    setBlocks((list) => list.filter((b) => b.id !== bid));
    setDirty(true);
  };

  const publish = (asDraft: boolean) => {
    const clean = blocks
      .filter((b) => (b.text ?? "").trim() !== "" || b.kind === "img")
      .map((b) => ({ ...b, text: (b.text ?? "").trim() }));
    const draft = {
      title: title.trim(), excerpt: excerpt.trim(), coverUrl: cover,
      body: clean, tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6),
      topic, featured: editing?.featured ?? false,
    };
    if (editing) {
      patchArticle(editing.id, { ...draft, status: asDraft ? "draft" : "published" });
      toast(asDraft ? "info" : "success", asDraft ? "Draft saved" : "Article updated & live");
      navigate(`/articles/${editing.id}`);
    } else {
      publishArticle(draft, { draft: asDraft });
      navigate("/articles");
    }
  };

  return (
    <SiteShell wide>
      <div className="mb-4"><Crumbs items={[{ label: "Articles", to: "/articles" }, { label: editing ? "Edit article" : "Write an article" }]} /></div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 flex flex-col gap-4">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{editing ? "Edit article" : "Write an article"}</p>
              <div className="flex items-center gap-2">
                <Btn variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>Preview</Btn>
                <Btn variant="secondary" size="sm" onClick={() => publish(true)}>Save draft</Btn>
                <Btn variant="primary" size="sm" disabled={!valid} onClick={() => publish(false)}>{editing ? "Publish update" : "Publish (+50 pts)"}</Btn>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3.5">
              <Field label="Title" required hint="Specific beats clever — name the payoff">
                <TextInput value={title} placeholder="What 15 years of alumni mentoring taught me…" aria-label="Article title"
                  onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
              </Field>
              <Field label="Standfirst / excerpt" required hint="One or two sentences shown in listings and shares">
                <Textarea rows={2} value={excerpt} placeholder="Six honest lessons from 120+ mentoring sessions…" aria-label="Article excerpt"
                  onChange={(e) => { setExcerpt(e.target.value); setDirty(true); }} />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Topic">
                  <TextInput value={topic} aria-label="Article topic" onChange={(e) => { setTopic(e.target.value); setDirty(true); }} />
                </Field>
                <Field label="Tags" hint="Comma separated, max 6">
                  <TextInput value={tags} placeholder="Mentorship, Careers, CSE" aria-label="Article tags"
                    onChange={(e) => { setTags(e.target.value); setDirty(true); }} />
                </Field>
              </div>
              <Field label="Cover image" hint="Optional — a gradient is generated when empty">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)", background: cover ? undefined : "linear-gradient(135deg, hsl(168 55% 42%), hsl(12 55% 38%))" }}>
                    {cover && <img src={cover} alt="" className="h-full w-full object-cover" />}
                    {!cover && <Newspaper size={16} className="text-white" />}
                  </span>
                  <div className="flex flex-col gap-1.5">
                    <Btn variant="secondary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => { setImgTarget(null); setPhotoModal(true); }}>{cover ? "Replace cover" : "Upload cover"}</Btn>
                    {cover && <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} onClick={() => setCover(undefined)}>Remove</Btn>}
                  </div>
                </div>
              </Field>
            </div>
          </Card>

          {/* block editor */}
          <Card>
            <SectionHead title="Body" hint="Build the story from blocks — reorder anything" />
            <div className="mt-3 flex flex-col gap-3">
              {blocks.map((b, i) => (
                <div key={b.id} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
                  <div className="flex items-center gap-2">
                    <Pill tone="accent">{BLOCK_LABELS[b.kind].label}</Pill>
                    <span className="text-[11.5px] text-[var(--st-muted)]">{BLOCK_LABELS[b.kind].hint}</span>
                    <div className="ml-auto flex items-center gap-0.5">
                      <button type="button" aria-label="Move block up" disabled={i === 0} onClick={() => moveBlock(i, -1)}
                        className="t-anim grid h-7 w-7 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface)] disabled:opacity-30"><ArrowUp size={13} aria-hidden /></button>
                      <button type="button" aria-label="Move block down" disabled={i === blocks.length - 1} onClick={() => moveBlock(i, 1)}
                        className="t-anim grid h-7 w-7 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface)] disabled:opacity-30"><ArrowDown size={13} aria-hidden /></button>
                      <button type="button" aria-label="Remove block" onClick={() => removeBlock(b.id)}
                        className="t-anim grid h-7 w-7 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-danger)] hover:bg-[var(--st-surface)]"><Minus size={13} aria-hidden /></button>
                    </div>
                  </div>
                  {b.kind === "img" ? (
                    <div className="mt-2">
                      {b.url
                        ? <img src={b.url} alt="" className="max-h-40 w-full rounded-[var(--st-radius-ctl)] border object-cover" style={{ borderColor: "var(--st-border)" }} />
                        : <Btn variant="secondary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setImgTarget(b.id)}>Upload image</Btn>}
                      <TextInput className="mt-2" value={b.caption ?? ""} placeholder="Caption (optional)" aria-label="Image caption"
                        onChange={(e) => setBlock(b.id, { caption: e.target.value })} />
                    </div>
                  ) : b.kind === "quote" ? (
                    <Textarea className="mt-2" rows={2} value={b.text ?? ""} placeholder="“A line worth pulling out…”" aria-label="Quote text"
                      onChange={(e) => setBlock(b.id, { text: e.target.value })} />
                  ) : (
                    <Textarea className="mt-2" rows={b.kind === "h" ? 1 : 3} value={b.text ?? ""}
                      placeholder={b.kind === "h" ? "Section heading" : b.kind === "li" ? "Bulleted point" : "Paragraph text…"}
                      aria-label={`${BLOCK_LABELS[b.kind].label} text`}
                      onChange={(e) => setBlock(b.id, { text: e.target.value })} />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(BLOCK_LABELS) as ArticleBlockKind[]).map((k) => (
                <Btn key={k} variant="secondary" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => addBlock(k)}>{BLOCK_LABELS[k].label}</Btn>
              ))}
            </div>
          </Card>
        </div>

        {/* editor rail */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
          <Card>
            <SectionHead title="Readiness" hint="What still blocks publishing" />
            <div className="mt-2 flex flex-col gap-2 text-[12.5px]">
              {[
                { ok: title.trim().length > 4, label: "Title (5+ characters)" },
                { ok: excerpt.trim().length > 10, label: "Excerpt written" },
                { ok: blocks.some((b) => (b.text ?? "").trim().length > 20), label: "At least one real paragraph" },
                { ok: cover !== undefined, label: "Cover image (optional)" },
              ].map((c) => (
                <p key={c.label} className="flex items-center gap-2" style={{ color: c.ok ? "var(--st-success)" : "var(--st-text-2)" }}>
                  <span aria-hidden className="grid h-4 w-4 place-items-center rounded-full border" style={{ borderColor: "currentColor" }}>✓</span>
                  {c.label}
                </p>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-[var(--st-radius-ctl)] border p-2" style={{ borderColor: "var(--st-border)" }}>
                <p className="font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{words}</p>
                <p className="text-[10.5px] text-[var(--st-muted)]">words</p>
              </div>
              <div className="rounded-[var(--st-radius-ctl)] border p-2" style={{ borderColor: "var(--st-border)" }}>
                <p className="font-mono-technical text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{readMinutes}</p>
                <p className="text-[10.5px] text-[var(--st-muted)]">min read</p>
              </div>
            </div>
          </Card>
          <Card>
            <SectionHead title="Publishing" hint="What happens on publish" />
            <ul className="mt-2 flex flex-col gap-2 text-[12.5px] text-[var(--st-text-2)]">
              {["+50 points to your ledger", "A card lands in the community feed", "The piece lists on your profile Articles tab", "Members can like, comment and share it into chats"].map((li) => (
                <li key={li} className="flex items-start gap-2">
                  <span aria-hidden className="mt-[6px] h-1 w-1 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} /> {li}
                </li>
              ))}
            </ul>
            {dirty && <p className="mt-3 text-[11.5px] text-[var(--st-muted)]">Unsaved changes — remember to save the draft.</p>}
          </Card>
        </aside>
      </div>

      {/* preview modal */}
      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Preview" description="How the article reads before publishing." size="lg">
        <div className="max-h-[70vh] overflow-y-auto">
          <div className="relative h-36 rounded-[var(--st-radius-ctl)]" style={{ background: cover ? undefined : "linear-gradient(135deg, hsl(168 55% 42%), hsl(12 55% 38%))" }}>
            {cover && <img src={cover} alt="" className="h-full w-full rounded-[var(--st-radius-ctl)] object-cover" />}
          </div>
          <h1 className="mt-4 text-[24px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{title || "Untitled"}</h1>
          <p className="mt-2 text-[14.5px] text-[var(--st-text-2)]">{excerpt}</p>
          <p className="mt-2 text-[12px] text-[var(--st-muted)]">{currentMember.name} · {readMinutes} min read · {topic}</p>
          <div className="mt-4 flex flex-col gap-3.5">
            {blocks.filter((b) => (b.text ?? "").trim() || b.kind === "img").map((b) => <ArticleBlockView key={b.id} block={b} />)}
          </div>
        </div>
      </Modal>

      <ImagePickerModal open={photoModal} onClose={() => setPhotoModal(false)}
        onPick={(url) => {
          if (imgTarget) setBlock(imgTarget, { url });
          else setCover(url);
          setDirty(true);
        }} />
    </SiteShell>
  );
}
