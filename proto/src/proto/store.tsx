"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  activeNetwork as seedNetwork, activeSite as seedSite, sites as seedSites, networks as seedNetworks,
  applications as seedApplications, bloodBank as seedBloodBank,
  comments as seedComments, content as seedContent, conversationSeeds as seedConversations, elections as seedElections,
  events as seedEvents, experiences as seedExperiences, extensions as seedExt, feed as seedFeed, forms as seedForms,
  groups as seedGroups, memberReports as seedReports, members as seedMembers,
  meetings as seedMeetings, notifications as seedNotices, products as seedProducts,
  tasks as seedTasks, jobs as seedJobs, companies as seedCompanies, committees as seedCommittees,
  connections as seedConnections, invitations as seedInvitations, contactBook as seedContactBook,
  invoices as seedInvoices, paymentMethods as seedPaymentMethods, jobAlerts as seedJobAlerts,
  defaultNotifPrefs, webmail as seedWebmail, pointLog as seedPointLog, paymentTxns as seedTxns,
  articles as seedArticles, supportTickets as seedTickets, feedbackBoard as seedFeedback,
  leaderboardVotes as seedVotes, seedResultRecords, seedSyncRuns,
  jobById, memberById, documents as seedDocuments, mentorshipOffers as seedMentorshipOffers,
  courses as seedCourses, courseEnrollments as seedCourseEnrollments, games as seedGames, gameLeaders as seedGameLeaders,
  gameIdeas as seedGameIdeas, complianceFlags as seedComplianceFlags, bannerTemplates as seedBannerTemplates,
  adCampaigns as seedAds, aiWelcome as seedAiWelcome, aiUsageLog as seedAiUsage, AI_POINTS_PER_MESSAGE,
} from "./data";
import { translate } from "./i18n";
import {
  connectionDegree, directConnectionsOf, levelFor, mutualConnections, profileCompleteness,
} from "./social";
import type {
  ActiveCall, Appearance, Application, BloodDonorEntry, ChatMessage, ChatOffer, CommentItem, ContentItem, Conversation,
  DataState, Election, EventItem, Experience, Extension, CallKind, FormDef, FormSubmission, Group,
  HighlightKind, Locale, Network, Notice, Persona, ReportItem, Scope, Site, Task, Member,
  Connection, ConnectionInvitation, ContactBookEntry, Invoice, JobAlert, NotifCategory, NotifChannel,
  ComplianceFlag, GameIdea, BannerTemplate,
  PaymentMethod, PaymentTxn, PointLogEntry, WebmailMessage, RewardItem,
  Article, ArticleBlock, SupportTicket, FeedbackEntry, SavedItem, SharedRef, SharedKind, SiteVisibility, LeaderboardVote,
  ResultRecord, SyncRun, RegistrationCheck, ParsedResultRow,
  Job, Company, CompanyProduct, CompanyPagePost, PageRoleLevel, Product, Committee, DocumentItem, MentorshipOffer,
  Course, CourseEnrollment, GameDef, GamePlayLog, GameLeaderEntry, AdCampaign, AdPlacement, AiChatTurn, AiUsageEntry, CartLine, EventDonation, Meeting, EventQuestion,
} from "./types";
import { conditionBlockCopy, evalConditions } from "./conditions";
import { canManageMeeting, normalizeMeetingUrl, validateMeetingDraft, type MeetingDraft } from "./meeting-contract";

/* ---------------- hash router ---------------- */

function readHash(): string {
  const h = window.location.hash.replace(/^#/, "");
  if (h === "") return "/";
  return h.startsWith("/") ? h : `/${h}`;
}

/* ---------------- tokens ---------------- */

export function shade(hex: string, pct: number): string {
  const m = hex.replace("#", "");
  const num = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((num >> 16) & 255) * (1 + pct / 100));
  const g = clamp(((num >> 8) & 255) * (1 + pct / 100));
  const bl = clamp((num & 255) * (1 + pct / 100));
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, "0")}`;
}

export function withAlpha(hex: string, alpha: number): string {
  const m = hex.replace("#", "");
  const num = parseInt(m, 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

/* ---------------- toasts ---------------- */

export interface Toast { id: string; tone: "success" | "info" | "danger"; text: string }

/* ---------------- design system ---------------- */

export type DesignValue = string;
export interface DesignDraft {
  colors?: Partial<Record<"primary" | "page" | "surface" | "text" | "muted" | "border" | "link" | "focus" | "success" | "warning" | "danger", DesignValue>>;
  text?: Partial<Record<"bodyFont" | "headingFont" | "baseSize" | "headingScale" | "lineHeight", DesignValue>>;
  spacing?: Partial<Record<"scale" | "gutter" | "sectionGap" | "componentGap" | "cardPad", DesignValue>>;
  layout?: Partial<Record<"contentWidth" | "wideWidth" | "headerHeight" | "navWidth", DesignValue>>;
  corners?: Partial<Record<"controlRadius" | "cardRadius" | "borderWidth" | "shadow", DesignValue>>;
  controls?: Partial<Record<"controlHeight" | "iconSize" | "inputDensity" | "focusWidth", DesignValue>>;
  treatments?: Partial<Record<"card" | "nav" | "field" | "button", DesignValue>>;
  animation?: "none" | "reduced" | "standard";
}

const hexRe = /^#[0-9a-fA-F]{6}$/;

export function designToVars(d: DesignDraft): Record<string, string> {
  const out: Record<string, string> = {};
  const c = d.colors ?? {};
  if (c.primary && hexRe.test(c.primary)) {
    out["--st-accent"] = c.primary;
    out["--st-accent-strong"] = shade(c.primary, -12);
    out["--st-accent-subtle"] = withAlpha(c.primary, 0.12);
    out["--st-accent-contrast"] = "#ffffff";
    if (!c.link) out["--st-link"] = c.primary;
    if (!c.focus) out["--st-focus"] = c.primary;
  }
  if (c.page && hexRe.test(c.page)) out["--st-page"] = c.page;
  if (c.surface && hexRe.test(c.surface)) out["--st-surface"] = c.surface;
  if (c.text && hexRe.test(c.text)) out["--st-text"] = c.text;
  if (c.muted && hexRe.test(c.muted)) out["--st-muted"] = c.muted;
  if (c.border && hexRe.test(c.border)) out["--st-border"] = c.border;
  if (c.link && hexRe.test(c.link)) out["--st-link"] = c.link;
  if (c.focus && hexRe.test(c.focus)) out["--st-focus"] = c.focus;
  if (c.success && hexRe.test(c.success)) out["--st-success-dot"] = c.success;
  if (c.warning && hexRe.test(c.warning)) out["--st-warning-dot"] = c.warning;
  if (c.danger && hexRe.test(c.danger)) out["--st-danger"] = c.danger;

  const t = d.text ?? {};
  if (t.bodyFont) out["--st-font-body"] = `${t.bodyFont}, "Noto Sans Bengali", sans-serif`;
  if (t.headingFont) out["--st-font-heading"] = `${t.headingFont}, "Noto Sans Bengali", sans-serif`;
  if (t.baseSize) out["--st-size-base"] = `${t.baseSize}px`;
  if (t.headingScale) out["--st-size-scale"] = t.headingScale;
  if (t.lineHeight) out["--st-line-height"] = t.lineHeight;

  const s = d.spacing ?? {};
  const scale = s.scale ? parseFloat(s.scale) : 1;
  const scaled = (v: number) => `${Math.round(v * scale)}px`;
  if (s.gutter) out["--st-gutter"] = scaled(parseInt(s.gutter, 10));
  if (s.sectionGap) out["--st-section-gap"] = scaled(parseInt(s.sectionGap, 10));
  if (s.componentGap) out["--st-comp-gap"] = scaled(parseInt(s.componentGap, 10));
  if (s.cardPad) out["--st-card-pad"] = scaled(parseInt(s.cardPad, 10));

  const l = d.layout ?? {};
  if (l.contentWidth) out["--st-content-w"] = `${l.contentWidth}px`;
  if (l.wideWidth) out["--st-wide-w"] = `${l.wideWidth}px`;
  if (l.headerHeight) out["--st-header-h"] = `${l.headerHeight}px`;
  if (l.navWidth) out["--st-nav-w"] = `${l.navWidth}px`;

  const k = d.corners ?? {};
  if (k.controlRadius) out["--st-radius-ctl"] = `${k.controlRadius}px`;
  if (k.cardRadius) out["--st-radius-card"] = `${k.cardRadius}px`;
  if (k.borderWidth) out["--st-border-w"] = `${k.borderWidth}px`;
  if (k.shadow === "none") { out["--st-shadow"] = "none"; out["--st-shadow-md"] = "none"; }
  if (k.shadow === "medium") { out["--st-shadow"] = "0 2px 6px rgba(15,23,42,0.08)"; out["--st-shadow-md"] = "0 10px 26px -6px rgba(15,23,42,0.16)"; }

  const ct = d.controls ?? {};
  if (ct.controlHeight) out["--st-ctl-h"] = `${ct.controlHeight}px`;
  if (ct.iconSize) out["--st-icon"] = `${ct.iconSize}px`;
  if (ct.inputDensity === "compact") out["--st-input-pad"] = "6px";
  if (ct.inputDensity === "comfortable") out["--st-input-pad"] = "10px";
  if (ct.focusWidth) out["--st-focus-w"] = `${ct.focusWidth}px`;
  return out;
}

export function designTreatments(d: DesignDraft): Record<string, string> {
  const t = d.treatments ?? {};
  return {
    "data-card": t.card ?? "border",
    "data-nav": t.nav ?? "solid",
    "data-field": t.field ?? "outline",
    "data-btn": t.button ?? "solid",
    "data-motion": d.animation ?? "standard",
  };
}

const ALL_VARS = ["--st-accent","--st-accent-strong","--st-accent-subtle","--st-accent-contrast","--st-page","--st-surface","--st-text","--st-muted","--st-border","--st-link","--st-focus","--st-success-dot","--st-warning-dot","--st-danger","--st-font-body","--st-font-heading","--st-size-base","--st-size-scale","--st-line-height","--st-gutter","--st-section-gap","--st-comp-gap","--st-card-pad","--st-content-w","--st-wide-w","--st-header-h","--st-nav-w","--st-radius-ctl","--st-radius-card","--st-border-w","--st-shadow","--st-shadow-md","--st-ctl-h","--st-icon","--st-input-pad","--st-focus-w"];

/* ---------------- personas ---------------- */

const personaMemberId: Record<Persona, string | null> = {
  visitor: null,
  member: "m-009",
  hr: "m-014",
  "site-admin": "m-005",
  "network-admin": "m-004",
  "platform-admin": "m-001",
};

export function scopesFor(p: Persona): Scope[] {
  switch (p) {
    case "platform-admin": return ["site", "network", "platform"];
    case "network-admin": return ["site", "network"];
    case "site-admin": return ["site"];
    default: return [];
  }
}

/* ---------------- context ---------------- */

interface AppContextValue {
  path: string;
  query: Record<string, string>;
  navigate: (to: string) => void;
  persona: Persona;
  setPersona: (p: Persona) => void;
  currentMember: Member | null;
  signedIn: boolean;
  signOut: () => void;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  resolvedMode: "light" | "dark";
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string) => { text: string; isFallback: boolean };
  /* design system */
  designSaved: DesignDraft;
  designDraft: DesignDraft;
  setDraftValue: (group: keyof DesignDraft, key: string, value: DesignValue | undefined) => void;
  resetDraftKey: (group: keyof DesignDraft, key: string) => void;
  saveDesign: () => void;
  discardDraft: () => void;
  designIsDirty: boolean;
  /* data states */
  dataStates: Record<string, DataState>;
  setDataState: (key: string, s: DataState) => void;
  /* domain */
  memberList: Member[];
  patchMember: (id: string, patch: Partial<Member>) => void;
  setHighlight: (kind: HighlightKind) => void;
  groupList: Group[];
  toggleGroupJoin: (id: string) => void;
  patchGroup: (id: string, patch: Partial<Group>) => void;
  addGroup: (g: Omit<Group, "id" | "members" | "posts" | "activity" | "hue" | "joined" | "organizerId" | "status"> & { photoUrl?: string }) => string;
  reportList: ReportItem[];
  setReportStatus: (id: string, status: ReportItem["status"]) => void;
  donorList: BloodDonorEntry[];
  patchDonor: (memberId: string, patch: Partial<BloodDonorEntry>) => void;
  content: ContentItem[];
  upsertContent: (item: ContentItem) => void;
  deleteContent: (id: string) => void;
  commentList: CommentItem[];
  setCommentStatus: (id: string, status: CommentItem["status"]) => void;
  extensionList: Extension[];
  patchExtension: (id: string, patch: Partial<Extension>) => void;
  formList: FormDef[];
  patchForm: (id: string, patch: Partial<FormDef>) => void;
  addForm: (id: string, title: string) => void;
  addSubmission: (formId: string, submission: FormSubmission) => void;
  /* site switching */
  site: Site;
  network: Network;
  siteList: Site[];
  networkList: Network[];
  setActiveSite: (id: string) => void;
  taskList: Task[];
  retryTask: (id: string) => void;
  noticeList: Notice[];
  markNoticeRead: (id: string) => void;
  markAllNoticesRead: () => void;
  /* alumni flows */
  feedItems: typeof seedFeed;
  toggleLike: (id: string) => void;
  votePoll: (feedId: string, option: number) => void;
  electionList: Election[];
  castVote: (electionId: string, candidateId: string) => void;
  meetingList: typeof seedMeetings;
  setRsvp: (meetingId: string, memberId: string, rsvp: "yes" | "no" | "maybe") => void;
  createMeeting: (draft: MeetingDraft) => string;
  patchMeeting: (id: string, patch: Partial<Meeting>) => void;
  patchMeetingAttendee: (meetingId: string, memberId: string, patch: Partial<Meeting["attendees"][number]>) => void;
  eventList: EventItem[];
  addEvent: (e: Omit<EventItem, "id" | "attendance" | "status" | "rsvp" | "map" | "tickets" | "paymentOptions" | "globalPayment">) => string;
  setEventRsvp: (eventId: string, rsvp: "yes" | "no" | "maybe" | null) => void;
  buyTicket: (eventId: string, ticketType: string, qty: number) => void;
  donateToEvent: (eventId: string, amount: number, anonymous: boolean, message?: string) => void;
  eventPaymentsFor: (eventId: string) => PaymentTxn[];
  addEventQuestion: (eventId: string, text: string) => void;
  upvoteEventQuestion: (eventId: string, questionId: string) => void;
  answerEventQuestion: (eventId: string, questionId: string, answer: string) => void;
  /* courses */
  courseList: Course[];
  addCourse: (c: Omit<Course, "id" | "instructorId" | "modules" | "enrolled" | "rating" | "ratingCount" | "status" | "updated" | "hue" | "certificate">) => string;
  patchCourse: (id: string, patch: Partial<Course>) => void;
  courseEnrollmentList: CourseEnrollment[];
  myEnrollment: (courseId: string) => CourseEnrollment | undefined;
  enrollCourse: (courseId: string, mode: "cash" | "points") => void;
  toggleLessonDone: (courseId: string, lessonId: string) => void;
  courseProgress: (courseId: string) => number;
  /* games */
  gameList: GameDef[];
  patchGame: (id: string, patch: Partial<GameDef>) => void;
  addGame: (g: { title: string; kind: GameDef["kind"]; category: string; description: string; difficulty: GameDef["difficulty"]; pointsPerPlay: number; pointsCap: number }) => string;
  gameIdeaList: GameIdea[];
  submitGameIdea: (idea: { title: string; kind: GameDef["kind"]; category: string; description: string }) => void;
  /* community-submitted banner templates (special-event auto banners) */
  bannerTemplateList: BannerTemplate[];
  submitBannerTemplate: (t: { name: string; style: BannerTemplate["style"]; accent: string }) => void;
  setBannerTemplateStatus: (id: string, status: BannerTemplate["status"]) => void;
  setGameIdeaStatus: (id: string, status: GameIdea["status"]) => void;
  gamePlayLogList: GamePlayLog[];
  recordGamePlay: (gameId: string, score: number) => { ok: boolean; points: number; reason?: string };
  gameLeaderboard: GameLeaderEntry[];
  myGamePlaysToday: (gameId: string) => number;
  /* HR compliance flags */
  complianceFlagList: ComplianceFlag[];
  addComplianceFlag: (flag: { memberId: string; companyId: string; reason: ComplianceFlag["reason"]; note: string; pointsPenalty: number }) => void;
  setComplianceFlagStatus: (id: string, status: ComplianceFlag["status"]) => void;
  /* ads */
  adList: AdCampaign[];
  patchAd: (id: string, patch: Partial<AdCampaign>) => void;
  adsForPlacement: (placement: AdPlacement) => AdCampaign[];
  registerAdEvent: (id: string, kind: "impression" | "click") => void;
  /* AI assistant */
  aiTurns: AiChatTurn[];
  pushAiTurn: (turn: AiChatTurn) => void;
  patchAiTurn: (id: string, patch: Partial<AiChatTurn>) => void;
  resetAiChat: () => void;
  aiUsageList: AiUsageEntry[];
  chargeAiMessage: () => { ok: boolean; reason?: string };
  aiPointsPerMessage: number;
  aiUsageForMe: AiUsageEntry[];
  /* payments admin */
  refundTxn: (id: string) => void;
  applicationList: Application[];
  addApplication: (jobId: string, applicantId: string, cv: string, coverLetter: string) => void;
  setApplicationStage: (id: string, stage: Application["stage"]) => void;
  cart: CartLine[];
  addToCart: (productId: string, qty?: number) => void;
  addCartLine: (line: Omit<CartLine, "key">) => void;
  removeCartLine: (key: string) => void;
  setCartQty: (key: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  checkoutCart: (method: string) => void;
  cartCount: number;
  /* live entity lists + patches (admin edit modals write here) */
  jobList: Job[];
  addJob: (j: Omit<Job, "id" | "posted" | "postedBy" | "status" | "applications" | "map">) => string;
  patchJob: (id: string, patch: Partial<Job>) => void;
  companyList: Company[];
  addCompany: (c: Omit<Company, "id" | "logo" | "associatedMembers" | "hue" | "map" | "status" | "social">) => string;
  addCompanyProduct: (companyId: string, p: Omit<CompanyProduct, "id">) => string;
  syncCompany: (companyId: string) => void;
  patchCompany: (id: string, patch: Partial<Company>) => void;
  /* company pages — LinkedIn-style: follow, post-as-page, like */
  toggleCompanyFollow: (companyId: string) => void;
  addCompanyPagePost: (companyId: string, body: string, kind: CompanyPagePost["kind"]) => string;
  toggleCompanyPostLike: (companyId: string, postId: string) => void;
  addCompanyPageRole: (companyId: string, memberId: string, role?: PageRoleLevel) => void;
  patchCompanyPageRole: (companyId: string, memberId: string, role: PageRoleLevel) => void;
  removeCompanyPageRole: (companyId: string, memberId: string) => void;
  /** acting-as-page: the founder switched context to their company page (Facebook-style) */
  actingPageId: string | null;
  setActingPage: (companyId: string | null) => void;
  documentList: DocumentItem[];
  addDocument: (d: Omit<DocumentItem, "id" | "size" | "updated" | "masked" | "downloads" | "hue" | "ownerId" | "origin">) => string;
  mentorshipOfferList: MentorshipOffer[];
  addMentorshipOffer: (o: Omit<MentorshipOffer, "id" | "mentorId" | "taken" | "status">) => string;
  productList: Product[];
  patchProduct: (id: string, patch: Partial<Product>) => void;
  committeeList: Committee[];
  patchCommittee: (id: string, patch: Partial<Committee>) => void;
  patchEvent: (id: string, patch: Partial<EventItem>) => void;
  /* messaging & calls */
  conversationList: Conversation[];
  unreadMessages: number;
  /** unread messages that @-mention the signed-in member (Slack-style badge) */
  mentionUnread: number;
  chatOpen: boolean;
  chatTarget: string | null;
  setChatOpen: (open: boolean, convoId?: string | null) => void;
  openChatWith: (memberId: string, context?: { label: string; to?: string }) => void;
  sendMessage: (convoId: string, text: string) => void;
  sendVoiceNote: (convoId: string, seconds: number) => void;
  markConvoRead: (convoId: string) => void;
  markConvoUnread: (convoId: string) => void;
  addExperience: (exp: Omit<Experience, "id">) => void;
  removeExperience: (id: string) => void;
  experienceList: Experience[];
  activeCall: ActiveCall | null;
  startCall: (memberId: string, kind: CallKind) => void;
  acceptCall: () => void;
  endCall: () => void;
  patchCall: (patch: Partial<ActiveCall>) => void;
  simulateIncoming: () => void;
  /* chat: reactions, threads, pins, stars, edit, delete, forward, mute */
  toggleReaction: (convoId: string, msgId: string, emoji: string) => void;
  sendThreadReply: (convoId: string, msgId: string, text: string) => void;
  togglePinMessage: (convoId: string, msgId: string) => void;
  toggleStarMessage: (convoId: string, msgId: string) => void;
  editMessage: (convoId: string, msgId: string, text: string) => void;
  deleteMessage: (convoId: string, msgId: string) => void;
  forwardMessage: (fromConvoId: string, msgId: string, targetConvoIds: string[]) => void;
  setConvoMuted: (convoId: string, muted: boolean) => void;
  setConvoArchived: (convoId: string, archived: boolean) => void;
  /* groups (WhatsApp-style) */
  createGroupChat: (title: string, memberIds: string[], opts?: { hue?: number; description?: string; groupId?: string }) => string;
  /** open the chat room linked to a website group — creates it lazily if missing */
  openGroupChat: (groupId: string) => void;
  updateGroupChat: (convoId: string, patch: Partial<Conversation>) => void;
  leaveGroupChat: (convoId: string) => void;
  addGroupMembers: (convoId: string, memberIds: string[]) => void;
  removeGroupMember: (convoId: string, memberId: string) => void;
  toggleGroupAdmin: (convoId: string, memberId: string) => void;
  /* channels (Slack-style topics) */
  createChannel: (name: string, opts?: { description?: string; category?: Conversation["category"]; visibility?: "public" | "private" }) => string;
  joinChannel: (convoId: string) => void;
  leaveChannel: (convoId: string) => void;
  setChannelTopic: (convoId: string, topic: string) => void;
  /* group / channel huddle (Slack huddle / WhatsApp group voice call) */
  startHuddle: (convoId: string) => void;
  /* connections & contact book */
  connectionList: Connection[];
  invitationList: ConnectionInvitation[];
  connectTo: (memberId: string, note?: string) => void;
  acceptInvitation: (id: string) => void;
  respondInvitation: (id: string, outcome: "declined" | "withdrawn") => void;
  removeConnection: (memberId: string) => void;
  myConnectionIds: string[];
  degreeWith: (memberId: string) => 1 | 2 | 3;
  mutualsWith: (memberId: string) => string[];
  connectionCount: number;
  contactBookList: ContactBookEntry[];
  addContactFromMember: (memberId: string, source: ContactBookEntry["source"], tags?: string[]) => void;
  addManualContact: (entry: Omit<ContactBookEntry, "id" | "favorite" | "addedAt">) => void;
  toggleContactFavorite: (id: string) => void;
  removeContact: (id: string) => void;
  /* points & rewards */
  pointLogList: PointLogEntry[];
  awardPoints: (hook: string, points: number, objectLabel: string) => void;
  redeemReward: (item: RewardItem) => void;
  profileScore: { score: number; missing: { key: string; label: string }[] };
  /* invoices & payments */
  txnList: PaymentTxn[];
  invoiceList: Invoice[];
  paymentMethodList: PaymentMethod[];
  payInvoice: (invoiceId: string, method: string) => void;
  /* job alerts */
  jobAlertList: JobAlert[];
  addJobAlert: (alert: Omit<JobAlert, "id" | "memberId" | "created" | "active">) => void;
  toggleJobAlert: (id: string) => void;
  removeJobAlert: (id: string) => void;
  simulateJobAlertMatch: (alertId: string) => void;
  /* notification preferences */
  notifPrefs: Record<string, Record<string, boolean>>;
  setNotifPref: (cat: NotifCategory, ch: NotifChannel, value: boolean) => void;
  realtimeNotifications: boolean;
  setRealtimeNotifications: (v: boolean) => void;
  /* webmail */
  webmailList: WebmailMessage[];
  sendWebmail: (msg: { to: { name: string; email: string }[]; subject: string; body: string; attachments?: { name: string; size: string }[] }) => void;
  webmailReply: (threadId: string, body: string) => void;
  markWebmailRead: (id: string) => void;
  toggleWebmailStar: (id: string) => void;
  moveWebmail: (id: string, folder: WebmailMessage["folder"]) => void;
  /* chat: offers, job cards, images */
  sendOffer: (convoId: string, offer: Omit<ChatOffer, "status">) => void;
  respondOffer: (convoId: string, msgId: string, outcome: "accepted" | "declined") => void;
  sendImage: (convoId: string, url: string, caption?: string) => void;
  shareJobCard: (memberId: string, jobId: string, context?: { label: string; to?: string }) => void;
  /* chat: share ANY object */
  shareObject: (memberId: string, shared: SharedRef, context?: { label: string; to?: string }) => void;
  pushSharedMessage: (convoId: string, shared: SharedRef) => void;
  /* feed */
  addFeedPost: (text: string, image?: string) => string;
  /* onboarding */
  setOnboardedStep: (step: "basics" | "education" | "skills" | "photo" | "interests" | "privacy") => void;
  finishOnboarding: () => void;
  /* articles */
  articleList: Article[];
  publishArticle: (draft: Omit<Article, "id" | "authorId" | "likes" | "liked" | "comments" | "readMinutes" | "status" | "publishedAt">, opts?: { draft?: boolean }) => string;
  likeArticle: (id: string) => void;
  commentArticle: (id: string, text: string) => void;
  patchArticle: (id: string, patch: Partial<Article>) => void;
  deleteArticle: (id: string) => void;
  /* support & feedback */
  ticketList: SupportTicket[];
  createTicket: (t: { subject: string; category: SupportTicket["category"]; priority: SupportTicket["priority"]; text: string; about?: SharedRef }) => void;
  replyTicket: (id: string, text: string, staff?: boolean) => void;
  setTicketStatus: (id: string, status: SupportTicket["status"]) => void;
  assignTicket: (id: string, to: string) => void;
  feedbackList: FeedbackEntry[];
  submitFeedback: (f: { kind: FeedbackEntry["kind"]; title: string; body: string; rating?: number }) => void;
  voteFeedback: (id: string) => void;
  setFeedbackStatus: (id: string, status: FeedbackEntry["status"]) => void;
  /* saved items (My items) */
  savedList: SavedItem[];
  toggleSaved: (kind: SharedKind, refId: string) => void;
  /* campus results & BUTEX sync (admin-only pipeline) */
  resultRecords: ResultRecord[];
  syncRuns: SyncRun[];
  registrationChecks: RegistrationCheck[];
  commitSyncRun: (run: SyncRun) => { added: number; updated: number; conflicts: number };
  patchSyncRun: (id: string, patch: Partial<SyncRun>) => void;
  pushSyncRun: (run: SyncRun) => void;
  resolveParsedRow: (runId: string, rollNo: string, accept: boolean) => void;
  checkRegistration: (rollNo: string, campusId: string) => RegistrationCheck;
  patchResultRecord: (id: string, patch: Partial<ResultRecord>) => void;
  isSaved: (kind: SharedKind, refId: string) => boolean;
  /* site privacy (per site) */
  siteVisibility: (siteId: string) => SiteVisibility;
  setSiteVisibility: (siteId: string, mode: SiteVisibility) => void;
  /* public leaderboard voting */
  leaderVotes: LeaderboardVote[];
  voteForLeader: (targetId: string, year: string) => void;
  /* editor conflict flow */
  conflictFor: string | null;
  setConflictFor: (id: string | null) => void;
  /* toasts */
  toasts: Toast[];
  toast: (tone: Toast["tone"], text: string) => void;
  /* annotations */
  annotations: boolean;
  setAnnotations: (v: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [path, setPath] = useState<string>(() => (typeof window === "undefined" ? "/" : readHash()));
  const [persona, setPersonaState] = useState<Persona>("visitor");
  /* "system" is the default — dark or light follows the OS; an explicit choice persists */
  const [appearance, setAppearance] = useState<Appearance>(() => {
    if (typeof window === "undefined") return "system";
    const saved = window.localStorage.getItem("ruaa-appearance");
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  });
  const [resolvedMode, setResolvedMode] = useState<"light" | "dark">("light");
  const [locale, setLocale] = useState<Locale>("en");

  const [designSaved, setDesignSaved] = useState<DesignDraft>({});
  const [designDraft, setDesignDraft] = useState<DesignDraft>({});

  const [dataStates, setDataStates] = useState<Record<string, DataState>>({});
  const [memberList, setMemberList] = useState<Member[]>(seedMembers);
  const [content, setContent] = useState<ContentItem[]>(seedContent);
  const [commentList, setCommentList] = useState<CommentItem[]>(seedComments);
  const [extensionList, setExtensionList] = useState<Extension[]>(seedExt);
  const [formList, setFormList] = useState<FormDef[]>(seedForms);
  const [siteList] = useState<Site[]>(seedSites);
  const [networkList] = useState<Network[]>(seedNetworks);
  const [activeSiteId, setActiveSiteId] = useState<string>(seedSite.id);
  const [taskList, setTaskList] = useState<Task[]>(seedTasks);
  const [noticeList, setNoticeList] = useState<Notice[]>(seedNotices);
  const [conflictFor, setConflictFor] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [annotations, setAnnotations] = useState<boolean>(false);

  const [feedItems, setFeedItems] = useState(seedFeed);
  const [electionList, setElectionList] = useState<Election[]>(seedElections);
  const [meetingList, setMeetingList] = useState(seedMeetings);
  const [eventRecords, setEventList] = useState<EventItem[]>(seedEvents);
  const eventList = useMemo(() => {
    const linkedMeetings = new Map(meetingList.filter((meeting) => meeting.eventId).map((meeting) => [meeting.eventId, meeting]));
    const memberId = personaMemberId[persona];
    return eventRecords.map((event) => {
      const meeting = linkedMeetings.get(event.id);
      if (!meeting) return event;
      const rsvp = meeting.attendees.find((attendee) => attendee.memberId === memberId)?.rsvp;
      return { ...event, meetingUrl: meeting.meetingUrl, rsvp: !rsvp || rsvp === "pending" ? null : rsvp };
    });
  }, [eventRecords, meetingList, persona]);
  const [applicationList, setApplicationList] = useState<Application[]>(seedApplications);
  const [cart, setCart] = useState<CartLine[]>([]);
  /* new modules: courses, games, ads, AI */
  const [courseList, setCourseList] = useState<Course[]>(seedCourses);
  const [courseEnrollmentList, setCourseEnrollmentList] = useState<CourseEnrollment[]>(seedCourseEnrollments);
  const [gameList, setGameList] = useState<GameDef[]>(seedGames);
  const [gamePlayLogList, setGamePlayLogList] = useState<GamePlayLog[]>([]);
  const [gameIdeaList, setGameIdeaList] = useState<GameIdea[]>(seedGameIdeas);
  const [bannerTemplateList, setBannerTemplateList] = useState<BannerTemplate[]>(seedBannerTemplates);
  /* LinkedIn-style page mode: founder switched their context to the company page */
  const [actingPageId, setActingPage] = useState<string | null>(null);
  const [complianceFlagList, setComplianceFlagList] = useState<ComplianceFlag[]>(seedComplianceFlags);
  const [adList, setAdList] = useState<AdCampaign[]>(seedAds);
  const [aiTurns, setAiTurns] = useState<AiChatTurn[]>([seedAiWelcome]);
  const [aiUsageList, setAiUsageList] = useState<AiUsageEntry[]>(seedAiUsage);

  /* current persona member id — needed early by cart/course/game/ai flows */
  const meId = personaMemberId[persona] ?? "m-009";
  const [groupList, setGroupList] = useState<Group[]>(seedGroups);
  const [reportList, setReportList] = useState<ReportItem[]>(seedReports);
  const [donorList, setDonorList] = useState<BloodDonorEntry[]>(seedBloodBank);
  const [conversationList, setConversationList] = useState<Conversation[]>(seedConversations);
  /* live entity lists so admin edits propagate to member-facing screens */
  const [jobList, setJobList] = useState(seedJobs);
  const [companyList, setCompanyList] = useState(seedCompanies);
  const [documentList, setDocumentList] = useState<DocumentItem[]>(seedDocuments);
  const [mentorshipOfferList, setMentorshipOfferList] = useState<MentorshipOffer[]>(seedMentorshipOffers);
  const [productList, setProductList] = useState(seedProducts);
  const [committeeList, setCommitteeList] = useState(seedCommittees);
  const [chatOpen, setChatOpenState] = useState(false);
  const [chatTarget, setChatTarget] = useState<string | null>(null);
  const [experienceList, setExperienceList] = useState<Experience[]>(seedExperiences);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const callTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* connections, contacts, rewards, finance, alerts, prefs, webmail */
  const [connectionList, setConnectionList] = useState<Connection[]>(seedConnections);
  const [invitationList, setInvitationList] = useState<ConnectionInvitation[]>(seedInvitations);
  const [contactBookList, setContactBookList] = useState<ContactBookEntry[]>(seedContactBook);
  const [pointLogList, setPointLogList] = useState<PointLogEntry[]>(seedPointLog);
  const [invoiceList, setInvoiceList] = useState<Invoice[]>(seedInvoices);
  const [txnList, setTxnList] = useState<PaymentTxn[]>(seedTxns);
  const [jobAlertList, setJobAlertList] = useState<JobAlert[]>(seedJobAlerts);
  const [notifPrefsState, setNotifPrefsState] = useState<Record<string, Record<string, boolean>>>(defaultNotifPrefs);
  const [realtimeNotifications, setRealtimeNotifications] = useState<boolean>(true);
  const [webmailList, setWebmailList] = useState<WebmailMessage[]>(seedWebmail);
  const [paymentMethodList] = useState<PaymentMethod[]>(seedPaymentMethods);

  /* articles, support, feedback, saved, privacy, votes */
  const [articleList, setArticleList] = useState<Article[]>(seedArticles);
  const [ticketList, setTicketList] = useState<SupportTicket[]>(seedTickets);
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>(seedFeedback);
  const [savedList, setSavedList] = useState<SavedItem[]>([]);
  const [visibilityMap, setVisibilityMap] = useState<Record<string, SiteVisibility>>({});
  const [leaderVotes, setLeaderVotes] = useState<LeaderboardVote[]>(seedVotes);

  /* campus results & BUTEX sync (admin-only pipeline) */
  const [resultRecords, setResultRecords] = useState<ResultRecord[]>(seedResultRecords);
  const [syncRuns, setSyncRuns] = useState<SyncRun[]>(seedSyncRuns);
  const [registrationChecks, setRegistrationChecks] = useState<RegistrationCheck[]>([]);

  /* router */
  useEffect(() => {
    const onHash = () => {
      setPath(readHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback((to: string) => {
    const target = to.startsWith("/") ? to : `/${to}`;
    if (readHash() === target) return;
    window.location.hash = target;
  }, []);

  /* appearance — resolve system preference, persist explicit choice, set native color-scheme */
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const mode = appearance === "system" ? (mq.matches ? "dark" : "light") : appearance;
      setResolvedMode(mode);
      document.documentElement.dataset.appearance = mode;
      document.documentElement.style.colorScheme = mode; /* native scrollbars, inputs, form controls */
    };
    apply();
    if (appearance === "system") {
      try { window.localStorage.setItem("ruaa-appearance", "system"); } catch { /* private mode */ }
    } else {
      try { window.localStorage.setItem("ruaa-appearance", appearance); } catch { /* private mode */ }
    }
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [appearance]);

  /* saved design on root */
  useEffect(() => {
    const root = document.documentElement;
    const vars = designToVars(designSaved);
    ALL_VARS.forEach((k) => root.style.removeProperty(k));
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    const tr = designTreatments(designSaved);
    Object.entries(tr).forEach(([k, v]) => root.setAttribute(k, v));
  }, [designSaved]);

  /* toasts */
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => setToasts((ts) => ts.slice(1)), 3400);
    return () => clearTimeout(timer);
  }, [toasts]);

  const toast = useCallback((tone: Toast["tone"], text: string) => {
    setToasts((ts) => [...ts, { id: `t-${Date.now()}-${ts.length}`, tone, text }]);
  }, []);

  const setPersona = useCallback((p: Persona) => {
    setPersonaState(p);
    /* switching identity always returns to your own profile context — never stay acting-as-page */
    setActingPage(null);
    if (p === "visitor") navigate("/");
    else if (p === "member" || p === "hr") navigate("/");
    else if (p === "site-admin") navigate("/admin");
    else if (p === "network-admin") navigate("/admin/network");
    else navigate("/admin/platform");
  }, [navigate]);

  const currentMember = useMemo(() => {
    const id = personaMemberId[persona];
    return id ? memberList.find((m) => m.id === id) ?? null : null;
  }, [persona, memberList]);

  const t = useCallback((key: string) => translate(locale, key), [locale]);

  /* query params from the hash route (?a=b&…) */
  const query = useMemo(() => {
    const qs = path.split("?")[1] ?? "";
    const params = new URLSearchParams(qs);
    const out: Record<string, string> = {};
    params.forEach((v, k) => { out[k] = v; });
    return out;
  }, [path]);

  /* design actions */
  const setDraftValue = useCallback((group: keyof DesignDraft, key: string, value: DesignValue | undefined) => {
    setDesignDraft((d) => {
      const next: DesignDraft = { ...d };
      if (group === "animation") {
        next.animation = value as DesignDraft["animation"];
        return next;
      }
      const section = { ...(next[group] as Record<string, DesignValue | undefined> | undefined) };
      if (value === undefined) delete section[key];
      else section[key] = value;
      (next as Record<string, unknown>)[group] = section;
      return next;
    });
  }, []);

  const resetDraftKey = useCallback((group: keyof DesignDraft, key: string) => {
    setDraftValue(group, key, undefined);
    setDesignSaved((d) => {
      const next: DesignDraft = { ...d };
      if (group === "animation") {
        next.animation = undefined;
        return next;
      }
      const section = { ...(next[group] as Record<string, DesignValue | undefined> | undefined) };
      delete section[key];
      (next as Record<string, unknown>)[group] = section;
      return next;
    });
  }, [setDraftValue]);

  const saveDesign = useCallback(() => setDesignSaved(designDraft), [designDraft]);
  const discardDraft = useCallback(() => setDesignDraft(designSaved), [designSaved]);
  const designIsDirty = useMemo(() => JSON.stringify(designDraft) !== JSON.stringify(designSaved), [designDraft, designSaved]);

  const setDataState = useCallback((key: string, s: DataState) => {
    setDataStates((prev) => ({ ...prev, [key]: s }));
  }, []);

  const patchMember = useCallback((id: string, patch: Partial<Member>) => {
    setMemberList((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  /* ---- live entity patches (admin edit modals) ---- */
  const patchJob = useCallback((id: string, patch: Partial<Job>) => {
    setJobList((list) => list.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  }, []);
  const patchCompany = useCallback((id: string, patch: Partial<Company>) => {
    setCompanyList((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);
  const patchProduct = useCallback((id: string, patch: Partial<Product>) => {
    setProductList((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);
  const patchCommittee = useCallback((id: string, patch: Partial<Committee>) => {
    setCommitteeList((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);
  const patchEvent = useCallback((id: string, patch: Partial<EventItem>) => {
    setEventList((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  /* ---- member-facing create flows (frontend, no admin hop) ---- */
  const addEvent = useCallback((e: Omit<EventItem, "id" | "attendance" | "status" | "rsvp" | "map" | "tickets" | "paymentOptions" | "globalPayment">) => {
    const meetingUrl = normalizeMeetingUrl(e.meetingUrl ?? "");
    if (meetingUrl && !e.online) throw new Error("Only online events can have a meeting link.");
    const id = `ev-${Date.now()}`;
    setEventList((list) => [{
      id,
      attendance: 0,
      status: "upcoming",
      rsvp: null,
      map: { x: 18 + (list.length * 13) % 64, y: 22 + (list.length * 17) % 56 },
      tickets: e.kind === "fundraiser" ? [] : [{ type: "General", fee: 0, left: 200 }],
      paymentOptions: ["bKash", "Card", "Bank transfer"],
      globalPayment: true,
      ...e,
      meetingUrl,
    } as EventItem, ...list]);
    return id;
  }, []);

  const addJob = useCallback((j: Omit<Job, "id" | "posted" | "postedBy" | "status" | "applications" | "map">) => {
    const id = `job-${Date.now()}`;
    setJobList((list) => [{
      id,
      posted: "today",
      postedBy: personaMemberId[persona] ?? "m-004",
      status: "open",
      applications: 0,
      map: { x: 20 + (list.length * 11) % 60, y: 24 + (list.length * 19) % 52 },
      ...j,
    } as Job, ...list]);
    return id;
  }, [persona]);

  const addCompany = useCallback((c: Omit<Company, "id" | "logo" | "associatedMembers" | "hue" | "map" | "status" | "social">) => {
    const id = `co-${Date.now()}`;
    const hue = 185 + (companyList.length * 23) % 150;
    setCompanyList((list) => [{
      id,
      logo: c.name.split(" ").map((w) => w[0]).slice(0, 2).join(""),
      associatedMembers: 1,
      hue,
      map: { x: 16 + (list.length * 15) % 62, y: 20 + (list.length * 21) % 54 },
      status: "pending",
      social: [],
      followers: [],
      pagePosts: [],
      roles: [{ memberId: personaMemberId[persona] ?? "m-009", role: "admin", since: "Sep 2026", active: true }],
      cta: "follow",
      ...c,
    } as Company, ...list]);
    return id;
  }, [companyList.length, persona]);

  const addCompanyProduct = useCallback((companyId: string, p: Omit<CompanyProduct, "id">) => {
    const id = `prd-${Date.now()}`;
    setCompanyList((list) => list.map((c) => (c.id === companyId ? { ...c, products: [...(c.products ?? []), { ...p, id }] } : c)));
    return id;
  }, []);

  /* entrepreneurship API connector — pull-to-refresh a company's registry data */
  const syncCompany = useCallback((companyId: string) => {
    setCompanyList((list) => list.map((c) => (c.id === companyId
      ? { ...c, apiSync: { source: c.apiSync?.source ?? "Companies Registry API", lastSync: "Just now" } }
      : c)));
  }, []);

  /* ---- company pages: follow, page posts, likes (founder speaks AS the page) ---- */
  const toggleCompanyFollow = useCallback((companyId: string) => {
    const me = personaMemberId[persona] ?? "m-009";
    setCompanyList((list) => list.map((c) => {
      if (c.id !== companyId) return c;
      const followers = c.followers ?? [];
      return { ...c, followers: followers.includes(me) ? followers.filter((f) => f !== me) : [...followers, me] };
    }));
  }, [persona]);

  const toggleCompanyPostLike = useCallback((companyId: string, postId: string) => {
    const me = personaMemberId[persona] ?? "m-009";
    setCompanyList((list) => list.map((c) => {
      if (c.id !== companyId) return c;
      return { ...c, pagePosts: (c.pagePosts ?? []).map((p) => {
        if (p.id !== postId) return p;
        const likes = p.likes ?? [];
        return { ...p, likes: likes.includes(me) ? likes.filter((l) => l !== me) : [...likes, me] };
      }) };
    }));
  }, [persona]);

  const addCompanyPageRole = useCallback((companyId: string, memberId: string, role: PageRoleLevel = "editor") => {
    setCompanyList((list) => list.map((c) => {
      if (c.id !== companyId || c.roles?.some((r) => r.memberId === memberId)) return c;
      return { ...c, roles: [...(c.roles ?? []), { memberId, role, since: "Sep 2026", active: true }] };
    }));
  }, []);

  const patchCompanyPageRole = useCallback((companyId: string, memberId: string, role: PageRoleLevel) => {
    setCompanyList((list) => list.map((c) => c.id === companyId
      ? { ...c, roles: (c.roles ?? []).map((r) => r.memberId === memberId ? { ...r, role } : r) }
      : c));
  }, []);

  const removeCompanyPageRole = useCallback((companyId: string, memberId: string) => {
    setCompanyList((list) => list.map((c) => c.id === companyId
      ? { ...c, roles: (c.roles ?? []).filter((r) => r.memberId !== memberId) }
      : c));
  }, []);

  const addDocument = useCallback((d: Omit<DocumentItem, "id" | "size" | "updated" | "masked" | "downloads" | "hue" | "ownerId" | "origin">) => {
    const id = `doc-${Date.now()}`;
    setDocumentList((list) => [{
      id,
      size: `${(0.4 + Math.random() * 3.2).toFixed(1)} MB`,
      updated: "just now",
      masked: false,
      downloads: 0,
      hue: 200 + Math.floor(Math.random() * 120),
      ownerId: personaMemberId[persona] ?? "m-009",
      origin: "member",
      ...d,
    } as DocumentItem, ...list]);
    return id;
  }, [persona]);

  const addMentorshipOffer = useCallback((o: Omit<MentorshipOffer, "id" | "mentorId" | "taken" | "status">) => {
    const id = `mo-${Date.now()}`;
    setMentorshipOfferList((list) => [{
      id,
      mentorId: personaMemberId[persona] ?? "m-009",
      taken: 0,
      status: "open",
      ...o,
    } as MentorshipOffer, ...list]);
    return id;
  }, [persona]);

  const addCourse = useCallback((c: Omit<Course, "id" | "instructorId" | "modules" | "enrolled" | "rating" | "ratingCount" | "status" | "updated" | "hue" | "certificate">) => {
    const id = `course-${Date.now()}`;
    setCourseList((list) => [{
      id,
      instructorId: personaMemberId[persona] ?? "m-004",
      modules: [{ id: `${id}-m1`, title: "Week 1 — Getting started", lessons: [{ id: `${id}-l1`, title: "Welcome & orientation", kind: "video", minutes: 12 }] }],
      enrolled: 0,
      rating: 0,
      ratingCount: 0,
      status: "published",
      updated: "just now",
      hue: 190 + (list.length * 19) % 140,
      certificate: false,
      ...c,
    } as Course, ...list]);
    return id;
  }, [persona, courseList.length]);

  const setHighlight = useCallback((kind: HighlightKind) => {
    const mid = personaMemberId[persona];
    if (mid) setMemberList((list) => list.map((m) => (m.id === mid ? { ...m, highlight: kind } : m)));
  }, [persona]);

  const toggleGroupJoin = useCallback((id: string) => {
    setGroupList((list) => list.map((g) => (g.id === id ? { ...g, joined: !g.joined, members: g.members + (g.joined ? -1 : 1) } : g)));
  }, []);

  const patchGroup = useCallback((id: string, patch: Partial<Group>) => {
    setGroupList((list) => list.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }, []);

  const addGroup = useCallback((g: Omit<Group, "id" | "members" | "posts" | "activity" | "hue" | "joined" | "organizerId" | "status"> & { photoUrl?: string }): string => {
    const id = `g-${Date.now()}`;
    setGroupList((list) => [{
      id,
      members: 1,
      posts: 0,
      activity: "Quiet",
      hue: 200 + list.length * 17,
      joined: true,
      organizerId: personaMemberId[persona] ?? "m-004",
      status: "active",
      ...g,
    }, ...list]);
    return id;
  }, [persona]);

  const setReportStatus = useCallback((id: string, status: ReportItem["status"]) => {
    setReportList((list) => list.map((r) => (r.id === id ? { ...r, status } : r)));
  }, []);

  const patchDonor = useCallback((memberId: string, patch: Partial<BloodDonorEntry>) => {
    setDonorList((list) => list.map((d) => (d.memberId === memberId ? { ...d, ...patch } : d)));
  }, []);

  const upsertContent = useCallback((item: ContentItem) => {
    setContent((list) => {
      const i = list.findIndex((c) => c.id === item.id);
      if (i === -1) return [item, ...list];
      const next = [...list];
      next[i] = item;
      return next;
    });
  }, []);

  const deleteContent = useCallback((id: string) => {
    setContent((list) => list.filter((c) => c.id !== id));
  }, []);

  const setCommentStatus = useCallback((id: string, status: CommentItem["status"]) => {
    setCommentList((list) => list.map((c) => (c.id === id ? { ...c, status } : c)));
  }, []);

  const patchExtension = useCallback((id: string, patch: Partial<Extension>) => {
    setExtensionList((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }, []);

  const patchForm = useCallback((id: string, patch: Partial<FormDef>) => {
    setFormList((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  const addForm = useCallback((id: string, title: string) => {
    setFormList((list) => [{
      id, title, status: "draft", responses: 0, updated: "just now", description: "",
      settings: {
        successTitle: "Thanks — we've got it",
        successBody: "We'll be in touch by email.",
        submitLabel: "Submit",
        visibility: "public", requireSignIn: false, oneResponsePerMember: true,
        notifyEmail: "admin@ruaa.org", theme: "boxed", progressBar: true,
      },
      pages: [{ id: `p-${Date.now()}`, title: "Page 1", description: "", fields: [] }],
      submissions: [],
    }, ...list]);
  }, []);

  const addSubmission = useCallback((formId: string, submission: FormSubmission) => {
    setFormList((list) => list.map((f) => (f.id === formId ? { ...f, submissions: [submission, ...f.submissions], responses: f.responses + 1 } : f)));
  }, []);

  const retryTask = useCallback((id: string) => {
    const setTask = (patch: Partial<Task>) =>
      setTaskList((list) => list.map((task) => (task.id === id ? { ...task, ...patch } : task)));
    setTask({ status: "pending", attempts: 0, updated: "just now" });
    setTimeout(() => setTask({ status: "running", updated: "just now", worker: "workers-2" }), 1200);
    setTimeout(() => setTask({ status: "completed", updated: "just now", attempts: 1, lastError: undefined, detail: undefined }), 3600);
  }, []);

  const markNoticeRead = useCallback((id: string) => {
    setNoticeList((list) => list.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);
  const markAllNoticesRead = useCallback(() => {
    setNoticeList((list) => list.map((n) => ({ ...n, read: true })));
  }, []);

  /* alumni flows */
  const toggleLike = useCallback((id: string) => {
    setFeedItems((list) => list.map((f) => (f.id === id ? { ...f, liked: !f.liked, likes: f.likes + (f.liked ? -1 : 1) } : f)));
  }, []);

  const votePoll = useCallback((feedId: string, option: number) => {
    setFeedItems((list) => list.map((f) => {
      if (f.id !== feedId || !f.poll) return f;
      if (f.poll.voted !== undefined) return f;
      const options = f.poll.options.map((o, i) => (i === option ? { ...o, votes: o.votes + 1 } : o));
      return { ...f, poll: { ...f.poll, options, voted: option } };
    }));
  }, []);

  const castVote = useCallback((electionId: string, candidateId: string) => {
    setElectionList((list) => list.map((e) => {
      if (e.id !== electionId) return e;
      if (e.yourVote) return e;
      const candidates = e.candidates.map((c) => (c.id === candidateId ? { ...c, votes: (c.votes ?? 0) + 1 } : c));
      return { ...e, yourVote: candidateId, totalVoters: e.totalVoters + 1, candidates };
    }));
  }, []);

  const updateMeetingRsvp = useCallback((meetingId: string, memberId: string, rsvp: Meeting["attendees"][number]["rsvp"]) => {
    if (!personaMemberId[persona] || memberId !== personaMemberId[persona]) throw new Error("Sign in to update your own attendance.");
    const meeting = meetingList.find((item) => item.id === meetingId);
    if (!meeting) throw new Error("Meeting not found.");
    if (meeting.status === "cancelled" || meeting.status === "concluded") throw new Error("This meeting no longer accepts responses.");
    if (meeting.committeeId && !meeting.attendees.some((attendee) => attendee.memberId === memberId)) throw new Error("This meeting is for invited committee members.");
    setMeetingList((list) => list.map((m) => {
      if (m.id !== meetingId) return m;
      const attendees = m.attendees.some((attendee) => attendee.memberId === memberId)
        ? m.attendees.map((a) => (a.memberId === memberId ? { ...a, rsvp } : a))
        : [...m.attendees, { memberId, rsvp, presence: "—" as const, remarks: "" }];
      return { ...m, attendees };
    }));
  }, [meetingList, persona]);

  const setRsvp = useCallback((meetingId: string, memberId: string, rsvp: "yes" | "no" | "maybe") => {
    updateMeetingRsvp(meetingId, memberId, rsvp);
  }, [updateMeetingRsvp]);

  const createMeeting = useCallback((draft: MeetingDraft) => {
    const memberId = personaMemberId[persona];
    if (!memberId) throw new Error("Sign in to create a meeting.");
    const clean = validateMeetingDraft(draft);
    const committee = committeeList.find((c) => c.id === clean.committeeId);
    if (clean.committeeId && (!committee || !canManageMeeting({ committeeId: clean.committeeId }, memberId, persona, committeeList))) throw new Error("You cannot schedule a meeting for this committee.");
    if (clean.eventId) {
      const event = eventRecords.find((item) => item.id === clean.eventId);
      if (!event) throw new Error("Select an existing event.");
      if (meetingList.some((meeting) => meeting.eventId === clean.eventId)) throw new Error("This event already has a meeting.");
      if (event.organizerId !== memberId && !canManageMeeting({ committeeId: "" }, memberId, persona, committeeList)) throw new Error("Only the event organizer or an administrator can link this event.");
    }
    const id = `mt-${crypto.randomUUID()}`;
    const attendees: Meeting["attendees"] = (committee?.members.filter((member) => member.active) ?? []).map((m) => ({ memberId: m.memberId, rsvp: m.memberId === memberId ? "yes" : "pending", presence: "—", remarks: "" }));
    if (!attendees.some((attendee) => attendee.memberId === memberId)) attendees.push({ memberId, rsvp: "yes", presence: "—", remarks: "" });
    setMeetingList((list) => [{ ...clean, id, organizerId: memberId, status: "upcoming", minutes: "", attendees }, ...list]);
    if (clean.eventId) setEventList((list) => list.map((event) => event.id === clean.eventId ? { ...event, meetingUrl: undefined, rsvp: null } : event));
    return id;
  }, [committeeList, eventRecords, meetingList, persona]);

  const patchMeeting = useCallback((id: string, patch: Partial<Meeting>) => {
    const meeting = meetingList.find((item) => item.id === id);
    if (!meeting) throw new Error("Meeting not found.");
    if (!canManageMeeting(meeting, personaMemberId[persona], persona, committeeList)) throw new Error("You cannot manage this meeting.");
    if (["id", "eventId", "organizerId", "committeeId"].some((key) => key in patch && patch[key as keyof Meeting] !== meeting[key as keyof Meeting])) throw new Error("Meeting ownership and event links cannot be changed.");
    const clean = { ...patch };
    if (["title", "date", "time", "location", "quorum"].some((key) => key in patch)) {
      const validated = validateMeetingDraft({ ...meeting, ...patch });
      if ("title" in patch) clean.title = validated.title;
      if ("date" in patch) clean.date = validated.date;
      if ("time" in patch) clean.time = validated.time;
      if ("location" in patch) clean.location = validated.location;
      if ("quorum" in patch) clean.quorum = validated.quorum;
    }
    if ("meetingUrl" in patch) clean.meetingUrl = normalizeMeetingUrl(patch.meetingUrl ?? "");
    if (patch.minutes !== undefined && patch.minutes.length > 20000) throw new Error("Keep minutes within 20,000 characters.");
    if (patch.agenda && (patch.agenda.length > 50 || patch.agenda.some((item) => item.length > 1000))) throw new Error("Keep the agenda to 50 items of up to 1,000 characters each.");
    setMeetingList((list) => list.map((m) => (m.id === id ? { ...m, ...clean } : m)));
  }, [meetingList, persona, committeeList]);

  const patchMeetingAttendee = useCallback((meetingId: string, memberId: string, patch: Partial<Meeting["attendees"][number]>) => {
    const meeting = meetingList.find((item) => item.id === meetingId);
    if (!meeting || !canManageMeeting(meeting, personaMemberId[persona], persona, committeeList)) throw new Error("You cannot manage attendance for this meeting.");
    if (patch.memberId && patch.memberId !== memberId) throw new Error("An attendee identity cannot be changed.");
    setMeetingList((list) => list.map((m) => m.id !== meetingId ? m : {
      ...m,
      attendees: m.attendees.map((a) => a.memberId === memberId ? { ...a, ...patch } : a),
    }));
  }, [meetingList, persona, committeeList]);

  const setEventRsvp = useCallback((eventId: string, rsvp: "yes" | "no" | "maybe" | null) => {
    const memberId = personaMemberId[persona];
    if (!memberId) throw new Error("Sign in to respond to an event.");
    const meeting = meetingList.find((item) => item.eventId === eventId);
    if (meeting) {
      updateMeetingRsvp(meeting.id, memberId, rsvp ?? "pending");
      return;
    }
    setEventList((list) => list.map((e) => (e.id === eventId ? { ...e, rsvp } : e)));
  }, [meetingList, persona, updateMeetingRsvp]);

  const addEventQuestion = useCallback((eventId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setEventList((list) => list.map((e) => e.id !== eventId ? e : {
      ...e,
      questions: [{ id: `eq-${Date.now()}`, eventId, memberId: meId ?? "m-009", text: clean, at: "Just now", upvotes: 0, status: "queued" }, ...(e.questions ?? [])],
    }));
  }, [meId]);

  const upvoteEventQuestion = useCallback((eventId: string, questionId: string) => {
    setEventList((list) => list.map((e) => e.id !== eventId ? e : { ...e, questions: (e.questions ?? []).map((q) => q.id === questionId ? { ...q, upvotes: q.upvotes + 1 } : q) }));
  }, []);

  const answerEventQuestion = useCallback((eventId: string, questionId: string, answer: string) => {
    const clean = answer.trim();
    if (!clean) return;
    setEventList((list) => list.map((e) => e.id !== eventId ? e : { ...e, questions: (e.questions ?? []).map((q) => q.id === questionId ? { ...q, answer: clean, status: "answered" } : q) }));
  }, []);

  const addApplication = useCallback((jobId: string, applicantId: string, cv: string, coverLetter: string) => {
    setApplicationList((list) => [
      { id: `a-${Date.now()}`, jobId, applicantId, submitted: "Just now", stage: "submitted", cv, coverLetter, remarks: "" },
      ...list,
    ]);
  }, []);

  const setApplicationStage = useCallback((id: string, stage: Application["stage"]) => {
    setApplicationList((list) => list.map((a) => (a.id === id ? { ...a, stage } : a)));
  }, []);

  /* ---------- unified cart (shop + tickets + courses + donations) ---------- */

  const addToCart = useCallback((productId: string, qty = 1) => {
    const product = productList.find((p) => p.id === productId);
    if (!product) return;
    setCart((c) => {
      const key = `product:${productId}`;
      const found = c.find((l) => l.key === key);
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l));
      return [...c, { key, kind: "product", refId: productId, label: product.name, sub: product.kind === "donation" ? "Donation" : "Shop", unit: product.price, qty, hue: product.hue, seller: "RUAA Shop" }];
    });
  }, [productList]);

  const addCartLine = useCallback((line: Omit<CartLine, "key">) => {
    setCart((c) => {
      const key = `${line.kind}:${line.refId}:${line.sub ?? ""}`;
      const found = c.find((l) => l.key === key);
      if (found && line.kind !== "donation") return c.map((l) => (l.key === key ? { ...l, qty: l.qty + line.qty } : l));
      if (found && line.kind === "donation") return c.map((l) => (l.key === key ? { ...l, unit: line.unit } : l));
      return [...c, { ...line, key }];
    });
  }, []);

  const removeCartLine = useCallback((key: string) => {
    setCart((c) => c.filter((l) => l.key !== key));
  }, []);

  const setCartQty = useCallback((key: string, qty: number) => {
    setCart((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, qty } : l))));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((c) => c.filter((l) => !(l.kind === "product" && l.refId === productId)));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = useMemo(() => cart.reduce((s, l) => s + l.qty, 0), [cart]);

  /* ---------- events: tickets (fundraising & course enrolment live after awardPoints below) ---------- */

  const buyTicket = useCallback((eventId: string, ticketType: string, qty: number) => {
    const ev = eventList.find((e) => e.id === eventId);
    if (!ev) return;
    const t = ev.tickets.find((tk) => tk.type === ticketType);
    if (!t) return;
    const heldInCart = cart.filter((line) => line.kind === "ticket" && line.refId === eventId && line.sub === ticketType).reduce((sum, line) => sum + line.qty, 0);
    const eligibility = evalConditions(t.conditions, { member: currentMember, seatsLeft: t.left, heldCount: heldInCart + (ev.rsvp === "yes" ? 1 : 0) + Math.max(0, qty - 1) });
    if (!eligibility.ok) {
      toast("info", conditionBlockCopy(eligibility.failed));
      return;
    }
    const unit = t?.fee ?? 0;
    if (unit > 0) {
      addCartLine({ kind: "ticket", refId: eventId, label: ev.title, sub: ticketType, unit, qty, hue: 25, seller: ev.organizer });
      toast("success", `${qty} × ${ticketType} added to your cart — checkout when ready`);
    } else {
      setEventList((list) => list.map((e) => (e.id === eventId
        ? { ...e, attendance: e.attendance + qty, rsvp: "yes" }
        : e)));
      toast("success", `You're on the list — ${qty} free ${ticketType.toLowerCase()} reserved`);
    }
  }, [eventList, cart, currentMember, addCartLine, toast]);

  const eventPaymentsFor = useCallback((eventId: string) =>
    txnList.filter((t) => t.refId === eventId && (t.kind === "event-ticket" || t.kind === "fundraiser")),
  [txnList]);

  /* ---------- courses ---------- */

  const patchCourse = useCallback((id: string, patch: Partial<Course>) => {
    setCourseList((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const myEnrollment = useCallback((courseId: string) =>
    courseEnrollmentList.find((en) => en.courseId === courseId && en.memberId === meId),
  [courseEnrollmentList, meId]);

  const toggleLessonDone = useCallback((courseId: string, lessonId: string) => {
    setCourseEnrollmentList((list) => list.map((en) => {
      if (en.courseId !== courseId || en.memberId !== meId) return en;
      const done = en.completedLessons.includes(lessonId)
        ? en.completedLessons.filter((l) => l !== lessonId)
        : [...en.completedLessons, lessonId];
      const course = courseList.find((c) => c.id === courseId);
      const total = course?.modules.reduce((s, m) => s + m.lessons.length, 0) ?? 0;
      const complete = total > 0 && done.length >= total;
      return { ...en, completedLessons: done, status: complete ? "completed" : "active", certificateId: complete && !en.certificateId ? `CERT-2026-${Math.floor(1000 + Math.random() * 900)}` : en.certificateId };
    }));
  }, [courseList, meId]);

  const courseProgress = useCallback((courseId: string) => {
    const course = courseList.find((c) => c.id === courseId);
    const en = courseEnrollmentList.find((x) => x.courseId === courseId && x.memberId === meId);
    if (!course || !en) return 0;
    const total = course.modules.reduce((s, m) => s + m.lessons.length, 0);
    return total ? Math.round((en.completedLessons.length / total) * 100) : 0;
  }, [courseList, courseEnrollmentList, meId]);

  /* ---------- games ---------- */

  const patchGame = useCallback((id: string, patch: Partial<GameDef>) => {
    setGameList((list) => list.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }, []);

  /** games admin: create a game from the builder modal (status "soon" until published) */
  const addGame = useCallback((g: { title: string; kind: GameDef["kind"]; category: string; description: string; difficulty: GameDef["difficulty"]; pointsPerPlay: number; pointsCap: number }) => {
    const id = `gm-${Date.now()}`;
    setGameList((list) => [{ id, plays: 0, likes: 0, hue: 40 + Math.floor(Math.random() * 300), status: "soon", ...g }, ...list]);
    toast("success", `Game "${g.title}" created as a draft — make it live when its content is ready`);
    return id;
  }, []);

  const myGamePlaysToday = useCallback((gameId: string) =>
    gamePlayLogList.filter((p) => p.gameId === gameId && p.memberId === meId && p.date === "Just now").length,
  [gamePlayLogList, meId]);

  const recordGamePlay = useCallback((gameId: string, score: number) => {
    const game = gameList.find((g) => g.id === gameId);
    if (!game) return { ok: false, points: 0, reason: "unknown-game" };
    const earnedToday = gamePlayLogList
      .filter((p) => p.gameId === gameId && p.memberId === meId && p.date === "Just now")
      .reduce((s, p) => s + p.pointsEarned, 0);
    const remaining = Math.max(0, game.pointsCap - earnedToday);
    if (remaining <= 0) return { ok: false, points: 0, reason: "daily-cap" };
    const points = Math.min(game.pointsPerPlay, remaining);
    setGamePlayLogList((list) => [{ id: `gp-${Date.now()}`, gameId, memberId: meId, score, pointsEarned: points, date: "Just now" }, ...list]);
    setGameList((list) => list.map((g) => (g.id === gameId ? { ...g, plays: g.plays + 1 } : g)));
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points + points, level: levelFor(m.points + points).label } : m)));
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook: "game.played", points, date: "Just now", object: game.title }, ...list]);
    return { ok: true, points };
  }, [gameList, gamePlayLogList, meId]);

  const gameLeaderboard = useMemo<GameLeaderEntry[]>(() => {
    const live = gamePlayLogList
      .filter((p) => p.memberId === meId)
      .map((p) => ({ memberId: p.memberId, gameId: p.gameId, score: p.score }));
    return [...seedGameLeaders, ...live];
  }, [gamePlayLogList, meId]);

  /* ---------- ads ---------- */

  const patchAd = useCallback((id: string, patch: Partial<AdCampaign>) => {
    setAdList((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }, []);

  const adsForPlacement = useCallback((placement: AdPlacement) =>
    adList.filter((a) => a.placement === placement && a.status === "active"),
  [adList]);

  const registerAdEvent = useCallback((id: string, kind: "impression" | "click") => {
    setAdList((list) => list.map((a) => (a.id === id
      ? { ...a, impressions: kind === "impression" ? a.impressions + 1 : a.impressions, clicks: kind === "click" ? a.clicks + 1 : a.clicks, spent: kind === "impression" ? a.spent + a.cpm / 1000 : a.spent }
      : a)));
  }, []);

  /* ---------- AI assistant ---------- */

  const pushAiTurn = useCallback((turn: AiChatTurn) => {
    setAiTurns((list) => [...list, turn]);
  }, []);

  const patchAiTurn = useCallback((id: string, patch: Partial<AiChatTurn>) => {
    setAiTurns((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const resetAiChat = useCallback(() => {
    setAiTurns([seedAiWelcome]);
    toast("info", "Conversation cleared");
  }, []);

  const aiUsageForMe = useMemo(() => aiUsageList.filter((u) => u.memberId === meId), [aiUsageList, meId]);

  const chargeAiMessage = useCallback(() => {
    const me = memberList.find((m) => m.id === meId);
    if (!me || me.points < AI_POINTS_PER_MESSAGE) {
      return { ok: false, reason: "Earn more points by playing games, publishing posts or attending events." };
    }
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points - AI_POINTS_PER_MESSAGE } : m)));
    setAiUsageList((list) => [{ id: `au-${Date.now()}`, memberId: meId, kind: "chat", pointsCost: AI_POINTS_PER_MESSAGE, date: "Just now", note: "Chat message" }, ...list]);
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook: "ai.message", points: -AI_POINTS_PER_MESSAGE, date: "Just now", object: "RUAA Assistant" }, ...list]);
    return { ok: true };
  }, [memberList, meId]);

  /* ---------- payments admin ---------- */

  const refundTxn = useCallback((id: string) => {
    setTxnList((list) => list.map((t) => (t.id === id ? { ...t, status: "refunded" } : t)));
    const txn = txnList.find((t) => t.id === id);
    toast("success", `Refund issued for ${txn?.purpose ?? "transaction"} (৳${(txn?.amount ?? 0).toLocaleString()})`);
  }, [txnList]);

  /* ---------- site switching ---------- */

  const site = useMemo(() => siteList.find((s) => s.id === activeSiteId) ?? seedSite, [siteList, activeSiteId]);
  const network = useMemo(() => networkList.find((n) => n.id === site.networkId) ?? seedNetwork, [networkList, site]);
  const setActiveSite = useCallback((id: string) => {
    setActiveSiteId(id);
    const next = siteList.find((s) => s.id === id);
    if (next) setToasts((ts) => [...ts, { id: `t-${Date.now()}-site`, tone: "success", text: `Switched to ${next.name} — ${next.chapter}` }]);
  }, [siteList]);

  /* ---------- messaging & calls ---------- */

  const unreadMessages = useMemo(
    () => conversationList.filter((c) => !c.muted && !c.archived).reduce((s, c) => s + c.unread, 0),
    [conversationList],
  );

  /** Slack-style: unread messages that @-mention me (current persona member id) */
  const mentionUnread = useMemo(
    () => conversationList
      .filter((c) => !c.muted && !c.archived)
      .reduce((s, c) => s + c.messages.filter((m) => !m.read && m.mentions?.includes(meId)).length, 0),
    [conversationList, meId],
  );

  const setChatOpen = useCallback((open: boolean, convoId?: string | null) => {
    setChatOpenState(open);
    if (convoId !== undefined) setChatTarget(convoId);
  }, []);

  const openChatWith = useCallback((memberId: string, context?: { label: string; to?: string }) => {
    setConversationList((list) => {
      const existing = list.find((c) => c.memberId === memberId && (c.type ?? "dm") === "dm");
      if (existing) {
        setChatTarget(existing.id);
        return list;
      }
      const created: Conversation = {
        id: `cv-${Date.now()}`,
        memberId,
        type: "dm",
        context: context ?? { label: "Direct message" },
        messages: [],
        unread: 0,
        mine: true,
      };
      setChatTarget(created.id);
      return [created, ...list];
    });
    setChatOpenState(true);
  }, []);

  const markConvoRead = useCallback((convoId: string) => {
    setConversationList((list) => list.map((c) => (c.id === convoId
      ? { ...c, unread: 0, messages: c.messages.map((m) => ({ ...m, read: true })) }
      : c)));
  }, []);

  const markConvoUnread = useCallback((convoId: string) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, unread: c.unread || 1 } : c)));
  }, []);

  const REPLY_POOL_EN = [
    "Got it — thanks for the quick reply!",
    "Makes sense. Let me confirm with the committee and come back to you.",
    "Perfect. If it's easier, jump on a quick call — I'm free after 4.",
    "Noted. I'll send the files across tonight.",
    "Good thinking — that saves us a round trip.",
  ];
  const REPLY_POOL_BN = [
    "পেয়েছি, ধন্যবাদ!",
    "ঠিক আছে — কমিটির সাথে যাচাই করে জানাচ্ছি।",
    "চাইলে একটু কল দিন, বিকাল ৪টার পর আমি ফ্রি।",
    "নোট করলাম। ফাইলগুলো রাতে পাঠিয়ে দিচ্ছি।",
  ];
  const GROUP_REPLY_POOL = [
    "+1 to that.",
    "Works for me — I'll take a slice of it.",
    "Just saw this, catching up now.",
    "Nice — that unblocks my piece too.",
    "Can we park it for tomorrow's huddle? Typing on the train.",
    "Adding it to the checklist so it doesn't evaporate.",
  ];

  /** pick who answers in a group / channel — any participant except me */
  const pickResponder = (convo: Conversation): string | null => {
    const pool = (convo.memberIds ?? []).filter((id) => id !== meId);
    if (pool.length === 0) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const scheduleReply = useCallback((convoId: string, replyLocale: Locale) => {
    setTimeout(() => {
      setConversationList((list) => list.map((c) => {
        if (c.id !== convoId) return c;
        const isDM = (c.type ?? "dm") === "dm";
        const who = isDM ? undefined : pickResponder(c);
        return { ...c, typing: true, typingWho: who ?? (isDM ? undefined : "m-004") };
      }));
    }, 900);
    setTimeout(() => {
      setConversationList((list) => list.map((c) => {
        if (c.id !== convoId) return c;
        const isDM = (c.type ?? "dm") === "dm";
        const responder = isDM ? c.memberId ?? "m-001" : c.typingWho ?? pickResponder(c) ?? "m-001";
        const text = isDM
          ? (replyLocale === "bn" ? REPLY_POOL_BN : REPLY_POOL_EN)[Math.floor(Math.random() * 5)]
          : GROUP_REPLY_POOL[Math.floor(Math.random() * GROUP_REPLY_POOL.length)];
        const now = new Date();
        const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const viewing = c.id === chatTarget && chatOpen;
        return {
          ...c,
          typing: false,
          typingWho: undefined,
          unread: viewing ? 0 : c.unread + 1,
          messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: responder, text, at, day: "Today", read: viewing } satisfies ChatMessage],
        };
      }));
    }, 2600);
  }, [chatOpen, chatTarget, meId]);

  const pushOutgoing = useCallback((convoId: string, msg: Omit<ChatMessage, "id" | "fromId" | "day" | "at">) => {
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setConversationList((list) => list.map((c) => (c.id === convoId
      ? { ...c, messages: [...c.messages, { ...msg, id: `ms-${Date.now()}`, fromId: "me", at, day: "Today" } satisfies ChatMessage] }
      : c)));
  }, []);

  /** parse @Name mentions in an outgoing text → member ids */
  const parseMentions = useCallback((text: string, convo?: Conversation): string[] => {
    const candidates = convo
      ? (convo.memberIds ?? []).concat(convo.memberId ? [convo.memberId] : [])
      : seedMembers.map((m) => m.id);
    return candidates.filter((id) => {
      const m = seedMembers.find((x) => x.id === id);
      return m && text.toLowerCase().includes(`@${m.name.toLowerCase()}`);
    });
  }, []);

  const sendMessage = useCallback((convoId: string, text: string) => {
    const convo = conversationList.find((c) => c.id === convoId);
    const mentions = parseMentions(text, convo);
    pushOutgoing(convoId, { text, mentions: mentions.length ? mentions : undefined });
    if (!convo) return;
    if ((convo.type ?? "dm") === "dm" && convo.memberId) {
      const other = memberById(convo.memberId);
      if (other) scheduleReply(convoId, other.locale);
    } else if ((convo.memberIds ?? []).length > 0) {
      scheduleReply(convoId, "en");
    }
  }, [conversationList, pushOutgoing, scheduleReply, parseMentions]);

  const sendVoiceNote = useCallback((convoId: string, seconds: number) => {
    pushOutgoing(convoId, { text: "Voice note", kind: "voice", seconds });
  }, [pushOutgoing]);

  /* ---------- chat: reactions, threads, pins, stars, edit, delete, forward ---------- */

  const toggleReaction = useCallback((convoId: string, msgId: string, emoji: string) => {
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => {
        if (m.id !== msgId) return m;
        const reactions = [...(m.reactions ?? [])];
        const idx = reactions.findIndex((r) => r.emoji === emoji);
        if (idx === -1) {
          reactions.push({ emoji, memberIds: ["me"] });
        } else {
          const ids = reactions[idx].memberIds;
          if (ids.includes("me")) {
            const next = ids.filter((x) => x !== "me");
            if (next.length === 0) reactions.splice(idx, 1);
            else reactions[idx] = { emoji, memberIds: next };
          } else {
            reactions[idx] = { emoji, memberIds: [...ids, "me"] };
          }
        }
        return { ...m, reactions };
      }) };
    }));
  }, []);

  const sendThreadReply = useCallback((convoId: string, msgId: string, text: string) => {
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => {
        if (m.id !== msgId) return m;
        const replies = [...(m.threadReplies ?? []), { id: `ms-${Date.now()}`, fromId: "me", text, at, day: "Today" } satisfies ChatMessage];
        const participants = m.threadParticipants?.includes("me") ? m.threadParticipants : [...(m.threadParticipants ?? []), "me"];
        return { ...m, threadReplies: replies, threadParticipants: participants };
      }) };
    }));
    toast("success", "Reply posted to thread");
  }, [toast]);

  const togglePinMessage = useCallback((convoId: string, msgId: string) => {
    let nowPinned = false;
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => {
        if (m.id !== msgId) return m;
        nowPinned = !m.pinned;
        return { ...m, pinned: nowPinned };
      }) };
    }));
    toast(nowPinned ? "success" : "info", nowPinned ? "Message pinned to this conversation" : "Message unpinned");
  }, [toast]);

  const toggleStarMessage = useCallback((convoId: string, msgId: string) => {
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, starred: !m.starred } : m)) };
    }));
  }, []);

  const editMessage = useCallback((convoId: string, msgId: string, text: string) => {
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, text, edited: true } : m)) };
    }));
    toast("success", "Message updated");
  }, [toast]);

  const deleteMessage = useCallback((convoId: string, msgId: string) => {
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, deleted: true, pinned: false, reactions: [] } : m)) };
    }));
    toast("info", "Message deleted for everyone");
  }, [toast]);

  const forwardMessage = useCallback((fromConvoId: string, msgId: string, targetConvoIds: string[]) => {
    const source = conversationList.find((c) => c.id === fromConvoId);
    const msg = source?.messages.find((m) => m.id === msgId);
    if (!msg || msg.deleted) return;
    const sourceLabel = source
      ? (source.type === "channel" ? `#${source.title}` : source.type === "group" ? source.title : memberById(source.memberId ?? "")?.name ?? "a conversation")
      : "a conversation";
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const copy: ChatMessage = {
      ...msg,
      id: `ms-${Date.now()}`,
      fromId: "me",
      at,
      day: "Today",
      read: true,
      pinned: false,
      starred: false,
      reactions: undefined,
      threadReplies: undefined,
      threadParticipants: undefined,
      mentions: undefined,
      forwardedFrom: sourceLabel,
    };
    setConversationList((list) => list.map((c) => (
      targetConvoIds.includes(c.id) ? { ...c, messages: [...c.messages, copy] } : c
    )));
    toast("success", `Forwarded to ${targetConvoIds.length} conversation${targetConvoIds.length > 1 ? "s" : ""}`);
  }, [conversationList, toast]);

  const setConvoMuted = useCallback((convoId: string, muted: boolean) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, muted } : c)));
    toast("info", muted ? "Muted — no more badges or pings for this chat" : "Unmuted — badges back on");
  }, [toast]);

  const setConvoArchived = useCallback((convoId: string, archived: boolean) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, archived } : c)));
    toast("info", archived ? "Conversation archived" : "Conversation restored");
  }, [toast]);

  /* ---------- groups (WhatsApp-style) ---------- */

  const createGroupChat = useCallback((title: string, memberIds: string[], opts?: { hue?: number; description?: string; groupId?: string }) => {
    const id = `gp-${Date.now()}`;
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const convo: Conversation = {
      id,
      type: "group",
      title,
      hue: opts?.hue ?? Math.floor(Math.random() * 360),
      description: opts?.description ?? "",
      topic: "",
      memberIds,
      adminIds: ["me"],
      createdById: "me",
      createdAt: "Just now",
      groupId: opts?.groupId,
      inviteCode: `ruaa-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 18)}-${Math.floor(Math.random() * 900 + 100)}`,
      context: opts?.groupId
        ? { label: `Website group · ${title}`, to: `/network/groups/${opts.groupId}` }
        : { label: `Group chat · ${memberIds.length + 1} members including you` },
      messages: [
        { id: `ms-${Date.now()}`, fromId: "me", text: opts?.groupId ? `Group room opened for the website group “${title}”` : `You created group “${title}”`, at: "—", day: "Today", system: true } satisfies ChatMessage,
        ...(memberIds.length ? [{ id: `ms-${Date.now() + 1}`, fromId: "me", text: `You added ${memberIds.map((id) => memberById(id)?.name.split(" ")[0] ?? "a member").join(", ")}`, at, day: "Today", system: true } satisfies ChatMessage] : []),
      ],
      unread: 0,
      mine: true,
    };
    setConversationList((list) => [convo, ...list]);
    setChatTarget(id);
    toast("success", `Group “${title}” created with ${memberIds.length + 1} members`);
    return id;
  }, [toast]);

  /* open (or lazily create) the chat room linked to a website group — the
     “group also has chat” contract: every /network/groups entry has a room */
  const openGroupChat = useCallback((groupId: string) => {
    const group = groupList.find((g) => g.id === groupId);
    if (!group) { navigate("/messaging"); return; }
    const existing = conversationList.find((c) => c.groupId === groupId);
    if (existing) { navigate(`/messaging?c=${existing.id}`); return; }
    /* lazily open the room: organiser + a handful of members seed the participants */
    const seedIds = [group.organizerId]
      .concat(memberList.filter((m) => m.id !== group.organizerId && m.id !== meId).slice(0, 3).map((m) => m.id))
      .filter((id, i, arr) => id && arr.indexOf(id) === i);
    const id = `gp-${Date.now()}`;
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const convo: Conversation = {
      id,
      type: "group",
      title: group.name,
      hue: group.hue,
      description: group.description,
      topic: "",
      memberIds: seedIds,
      adminIds: [group.organizerId],
      createdById: group.organizerId,
      createdAt: "Just now",
      groupId: group.id,
      inviteCode: `ruaa-${group.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 18)}`,
      context: { label: `Website group · ${group.name}`, to: `/network/groups/${group.id}` },
      messages: [
        { id: `ms-${Date.now()}`, fromId: "me", text: `Group room opened for the website group “${group.name}” — ${group.members.toLocaleString()} members · ${group.privacy.toLowerCase()}`, at: "—", day: "Today", system: true } satisfies ChatMessage,
        { id: `ms-${Date.now() + 1}`, fromId: group.organizerId, text: `Welcome! This room mirrors the ${group.name} group page — posts, files and photos stay in sync.`, at, day: "Today", system: false } satisfies ChatMessage,
      ],
      unread: 0,
      mine: true,
    };
    setConversationList((list) => [convo, ...list]);
    setChatTarget(id);
    navigate(`/messaging?c=${id}`);
  }, [groupList, conversationList, memberList, navigate]);

  const updateGroupChat = useCallback((convoId: string, patch: Partial<Conversation>) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, ...patch } : c)));
  }, []);

  const leaveGroupChat = useCallback((convoId: string) => {
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return {
        ...c,
        memberIds: [],
        adminIds: (c.adminIds ?? []).filter((id) => id !== "me"),
        messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: "You left the group", at: "—", day: "Today", system: true } satisfies ChatMessage],
        unread: 0,
      };
    }));
    toast("info", "You left the group — the chat stays in your archive");
  }, [toast]);

  const addGroupMembers = useCallback((convoId: string, memberIds: string[]) => {
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      const fresh = memberIds.filter((id) => !(c.memberIds ?? []).includes(id));
      if (fresh.length === 0) return c;
      return {
        ...c,
        memberIds: [...(c.memberIds ?? []), ...fresh],
        messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: `You added ${fresh.map((id) => memberById(id)?.name.split(" ")[0] ?? "a member").join(", ")}`, at, day: "Today", system: true } satisfies ChatMessage],
      };
    }));
    toast("success", `${memberIds.length} member${memberIds.length > 1 ? "s" : ""} added`);
  }, [toast]);

  const removeGroupMember = useCallback((convoId: string, memberId: string) => {
    const who = memberById(memberId)?.name ?? "member";
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return {
        ...c,
        memberIds: (c.memberIds ?? []).filter((id) => id !== memberId),
        adminIds: (c.adminIds ?? []).filter((id) => id !== memberId),
        messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: `You removed ${who}`, at: "—", day: "Today", system: true } satisfies ChatMessage],
      };
    }));
    toast("info", `${who} removed from the group`);
  }, [toast]);

  const toggleGroupAdmin = useCallback((convoId: string, memberId: string) => {
    let promoted = false;
    const who = memberById(memberId)?.name.split(" ")[0] ?? "member";
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      const admins = c.adminIds ?? [];
      const isPromotion = !admins.includes(memberId);
      promoted = isPromotion;
      const next = isPromotion ? [...admins, memberId] : admins.filter((id) => id !== memberId);
      return { ...c, adminIds: next };
    }));
    toast(promoted ? "success" : "info", promoted ? `${who} can now post in announcement groups and edit the info` : `Admin rights removed for ${who}`);
  }, [toast]);

  /* ---------- channels (Slack-style topics) ---------- */

  const createChannel = useCallback((name: string, opts?: { description?: string; category?: Conversation["category"]; visibility?: "public" | "private" }) => {
    const id = `ch-${Date.now()}`;
    const clean = name.toLowerCase().trim().replace(/^#+/, "").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    const convo: Conversation = {
      id,
      type: "channel",
      title: clean,
      hue: Math.floor(Math.random() * 360),
      description: opts?.description ?? "",
      topic: "",
      category: opts?.category ?? "Community",
      visibility: opts?.visibility ?? "public",
      createdById: "me",
      createdAt: "Just now",
      memberIds: [],
      joined: true,
      context: { label: "Channel · you are the founder" },
      messages: [
        { id: `ms-${Date.now()}`, fromId: "me", text: `You created #${clean}`, at: "—", day: "Today", system: true } satisfies ChatMessage,
        { id: `ms-${Date.now() + 1}`, fromId: "me", text: "This is the very beginning of #${clean}. Invite people or post the first message.", at: "—", day: "Today", system: true } satisfies ChatMessage,
      ],
      unread: 0,
      mine: true,
    };
    setConversationList((list) => [convo, ...list]);
    setChatTarget(id);
    toast("success", `#${clean} is live — share the topic with your circles`);
    return id;
  }, [toast]);

  const joinChannel = useCallback((convoId: string) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, joined: true, messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: "You joined the channel", at: "—", day: "Today", system: true } satisfies ChatMessage] } : c)));
    toast("success", "Channel joined — it now lives in your Topics list");
  }, [toast]);

  const leaveChannel = useCallback((convoId: string) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, joined: false, unread: 0, messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: "You left the channel", at: "—", day: "Today", system: true } satisfies ChatMessage] } : c)));
    toast("info", "You left the channel — it stays browsable in the directory");
  }, [toast]);

  const setChannelTopic = useCallback((convoId: string, topic: string) => {
    setConversationList((list) => list.map((c) => (c.id === convoId ? { ...c, topic } : c)));
    toast("success", "Channel topic updated");
  }, [toast]);

  const addExperience = useCallback((exp: Omit<Experience, "id">) => {
    setExperienceList((list) => [{ ...exp, id: `x-${Date.now()}` }, ...list]);
  }, []);

  const removeExperience = useCallback((id: string) => {
    setExperienceList((list) => list.filter((e) => e.id !== id));
  }, []);

  /* ---------- calls ---------- */

  const clearCallTimer = () => {
    if (callTimer.current) { clearTimeout(callTimer.current); callTimer.current = null; }
  };

  const startCall = useCallback((memberId: string, kind: CallKind) => {
    clearCallTimer();
    setActiveCall({ memberId, kind, phase: "outgoing" });
    callTimer.current = setTimeout(() => {
      setActiveCall((c) => (c && c.phase === "outgoing" ? { ...c, phase: "active", connectedAt: Date.now() } : c));
    }, 2200);
  }, []);

  /* group / channel huddle — Slack-style drop-in audio room */
  const startHuddle = useCallback((convoId: string) => {
    const convo = conversationList.find((c) => c.id === convoId);
    if (!convo) return;
    const participants = (convo.memberIds ?? []).slice(0, 3);
    const title = convo.type === "channel" ? `#${convo.title}` : convo.title ?? "Huddle";
    clearCallTimer();
    setActiveCall({
      memberId: "",
      kind: "voice",
      phase: "active",
      connectedAt: Date.now(),
      convoId,
      title,
      hue: convo.hue,
      participantIds: participants,
      potentialCount: (convo.memberIds ?? []).length + 1,
    });
    pushOutgoing(convoId, { text: "You started a huddle — members can drop in", kind: "text", system: true });
    toast("success", `Huddle live in ${title} — drop-in audio, ends when you leave`);
    /* a couple more members trickle in */
    const waiting = (convo.memberIds ?? []).slice(3, 5);
    waiting.forEach((id, i) => {
      setTimeout(() => {
        setActiveCall((c) => (c && c.convoId === convoId ? { ...c, participantIds: [...(c.participantIds ?? []), id] } : c));
      }, 3500 + i * 2800);
    });
  }, [conversationList, pushOutgoing, toast]);

  const simulateIncoming = useCallback(() => {
    clearCallTimer();
    setActiveCall((c) => ({ memberId: c?.memberId ?? "m-001", kind: "voice", phase: "incoming" }));
  }, []);

  const acceptCall = useCallback(() => {
    clearCallTimer();
    setActiveCall((c) => (c ? { ...c, phase: "active", connectedAt: Date.now() } : c));
  }, []);

  const endCall = useCallback(() => {
    clearCallTimer();
    setActiveCall((call) => {
      if (!call) return null;
      if (call.convoId) {
        /* group huddle summary */
        if (call.phase === "active" && call.connectedAt) {
          const secs = Math.max(1, Math.round((Date.now() - call.connectedAt) / 1000));
          const duration = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
          const now = new Date();
          const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
          const who = (call.participantIds ?? []).map((id) => memberById(id)?.name.split(" ")[0]).filter(Boolean);
          setConversationList((list) => list.map((c) => {
            if (c.id !== call.convoId) return c;
            return { ...c, messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: `Huddle ended · ${duration} · ${who.length} joined`, at, day: "Today", kind: "call-note", call: { kind: "voice", duration } } satisfies ChatMessage] };
          }));
          setToasts((ts) => [...ts, { id: `t-${Date.now()}-huddle`, tone: "success", text: `Huddle ended · ${duration} — summary added to ${call.title}` }]);
        }
        return null;
      }
      if (call.phase === "active" && call.connectedAt) {
        const secs = Math.max(1, Math.round((Date.now() - call.connectedAt) / 1000));
        const duration = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
        const now = new Date();
        const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        setConversationList((list) => list.map((c) => {
          if (c.memberId !== call.memberId) return c;
          return { ...c, messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: `${call.kind === "video" ? "Video" : "Voice"} call`, at, day: "Today", kind: "call-note", call: { kind: call.kind, duration } } satisfies ChatMessage] };
        }));
        setToasts((ts) => [...ts, { id: `t-${Date.now()}-call`, tone: "success", text: `${call.kind === "video" ? "Video" : "Voice"} call ended · ${duration} — summary added to the conversation` }]);
      } else if (call.phase === "incoming") {
        setToasts((ts) => [...ts, { id: `t-${Date.now()}-miss`, tone: "danger", text: "Missed call — the caller was notified" }]);
      }
      return null;
    });
  }, []);

  const patchCall = useCallback((patch: Partial<ActiveCall>) => {
    setActiveCall((c) => (c ? { ...c, ...patch } : c));
  }, []);

  useEffect(() => () => { if (callTimer.current) clearTimeout(callTimer.current); }, []);

  /* ---------- connections & contact book ---------- */

  const myConnectionIds = useMemo(
    () => directConnectionsOf(connectionList, meId),
    [connectionList, meId],
  );
  const connectionCount = myConnectionIds.length;
  const degreeWith = useCallback(
    (memberId: string) => connectionDegree(connectionList, meId, memberId),
    [connectionList, meId],
  );
  const mutualsWith = useCallback(
    (memberId: string) => mutualConnections(connectionList, meId, memberId),
    [connectionList, meId],
  );

  const pushNotice = useCallback((n: Omit<Notice, "id" | "date" | "read">) => {
    setNoticeList((list) => [{ ...n, id: `n-${Date.now()}-${list.length}`, date: "Just now", read: false }, ...list]);
  }, []);

  const connectTo = useCallback((memberId: string, note?: string) => {
    const other = memberById(memberId);
    setInvitationList((list) => {
      if (list.some((i) => i.fromId === meId && i.toId === memberId && i.status === "pending")) return list;
      return [{ id: `in-${Date.now()}`, fromId: meId, toId: memberId, note: note ?? "", sentAt: "Just now", status: "pending" }, ...list];
    });
    toast("success", `Invitation sent to ${other?.name ?? "member"} — they'll also sync to your contact book once accepted`);
  }, [meId]);

  const acceptInvitation = useCallback((id: string) => {
    const inv = invitationList.find((i) => i.id === id);
    if (!inv) return;
    setInvitationList((list) => list.map((i) => (i.id === id ? { ...i, status: "accepted" } : i)));
    if (inv.status === "accepted") return;
    setConnectionList((list) => [...list, { id: `cn-${Date.now()}`, aId: inv.fromId, bId: inv.toId, status: "accepted", since: "just now" }]);
    const other = memberById(inv.fromId === meId ? inv.toId : inv.fromId);
    if (other) {
      setContactBookList((list) => {
        if (list.some((c) => c.memberId === other.id)) return list;
        return [{
          id: `cb-${Date.now()}`, memberId: other.id, name: other.name, headline: other.headline,
          org: other.company, email: other.email, phone: other.phone, city: other.city,
          source: "connection", tags: [other.dept, other.chapter], favorite: false, addedAt: "just now",
        }, ...list];
      });
    }
    toast("success", `You and ${other?.name ?? "the member"} are now connected — contact card added to your contact book`);
    pushNotice({ title: "New connection", body: `${other?.name ?? "A member"} accepted your network — their card is in your contact book.`, kind: "mention", hue: other?.hue ?? 140 });
  }, [invitationList, meId, pushNotice]);

  const respondInvitation = useCallback((id: string, outcome: "declined" | "withdrawn") => {
    setInvitationList((list) => list.map((i) => (i.id === id ? { ...i, status: outcome } : i)));
    toast("info", outcome === "declined" ? "Invitation declined" : "Invitation withdrawn");
  }, []);

  const removeConnection = useCallback((memberId: string) => {
    setConnectionList((list) => list.filter((c) => !(c.aId === memberId || c.bId === memberId)));
    const other = memberById(memberId);
    toast("info", `Removed ${other?.name ?? "connection"} — their contact card stays in your contact book`);
  }, []);

  const addContactFromMember = useCallback((memberId: string, source: ContactBookEntry["source"], tags?: string[]) => {
    const m = memberById(memberId);
    if (!m) return;
    let added = false;
    setContactBookList((list) => {
      if (list.some((c) => c.memberId === memberId)) return list;
      added = true;
      return [{
        id: `cb-${Date.now()}`, memberId: m.id, name: m.name, headline: m.headline, org: m.company,
        email: m.email, phone: m.phone, city: m.city, source, tags: tags ?? [m.dept, m.chapter],
        favorite: false, addedAt: "just now",
      }, ...list];
    });
    toast(added ? "success" : "info", added ? `${m.name} saved to your contact book` : `${m.name} is already in your contact book`);
  }, []);

  const addManualContact = useCallback((entry: Omit<ContactBookEntry, "id" | "favorite" | "addedAt">) => {
    setContactBookList((list) => [{ ...entry, id: `cb-${Date.now()}`, favorite: false, addedAt: "just now" }, ...list]);
    toast("success", `Contact "${entry.name}" added`);
  }, []);

  const toggleContactFavorite = useCallback((id: string) => {
    setContactBookList((list) => list.map((c) => (c.id === id ? { ...c, favorite: !c.favorite } : c)));
  }, []);

  const removeContact = useCallback((id: string) => {
    setContactBookList((list) => list.filter((c) => c.id !== id));
    toast("info", "Contact removed from your book");
  }, []);

  /* member-submitted game & quiz ideas — reviewed in the games admin */
  const submitGameIdea = useCallback((idea: { title: string; kind: GameDef["kind"]; category: string; description: string }) => {
    setGameIdeaList((list) => [{ id: `gi-${Date.now()}`, submittedById: meId, date: "Just now", status: "new", ...idea }, ...list]);
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook: "game.idea", points: 5, date: "Just now", object: idea.title }, ...list]);
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points + 5, level: levelFor(m.points + 5).label } : m)));
    toast("success", `Idea "${idea.title}" sent for review — +5 points for contributing`);
    pushNotice({ title: "Game idea received", body: `Thanks for "${idea.title}". The games team reviews new ideas weekly — you earned 5 points either way.`, kind: "rewards", hue: 265 });
  }, [meId, pushNotice]);

  const setGameIdeaStatus = useCallback((id: string, status: GameIdea["status"]) => {
    setGameIdeaList((list) => list.map((i) => (i.id === id ? { ...i, status } : i)));
  }, []);

  /* community-submitted banner templates for special-event auto banners */
  const submitBannerTemplate = useCallback((t: { name: string; style: BannerTemplate["style"]; accent: string }) => {
    setBannerTemplateList((list) => [{ id: `bt-${Date.now()}`, authorId: meId, date: "Just now", status: "pending", ...t }, ...list]);
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook: "banner.template", points: 5, date: "Just now", object: t.name }, ...list]);
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points + 5, level: levelFor(m.points + 5).label } : m)));
    toast("success", `Template "${t.name}" sent for review — +5 points if it ships`);
    pushNotice({ title: "Banner template received", body: `Thanks for "${t.name}". Approved templates light up event banners across the site — you earned 5 points either way.`, kind: "rewards", hue: 300 });
  }, [meId, pushNotice]);

  const setBannerTemplateStatus = useCallback((id: string, status: BannerTemplate["status"]) => {
    setBannerTemplateList((list) => list.map((b) => (b.id === id ? { ...b, status } : b)));
  }, []);

  /* ---------- HR compliance flags (points-affecting) ---------- */

  const addComplianceFlag = useCallback((flag: { memberId: string; companyId: string; reason: ComplianceFlag["reason"]; note: string; pointsPenalty: number }) => {
    const entry: ComplianceFlag = { id: `cf-${Date.now()}`, reporterId: meId, date: "Just now", status: "active", ...flag };
    setComplianceFlagList((list) => [entry, ...list]);
    /* the penalty lands on the member's points + ledger */
    setMemberList((list) => list.map((m) => (m.id === flag.memberId ? { ...m, points: Math.max(0, m.points - flag.pointsPenalty), level: levelFor(Math.max(0, m.points - flag.pointsPenalty)).label } : m)));
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: flag.memberId, hook: "compliance.flag", points: -flag.pointsPenalty, date: "Just now", object: flag.reason }, ...list]);
    pushNotice({ title: "Compliance note added", body: `A ${flag.reason.toLowerCase()} note was filed on a member's record — ${flag.pointsPenalty} points deducted while the note stays active.`, kind: "membership", hue: 12 });
    toast("success", `Compliance note filed — ${flag.pointsPenalty} points deducted from the member's balance`);
  }, [meId, pushNotice]);

  const setComplianceFlagStatus = useCallback((id: string, status: ComplianceFlag["status"]) => {
    setComplianceFlagList((list) => list.map((f) => (f.id === id ? { ...f, status } : f)));
  }, []);

  /* ---------- points & rewards ---------- */

  const awardPoints = useCallback((hook: string, points: number, objectLabel: string) => {
    if (!points) return;
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points + points, level: levelFor(m.points + points).label } : m)));
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook, points, date: "Just now", object: objectLabel }, ...list]);
    toast("success", `+${points} points — ${objectLabel}`);
  }, [meId]);

  /* founder posts AS the company page — LinkedIn-page parity */
  const addCompanyPagePost = useCallback((companyId: string, body: string, kind: CompanyPagePost["kind"]) => {
    const id = `pp-${Date.now()}`;
    setCompanyList((list) => list.map((c) => (c.id === companyId
      ? { ...c, pagePosts: [{ id, body, kind, date: "Just now", likes: [] }, ...(c.pagePosts ?? [])] }
      : c)));
    awardPoints("company-page-post", 10, "Published a company page post");
    return id;
  }, [awardPoints]);

  /* ---------- unified checkout (shop + tickets + courses + donations) ---------- */

  const checkoutCart = useCallback((method: string) => {
    if (!cart.length) return;
    const total = cart.reduce((s, l) => s + l.unit * l.qty, 0);
    const invoiceNo = `INV-2026-${Math.floor(1200 + Math.random() * 800)}`;
    cart.forEach((l) => {
      const txn: PaymentTxn = {
        id: `t-${Date.now()}-${l.key.replace(/\W+/g, "x")}`,
        date: "Just now",
        purpose: `${l.label}${l.qty > 1 ? ` × ${l.qty}` : ""}${l.sub ? ` — ${l.sub}` : ""}`,
        kind: l.kind === "product" ? "shop" : l.kind === "ticket" ? "event-ticket" : l.kind === "course" ? "course" : l.kind === "donation" ? "donation" : "membership",
        amount: l.unit * l.qty,
        method,
        status: "paid",
        invoice: invoiceNo,
        refId: l.refId,
        memberId: meId,
      };
      setTxnList((list) => [txn, ...list]);
      /* cross-module effects */
      if (l.kind === "ticket") {
        setEventList((list) => list.map((e) => (e.id === l.refId
          ? { ...e, attendance: e.attendance + l.qty, tickets: e.tickets.map((t) => (t.type === l.sub ? { ...t, left: Math.max(0, t.left - l.qty) } : t)), rsvp: e.rsvp ?? "yes" }
          : e)));
      }
      if (l.kind === "course") {
        const already = courseEnrollmentList.find((en) => en.courseId === l.refId && en.memberId === meId);
        if (!already) {
          setCourseEnrollmentList((list) => [{ courseId: l.refId, memberId: meId, enrolled: "Just now", completedLessons: [], status: "active" }, ...list]);
          setCourseList((list) => list.map((c) => (c.id === l.refId ? { ...c, enrolled: c.enrolled + 1 } : c)));
        }
      }
      if (l.kind === "ticket") awardPoints("event.ticketed", 15, `${l.label} ticket`);
    });
    setCart([]);
    toast("success", `Payment of ৳${total.toLocaleString()} confirmed via ${method} — receipt ${invoiceNo}`);
    pushNotice({ title: "Payment confirmed", body: `Your order (${invoiceNo}) for ৳${total.toLocaleString()} was paid with ${method}. Tickets and receipts are in your account.`, kind: "payment", hue: 205 });
  }, [cart, courseEnrollmentList, meId, pushNotice, awardPoints]);

  const donateToEvent = useCallback((eventId: string, amount: number, anonymous: boolean, message?: string) => {
    const ev = eventList.find((e) => e.id === eventId);
    if (!ev || !ev.fundraising || amount <= 0) return;
    const me = memberList.find((m) => m.id === meId);
    const donation: EventDonation = {
      id: `dn-${Date.now()}`,
      memberId: anonymous ? undefined : meId,
      name: anonymous ? "Anonymous" : me?.name ?? "Member",
      amount,
      date: "Just now",
      anonymous,
      message,
    };
    setEventList((list) => list.map((e) => (e.id === eventId && e.fundraising
      ? { ...e, fundraising: { ...e.fundraising, raised: e.fundraising.raised + amount, donorCount: e.fundraising.donorCount + 1, donations: [donation, ...e.fundraising.donations] } }
      : e)));
    const txnId = `t-${Date.now()}`;
    setTxnList((list) => [{ id: txnId, date: "Just now", purpose: `Donation — ${ev.title}`, kind: "fundraiser", amount, method: "bKash", status: "paid", invoice: `INV-2026-${Math.floor(100 + Math.random() * 900)}`, refId: eventId, memberId: meId, anonymous, message }, ...list]);
    toast("success", `৳${amount.toLocaleString()} donated to ${ev.fundraising.recipient} — thank you!`);
    pushNotice({ title: "Donation received", body: `Your ৳${amount.toLocaleString()} donation to ${ev.title} is confirmed${anonymous ? " (anonymous)" : ""}.`, kind: "payment", hue: 45 });
    awardPoints("fundraiser.donation", 10, `${ev.title} donation`);
  }, [eventList, memberList, meId, pushNotice, awardPoints]);

  const enrollCourse = useCallback((courseId: string, mode: "cash" | "points") => {
    const course = courseList.find((c) => c.id === courseId);
    if (!course) return;
    const already = courseEnrollmentList.find((en) => en.courseId === courseId && en.memberId === meId);
    if (already) {
      toast("info", "You're already enrolled in this course");
      return;
    }
    if (mode === "points") {
      const me = memberList.find((m) => m.id === meId);
      if (!me || me.points < course.pointsPrice) {
        toast("danger", `Not enough points — you need ${course.pointsPrice} (you have ${me?.points ?? 0})`);
        return;
      }
      setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points - course.pointsPrice } : m)));
      setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook: "course.enrolled", points: -course.pointsPrice, date: "Just now", object: course.title }, ...list]);
    } else if (course.price > 0) {
      addCartLine({ kind: "course", refId: courseId, label: course.title, sub: `${course.level} · ${course.category}`, unit: course.price, qty: 1, hue: course.hue, seller: "Network courses" });
      toast("success", "Course added to your cart — checkout to start learning");
      return;
    }
    setCourseEnrollmentList((list) => [{ courseId, memberId: meId, enrolled: "Just now", completedLessons: [], status: "active" }, ...list]);
    setCourseList((list) => list.map((c) => (c.id === courseId ? { ...c, enrolled: c.enrolled + 1 } : c)));
    toast("success", mode === "points" ? `Enrolled with ${course.pointsPrice} points — lesson 1 is unlocked` : "Enrolled — lesson 1 is unlocked");
    pushNotice({ title: "Course enrolled", body: `You're enrolled in "${course.title}". Your first lesson is ready.`, kind: "rewards", hue: 168 });
  }, [courseList, courseEnrollmentList, memberList, meId, addCartLine, pushNotice]);

  const redeemReward = useCallback((item: RewardItem) => {
    const me = memberList.find((m) => m.id === meId);
    if (!me) return;
    if (me.points < item.cost) {
      toast("danger", `Not enough points — you need ${item.cost - me.points} more`);
      return;
    }
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, points: m.points - item.cost } : m)));
    setPointLogList((list) => [{ id: `pl-${Date.now()}`, memberId: meId, hook: "reward.redeemed", points: -item.cost, date: "Just now", object: item.name }, ...list]);
    setTxnList((list) => [{ id: `t-${Date.now()}`, date: "Just now", purpose: `Reward redeem — ${item.name}`, kind: "fee", amount: 0, method: "Points", status: "paid", invoice: `RW-${String(1000 + list.length)}` }, ...list]);
    toast("success", `Redeemed "${item.name}" for ${item.cost} points — pickup/booking details sent by email`);
    pushNotice({ title: "Reward redeemed", body: `You redeemed "${item.name}" for ${item.cost} points.`, kind: "payment", hue: 45 });
  }, [meId, memberList, pushNotice]);

  const profileScore = useMemo(() => profileCompleteness(memberList.find((m) => m.id === meId)), [memberList, meId]);

  const setOnboardedStep = useCallback((step: "basics" | "education" | "skills" | "photo" | "interests" | "privacy") => {
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, onboarded: { ...(m.onboarded ?? {}), [step]: true } } : m)));
  }, [meId]);

  const finishOnboarding = useCallback(() => {
    setMemberList((list) => list.map((m) => (m.id === meId ? { ...m, onboarded: { basics: true, education: true, skills: true, photo: true, interests: true, privacy: true } } : m)));
    awardPoints("profile.completed", 100, "Onboarding completed");
    pushNotice({ title: "Profile complete", body: "Your profile reached 100% — +100 points and the All Grown Up achievement are yours.", kind: "rewards", hue: 168 });
  }, [meId, awardPoints, pushNotice]);

  /* ---------- invoices & payments ---------- */

  const payInvoice = useCallback((invoiceId: string, method: string) => {
    const inv = invoiceList.find((i) => i.id === invoiceId);
    if (!inv) return;
    const total = inv.lines.reduce((s, l) => s + l.qty * l.unit, 0);
    const txnId = `t-${Date.now()}`;
    setInvoiceList((list) => list.map((i) => (i.id === invoiceId ? { ...i, status: "paid", method, txnId } : i)));
    setTxnList((list) => [{ id: txnId, date: "Just now", purpose: inv.purpose, kind: inv.kind, amount: total, method, status: "paid", invoice: inv.number }, ...list]);
    toast("success", `Payment of ৳${total.toLocaleString()} confirmed — receipt ${inv.number}`);
    pushNotice({ title: "Payment received", body: `Your payment for ${inv.purpose} (invoice ${inv.number}) was confirmed via ${method}.`, kind: "payment", hue: 205 });
  }, [invoiceList, pushNotice]);

  /* ---------- job alerts ---------- */

  const addJobAlert = useCallback((alert: Omit<JobAlert, "id" | "memberId" | "created" | "active">) => {
    setJobAlertList((list) => [{ ...alert, id: `ja-${Date.now()}`, memberId: meId, created: "Just now", active: true }, ...list]);
    toast("success", `Alert "${alert.name}" created — you'll get matches by ${alert.frequency === "instant" ? "instant push" : alert.frequency + " digest"}`);
  }, [meId]);

  const toggleJobAlert = useCallback((id: string) => {
    setJobAlertList((list) => list.map((a) => (a.id === id ? { ...a, active: !a.active } : a)));
  }, []);

  const removeJobAlert = useCallback((id: string) => {
    setJobAlertList((list) => list.filter((a) => a.id !== id));
    toast("info", "Alert removed");
  }, []);

  const simulateJobAlertMatch = useCallback((alertId: string) => {
    const alert = jobAlertList.find((a) => a.id === alertId);
    const keywords = (alert?.keywords ?? []).map((k) => k.toLowerCase());
    const job = seedJobs.find((j) =>
      keywords.some((k) =>
        j.subject.toLowerCase().includes(k) || j.skills.some((s) => s.toLowerCase().includes(k)) || j.designation.toLowerCase().includes(k)),
    ) ?? seedJobs[1];
    if (job) {
      setJobAlertList((list) => list.map((a) => (a.id === alertId ? { ...a, lastMatch: "Just now" } : a)));
      pushNotice({ title: "Job alert match", body: `New match for "${alert?.name ?? "your alert"}": ${job.subject} — apply before ${job.deadline}.`, kind: "job", hue: 150 });
      toast("info", `Job alert match: ${job.subject}`);
    }
  }, [jobAlertList, pushNotice]);

  /* ---------- notification preferences ---------- */

  const setNotifPref = useCallback((cat: NotifCategory, ch: NotifChannel, value: boolean) => {
    setNotifPrefsState((p) => ({ ...p, [cat]: { ...p[cat], [ch]: value } }));
  }, []);

  /* ---------- webmail ---------- */

  const sendWebmail = useCallback((msg: { to: { name: string; email: string }[]; subject: string; body: string; attachments?: { name: string; size: string }[] }) => {
    const me = memberList.find((m) => m.id === meId);
    setWebmailList((list) => [{
      id: `wm-${Date.now()}`, threadId: `th-${Date.now()}`,
      from: { name: me?.name ?? "Me", email: me?.email ?? "me@ruaa.example" },
      to: msg.to, subject: msg.subject, body: msg.body,
      date: "Just now", read: true, starred: false, folder: "sent", attachments: msg.attachments,
    }, ...list]);
    toast("success", `Message sent to ${msg.to.map((t) => t.name).join(", ")}`);
  }, [meId, memberList]);

  const webmailReply = useCallback((threadId: string, body: string) => {
    const me = memberList.find((m) => m.id === meId);
    const thread = webmailList.filter((m) => m.threadId === threadId);
    const original = thread[0];
    setWebmailList((list) => [{
      id: `wm-${Date.now()}`, threadId,
      from: { name: me?.name ?? "Me", email: me?.email ?? "me@ruaa.example" },
      to: original ? [original.from] : [], subject: `Re: ${original?.subject ?? ""}`, body,
      date: "Just now", read: true, starred: false, folder: "sent",
    }, ...list]);
    toast("success", "Reply sent");
  }, [meId, memberList, webmailList]);

  const markWebmailRead = useCallback((id: string) => {
    setWebmailList((list) => list.map((m) => (m.id === id ? { ...m, read: true } : m)));
  }, []);

  const toggleWebmailStar = useCallback((id: string) => {
    setWebmailList((list) => list.map((m) => (m.id === id ? { ...m, starred: !m.starred } : m)));
  }, []);

  const moveWebmail = useCallback((id: string, folder: WebmailMessage["folder"]) => {
    setWebmailList((list) => list.map((m) => (m.id === id ? { ...m, folder } : m)));
    toast("info", `Moved to ${folder}`);
  }, []);

  /* ---------- chat: offers, job cards, images ---------- */

  const sendOffer = useCallback((convoId: string, offer: Omit<ChatOffer, "status">) => {
    pushOutgoing(convoId, { text: offer.title, kind: "offer", offer: { ...offer, status: "pending" } });
    toast("success", "Offer sent — they can accept or decline in the thread");
  }, [pushOutgoing]);

  const respondOffer = useCallback((convoId: string, msgId: string, outcome: "accepted" | "declined") => {
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return { ...c, messages: c.messages.map((m) => (m.id === msgId && m.offer ? { ...m, offer: { ...m.offer, status: outcome } } : m)) };
    }));
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setConversationList((list) => list.map((c) => {
      if (c.id !== convoId) return c;
      return {
        ...c,
        messages: [...c.messages, {
          id: `ms-${Date.now()}`, fromId: "me",
          text: outcome === "accepted" ? "Offer accepted — I'll get started right away." : "Offer declined — let's keep discussing.",
          at, day: "Today",
        } satisfies ChatMessage],
      };
    }));
    toast(outcome === "accepted" ? "success" : "info", `Offer ${outcome}`);
  }, []);

  const sendImage = useCallback((convoId: string, url: string, caption?: string) => {
    pushOutgoing(convoId, { text: caption ?? "Photo", kind: "image", image: { url, caption } });
  }, [pushOutgoing]);

  const shareJobCard = useCallback((memberId: string, jobId: string, context?: { label: string; to?: string }) => {
    const job = jobById(jobId);
    openChatWith(memberId, context ?? { label: "Job share" });
    setTimeout(() => {
      setConversationList((list) => list.map((c) => {
        if (c.memberId !== memberId) return c;
        const now = new Date();
        const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        return { ...c, messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: `Shared a job: ${job?.subject ?? ""}`, at, day: "Today", kind: "job-card", jobId } satisfies ChatMessage] };
      }));
    }, 60);
    toast("success", "Job shared into the conversation");
  }, [openChatWith]);

  /* ---------- share ANY object into a chat ---------- */

  const shareObject = useCallback((memberId: string, shared: SharedRef, context?: { label: string; to?: string }) => {
    openChatWith(memberId, context);
    setTimeout(() => {
      setConversationList((list) => list.map((c) => {
        if (c.memberId !== memberId) return c;
        const now = new Date();
        const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        return { ...c, messages: [...c.messages, { id: `ms-${Date.now()}`, fromId: "me", text: shared.note ?? "Shared an item", at, day: "Today", kind: "shared", shared } satisfies ChatMessage] };
      }));
    }, 60);
    toast("success", "Shared into the conversation");
  }, [openChatWith]);

  /* push a shared object into an existing thread (composer Share picker) */
  const pushSharedMessage = useCallback((convoId: string, shared: SharedRef) => {
    pushOutgoing(convoId, { text: shared.note ?? "Shared an item", kind: "shared", shared });
    toast("success", "Shared into the conversation");
  }, [pushOutgoing]);

  /* ---------- feed posts ---------- */

  const addFeedPost = useCallback((text: string, image?: string) => {
    if (!personaMemberId[persona]) throw new Error("Sign in to post to the community.");
    const clean = text.trim();
    if (!clean || clean.length > 5000) throw new Error("Write a post of up to 5,000 characters.");
    const id = `f-${crypto.randomUUID()}`;
    setFeedItems((list) => [{
      id, kind: "post", authorId: meId, date: "Just now", text: clean,
      image, likes: 0, comments: 0,
    }, ...list]);
    awardPoints("post.published", 10, "Published a post");
    return id;
  }, [meId, persona, awardPoints]);

  /* ---------- articles ---------- */

  const publishArticle = useCallback((draft: Omit<Article, "id" | "authorId" | "likes" | "liked" | "comments" | "readMinutes" | "status" | "publishedAt">, opts?: { draft?: boolean }) => {
    const id = `ar-${Date.now()}`;
    const words = draft.body.reduce((s, b) => s + (b.text ? b.text.split(/\s+/).length : 0), 0);
    const readMinutes = Math.max(1, Math.round(words / 200));
    const isDraft = opts?.draft ?? false;
    const article: Article = {
      ...draft, id, authorId: meId, likes: 0, liked: false, comments: [],
      readMinutes, status: isDraft ? "draft" : "published",
      publishedAt: isDraft ? "—" : new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    };
    setArticleList((list) => [article, ...list]);
    if (!isDraft) {
      setFeedItems((list) => [{
        id: `f-${Date.now()}`, kind: "post", authorId: meId, date: "Just now",
        text: `Published a new article — “${draft.title}”`, likes: 0, comments: 0,
      }, ...list]);
      awardPoints("article.published", 50, "Published an article");
      pushNotice({ title: "Article published", body: `“${draft.title}” is live on the network. +50 points awarded.`, kind: "rewards", hue: 42 });
    } else {
      toast("info", "Draft saved — publish when it's ready");
    }
    return id;
  }, [meId, awardPoints, pushNotice]);

  const likeArticle = useCallback((id: string) => {
    setArticleList((list) => list.map((a) => a.id === id ? { ...a, liked: !a.liked, likes: a.likes + (a.liked ? -1 : 1) } : a));
  }, []);

  const commentArticle = useCallback((id: string, text: string) => {
    setArticleList((list) => list.map((a) => a.id === id
      ? { ...a, comments: [...a.comments, { id: `ac-${Date.now()}`, authorId: meId, text, at: "Just now" }] }
      : a));
    toast("success", "Comment posted");
  }, [meId]);

  const patchArticle = useCallback((id: string, patch: Partial<Article>) => {
    setArticleList((list) => list.map((a) => a.id === id ? { ...a, ...patch } : a));
  }, []);

  const deleteArticle = useCallback((id: string) => {
    setArticleList((list) => list.filter((a) => a.id !== id));
    toast("info", "Article removed");
  }, []);

  /* ---------- support tickets ---------- */

  const createTicket = useCallback((t: { subject: string; category: SupportTicket["category"]; priority: SupportTicket["priority"]; text: string; about?: SharedRef }) => {
    const id = `tk-${Date.now()}`;
    const ref = `RU-${1050 + ticketList.length}`;
    const now = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " ·");
    const ticket: SupportTicket = {
      id, ref, memberId: meId, subject: t.subject, category: t.category, priority: t.priority,
      status: "open", openedAt: now, updatedAt: now, about: t.about,
      messages: [{ id: `tm-${Date.now()}`, fromId: meId, text: t.text, at: now }],
      assignedTo: t.category === "Abuse" ? "m-002" : undefined,
    };
    setTicketList((list) => [ticket, ...list]);
    pushNotice({ title: "Support ticket opened", body: `${ref} — “${t.subject}” was received. First reply usually lands within 4 hours.`, kind: "mention", hue: 285 });
    toast("success", `Ticket ${ref} created`);
  }, [meId, ticketList.length, pushNotice]);

  const replyTicket = useCallback((id: string, text: string, staff?: boolean) => {
    const now = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " ·");
    setTicketList((list) => list.map((t) => t.id === id
      ? { ...t, updatedAt: now, messages: [...t.messages, { id: `tm-${Date.now()}`, fromId: staff ? "staff" : meId, staff, text, at: now }] }
      : t));
  }, [meId]);

  const setTicketStatus = useCallback((id: string, status: SupportTicket["status"]) => {
    setTicketList((list) => list.map((t) => t.id === id ? { ...t, status } : t));
    toast("info", `Ticket marked ${status}`);
  }, []);

  const assignTicket = useCallback((id: string, to: string) => {
    setTicketList((list) => list.map((t) => t.id === id ? { ...t, assignedTo: to } : t));
    toast("info", "Ticket assigned");
  }, []);

  /* ---------- feedback board ---------- */

  const submitFeedback = useCallback((f: { kind: FeedbackEntry["kind"]; title: string; body: string; rating?: number }) => {
    setFeedbackList((list) => [{
      id: `fb-${Date.now()}`, memberId: meId, kind: f.kind, title: f.title, body: f.body,
      rating: f.rating, status: "received", votes: 0, date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    }, ...list]);
    awardPoints("feedback.submitted", 5, "Shared feedback");
    toast("success", "Thanks — feedback received (+5 points)");
  }, [meId, awardPoints]);

  const voteFeedback = useCallback((id: string) => {
    setFeedbackList((list) => list.map((f) => f.id === id
      ? { ...f, voted: !f.voted, votes: f.votes + (f.voted ? -1 : 1) }
      : f));
  }, []);

  const setFeedbackStatus = useCallback((id: string, status: FeedbackEntry["status"]) => {
    setFeedbackList((list) => list.map((f) => f.id === id ? { ...f, status } : f));
    toast("info", `Feedback marked “${status}”`);
  }, []);

  /* ---------- saved items (My items) ---------- */

  const toggleSaved = useCallback((kind: SharedKind, refId: string) => {
    setSavedList((list) => {
      const existing = list.find((s) => s.kind === kind && s.refId === refId && s.memberId === meId);
      if (existing) {
        toast("info", "Removed from saved items");
        return list.filter((s) => !(s.kind === kind && s.refId === refId && s.memberId === meId));
      }
      toast("success", "Saved to My items");
      return [...list, { id: `sv-${Date.now()}`, memberId: meId, kind, refId, savedAt: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) }];
    });
  }, [meId]);

  const isSaved = useCallback((kind: SharedKind, refId: string) =>
    savedList.some((s) => s.kind === kind && s.refId === refId && s.memberId === meId), [savedList, meId]);

  /* ---------- site privacy (restricted / masked) ---------- */

  const siteVisibility = useCallback((siteId: string): SiteVisibility =>
    visibilityMap[siteId] ?? "public", [visibilityMap]);

  const setSiteVisibility = useCallback((siteId: string, mode: SiteVisibility) => {
    setVisibilityMap((m) => ({ ...m, [siteId]: mode }));
    toast(mode === "public" ? "success" : "info", mode === "public" ? "Site is public again" : `Site set to ${mode === "restricted" ? "restricted (login wall)" : "masked (content hidden until sign-in)"}`);
  }, []);

  /* ---------- public leaderboard voting ---------- */

  const voteForLeader = useCallback((targetId: string, year: string) => {
    setLeaderVotes((list) => {
      const mine = list.find((v) => v.memberId === meId && v.year === year);
      if (mine?.targetId === targetId) return list.filter((v) => !(v.memberId === meId && v.year === year));
      return [...list.filter((v) => !(v.memberId === meId && v.year === year)), { memberId: meId, targetId, year }];
    });
  }, [meId]);

    /* ---------- campus results & BUTEX sync (admin-only pipeline) ---------- */

  const patchSyncRun = useCallback((id: string, patch: Partial<SyncRun>) => {
    setSyncRuns((list) => list.map((r) => r.id === id ? { ...r, ...patch } : r));
  }, []);

  const pushSyncRun = useCallback((run: SyncRun) => {
    setSyncRuns((list) => [run, ...list]);
  }, []);

  /** resolve a single parsed row in review -- accept promotes to "update", reject drops it */
  const resolveParsedRow = useCallback((runId: string, rollNo: string, accept: boolean) => {
    setSyncRuns((list) => list.map((r) => {
      if (r.id !== runId) return r;
      const parsed = r.parsed
        .map((p) => p.rollNo === rollNo ? (accept ? { ...p, status: "update" as const, note: `Accepted - ${p.note ?? "row reviewed"}` } : p) : p)
        .filter((p) => !(p.rollNo === rollNo && !accept));
      const conflicts = parsed.filter((p) => p.status === "conflict").length;
      const rows = parsed.length;
      return { ...r, parsed, rowsConflict: conflicts, rowsFound: rows, rowsNew: parsed.filter((p) => p.status === "new").length, rowsUpdated: parsed.filter((p) => p.status === "update").length };
    }));
    toast(accept ? "success" : "info", accept ? `${rollNo} accepted - queued for commit` : `${rollNo} dropped from this run`);
  }, [toast]);

  /** commit a reviewed run: apply parsed rows to the campus results store */
  const commitSyncRun = useCallback((run: SyncRun) => {
    let added = 0, updated = 0, conflicts = 0;
    setResultRecords((list) => {
      const next = [...list];
      run.parsed.forEach((row: ParsedResultRow) => {
        if (row.status === "conflict") { conflicts++; return; }
        const idx = next.findIndex((r) => r.rollNo === row.rollNo && r.campusId === run.campusId);
        if (idx >= 0) {
          updated++;
          const prev = next[idx];
          next[idx] = {
            ...prev,
            cgpa: row.cgpa,
            verified: true,
            source: "butex-sync",
            lastSyncId: run.id,
            publishedAt: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
            semesters: prev.semesters.some((s) => s.id === row.semester)
              ? prev.semesters.map((s) => s.id === row.semester ? { ...s, gpa: row.gpa } : s)
              : [...prev.semesters, { id: row.semester, level: row.semester.split(" ")[0].replace("L-", "Level-"), term: row.semester.split(" ")[1] ?? "Term-I", year: run.batch, gpa: row.gpa, courses: [] }],
          };
        } else {
          added++;
          const [lvl = "Level-1", trm = "Term-II"] = row.semester.split(" ");
          next.push({
            id: `r-${row.rollNo.replace(/[^0-9]/g, "") || next.length + 1}-${run.id.replace(/[^0-9]/g, "")}`,
            rollNo: row.rollNo, name: row.name, campusId: run.campusId, batch: run.batch, dept: row.dept,
            prog: "B.Sc. Engg.", cgpa: row.cgpa,
            semesters: [{ id: row.semester, level: lvl.replace("L-", "Level-"), term: trm.replace("T-", "Term-"), year: run.batch, gpa: row.gpa, courses: [] }],
            graduated: false, retakes: 0,
            publishedAt: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
            lastSyncId: run.id, source: "butex-sync", verified: true,
          });
        }
      });
      return next;
    });
    patchSyncRun(run.id, { status: "committed", progress: 100, committedAt: new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " -") });
    pushNotice({ title: "Results published", body: `${run.id}: ${added + updated} records synced from BUTEX to the campus database.`, kind: "governance", hue: 172 });
    toast("success", `${run.id} committed - ${added} new, ${updated} updated${conflicts ? `, ${conflicts} conflicts skipped` : ""}`);
    return { added, updated, conflicts };
  }, [patchSyncRun, pushSyncRun]);

  const checkRegistration = useCallback((rollNo: string, campusId: string): RegistrationCheck => {
    const hit = resultRecords.find((r) => r.rollNo.toLowerCase() === rollNo.trim().toLowerCase() && (campusId === "any" || r.campusId === campusId));
    const check: RegistrationCheck = {
      rollNo: rollNo.trim(), campusId,
      found: !!hit, nameMatch: !!hit, name: hit?.name,
      batch: hit?.batch, dept: hit?.dept, cgpa: hit?.cgpa, graduated: hit?.graduated,
      checkedAt: new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " -"),
      method: "campus-db",
    };
    setRegistrationChecks((list) => [check, ...list].slice(0, 20));
    return check;
  }, [resultRecords]);

  const patchResultRecord = useCallback((id: string, patch: Partial<ResultRecord>) => {
    setResultRecords((list) => list.map((r) => r.id === id ? { ...r, ...patch } : r));
  }, []);

/* ---------- realtime notifications (simulated live feed) ---------- */

  const realtimeTick = useRef(0);
  useEffect(() => {
    if (!realtimeNotifications || persona === "visitor") return;
    const pool: (() => void)[] = [
      () => {
        const alert = jobAlertList.find((a) => a.active) ?? jobAlertList[0];
        if (alert) simulateJobAlertMatch(alert.id);
        else pushNotice({ title: "Job board update", body: "3 new roles were posted to the jobs board this hour.", kind: "job", hue: 150 });
      },
      () => {
        const inviter = memberById("m-007");
        pushNotice({ title: "Invitation accepted", body: `${inviter?.name ?? "Joy Adeyemi"} accepted your connection request.`, kind: "mention", hue: inviter?.hue ?? 320 });
        toast("success", `${inviter?.name ?? "Joy Adeyemi"} accepted your invitation`);
      },
      () => pushNotice({ title: "Event reminder", body: "Silver-Jubilee town hall starts in 2 hours — the VC room is open.", kind: "governance", hue: 25 }),
      () => pushNotice({ title: "Minutes published", body: "Executive board general meeting 9/21 — minutes are now in Documents.", kind: "governance", hue: 12 }),
      () => pushNotice({ title: "Endorsement received", body: "Amara Osei endorsed you for Product design.", kind: "mention", hue: 168 }),
    ];
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      const fn = pool[realtimeTick.current % pool.length];
      realtimeTick.current += 1;
      fn();
    }, 42000);
    return () => clearInterval(timer);
  }, [realtimeNotifications, persona, jobAlertList, pushNotice, simulateJobAlertMatch]);


  const value: AppContextValue = {
    path, query, navigate,
    persona, setPersona, currentMember, signedIn: persona !== "visitor",
    signOut: () => { setPersonaState("visitor"); setActingPage(null); navigate("/"); },
    appearance, setAppearance, resolvedMode, locale, setLocale, t,
    designSaved, designDraft, setDraftValue, resetDraftKey, saveDesign, discardDraft, designIsDirty,
    dataStates, setDataState,
    memberList, patchMember, setHighlight,
    groupList, toggleGroupJoin, patchGroup, addGroup,
    reportList, setReportStatus,
    donorList, patchDonor,
    content, upsertContent, deleteContent,
    commentList, setCommentStatus,
    extensionList, patchExtension,
    formList, patchForm, addForm, addSubmission,
    site, network, siteList, networkList, setActiveSite,
    taskList, retryTask,
    noticeList, markNoticeRead, markAllNoticesRead,
    feedItems, toggleLike, votePoll,
    electionList, castVote,
    meetingList, setRsvp, createMeeting, patchMeeting, patchMeetingAttendee,
    eventList, addEvent, setEventRsvp, buyTicket, donateToEvent, eventPaymentsFor,
    applicationList, addApplication, setApplicationStage,
    courseList, addCourse, patchCourse, courseEnrollmentList, myEnrollment, enrollCourse, toggleLessonDone, courseProgress,
    gameList, patchGame, addGame, gamePlayLogList, recordGamePlay, gameLeaderboard, myGamePlaysToday,
    gameIdeaList, submitGameIdea, setGameIdeaStatus,
    bannerTemplateList, submitBannerTemplate, setBannerTemplateStatus,
    complianceFlagList, addComplianceFlag, setComplianceFlagStatus,
    adList, patchAd, adsForPlacement, registerAdEvent,
    aiTurns, pushAiTurn, patchAiTurn, resetAiChat, aiUsageList, chargeAiMessage, aiPointsPerMessage: AI_POINTS_PER_MESSAGE, aiUsageForMe,
    refundTxn,
    cart, addToCart, addCartLine, removeCartLine, setCartQty, removeFromCart, clearCart, checkoutCart, cartCount,
    jobList, addJob, patchJob, companyList, addCompany, addCompanyProduct, syncCompany, patchCompany,
    toggleCompanyFollow, addCompanyPagePost, toggleCompanyPostLike,
    addCompanyPageRole, patchCompanyPageRole, removeCompanyPageRole, actingPageId, setActingPage,
    documentList, addDocument, mentorshipOfferList, addMentorshipOffer, productList, patchProduct,
    committeeList, patchCommittee, patchEvent, addEventQuestion, upvoteEventQuestion, answerEventQuestion,
    conversationList, unreadMessages, mentionUnread,
    chatOpen, chatTarget, setChatOpen, openChatWith,
    sendMessage, sendVoiceNote, markConvoRead, markConvoUnread,
    experienceList, addExperience, removeExperience,
    activeCall, startCall, acceptCall, endCall, patchCall, simulateIncoming, startHuddle,
    /* chat: reactions, threads, pins, stars, edit, delete, forward, mute, groups, channels */
    toggleReaction, sendThreadReply, togglePinMessage, toggleStarMessage, editMessage, deleteMessage, forwardMessage,
    setConvoMuted, setConvoArchived,
    createGroupChat, openGroupChat, updateGroupChat, leaveGroupChat, addGroupMembers, removeGroupMember, toggleGroupAdmin,
    createChannel, joinChannel, leaveChannel, setChannelTopic,
    /* connections & contacts */
    connectionList, invitationList,
    connectTo, acceptInvitation, respondInvitation, removeConnection,
    myConnectionIds, degreeWith, mutualsWith, connectionCount,
    contactBookList, addContactFromMember, addManualContact, toggleContactFavorite, removeContact,
    /* points & rewards */
    pointLogList, awardPoints, redeemReward, profileScore,
    /* invoices & payments */
    txnList, invoiceList, paymentMethodList, payInvoice,
    /* job alerts */
    jobAlertList, addJobAlert, toggleJobAlert, removeJobAlert, simulateJobAlertMatch,
    /* notification prefs */
    notifPrefs: notifPrefsState, setNotifPref,
    realtimeNotifications, setRealtimeNotifications,
    /* webmail */
    webmailList, sendWebmail, webmailReply, markWebmailRead, toggleWebmailStar, moveWebmail,
    /* chat extras */
    sendOffer, respondOffer, sendImage, shareJobCard, shareObject, pushSharedMessage,
    /* feed */
    addFeedPost,
    /* onboarding */
    setOnboardedStep, finishOnboarding,
    /* articles */
    articleList, publishArticle, likeArticle, commentArticle, patchArticle, deleteArticle,
    /* support & feedback */
    ticketList, createTicket, replyTicket, setTicketStatus, assignTicket,
    feedbackList, submitFeedback, voteFeedback, setFeedbackStatus,
    /* saved items */
    savedList, toggleSaved, isSaved,
    /* site privacy */
    siteVisibility, setSiteVisibility,
    /* leaderboard voting */
    /* campus results & BUTEX sync */
    resultRecords, syncRuns, registrationChecks,
    commitSyncRun, patchSyncRun, pushSyncRun, resolveParsedRow, checkRegistration, patchResultRecord,
    leaderVotes, voteForLeader,
    conflictFor, setConflictFor,
    toasts, toast,
    annotations, setAnnotations,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export { seedProducts, seedSite as activeSite, seedNetwork as activeNetwork };
