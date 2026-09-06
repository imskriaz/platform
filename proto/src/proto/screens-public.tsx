"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, BookUser, Briefcase, Building2, Calendar, CheckCircle2, ChevronRight, Clock, Download, Droplet, Eye, Flag, Gift, GraduationCap, Handshake, Heart, IdCard, Info, LayoutGrid, List, Mail, MapPin, MessageSquare, MoreHorizontal, Pencil, Phone, Plus, Send, Share2, Sparkles, Star, ThumbsUp, FileText, Trash2, TrendingUp, UserPlus, Users, Video, Wallet, Bookmark, Newspaper, FolderPlus, PenSquare } from "lucide-react";
import { useApp } from "./store";
import { SiteShell, frameShadow } from "./site-shell";
import { ConnectButton, DirectoryBody } from "./screens-hub";
import { PhotoUploadModal, ImageAttachButton } from "./media";
import { AchievementsStrip } from "./screens-rewards";
import { CompanyLogo } from "./screens-companies";
import { LeafletMap, type MapPinItem } from "./map";
import { AdSlot } from "./ads";
import { geoCities } from "./data";
import { groupByKind, searchAll, KIND_LABELS } from "./search";
import {
  Avatar, Banner, Btn, Card, Checkbox, Crumbs, Divider, EmptyState, Field, Modal, OtpCells, PasswordInput,
  Pill, Progress, Radio, Rating, RowActions, SegTabs, Select, StatusPill, Tabs, TextInput, Textarea, Tooltip, cx, money, PageHead,
} from "./ui";
import { companies, companyById, content, events, jobById, jobs, memberById, memberDocuments, membershipPlans, members, mentorshipOffers, paymentTxns, pointLog, products, profileVisitors } from "./data";
import { BirthdayPill, EventAutoBanner, InMemoriamBand, InfoAgePrompt, InfoFreshness, NearbyPeopleRail, ProfileThemeMenu, profileCoverStyle } from "./profile-specials";
import Link from "next/link";

type ComposerTab = "post" | "event" | "article" | "job" | "group" | "page" | "document" | "course" | "mentorship";

const COMPOSER_TABS: { id: ComposerTab; label: string; icon: React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }> }[] = [
  { id: "post", label: "Post", icon: PenSquare },
  { id: "event", label: "Event", icon: Calendar },
  { id: "article", label: "Article", icon: Newspaper },
  { id: "job", label: "Job", icon: Briefcase },
  { id: "group", label: "Group", icon: FolderPlus },
  { id: "page", label: "Page", icon: Building2 },
  { id: "document", label: "Document", icon: FileText },
  { id: "course", label: "Course", icon: GraduationCap },
  { id: "mentorship", label: "Mentorship", icon: Handshake },
];

/** LinkedIn-style creation surface. Each tab is an independent prototype form and deep-link target. */
function FeedComposerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate, addFeedPost, upsertContent, publishArticle, addEvent, addJob, addGroup, addCompany, addDocument, addCourse, addMentorshipOffer, companyList, toast, currentMember, site } = useApp();
  const [tab, setTab] = useState<ComposerTab>("post");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [date, setDate] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => { setTitle(""); setBody(""); setDate(""); setLocation(""); setBusy(false); };
  const close = () => { reset(); onClose(); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const cleanTitle = title.trim() || `${COMPOSER_TABS.find((x) => x.id === tab)?.label ?? "Community"} from ${currentMember?.name ?? "a member"}`;
    const cleanBody = body.trim() || `A new ${tab} shared with the community.`;
    if (tab === "post") {
      const id = addFeedPost(cleanBody);
      upsertContent({ id, type: "post", title: cleanTitle, slug: id, excerpt: cleanBody.slice(0, 180), status: "published", authorId: currentMember?.id ?? "m-009", date: "Just now", categories: ["Community"], tags: [], comments: 0, locale: "en", blocks: [{ id: `${id}-block`, type: "paragraph", text: cleanBody }], wordCount: cleanBody.split(/\s+/).length, views: 0 });
      toast("success", "Post published to the community feed");
      close();
      navigate(`/post/${id}`);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    let id: string;
    if (tab === "event") {
      id = addEvent({ title: cleanTitle, organizer: currentMember?.name ?? `${site.name} community`, organizerId: currentMember?.id, date: date || today, time: "18:00", location: location.trim() || "Online (VC)", online: !location.trim(), description: cleanBody, category: "Community", attendees: [] });
    } else if (tab === "article") {
      id = publishArticle({ title: cleanTitle, excerpt: cleanBody.slice(0, 180), body: [{ id: `ab-${Date.now()}`, kind: "p", text: cleanBody }], tags: [], topic: "Community", featured: false });
    } else if (tab === "job") {
      id = addJob({ subject: cleanTitle, companyId: companyList[0]?.id ?? "co-11", designation: cleanTitle, experienceLevel: "Mid", jobType: "Full-time", employmentNature: "Hybrid", industry: "Community", workDays: "Sun–Thu", workHours: "9:00–18:00", salaryMin: 0, salaryMax: 0, salaryCurrency: "BDT", negotiable: true, skills: [], location: location.trim() || "Dhaka", deadline: date || today, description: cleanBody });
    } else if (tab === "group") {
      id = addGroup({ name: cleanTitle, category: "Community", privacy: "Public", description: cleanBody });
    } else if (tab === "page") {
      id = addCompany({ name: cleanTitle, kind: "community", categories: ["Community"], city: "Dhaka", address: "Dhaka, Bangladesh", phone: "", email: "", website: "", contactPerson: currentMember?.name ?? "Directory desk", contactPosition: "Admin", contactType: "Alumnus", description: cleanBody, tagline: cleanBody.slice(0, 100), size: "Startup", roles: [], followers: [], pagePosts: [], photos: [], cta: "follow" });
    } else if (tab === "document") {
      id = addDocument({ name: cleanTitle, kind: "PDF", category: "Member guides", access: "Members only" });
    } else if (tab === "course") {
      id = addCourse({ title: cleanTitle, subtitle: cleanBody.slice(0, 120), category: "Community", level: "Beginner", description: cleanBody, outcomes: [], prerequisites: [], price: 0, pointsPrice: 0, durationMinutes: 60, tags: [] });
    } else {
      id = addMentorshipOffer({ subject: cleanTitle, requirement: cleanBody, areas: ["Community"], slots: 3, attachment: location.trim() || undefined });
    }
    toast("success", `${cleanTitle} created — opening its page`);
    close();
    const target = tab === "event" ? `/events/${id}`
      : tab === "article" ? `/articles/${id}`
      : tab === "job" ? `/jobs/${id}`
      : tab === "group" ? `/network/groups/${id}`
      : tab === "page" ? `/pages/${id}`
      : tab === "document" ? `/documents/${id}`
      : tab === "course" ? `/courses/${id}`
      : `/mentorship/${id}`;
    navigate(target);
  };

  const tabLabel = COMPOSER_TABS.find((x) => x.id === tab)?.label ?? "Create";
  return (
    <Modal open={open} onClose={close} title={`Create ${tabLabel.toLowerCase()}`} description="Choose a format, complete its focused form, and publish a dedicated object page." size="lg"
      footer={<><Btn variant="quiet" type="button" onClick={close}>Cancel</Btn><Btn variant="primary" type="submit" form="feed-composer-form" loading={busy}>{tab === "post" ? "Post" : `Create ${tabLabel.toLowerCase()}`}</Btn></>}>
      <div className="mb-5 -mx-1 overflow-x-auto pb-1 no-scrollbar">
        <div className="flex min-w-max gap-1 rounded-[var(--st-radius-ctl)] bg-[var(--st-surface-2)] p-1" role="tablist" aria-label="Create something">
          {COMPOSER_TABS.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); reset(); }} className={cx("flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] px-3 py-2 text-[12px] font-semibold", tab === id ? "bg-[var(--st-surface)] text-[var(--st-accent)] shadow-sm" : "text-[var(--st-text-2)] hover:text-[var(--st-text)]")}><Icon size={14} aria-hidden />{label}</button>)}
        </div>
      </div>
      <form id="feed-composer-form" onSubmit={submit} className="flex flex-col gap-4">
        {tab === "post" ? <Field label="What do you want to share?" required htmlFor="composer-body"><Textarea id="composer-body" autoFocus value={body} onChange={(e) => setBody(e.target.value)} placeholder="Share an update, a role, or a question with the community…" rows={6} /></Field> : <>
          <Field label={`${tabLabel} title`} required htmlFor="composer-title"><TextInput id="composer-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Give your ${tabLabel.toLowerCase()} a clear title`} /></Field>
          <Field label="Description" required htmlFor="composer-description"><Textarea id="composer-description" value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Describe this ${tabLabel.toLowerCase()} for the community…`} rows={5} /></Field>
          {(tab === "event" || tab === "course" || tab === "mentorship") && <div className="grid gap-3 sm:grid-cols-2"><Field label={tab === "mentorship" ? "Availability" : "Date"} htmlFor="composer-date"><TextInput id="composer-date" type={tab === "mentorship" ? "text" : "date"} value={date} onChange={(e) => setDate(e.target.value)} placeholder={tab === "mentorship" ? "e.g. Fridays, 18:00" : undefined} /></Field><Field label={tab === "event" ? "Location" : "Format"} htmlFor="composer-location"><TextInput id="composer-location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={tab === "event" ? "Venue or video link" : "Online or in person"} /></Field></div>}
          {tab === "job" && <div className="grid gap-3 sm:grid-cols-2"><Field label="Workplace" htmlFor="composer-location"><TextInput id="composer-location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Dhaka · hybrid" /></Field><Field label="Employment" htmlFor="composer-date"><TextInput id="composer-date" value={date} onChange={(e) => setDate(e.target.value)} placeholder="Full-time" /></Field></div>}
          {(tab === "group" || tab === "page") && <Field label="Category" htmlFor="composer-category"><Select id="composer-category" defaultValue="community"><option value="community">Community</option><option value="professional">Professional</option><option value="alumni">Alumni</option><option value="public">Public</option></Select></Field>}
          {tab === "document" && <Field label="File or link" htmlFor="composer-location"><TextInput id="composer-location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Paste a document URL" /></Field>}
        </>}
        <p className="text-[11.5px] text-[var(--st-muted)]">Publishing creates a unique URL for this {tabLabel.toLowerCase()} so members can react, discuss, and share it.</p>
      </form>
    </Modal>
  );
}

/* =================== HOME FEED =================== */

export function HomeScreen() {
  const { signedIn, currentMember, feedItems, toggleLike, votePoll, navigate, t, toast, addFeedPost, query, path } = useApp();
  const [postText, setPostText] = useState("");
  const [postImage, setPostImage] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const t9 = (k: string) => t(k).text;

  const upcoming = events.filter((e) => e.status === "upcoming").slice(0, 2);
  const connectionPins: MapPinItem[] = geoCities.slice(0, 8).map((c) => ({
    id: c.id, x: ((c.lng + 180) / 360) * 100, y: ((90 - c.lat) / 180) * 100, lat: c.lat, lng: c.lng,
    label: c.city, sub: `${c.members.toLocaleString()} ${c.chapter ? "chapter" : "members"}`, hue: c.chapter ? 172 : 200,
    kind: c.chapter ? ("hub" as const) : ("member" as const),
  }));

  /* Create → Post lands here with ?compose=1 — focus the composer */
  useEffect(() => {
    if (query.compose === "1" && signedIn) {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      toast("info", "The composer is focused — share something with the community");
      /* strip the query so reloads don't re-trigger */
      if (path.includes("compose=1")) navigate("/");
    }
  }, [query.compose, signedIn, path, navigate, toast]);

  return (
    <SiteShell wide>
      {/* auto banner for the next special event — doodle-like, generated from event data */}
      <div className="mb-6">
        <EventAutoBanner />
      </div>
      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)_300px]">
        {/* left rail */}
        <aside className="hidden flex-col gap-4 lg:flex lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar" aria-label="Profile summary">
          <Card className="overflow-hidden !p-0" padding="0">
            <div className="h-20" style={{ background: `linear-gradient(135deg, hsl(${currentMember?.hue ?? 170} 40% 40%), var(--st-accent))` }} />
            <div className="flex flex-col items-center px-4 pb-4">
              <div className="-mt-9">
                <Avatar name={currentMember?.name ?? "Guest"} hue={currentMember?.hue ?? 170} size={64} ring />
              </div>
              {signedIn ? (
                <>
                  <p className="mt-2 text-center text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{currentMember?.name}</p>
                  <p className="mt-0.5 line-clamp-2 text-center text-[12.5px] text-[var(--st-text-2)]">{currentMember?.headline}</p>
                  <Divider className="my-3.5 w-full" />
                  <div className="flex w-full flex-col gap-1.5 text-[12.5px]">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[var(--st-text-2)]">Points · {currentMember?.level}</span>
                      <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{currentMember?.points ?? 0}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[var(--st-text-2)]">Profile views</span>
                      <span className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{currentMember?.profileViews ?? 0}</span>
                    </span>
                  </div>
                  <Btn variant="secondary" size="sm" block className="mt-3" onClick={() => navigate("/me")}>My account</Btn>
                </>
              ) : (
                <>
                  <p className="mt-2 text-center text-[14px] font-semibold" style={{ color: "var(--st-text)" }}>Join 12,840 alumni</p>
                  <p className="mt-1 text-center text-[12.5px] text-[var(--st-text-2)]">Sign in to see your feed, directory and jobs.</p>
                  <Btn variant="primary" size="sm" block className="mt-3" onClick={() => navigate("/login")}>{t9("nav.signin")}</Btn>
                </>
              )}
            </div>
          </Card>
          <Card>
            <p className="mb-2 text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>Membership</p>
            {signedIn ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <Pill tone={currentMember?.membershipStatus === "active" ? "success" : "warning"} dot>{currentMember?.memberType}</Pill>
                  <span className="text-[12px] text-[var(--st-text-2)]">{currentMember?.membershipStatus === "expiring" ? "Renews 14 Sep 2026" : currentMember?.plan}</span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="min-w-0 flex-1"><Progress value={82} tone="warning" /></div>
                  <span className="shrink-0 text-[11px] text-[var(--st-muted)]">14 days left</span>
                </div>
              </>
            ) : (
              <p className="text-[12.5px] text-[var(--st-text-2)]">Membership gives you voting rights, the directory and member-only events.</p>
            )}
          </Card>
        </aside>

        {/* feed */}
        <div className="flex min-w-0 flex-col gap-5">
          {signedIn && (
            <Card>
              <div className="flex gap-3">
                <Avatar name={currentMember?.name ?? ""} hue={currentMember?.hue ?? 52} size={40} src={currentMember?.avatarUrl} />
                <div className="flex-1">
                  <textarea
                    ref={composerRef}
                    aria-label="Share a post"
                    placeholder="Share an update, a role, or a question with the community…"
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    onClick={() => setComposerOpen(true)}
                    onFocus={() => setComposerOpen(true)}
                    rows={2}
                    className="w-full resize-none rounded-[var(--st-radius-ctl)] border border-[var(--st-border-strong)] bg-[var(--st-surface-2)] p-3 text-[13.5px] placeholder:text-[var(--st-muted)] focus:border-[var(--st-accent)]"
                    style={{ color: "var(--st-text)" }}
                  />
                  {postImage && (
                    <div className="relative mt-2 w-fit">
                      <img src={postImage} alt="Post attachment preview" className="max-h-44 rounded-[var(--st-radius-ctl)] border object-cover" style={{ borderColor: "var(--st-border)" }} />
                      <button type="button" aria-label="Remove image" onClick={() => setPostImage(null)}
                        className="t-anim absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white">
                        <Trash2 size={13} aria-hidden />
                      </button>
                    </div>
                  )}
                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      {[Briefcase, Calendar, Video].map((Icon, i) => (
                        <Tooltip key={i} label={["Share a job opportunity", "Share an event", "Share a video"][i]} side="bottom">
                          <button type="button" onClick={() => setPostText((t2) => (t2 ? t2 : ["Hiring: ", "Event: ", "Watch: "][i]))} className="t-anim grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]" aria-label={["Add a job", "Add an event", "Add a video"][i]}>
                            <Icon size={15} aria-hidden />
                          </button>
                        </Tooltip>
                      ))}
                      <ImageAttachButton label="Attach a photo" onImage={(url) => setPostImage(url)} />
                    </div>
                    <Btn variant="primary" size="sm" disabled={(!postText.trim() && !postImage)} onClick={() => {
                      addFeedPost(postText.trim() || "Shared a photo", postImage ?? undefined);
                      setPostText("");
                      setPostImage(null);
                      toast("success", "Posted to the community feed (+10 pts)");
                    }}>Post</Btn>
                  </div>
                </div>
              </div>
            </Card>
          )}

          <FeedComposerModal open={composerOpen} onClose={() => setComposerOpen(false)} />

          <AdSlot placement="feed-top" />

          {feedItems.map((item) => {
            const author = memberById(item.authorId);
            return (
              <Card key={item.id} className="!p-0" padding="0">
                <div className="flex items-start gap-3 p-4">
                  <Avatar name={author?.name ?? "?"} hue={author?.hue ?? 140} size={42} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <button type="button" className="shrink-0 text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }} onClick={() => navigate(`/member/${item.authorId}`)}>{author?.name}</button>
                      <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--st-muted)]">· {author?.headline}</span>
                      <span className="shrink-0 text-[11.5px] text-[var(--st-muted)]">· {item.date}</span>
                    </div>
                  </div>
                  {item.kind === "position" && <Pill tone="info">Open to work</Pill>}
                  {item.kind === "job" && <Pill tone="accent" dot>Hiring</Pill>}
                </div>

                {item.text && (
                  <button type="button" onClick={() => item.jobId ? navigate(`/jobs/${item.jobId}`) : item.contentId ? navigate(`/post/${item.contentId}`) : undefined}
                    className="block w-full px-4 pb-3 text-left text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>
                    {item.text}
                  </button>
                )}

                {item.image && (
                  <div className="px-4 pb-3">
                    <img src={item.image} alt="Post attachment" className="max-h-72 w-full rounded-[var(--st-radius-ctl)] border object-cover" style={{ borderColor: "var(--st-border)" }} />
                  </div>
                )}

                {item.kind === "job" && item.jobId && <JobCardEmbedded jobId={item.jobId} />}
                {item.kind === "event" && item.eventId && <EventCardEmbedded eventId={item.eventId} />}

                {item.kind === "poll" && item.poll && (
                  <div className="mx-4 mb-3 rounded-[var(--st-radius-ctl)] border p-3.5" style={{ borderColor: "var(--st-border)" }}>
                    <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{item.poll.question}</p>
                    <div className="mt-2.5 flex flex-col gap-2">
                      {item.poll.options.map((o, i) => {
                        const total = item.poll!.options.reduce((s, op) => s + op.votes, 0) || 1;
                        const pct = Math.round((o.votes / total) * 100);
                        const voted = item.poll!.voted !== undefined;
                        const mine = item.poll!.voted === i;
                        return (
                          <button key={i} type="button" disabled={voted} onClick={() => votePoll(item.id, i)}
                            className={cx("t-anim relative overflow-hidden rounded-[var(--st-radius-ctl)] border px-3 py-2 text-left text-[13px] font-medium", voted ? "cursor-default" : "cursor-pointer hover:border-[var(--st-accent)]")}
                            style={{ borderColor: mine ? "var(--st-accent)" : "var(--st-border-strong)", color: "var(--st-text)" }}>
                            {voted && <span aria-hidden className="absolute inset-y-0 left-0 -z-0 opacity-15" style={{ width: `${pct}%`, background: "var(--st-accent)" }} />}
                            <span className="relative flex items-center justify-between">
                              <span>{o.label}{mine && <span aria-hidden style={{ color: "var(--st-accent)" }}> ✓</span>}</span>
                              {voted && <span className="font-mono-technical text-[11.5px] text-[var(--st-text-2)]">{pct}%</span>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[11.5px] text-[var(--st-muted)]">{item.poll.options.reduce((s, o) => s + o.votes, 0)} votes</p>
                  </div>
                )}

                {item.kind === "member-joined" && (
                  <button type="button" onClick={() => navigate(`/member/${item.authorId}`)} className="mx-4 mb-3 flex w-[calc(100%-2rem)] items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
                    <Avatar name={author?.name ?? ""} hue={author?.hue ?? 265} size={38} />
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{author?.name}</p>
                      <p className="truncate text-[12px] text-[var(--st-text-2)]">{author?.headline}</p>
                    </div>
                    <UserPlus size={16} aria-hidden className="ml-auto text-[var(--st-accent)]" />
                  </button>
                )}

                <div className="flex items-center gap-1 border-t px-3 py-2" style={{ borderColor: "var(--st-border)" }}>
                  <button type="button" onClick={() => toggleLike(item.id)} aria-pressed={item.liked}
                    className={cx("t-anim flex h-9 items-center gap-1.5 rounded-[var(--st-radius-ctl)] px-3 text-[13px] font-semibold", item.liked ? "text-[var(--st-accent)]" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}>
                    <ThumbsUp size={15} aria-hidden className={item.liked ? "fill-current" : ""} /> {item.likes}
                  </button>
                  <button type="button" onClick={() => (item.contentId ? navigate(`/post/${item.contentId}`) : toast("info", "Comments open on the full post — this card is a feed teaser"))}
                    aria-label={`Comments on ${item.text?.slice(0, 30) ?? "post"}`}
                    className="t-anim flex h-9 items-center gap-1.5 rounded-[var(--st-radius-ctl)] px-3 text-[13px] font-semibold text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]">
                    <MessageSquare size={15} aria-hidden /> {item.comments}
                  </button>
                  <span className="ml-auto text-[11.5px] text-[var(--st-muted)]">via web</span>
                </div>
              </Card>
            );
          })}
        </div>

        {/* right rail */}
        <aside className="hidden flex-col gap-4 xl:flex lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar" aria-label="Community widgets">
          <AdSlot placement="sidebar" compact />
          <Card padding="0" className="!p-0 overflow-hidden">
            <div className="flex items-center justify-between px-3.5 pt-3">
              <p className="text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>Connections everywhere</p>
              <button type="button" className="text-[12px] font-semibold text-[var(--st-accent)] hover:underline" onClick={() => navigate("/directory")}>Explore</button>
            </div>
            <div className="mt-2">
              <LeafletMap pins={connectionPins} height={200} scrollWheelZoom={false} fit ariaLabel="Where your connections live" />
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>Upcoming events</p>
              <button type="button" className="text-[12px] font-semibold text-[var(--st-accent)] hover:underline" onClick={() => navigate("/events")}>See all</button>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              {upcoming.map((e) => (
                <button key={e.id} type="button" onClick={() => navigate("/events")} className="flex gap-3 rounded-[var(--st-radius-ctl)] p-1.5 text-left hover:bg-[var(--st-surface-2)]">
                  <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] border text-center leading-none" style={{ borderColor: "var(--st-border)" }}>
                    <span className="text-[10px] font-bold uppercase" style={{ color: "var(--st-accent)" }}>{new Date(e.date).toLocaleString("en", { month: "short" })}</span>
                    <span className="font-mono-technical -mt-0.5 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{e.date.split(" ")[0]}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 block text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{e.title}</span>
                    <span className="mt-0.5 block text-[11.5px] text-[var(--st-text-2)]">{e.time}</span>
                  </span>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>Mentors with open slots</p>
            <div className="mt-3 flex flex-col gap-2.5">
              {mentorshipOffers.filter((m) => m.status === "open").slice(0, 2).map((mo) => {
                const mentor = memberById(mo.mentorId);
                return (
                  <button key={mo.id} type="button" onClick={() => navigate("/mentorship")} className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] p-1.5 text-left hover:bg-[var(--st-surface-2)]">
                    <Avatar name={mentor?.name ?? ""} hue={mentor?.hue ?? 168} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{mo.subject}</span>
                      <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{mentor?.name} · {mo.slots - mo.taken} slots</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>
          <Card>
            <p className="text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}>Points leaderboard</p>
            <ol className="mt-2.5 flex flex-col gap-2">
              {[["Priya Rahman", 3120], ["Amara Osei", 2380], ["Tomás Silva", 2210], ["Marcus Webb", 1760]].map(([n, p], i) => (
                <li key={n as string} className="flex items-center gap-2.5">
                  <span className="font-mono-technical w-4 text-[12px] font-bold" style={{ color: "var(--st-muted)" }}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium" style={{ color: "var(--st-text)" }}>{n}</span>
                  <span className="font-mono-technical text-[12px] font-bold" style={{ color: "var(--st-accent)" }}>{(p as number).toLocaleString()}</span>
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wide" style={{ color: "var(--st-muted)" }}><Sparkles size={12} aria-hidden /> Suggested for you</p>
            <div className="mt-2.5 flex flex-col gap-2.5">
              {["m-001", "m-013", "m-010"].map((id) => {
                const m = memberById(id);
                return (
                  <div key={id} className="flex items-center gap-2.5">
                    <Avatar name={m?.name ?? ""} hue={m?.hue ?? 140} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m?.name}</span>
                      <span className="block truncate text-[11px] text-[var(--st-text-2)]">{m?.dept} · {m?.batch}</span>
                    </span>
                    <Btn variant="ghost-accent" size="sm" onClick={() => navigate(`/member/${id}`)}>View</Btn>
                  </div>
                );
              })}
            </div>
          </Card>
        </aside>
      </div>
    </SiteShell>
  );
}

function JobCardEmbedded({ jobId }: { jobId: string }) {
  const { navigate } = useApp();
  const job = jobById(jobId);
  const company = job ? companyById(job.companyId) : undefined;
  if (!job) return null;
  return (
    <button type="button" onClick={() => navigate(`/jobs/${job.id}`)} className="mx-4 mb-3 flex w-[calc(100%-2rem)] items-center gap-3.5 rounded-[var(--st-radius-ctl)] border p-3.5 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${company?.hue ?? 200} 40% 45%)` }}>{company?.logo}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{job.subject}</span>
        <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-[var(--st-text-2)]">
          <span className="truncate">{company?.name} · {job.location} · {job.employmentNature}</span>
          <Pill tone="muted">{job.jobType}</Pill>
          {job.status === "closing-soon" && <Pill tone="warning" dot>Closes {job.deadline}</Pill>}
        </span>
      </span>
    </button>
  );
}

function EventCardEmbedded({ eventId }: { eventId: string }) {
  const { navigate } = useApp();
  const ev = events.find((e) => e.id === eventId);
  if (!ev) return null;
  return (
    <button type="button" onClick={() => navigate("/events")} className="mx-4 mb-3 flex w-[calc(100%-2rem)] gap-3 rounded-[var(--st-radius-ctl)] border p-3.5 text-left hover:border-[var(--st-accent)]" style={{ borderColor: "var(--st-border)" }}>
      <Calendar size={18} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-accent)" }} />
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{ev.title}</span>
        <span className="mt-0.5 block text-[12px] text-[var(--st-text-2)]">{ev.date} · {ev.time} · {ev.online ? "Online" : ev.location}</span>
        <span className="mt-1 block text-[11.5px] text-[var(--st-muted)]">{ev.attendance} attending</span>
      </span>
    </button>
  );
}

/* =================== DIRECTORY =================== */

export function DirectoryScreen() {
  return (
    <SiteShell wide>
      <DirectoryBody pathBase="/directory" />
      {/* nearby people — city-level, privacy-safe distance */}
      <div className="mt-5">
        <NearbyPeopleRail />
      </div>
    </SiteShell>
  );
}

/* =================== MEMBER PROFILE =================== */

export function MemberProfileScreen({ id }: { id: string }) {
  const { navigate, signedIn, currentMember, memberList, reportList, experienceList, openChatWith, startCall, patchMember, addExperience, removeExperience, toast, degreeWith, mutualsWith, contactBookList, addContactFromMember, myConnectionIds, profileScore, articleList, groupList, isSaved, toggleSaved, complianceFlagList, persona } = useApp();
  /* store-first so admin edits and self-edits show immediately */
  const member = memberList.find((m) => m.id === id) ?? memberById(id);
  const [contactModal, setContactModal] = useState<"contact" | null>(null);
  const [requested, setRequested] = useState(false);
  const [anchor, setAnchor] = useState("about");
  const [editSection, setEditSection] = useState<null | "intro" | "experience" | "skill" | "education">(null);
  const [photoModal, setPhotoModal] = useState<null | "avatar" | "cover">(null);

  if (!member) {
    return (
      <SiteShell>
        <EmptyState title="Member not found" body="This profile doesn't exist or was removed." action={<Btn variant="primary" size="sm" onClick={() => navigate("/directory")}>Back to directory</Btn>} />
      </SiteShell>
    );
  }

  const memberExp = experienceList.filter((e) => e.memberId === member.id);
  const isSelf = currentMember?.id === member.id;
  const degree = degreeWith(member.id);
  const mutuals = mutualsWith(member.id);
  const inContactBook = contactBookList.some((c) => c.memberId === member.id);
  const savedProfile = isSaved("member", member.id);
  const connected = myConnectionIds.includes(member.id);
  const current = memberExp.find((e) => e.to === "present");
  const past = memberExp.filter((e) => e.to !== "present");
  const log = pointLog.filter((p) => p.memberId === member.id);
  const visitors = isSelf ? profileVisitors : [];
  const activeReports = reportList.filter((r) => r.memberId === member.id && r.status === "active");
  /* compliance flags: HR reps + admins see them; members see their own */
  const isHrViewer = !!currentMember && (/\bhr\b|people (manager|partner|lead)|talent|recruit/i.test(currentMember.roleTitle) || currentMember.memberType === "Organization member" || persona === "site-admin" || persona === "network-admin");
  const canSeeFlags = isHrViewer || isSelf;
  const complianceFlagsFor = complianceFlagList.filter((f) => f.memberId === member.id && f.status !== "dismissed");
  const companyEntity = companies.find((c) => c.name === member.company);
  const alsoViewed = memberList.filter((m) => m.id !== member.id && m.dept === member.dept && m.status !== "pending").slice(0, 4);
  const memberArticles = articleList.filter((a) => a.authorId === member.id && a.status === "published");
  const memberDocs = memberDocuments.filter((d) => d.ownerId === member.id);
  const memberGroups = (isSelf ? groupList.filter((g) => g.joined || g.organizerId === member.id) : groupList.filter((g) => g.organizerId === member.id));

  const leftReasonLabel: Record<string, string> = { resigned: "Resigned", "laid-off": "Laid off", retired: "Retired", moved: "Moved on" };
  const companyInitials = (name: string) => name.split(" ").map((w) => w[0]).join("").slice(0, 2);

  const scrollTo = (key: string) => {
    setAnchor(key);
    const el = document.getElementById(`profile-${key}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        {/* ---------- intro card ---------- */}
        <Card className="!p-0" padding="0">
          {/* cover: picked theme (or in-memoriam grey); uploads still win */}
          <div className="relative h-36" style={member.coverUrl ? undefined : profileCoverStyle(member)}>
            {member.coverUrl && <img src={member.coverUrl} alt="" aria-hidden className="h-full w-full object-cover" />}
            {member.deceased && (
              <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/45 to-transparent p-3">
                <p className="rounded-full bg-white/90 px-3.5 py-1 text-[12px] font-bold tracking-wide text-slate-700">IN LOVING MEMORY</p>
              </div>
            )}
            {isSelf && !member.deceased && (
              <button type="button" aria-label="Update cover photo" title="Update cover photo"
                onClick={() => setPhotoModal("cover")}
                className="t-anim absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[12px] font-semibold text-white backdrop-blur-sm hover:bg-black/60">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M14.5 4h-5L7 7H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-3l-2.5-3Z" /><circle cx="12" cy="13" r="3.5" /></svg>
                Cover photo
              </button>
            )}
          </div>
          <div className="px-5 pb-5">
            <div className="-mt-14 flex flex-wrap items-end justify-between gap-3">
              <span className="group relative rounded-full" style={frameShadow(member.highlight)}>
                <Avatar name={member.name} hue={member.hue} size={108} ring src={member.avatarUrl} />
                {isSelf && (
                  <button type="button" aria-label="Update profile photo" title="Update profile photo"
                    onClick={() => setPhotoModal("avatar")}
                    className="t-anim absolute bottom-0 right-0 grid h-9 w-9 place-items-center rounded-full border-2 text-white"
                    style={{ background: "var(--st-accent)", borderColor: "var(--st-surface)" }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M14.5 4h-5L7 7H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-3l-2.5-3Z" /><circle cx="12" cy="13" r="3.5" /></svg>
                  </button>
                )}
              </span>
              {signedIn && !isSelf && !member.deceased && (
                /* row-balance rule: primary + ConnectButton stay labelled, calls collapse
                   to same-height icons, the tail folds into the More popover */
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <ConnectButton memberId={member.id} size="md" />
                  <RowActions size="md" ariaLabel="Profile actions" actions={[
                    { key: "msg", label: "Message", icon: MessageSquare, variant: "primary", onClick: () => openChatWith(member.id, { label: `From profile · ${member.name.split(" ")[0]}'s page`, to: `/member/${member.id}` }) },
                    { key: "video", label: "Video call", icon: Video, onClick: () => startCall(member.id, "video") },
                    { key: "call", label: "Voice call", icon: Phone, onClick: () => startCall(member.id, "voice") },
                    { key: "contact", label: inContactBook ? "In contacts" : "Save contact", icon: BookUser, onClick: () => addContactFromMember(member.id, "connection", [member.dept, member.chapter]) },
                    { key: "save", label: savedProfile ? "Saved" : "Save", icon: Bookmark, onClick: () => toggleSaved("member", member.id) },
                    { key: "share", label: "Share & more", icon: Share2, onClick: () => setContactModal("contact") },
                  ]} />
                </div>
              )}
              {isSelf && !member.deceased && <div className="mb-3 flex flex-wrap gap-2">
                <Btn variant="primary" size="md" icon={<Pencil size={14} aria-hidden />} onClick={() => navigate("/me?tab=profile")}>Edit profile</Btn>
                <ProfileThemeMenu member={member} />
                <Btn variant="secondary" size="md" icon={<IdCard size={14} aria-hidden />} onClick={() => navigate("/me?tab=membership&view=card")}>Membership card</Btn>
              </div>}
              {!signedIn && <div className="mb-3"><Btn variant="primary" size="md" onClick={() => navigate("/login")}>Sign in to connect</Btn></div>}
            </div>

            <h1 className="mt-2 text-[26px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>
              {member.name} {member.pronouns && <span className="text-[15px] font-medium text-[var(--st-text-2)]">({member.pronouns})</span>}
              {member.highlight && member.highlight !== "none" && (
                <Pill tone="success" className="ml-2 align-middle">{member.highlight === "open-to-work" ? "#OpenToWork" : member.highlight === "hiring" ? "#Hiring" : "New role"}</Pill>
              )}
              {signedIn && !isSelf && (
                <span className="ml-2 align-middle text-[12.5px] font-semibold" style={{ color: degree === 1 ? "var(--st-accent-strong)" : "var(--st-muted)" }}>
                  · {degree === 1 ? "1st-degree connection" : degree === 2 ? `2nd-degree · ${mutuals.length} mutual${mutuals.length !== 1 ? "s" : ""}` : "3rd-degree"}
                </span>
              )}
            </h1>
            {isSelf && profileScore.score < 90 && !member.deceased && (
              <button type="button" onClick={() => navigate("/onboarding")} className="t-anim mt-3 flex w-full max-w-md items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                <span className="flex-1">
                  <span className="flex items-center justify-between text-[12px] font-semibold"><span style={{ color: "var(--st-text)" }}>Profile completeness</span><span className="font-mono-technical" style={{ color: "var(--st-accent-strong)" }}>{profileScore.score}%</span></span>
                  <Progress value={profileScore.score} tone={profileScore.score >= 85 ? "success" : "accent"} />
                  <span className="mt-1 block text-[11px] text-[var(--st-muted)]">Complete it for +100 points and higher search ranking →</span>
                </span>
              </button>
            )}
            {isSelf && <div className="mt-3"><InfoAgePrompt member={member} /></div>}
            <p className="mt-1 text-[15px]" style={{ color: "var(--st-text-2)" }}>{member.headline}</p>
            {member.deceased && <div className="mt-3"><InMemoriamBand member={member} /></div>}

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--st-text-2)]">
              <span className="flex items-center gap-1"><MapPin size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> {member.city}, {member.country}</span>
              <span className="flex items-center gap-1"><Users size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> {member.chapter} chapter · 231 connections</span>
              <BirthdayPill member={member} />
              <InfoFreshness member={member} isSelf={isSelf} />
              <span className="flex items-center gap-1">
                <Building2 size={13} aria-hidden style={{ color: "var(--st-accent)" }} />
                {companyEntity ? (
                  <button type="button" className="t-anim font-semibold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => navigate(`/companies/${companyEntity.id}`)}>{member.company} →</button>
                ) : member.company}
              </span>
              <span className="flex items-center gap-1"><GraduationCap size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> {member.dept} · Class of {member.batch}</span>
              {member.rating && <span className="flex items-center gap-1"><Star size={13} aria-hidden style={{ color: "var(--st-warning-dot)" }} /> {member.rating} peer rating</span>}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <Pill tone="accent" dot>{member.level} · {member.points.toLocaleString()} pts</Pill>
              <Pill tone={member.membershipStatus === "active" ? "success" : member.membershipStatus === "expiring" ? "warning" : "danger"} dot>{member.memberType}</Pill>
              {member.openToWork && <Pill tone="success" dot>Open to work</Pill>}
              {member.willingToMentor && <Pill tone="info">Open to mentoring</Pill>}
              {member.bloodDonor && <Pill tone="danger"><Droplet size={10} aria-hidden className="mr-1" /> Blood donor {member.bloodGroup}</Pill>}
            </div>

            {activeReports.length > 0 && (
              <div className="mt-3">
                <Banner tone="warning" title={`${activeReports.length} active community reports`}>
                  Reports are under moderation review. They subtract {activeReports.reduce((s, r) => s + r.pointsPenalty, 0)} ranking points from this profile until resolved.
                </Banner>
              </div>
            )}
            {/* compliance flags — HR reps and admins see the hiring-trust record */}
            {canSeeFlags && complianceFlagsFor.length > 0 && (
              <div className="mt-3">
                <Banner tone="warning" title={`${complianceFlagsFor.filter((f) => f.status === "active").length} active employer note${complianceFlagsFor.filter((f) => f.status === "active").length === 1 ? "" : "s"}`}>
                  Filed by employers on this member's hiring record: {complianceFlagsFor.map((f) => f.reason).join(" · ")}. Active notes subtract {complianceFlagsFor.filter((f) => f.status === "active").reduce((s, f) => s + f.pointsPenalty, 0)} points.
                </Banner>
              </div>
            )}
            {requested && <div className="mt-3"><Banner tone="success" title="Request sent" onDismiss={() => setRequested(false)}>{contactKindLabel(contactModal)} request goes to {member.name.split(" ")[0]}'s inbox. They typically reply within two days.</Banner></div>}

            {/* section anchor nav (LinkedIn profile tabs) */}
            <nav aria-label="Profile sections" className="mt-4 flex flex-wrap gap-1 border-t pt-2" style={{ borderColor: "var(--st-border)" }}>
              {([
                ["about", "About"],
                ["experience", `Experience (${memberExp.length + 1})`],
                ["education", "Education"],
                ["skills", `Skills (${member.skills.length})`],
                ...(memberArticles.length > 0 ? [["articles", `Articles (${memberArticles.length})`] as [string, string]] : []),
                ...(memberDocs.length > 0 ? [["documents", `Documents (${memberDocs.length})`] as [string, string]] : []),
                ...(memberGroups.length > 0 ? [["groups", `Groups (${memberGroups.length})`] as [string, string]] : []),
                ["activity", "Activity"],
                ...(isSelf ? [["visitors", "Visitors"] as [string, string]] : []),
              ] as [string, string][]).map(([key, label]) => (
                <button key={key} type="button" onClick={() => scrollTo(key)} aria-current={anchor === key ? "true" : undefined}
                  className="t-anim relative flex h-9 items-center rounded-[var(--st-radius-ctl)] px-3 text-[13px] font-semibold"
                  style={{ color: anchor === key ? "var(--st-accent-strong)" : "var(--st-text-2)", background: anchor === key ? "var(--st-accent-subtle)" : "transparent" }}>
                  {label}
                </button>
              ))}
            </nav>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-5">
            {/* ---------- About ---------- */}
            <Card id="profile-about">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>About</h2>
                {isSelf && (
                  <Btn variant="quiet" size="sm" icon={<Pencil size={13} aria-hidden />} onClick={() => setEditSection("intro")}>Edit intro</Btn>
                )}
              </div>
              <p className="mt-2.5 text-[14px] leading-relaxed" style={{ color: "var(--st-text)" }}>
                {member.bio ?? `${member.name} is a ${member.roleTitle} at ${member.company} and a ${member.dept} alum of the batch of ${member.batch}.`}
              </p>
              {/* the complete profile — every field in one place */}
              <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Current role</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.roleTitle} · {companyEntity ? <button type="button" className="t-anim font-semibold hover:underline" style={{ color: "var(--st-link)" }} onClick={() => navigate(`/companies/${companyEntity.id}`)}>{member.company}</button> : member.company}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Location</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.city}, {member.country} · {member.chapter} chapter</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Email</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{signedIn ? member.email : <span className="text-[var(--st-muted)]">Sign in to view</span>}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Phone</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{signedIn ? member.phone : <span className="text-[var(--st-muted)]">Sign in to view</span>}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Membership</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.memberType} · {member.plan}{member.expires !== "—" ? ` · renews ${member.expires}` : ""}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Status</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}><Pill tone={member.membershipStatus === "active" ? "success" : member.membershipStatus === "expiring" ? "warning" : "danger"} dot>{member.membershipStatus}</Pill></dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Alumni identity</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.dept} · Class of {member.batch} · @{member.handle}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Member since</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.joinedPlatform} (association since {member.since})</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Last active</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.lastActive}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Reputation</dt><dd className="mt-0.5 flex items-center gap-2 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.rating ? <><Rating value={member.rating} size={11} /> {member.rating} peer rating</> : "—"} · {member.profileViews ?? 0} profile views</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Languages</dt><dd className="mt-0.5 text-[13.5px] font-medium" style={{ color: "var(--st-text)" }}>{member.locale === "bn" ? "Bangla, English" : "English, Bangla (basic)"}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">Community roles</dt><dd className="mt-0.5 flex flex-wrap gap-1.5">
                  {member.willingToMentor && <Pill tone="info">Open to mentoring</Pill>}
                  {member.bloodDonor && <Pill tone="danger">Blood donor {member.bloodGroup}</Pill>}
                  {member.openToWork && <Pill tone="success">Open to work</Pill>}
                  {!member.willingToMentor && !member.bloodDonor && !member.openToWork && <span className="text-[13px] text-[var(--st-muted)]">—</span>}
                </dd></div>
              </div>
            </Card>

            {/* ---------- Experience (LinkedIn timeline) ---------- */}
            <Card id="profile-experience">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Experience</h2>
                {isSelf && (
                  <Btn variant="quiet" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setEditSection("experience")}>Add experience</Btn>
                )}
              </div>
              <div className="mt-3 flex flex-col">
                {current && (
                  <div className="relative flex gap-4 pb-5">
                    <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${member.hue} 38% 45%)` }}>{companyInitials(current.company)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{current.title}</p>
                      <p className="text-[13px] font-medium text-[var(--st-text-2)]">{current.company}</p>
                      <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{current.from} — Present · {current.type}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">{member.skills.slice(0, 3).map((s) => <Pill key={s} tone="muted">{s}</Pill>)}</div>
                    </div>
                    {isSelf && (
                      <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} aria-label="Remove experience" onClick={() => { removeExperience(current.id); toast("success", "Experience removed from your profile"); }} />
                    )}
                    <span aria-hidden className="absolute left-6 top-12 h-[calc(100%-2rem)] w-px" style={{ background: "var(--st-border)" }} />
                  </div>
                )}
                {past.map((e, i) => (
                  <div key={e.id} className={cx("relative flex gap-4", i === 0 && !current ? "pb-5" : "py-5", i > 0 && "border-t")} style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>{companyInitials(e.company)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{e.title}</p>
                      <p className="text-[13px] font-medium text-[var(--st-text-2)]">{e.company}</p>
                      <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">{e.from} — {e.to} · {e.type}</p>
                      {e.leftReason && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Pill tone="muted">Left: {leftReasonLabel[e.leftReason]}</Pill>
                          {e.rating ? <><Rating value={e.rating} size={12} /><span className="text-[11.5px] text-[var(--st-muted)]">peer rating</span></> : null}
                        </div>
                      )}
                      {e.note && <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--st-text-2)]">“{e.note}”</p>}
                    </div>
                    {isSelf && (
                      <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} aria-label="Remove experience" onClick={() => { removeExperience(e.id); toast("success", "Experience removed from your profile"); }} />
                    )}
                  </div>
                ))}
                {memberExp.length === 0 && (
                  <div className="py-5 text-[13px] text-[var(--st-text-2)]">
                    {member.roleTitle !== "—" ? `${member.roleTitle} at ${member.company} since graduation — no detailed timeline added yet.` : "No positions recorded yet."}
                  </div>
                )}
              </div>
            </Card>

            {/* ---------- Education ---------- */}
            <Card id="profile-education">
              <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Education</h2>
              <div className="mt-3 flex gap-4">
                <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "hsl(220 42% 44%)" }}>RU</span>
                <div className="min-w-0">
                  <button type="button" onClick={() => navigate("/companies/co-08")} className="t-anim text-left text-[15px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>Riverside University</button>
                  <p className="text-[13px] font-medium text-[var(--st-text-2)]">B.Sc. — {member.dept} · {member.batch} batch</p>
                  <p className="mt-0.5 text-[12px] text-[var(--st-muted)]">4 years · full-time · Dhaka, Bangladesh</p>
                  <p className="mt-1.5 text-[13px] text-[var(--st-text-2)]">Graduate of the department of {member.dept}; part of the {member.chapter} alumni chapter since graduation.</p>
                </div>
              </div>
            </Card>

            {/* ---------- Skills ---------- */}
            <Card id="profile-skills">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Skills</h2>
                {isSelf && (
                  <Btn variant="quiet" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setEditSection("skill")}>Add skill</Btn>
                )}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {member.skills.map((s, i) => (
                  <div key={s} className="rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{s}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[var(--st-muted)]">{Math.max(1, Math.round(member.points / 100) - i)} endorsements</span>
                      <Rating value={Math.max(2, Math.min(5, Math.round((member.rating ?? 4) - i * 0.4)))} size={11} />
                    </div>
                  </div>
                ))}
                {member.skills.length === 0 && <p className="text-[13px] text-[var(--st-text-2)]">No skills listed yet.</p>}
              </div>
              {member.skills.length > 0 && (
                <Btn variant="ghost-accent" size="sm" className="mt-3" onClick={() => signedIn ? undefined : navigate("/login")}>
                  {signedIn ? `Endorse ${member.name.split(" ")[0]}'s skills` : "Sign in to endorse"}
                </Btn>
              )}
            </Card>

            {/* ---------- Articles ---------- */}
            {memberArticles.length > 0 && (
              <Card id="profile-articles">
                <div className="flex items-center justify-between">
                  <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Articles</h2>
                  {isSelf && <Btn variant="quiet" size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => navigate("/articles/new")}>Write</Btn>}
                </div>
                <div className="mt-3 flex flex-col gap-2.5">
                  {memberArticles.map((a) => (
                    <button key={a.id} type="button" onClick={() => navigate(`/articles/${a.id}`)}
                      className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: `hsl(${member.hue} 45% 40%)` }}>
                        <Sparkles size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{a.title}</span>
                        <span className="block truncate text-[12px] text-[var(--st-text-2)]">{a.excerpt}</span>
                        <span className="mt-0.5 block text-[11px] text-[var(--st-muted)]">{a.publishedAt} · {a.readMinutes} min read · {a.likes} likes · {a.comments.length} comments</span>
                      </span>
                      {isSelf && <Btn variant="quiet" size="sm" icon={<Pencil size={13} aria-hidden />} aria-label="Edit article" onClick={() => navigate(`/articles/${a.id}/edit`)} />}
                    </button>
                  ))}
                </div>
              </Card>
            )}

            {/* ---------- Documents ---------- */}
            {memberDocs.length > 0 && (
              <Card id="profile-documents">
                <div className="flex items-center justify-between">
                  <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Documents</h2>
                  <Pill tone="muted">{memberDocs.length} files</Pill>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {memberDocs.map((d) => (
                    <div key={d.id} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={{ background: `hsl(${d.hue ?? member.hue} 40% 92%)`, color: `hsl(${d.hue ?? member.hue} 45% 35%)` }}>
                        <FileText size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{d.name}</span>
                        <span className="block text-[11.5px] text-[var(--st-muted)]">{d.kind} · {d.size} · updated {d.updated} · {d.downloads} downloads</span>
                      </span>
                      <Pill tone={d.access === "Public" ? "success" : "muted"}>{d.access}</Pill>
                      <Btn variant="quiet" size="sm" icon={<Download size={13} aria-hidden />} aria-label={`Download ${d.name}`} onClick={() => toast("success", `${d.name} download started`)} />
                    </div>
                  ))}
                </div>
                <Btn variant="ghost-accent" size="sm" className="mt-3" onClick={() => navigate("/documents")}>Open the documents library →</Btn>
              </Card>
            )}

            {/* ---------- Groups ---------- */}
            {memberGroups.length > 0 && (
              <Card id="profile-groups">
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Groups</h2>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {memberGroups.map((g) => (
                    <button key={g.id} type="button" onClick={() => navigate(`/network/groups/${g.id}`)}
                      className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: `hsl(${g.hue} 40% 45%)` }}>
                        <Users size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{g.name}</span>
                        <span className="block text-[11.5px] text-[var(--st-muted)]">{g.category} · {g.members} members{g.organizerId === member.id ? " · organiser" : g.joined ? " · member" : ""}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <Btn variant="ghost-accent" size="sm" className="mt-3" onClick={() => navigate("/network/groups")}>Browse all groups →</Btn>
              </Card>
            )}

            {/* ---------- Activity & points ---------- */}
            <Card id="profile-activity">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Activity</h2>
                <Pill tone="accent" dot>{member.level}</Pill>
              </div>
              <div className="mt-4"><AchievementsStrip limit={4} /></div>
              <div className="mt-3 flex items-end gap-3">
                <p className="font-mono-technical text-[30px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{member.points.toLocaleString()}</p>
                <p className="pb-1 text-[12.5px] text-[var(--st-text-2)]">community points · {Math.max(0, 3000 - member.points)} to the next tier</p>
              </div>
              <div className="mt-2"><Progress value={Math.min(member.points / 3000 * 100, 100)} /></div>
              <div className="mt-4 flex flex-col gap-2.5">
                {log.length === 0 && <p className="text-[13px] text-[var(--st-text-2)]">No recent activity logged.</p>}
                {log.map((l) => (
                  <div key={l.id} className="flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3" style={{ borderColor: "var(--st-border)" }}>
                    <Sparkles size={15} aria-hidden style={{ color: "var(--st-accent)" }} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium" style={{ color: "var(--st-text)" }}>{l.object}</span>
                      <span className="block text-[11.5px] text-[var(--st-muted)]">{l.date}</span>
                    </span>
                    <Pill tone="success">+{l.points}</Pill>
                  </div>
                ))}
              </div>
            </Card>

            {/* ---------- Visitors (self only) ---------- */}
            {isSelf && (
              <Card id="profile-visitors">
                <h2 className="text-[17px] font-bold" style={{ color: "var(--st-text)" }}>Profile visitors · 30 days</h2>
                <p className="mt-1 font-mono-technical text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{member.profileViews ?? 0}</p>
                <div className="mt-3 flex flex-col gap-2">
                  {visitors.map((v) => {
                    const m = memberById(v.memberId);
                    return (
                      <button key={v.id} type="button" onClick={() => navigate(`/member/${v.memberId}`)} className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-3 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                        <Avatar name={m?.name ?? ""} hue={m?.hue ?? 140} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>{m?.name}</span>
                          <span className="block truncate text-[12px] text-[var(--st-text-2)]">{m?.headline}</span>
                        </span>
                        <span className="text-right">
                          <span className="block text-[12px] text-[var(--st-text-2)]">{v.visitedAt}</span>
                          {v.count > 1 && <span className="block text-[11px] text-[var(--st-muted)]">{v.count} views</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            )}
          </div>

          {/* ---------- right rail ---------- */}
          <aside className="flex flex-col gap-5 lg:sticky lg:top-[calc(var(--st-header-h)+72px)] lg:max-h-[calc(100dvh-var(--st-header-h)-88px)] lg:self-start lg:overflow-y-auto no-scrollbar">
            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">You might also view</p>
              <div className="mt-2.5 flex flex-col divide-y" style={{ borderColor: "var(--st-border)" }}>
                {alsoViewed.map((m) => (
                  <button key={m.id} type="button" onClick={() => navigate(`/member/${m.id}`)} className="t-anim flex items-center gap-3 py-2.5 text-left hover:opacity-80">
                    <span className="rounded-full" style={frameShadow(m.highlight)}>
                      <Avatar name={m.name} hue={m.hue} size={40} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{m.name}</span>
                      <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{m.headline}</span>
                      <span className="mt-0.5 block text-[11px] text-[var(--st-muted)]">{m.batch} · {m.dept}</span>
                    </span>
                  </button>
                ))}
              </div>
            </Card>

            {companyEntity && (
              <Card>
                <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Company page</p>
                <div className="mt-2.5 flex items-center gap-3">
                  <CompanyLogo name={companyEntity.name} hue={companyEntity.hue} size={48} />
                  <div className="min-w-0">
                    <button type="button" onClick={() => navigate(`/companies/${companyEntity.id}`)} className="t-anim text-left text-[14px] font-bold hover:underline" style={{ color: "var(--st-text)" }}>{companyEntity.name}</button>
                    <p className="text-[12px] text-[var(--st-text-2)]">{companyEntity.categories[0]} · {companyEntity.city}</p>
                  </div>
                </div>
                <p className="mt-2.5 line-clamp-2 text-[12.5px] text-[var(--st-text-2)]">{companyEntity.description}</p>
                <div className="mt-2.5 flex gap-2">
                  <Btn variant="ghost-accent" size="sm" className="flex-1" onClick={() => navigate(`/companies/${companyEntity.id}`)}>View page</Btn>
                  <Btn variant="secondary" size="sm" className="flex-1" onClick={() => navigate(`/jobs`)}>Jobs</Btn>
                </div>
              </Card>
            )}

            <Card>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">More actions</p>
              <div className="mt-2.5 flex flex-col gap-2">
                {isSelf ? (
                  <>
                    <Btn variant="secondary" block icon={<IdCard size={14} aria-hidden />} onClick={() => navigate("/me?tab=membership&view=card")}>Member ID card</Btn>
                    <Btn variant="secondary" block icon={<Wallet size={14} aria-hidden />} onClick={() => navigate("/me?tab=membership&view=payments")}>Payment history</Btn>
                    <Btn variant="secondary" block icon={<Download size={14} aria-hidden />} onClick={() => navigate("/me?tab=profile")}>Download profile (PDF)</Btn>
                  </>
                ) : (
                  <>
                    <Btn variant="secondary" block icon={<MessageSquare size={14} aria-hidden />} onClick={() => openChatWith(member.id, { label: `From profile · ${member.name.split(" ")[0]}'s page`, to: `/member/${member.id}` })} disabled={!signedIn}>Send message</Btn>
                    <Btn variant="secondary" block icon={<Video size={14} aria-hidden />} onClick={() => startCall(member.id, "video")} disabled={!signedIn}>Start a video call</Btn>
                    <Btn variant="secondary" block icon={<Download size={14} aria-hidden />} onClick={() => setContactModal("contact")} disabled={!signedIn}>Request contact details</Btn>
                  </>
                )}
              </div>
            </Card>
          </aside>
        </div>
      </div>

      {/* contact request modal */}
      {contactModal && (
        <ContactRequestModal kind={contactModal} member={member} onClose={() => setContactModal(null)} onSent={() => setRequested(true)} />
      )}
      {photoModal && <PhotoUploadModal open onClose={() => setPhotoModal(null)} kind={photoModal} />}

      {/* self-edit modals (LinkedIn-style inline editing) */}
      {editSection === "intro" && member && (
        <Modal open onClose={() => setEditSection(null)} title="Edit intro" description="These fields show everywhere your profile appears."
          size="md"
          footer={<>
            <Btn variant="quiet" onClick={() => setEditSection(null)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => {
              const form = document.getElementById("edit-intro-form") as HTMLFormElement | null;
              const fd = new FormData(form ?? undefined);
              patchMember(member.id, {
                name: String(fd.get("name") || member.name),
                headline: String(fd.get("headline") || member.headline),
                bio: String(fd.get("bio") || (member.bio ?? "")),
                city: String(fd.get("city") || member.city),
                pronouns: String(fd.get("pronouns") || ""),
              });
              setEditSection(null);
              toast("success", "Profile intro updated — changes are live");
            }}>Save intro</Btn>
          </>}>
          <form id="edit-intro-form" className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
            <Field label="Name" required htmlFor="ei-name"><TextInput id="ei-name" name="name" defaultValue={member.name} /></Field>
            <Field label="Headline" required htmlFor="ei-headline" hint="Shown under your name across the community."><TextInput id="ei-headline" name="headline" defaultValue={member.headline} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" htmlFor="ei-city"><TextInput id="ei-city" name="city" defaultValue={member.city} /></Field>
              <Field label="Pronouns" htmlFor="ei-pron"><Select id="ei-pron" name="pronouns" defaultValue={member.pronouns ?? ""}><option value="">Not set</option><option>she/her</option><option>he/him</option><option>they/them</option></Select></Field>
            </div>
            <Field label="About" htmlFor="ei-bio" hint="Two or three sentences land best."><Textarea id="ei-bio" name="bio" rows={4} defaultValue={member.bio ?? ""} /></Field>
          </form>
        </Modal>
      )}

      {editSection === "experience" && member && (
        <Modal open onClose={() => setEditSection(null)} title="Add experience" description="Positions appear on your timeline and in company pages."
          size="md"
          footer={<>
            <Btn variant="quiet" onClick={() => setEditSection(null)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => {
              const form = document.getElementById("add-exp-form") as HTMLFormElement | null;
              const fd = new FormData(form ?? undefined);
              const title = String(fd.get("title") ?? "").trim();
              const company = String(fd.get("company") ?? "").trim();
              if (!title || !company) { toast("danger", "Role and company are required"); return; }
              addExperience({
                memberId: member.id,
                title,
                company,
                from: String(fd.get("from") || "2025"),
                to: "present",
                type: (String(fd.get("type") || "Full-time")) as "Full-time",
              });
              setEditSection(null);
              toast("success", `${title} added to your experience`);
            }}>Save position</Btn>
          </>}>
          <form id="add-exp-form" className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
            <Field label="Role title" required htmlFor="ax-title"><TextInput id="ax-title" name="title" placeholder="e.g. Senior Product Designer" /></Field>
            <Field label="Company" required htmlFor="ax-company"><TextInput id="ax-company" name="company" placeholder="e.g. Northbridge Digital" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From" htmlFor="ax-from"><TextInput id="ax-from" name="from" placeholder="2025" /></Field>
              <Field label="Employment type" htmlFor="ax-type"><Select id="ax-type" name="type"><option>Full-time</option><option>Part-time</option><option>Contract</option><option>Internship</option><option>Freelance</option></Select></Field>
            </div>
            <Field label="What you do (optional)" htmlFor="ax-note"><Textarea id="ax-note" name="note" rows={3} placeholder="One line about the scope of the role." /></Field>
          </form>
        </Modal>
      )}

      {editSection === "skill" && member && (
        <Modal open onClose={() => setEditSection(null)} title="Add a skill" description="Skills drive search ranking and job matches."
          size="sm"
          footer={<>
            <Btn variant="quiet" onClick={() => setEditSection(null)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => {
              const el = document.getElementById("add-skill-input") as HTMLInputElement | null;
              const v = el?.value.trim() ?? "";
              if (!v) { toast("danger", "Enter a skill name"); return; }
              if (member.skills.includes(v)) { toast("info", "You already list that skill"); return; }
              patchMember(member.id, { skills: [...member.skills, v] });
              setEditSection(null);
              toast("success", `"${v}" added to your skills`);
            }}>Add skill</Btn>
          </>}>
          <Field label="Skill" required htmlFor="add-skill-input">
            <TextInput id="add-skill-input" placeholder="e.g. Design systems" autoFocus />
          </Field>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {["Design systems", "Prototyping", "Data viz", "Public speaking", "Go", "PostgreSQL"].map((s) => (
              <Pill key={s} tone="muted" className="cursor-default">{s}</Pill>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] text-[var(--st-muted)]">Suggestions are based on roles like yours.</p>
        </Modal>
      )}
    </SiteShell>
  );
}

function contactKindLabel(kind: "message" | "vc" | "contact" | null): string {
  if (kind === "vc") return "Video call";
  if (kind === "contact") return "Contact details";
  return "Message";
}

function ContactRequestModal({ kind, member, onClose, onSent }: { kind: "message" | "vc" | "contact"; member: { name: string }; onClose: () => void; onSent: () => void }) {
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const { toast } = useApp();
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={contactKindLabel(kind)}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/45" onClick={onClose} style={{ height: "100dvh" }} />
      <Card className="anim-pop relative z-10 w-full max-w-md">
        <h2 className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>{contactKindLabel(kind)} · {member.name.split(" ")[0]}</h2>
        <p className="mt-1 text-[13px] text-[var(--st-text-2)]">{kind === "vc" ? "Propose a 15–30 minute video call window; they confirm a slot." : kind === "contact" ? "Requesting contact details shares your request with them first." : "Messages go to their inbox and email digest."}</p>
        <div className="mt-4 flex flex-col gap-3">
          <Field label={kind === "vc" ? "Purpose of the call" : "Message"} required>
            <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === "vc" ? "e.g. Career switch into climate tech — 15 min" : "Write a short note…"} />
          </Field>
          {kind === "vc" && (
            <Field label="Suggested window">
              <Select><option>Tomorrow, 19:00–19:30</option><option>Thu, 12:00–12:30</option><option>Sat, 10:00–10:30</option></Select>
            </Field>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Btn variant="quiet" onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" loading={sending} disabled={!note.trim()} onClick={() => { setSending(true); setTimeout(() => { setSending(false); onSent(); onClose(); toast("success", `${contactKindLabel(kind)} request sent to ${member.name}`); }, 700); }}>Send request</Btn>
        </div>
      </Card>
    </div>
  );
}

/* =================== LOGIN =================== */

/* remembered logins — Facebook-style "continue as" chips, persisted locally */
const SAVED_LOGINS_KEY = "ruaa-saved-logins";

type SavedLogin = { persona: string; name: string; email: string; hue: number; at: number };

function readSavedLogins(): SavedLogin[] {
  try {
    const raw = window.localStorage.getItem(SAVED_LOGINS_KEY);
    return raw ? (JSON.parse(raw) as SavedLogin[]).slice(0, 4) : [];
  } catch { return []; }
}

function rememberLogin(entry: Omit<SavedLogin, "at">) {
  try {
    const next = [{ ...entry, at: Date.now() }, ...readSavedLogins().filter((s) => s.persona !== entry.persona)].slice(0, 4);
    window.localStorage.setItem(SAVED_LOGINS_KEY, JSON.stringify(next));
  } catch { /* private mode — remember nothing */ }
}

function LoginSurface({ modal, onClose, children }: { modal: boolean; onClose: () => void; children: React.ReactNode }) {
  return modal
    ? <Modal open onClose={onClose} title="Sign in" description="Use your member account to continue." size="md">{children}</Modal>
    : <>{children}</>;
}

export function LoginScreen({ modal = false }: { modal?: boolean } = {}) {
  const { setPersona, toast, navigate, memberList } = useApp();
  const [tab, setTab] = useState<"email" | "phone">("email");
  const [method, setMethod] = useState<"password" | "otp">("password");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("+880");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [phase, setPhase] = useState<"entry" | "otp" | "sending" | "error-svc">("entry");
  const [error, setError] = useState<string | null>(null);
  const [resend, setResend] = useState(0);
  const [saved, setSaved] = useState<SavedLogin[]>([]);
  const [savedReady, setSavedReady] = useState(false);
  const { profileScore } = useApp();

  /* saved logins render after mount so SSR/private-mode never blocks the form */
  React.useEffect(() => {
    const timer = window.setTimeout(() => { setSaved(readSavedLogins()); setSavedReady(true); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const valid = tab === "email" ? /.+@.+\..+/.test(email) : phone.replace(/\D/g, "").length >= 10;

  const enterAsMember = () => {
    rememberLogin({ persona: "member", name: "Sofia Jensen", email: "sofia.jensen@northbridge.example", hue: 288 });
    setPersona("member");
    toast("success", "Signed in as Sofia Jensen (member)");
    /* first-time / incomplete profiles go straight into onboarding */
    if (profileScore.score < 70) navigate("/onboarding");
    else navigate("/");
  };

  const start = () => {
    setError(null);
    if (method === "otp") { setPhase("sending"); setTimeout(() => { setPhase("otp"); setResend(30); }, 900); return; }
    if (!valid) { setError(tab === "email" ? "Enter a valid email address" : "Enter a valid phone number"); return; }
    if (method === "password" && password.length < 4) { setError("Enter your password (4+ characters)"); return; }
    setPhase("sending");
    setTimeout(enterAsMember, 900);
  };

  const verifyOtp = (code: string) => {
    if (code.length < 6) return;
    if (code === "000000") { setError("That code is invalid. Check the digits and try again."); return; }
    setPhase("sending");
    setTimeout(enterAsMember, 900);
  };

  React.useEffect(() => {
    if (resend === 0) return;
    const t = setInterval(() => setResend((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [resend]);

  return (
    <SiteShell>
      <LoginSurface modal={modal} onClose={() => navigate("/")}>
      <div className={modal ? "mx-auto flex w-full max-w-md flex-col gap-5" : "mx-auto flex max-w-md flex-col gap-5"}>
        <div className="text-center">
          <span aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-2xl text-white shadow-lg" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <GraduationCap size={26} />
          </span>
          <h1 className="mt-4 text-[24px] font-bold" style={{ color: "var(--st-text)" }}>Log in to myRiverside</h1>
          <p className="mt-1.5 text-[13.5px] text-[var(--st-text-2)]">Please log in to access this website. Use the member email or phone number associated with your account.</p>
        </div>

        <Card>
          {/* Facebook-style saved logins — one tap re-enters a remembered account */}
          {savedReady && saved.length > 0 && (
            <div className="mb-4">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Continue as</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {saved.map((s) => {
                  const member = memberList.find((m) => m.name === s.name);
                  return (
                    <button key={s.persona} type="button" onClick={() => {
                      rememberLogin(s);
                      setPersona(s.persona as never);
                      toast("success", `Signed in as ${s.name}`);
                      navigate("/");
                    }} className="t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] border p-2.5 text-left hover:bg-[var(--st-surface-2)]"
                      style={{ borderColor: "var(--st-border)" }}>
                      <span className="relative shrink-0">
                        <Avatar name={s.name} hue={s.hue} size={40} src={member?.avatarUrl} />
                        {s.persona !== "member" && <span aria-hidden className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full text-[8px] font-bold text-white" style={{ background: "var(--st-accent-strong)" }}>A</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{s.name}</span>
                        <span className="block truncate text-[11.5px] text-[var(--st-text-2)]">{s.email}</span>
                      </span>
                      <ChevronRight size={15} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--st-muted)]">Accounts you signed in with on this device. Use the form below for a different account.</p>
            </div>
          )}
          <SegTabs className={saved.length > 0 ? "mb-4" : undefined} ariaLabel="Identity type" tabs={[{ key: "email", label: "Email" }, { key: "phone", label: "Phone" }]} value={tab} onChange={(k) => { setTab(k); setError(null); }} />

          {tab === "email" ? (
            <Field label="Email address" required htmlFor="login-email" error={tab === "email" && error?.includes("email") ? error : undefined}>
              <TextInput id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" invalid={!!error && error.includes("email")} />
            </Field>
          ) : (
            <Field label="Phone number" required htmlFor="login-phone" hint="Country code first — we send codes via SMS.">
              <div className="flex gap-2">
                <Select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country code" className="w-[104px] shrink-0">
                  <option value="+880">🇧🇩 +880</option>
                  <option value="+91">🇮🇳 +91</option>
                  <option value="+1">🇺🇸 +1</option>
                  <option value="+44">🇬🇧 +44</option>
                  <option value="+61">🇦🇺 +61</option>
                </Select>
                <TextInput id="login-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="1711 000009" className="font-mono-technical" invalid={!!error && error.includes("phone")} />
              </div>
            </Field>
          )}

          <div className="mt-4">
            <SegTabs ariaLabel="Sign-in method" tabs={[{ key: "password", label: "Password" }, { key: "otp", label: "One-time code" }]} value={method} onChange={(k) => { setMethod(k); setError(null); setPhase("entry"); }} />
          </div>

          {phase === "entry" && method === "password" && (
            <div className="mt-4">
              <Field label="Password" required htmlFor="login-pw" hint="Password reveal available; wrong attempts are rate-limited.">
                <PasswordInput id="login-pw" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" />
              </Field>
              <div className="mt-2 flex items-center justify-between">
                <button type="button" className="text-[12.5px] font-semibold" style={{ color: "var(--st-link)" }} onClick={() => setError("If that email exists, a recovery link is on its way.")}>Forgot password?</button>
              </div>
            </div>
          )}

          {phase === "otp" && (
            <div className="mt-5 flex flex-col gap-3">
              <Banner tone="info" title="Code sent">We sent a six-digit code to {tab === "email" ? email : country + " " + phone}. It expires in 10 minutes.</Banner>
              <Field label="One-time code" required hint="Try 123456 — or 000000 to see the invalid-code state.">
                <OtpCells value={otp} onChange={(v) => { setOtp(v); setError(null); verifyOtp(v); }} invalid={!!error} />
              </Field>
              <div className="flex items-center justify-between text-[12.5px]">
                {resend > 0 ? <span className="text-[var(--st-muted)]">Resend available in <span className="font-mono-technical">{resend}s</span></span> : <button type="button" className="font-semibold" style={{ color: "var(--st-link)" }} onClick={() => setResend(30)}>Resend code</button>}
                <button type="button" className="font-semibold text-[var(--st-text-2)] hover:underline" onClick={() => { setPhase("entry"); setOtp(""); }}>Start over</button>
              </div>
            </div>
          )}

          {error && !error.includes("recovery") && phase === "entry" && (
            <div className="mt-3"><Banner tone="danger" title={error}>Check the field and try again. Accounts lock after 5 failed attempts.</Banner></div>
          )}
          {error && phase === "otp" && <div className="mt-3"><Banner tone="danger" title="Invalid code">{error}</Banner></div>}

          {phase === "sending" && <div className="mt-3"><Banner tone="info">Verifying…</Banner></div>}

          {phase !== "otp" && (
            <div className="mt-5">
              <Btn variant="primary" block loading={phase === "sending"} disabled={!valid} onClick={start}>
                {method === "password" ? "Sign in" : "Send one-time code"}
              </Btn>
            </div>
          )}
        </Card>

        {!modal && <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Important instructions</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
            <li className="flex gap-2"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Make sure you use the email or phone number associated with your account.</li>
            <li className="flex gap-2"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />If you have multiple emails or numbers, try the other one - you can switch between phone and email with the tabs above.</li>
            <li className="flex gap-2"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Remember your password? Sign in with the Password tab; forgotten passwords recover from the link below.</li>
            <li className="flex gap-2"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />Haven&apos;t created an account yet? Use Create an account - your roll is verified against the campus database.</li>
          </ul>
          <Btn variant="primary" block className="mt-3" icon={<UserPlus size={14} aria-hidden />} onClick={() => navigate("/register")}>Create an Account</Btn>
        </Card>}
        {modal && <p className="text-center text-[12.5px] text-[var(--st-text-2)]">New here? <button type="button" className="font-semibold text-[var(--st-link)] hover:underline" onClick={() => navigate("/register")}>Create an account</button></p>}

        {!modal && <Card>
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">Quick access</p>
          <p className="mt-1.5 text-[12.5px] text-[var(--st-text-2)]">Demo shortcuts — each is remembered on this device so it shows above next time.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Btn variant="secondary" size="sm" onClick={() => {
              rememberLogin({ persona: "member", name: "Sofia Jensen", email: "sofia.jensen@northbridge.example", hue: 288 });
              setPersona("member");
            }}>Enter as member</Btn>
            <Btn variant="secondary" size="sm" onClick={() => {
              rememberLogin({ persona: "site-admin", name: "Marcus Webb", email: "marcus.webb@ruaa.example", hue: 210 });
              setPersona("site-admin");
            }}>Enter as site admin</Btn>
          </div>
        </Card>}
      </div>
      </LoginSurface>
    </SiteShell>
  );
}

/* =================== SEARCH RESULTS (point-ranked) =================== */

export function SearchScreen({ query }: { query: string }) {
  const { navigate, signedIn, reportList, memberList } = useApp();
  const hits = useMemo(() => searchAll(query, reportList), [query, reportList]);
  const grouped = useMemo(() => groupByKind(hits), [hits]);
  const empty = hits.length === 0;

  return (
    <SiteShell wide>
      <PageHead title={query ? `Search results for “${query}”` : "Search"}
        description={query ? `${hits.length} results across people, companies, jobs, groups, events, documents and posts.` : "Search people, companies, jobs, groups, events and documents."} />

      <Banner tone="info" title="How results are ranked">
        Every hit combines <b>match relevance</b>, <b>community points</b> and <b>trust signals</b> — profile ratings lift a result, active reports subtract 25 points each, so flagged members rank below clean matches.
      </Banner>

      <div className="mt-5 flex flex-col gap-6">
        {empty && <EmptyState title="No results" body={`Nothing matched “${query}”. Try a different term or browse the directory.`} action={<Btn variant="primary" size="sm" onClick={() => navigate("/directory")}>Browse the directory</Btn>} />}

        {grouped.map((g) => (
          <section key={g.kind} aria-labelledby={`sr-${g.kind}`}>
            <h2 id={`sr-${g.kind}`} className="mb-2.5 text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{g.label} ({g.hits.length})</h2>

            {g.kind === "member" ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.hits.map((h) => (
                  <Card key={h.id} hoverable onClick={() => navigate(`/member/${h.id}`)} className="flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <span className="rounded-full" style={frameShadow(memberList.find((m) => m.id === h.id)?.highlight)}>
                        <Avatar name={h.title} hue={h.hue} size={52} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-1.5 text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>
                          {h.title}
                          {h.reports ? <Pill tone="danger"><Flag size={10} aria-hidden className="mr-1" />{h.reports} active reports</Pill> : null}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[12.5px] text-[var(--st-text-2)]">{h.sub}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[var(--st-text-2)]">
                      {h.rating ? <Rating value={h.rating} size={12} /> : <span>No ratings yet</span>}
                      <span className="flex items-center gap-1"><Sparkles size={11} aria-hidden style={{ color: "var(--st-accent)" }} /> {h.standing} standing</span>
                      {h.penalty > 0 && <span className="flex items-center gap-1 font-semibold" style={{ color: "var(--st-danger)" }}>−{h.penalty} report penalty</span>}
                    </div>
                    <div className="mt-auto flex items-center justify-between border-t pt-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]" title={`Match ${h.match} + standing ${h.standing} − penalty ${h.penalty}`}>
                        match {h.match} + standing {h.standing}{h.penalty ? ` − ${h.penalty}` : ""}
                      </span>
                      <Pill tone={h.penalty ? "danger" : "accent"}>score {h.score}</Pill>
                    </div>
                  </Card>
                ))}
              </div>
            ) : g.kind === "company" ? (
              <Card className="!p-0" padding="0">
                {g.hits.map((h) => (
                  <button key={h.id} type="button" onClick={() => navigate(`/companies/${h.id}`)} className="flex w-full items-center gap-3.5 border-b p-3.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                    <CompanyLogo name={h.title} hue={h.hue} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{h.title}</span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-[var(--st-text-2)]">{h.sub}</span>
                    </span>
                    <span className="font-mono-technical shrink-0 text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{h.score}</span>
                  </button>
                ))}
              </Card>
            ) : g.kind === "job" ? (
              <Card className="!p-0" padding="0">
                {g.hits.map((j) => <JobRow key={j.id} jobId={j.id} />)}
              </Card>
            ) : (
              <Card className="!p-0" padding="0">
                {g.hits.map((h) => (
                  <button key={h.id} type="button" onClick={() => navigate(h.to)} className="flex w-full items-center gap-3.5 border-b p-3.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                    <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: `hsl(${h.hue} 30% 90%)`, color: `hsl(${h.hue} 45% 38%)` }}>
                      <LayoutGrid size={16} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{h.title}</span>
                        <Pill tone="muted">{g.label.replace(/s$/, "")}</Pill>
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-[var(--st-text-2)]">{h.sub}</span>
                    </span>
                    <span className="font-mono-technical shrink-0 text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{h.score}</span>
                  </button>
                ))}
              </Card>
            )}
          </section>
        ))}

        {!query && (
          <EmptyState title="Type to search" body="Use the search bar above — clicking it shows every category." />
        )}

        {!signedIn && (
          <Banner tone="info" title="Sign in for smarter ranking" action={<Btn variant="primary" size="sm" onClick={() => navigate("/login")}>Sign in</Btn>}>
            Members see results weighted by their chapter, batch and skills overlap.
          </Banner>
        )}
      </div>
    </SiteShell>
  );
}

export function JobRow({ jobId }: { jobId: string }) {
  const { navigate } = useApp();
  const job = jobById(jobId);
  if (!job) return null;
  const company = companyById(job.companyId);
  return (
    <button type="button" onClick={() => navigate(`/jobs/${job.id}`)} className="flex w-full items-center gap-3.5 border-b p-3.5 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] font-bold text-white" style={{ background: `hsl(${company?.hue ?? 200} 40% 45%)` }}>{company?.logo}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{job.subject}</span>
          <StatusPill status={job.status} />
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-[var(--st-text-2)]">{company?.name} · {job.location} · {job.experienceLevel} · {job.jobType}</span>
        <span className="mt-1 block font-mono-technical text-[12px] font-semibold" style={{ color: "var(--st-accent-strong)" }}>{money(job.salaryMin)}–{money(job.salaryMax)}</span>
      </span>
      <ChevronRight size={15} aria-hidden className="shrink-0 text-[var(--st-muted)]" />
    </button>
  );
}

/* re-export shared pieces used by other screen modules */
export { SiteShell as Shell };
export const __unused = { Building2, Calendar, CheckCircle2, Clock, Download, Eye, Gift, Handshake, Heart, IdCard, Info, List, Mail, Phone, Plus, Send, Share2, Star, TrendingUp, UserPlus, Users, Wallet, Banner, membershipPlans, products, Link };
