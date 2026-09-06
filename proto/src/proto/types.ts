/* Riverside Alumni Platform — domain types */

import type { ConditionGroup, ConditionOp, ConditionRule } from "./conditions";

export type { ConditionOp, ConditionRule } from "./conditions";

export type Persona = "visitor" | "member" | "hr" | "site-admin" | "network-admin" | "platform-admin";
export type Scope = "site" | "network" | "platform";
export type Appearance = "system" | "light" | "dark";
export type Locale = "en" | "bn";
export type DataState = "ready" | "loading" | "error";

/* ---------------- Networks / Sites ---------------- */

export interface Network {
  id: string;
  name: string;
  short: string;
  domain: string;
  plan: string;
  planStatus: "active" | "expiring" | "trial";
  renews: string;
  sitesCount: number;
  membersCount: number;
  status: "active" | "suspended";
}

export interface Site {
  id: string;
  networkId: string;
  name: string;
  chapter: string;
  region: string;
  path: string;
  tagline: string;
  theme: string;
  status: "active" | "draft" | "archived";
  members: number;
  posts: number;
  registered: string;
  /** who can see this site's content — masked renders nothing until sign-in */
  visibility?: SiteVisibility;
}

/** Private-site modes.
 *  - public: anyone
 *  - restricted: visitors hit a login wall (content simply not routed)
 *  - masked: the page renders an inert blurred skeleton + login modal on top;
 *    real content is NEVER mounted into the DOM, so devtools/HTML edits can't recover it */
export type SiteVisibility = "public" | "restricted" | "masked";

/* ---------------- People ---------------- */

/** LinkedIn-style profile frame shown around the avatar. */
export type HighlightKind = "none" | "open-to-work" | "hiring" | "new-position" | "celebration";

/* ---------------- HR compliance flags ---------------- */

/** Employer/HR compliance note on a member. Active flags subtract points and
 *  stay on record like "interview no-show" or "left the role in weeks". */
export interface ComplianceFlag {
  id: string;
  memberId: string;
  reporterId: string;
  companyId: string;
  reason: "Interview no-show" | "Left role early" | "Offer declined late" | "Misconduct" | "Document issue";
  note: string;
  date: string;
  status: "active" | "reviewed" | "dismissed";
  pointsPenalty: number;
}

/* ---------------- Resume (profile-built) ---------------- */

export type ResumeTemplate = "classic" | "modern" | "compact";

/** Member resume settings — a profile can BE the resume when enabled. */
export interface ResumeSettings {
  enabled: boolean; // shared into the CV bank
  template: ResumeTemplate;
  updated: string;
}

export interface Member {
  id: string;
  name: string;
  handle: string;
  email: string;
  phone: string;
  headline: string;
  batch: string;
  dept: string;
  chapter: string;
  /** optional uploaded photo (data URL) — replaces the initials avatar */
  avatarUrl?: string;
  /** optional uploaded cover photo (data URL) */
  coverUrl?: string;
  /** onboarding checklist — which steps were completed (app + wizard) */
  onboarded?: { basics?: boolean; education?: boolean; skills?: boolean; photo?: boolean; interests?: boolean; privacy?: boolean };
  city: string;
  country: string;
  company: string;
  roleTitle: string;
  memberType: string;
  membershipStatus: "active" | "expiring" | "expired" | "pending" | "rejected";
  plan: string;
  since: string;
  expires: string;
  joinedPlatform: string;
  status: "active" | "invited" | "suspended" | "pending";
  locale: Locale;
  hue: number;
  lastActive: string;
  points: number;
  level: string;
  skills: string[];
  pronouns?: string;
  bio?: string;
  willingToMentor?: boolean;
  openToWork?: boolean;
  profileViews?: number;
  rating?: number;
  highlight?: HighlightKind;
  bloodGroup?: string;
  bloodDonor?: boolean;
  /** profile-built resume — when enabled, the profile doubles as a downloadable CV */
  resume?: ResumeSettings;
  /* ---- profile specials ---- */
  /** birthday (MMM D) — surfaces the celebratory doodle + reminders */
  birthday?: string;
  /** late members — profile renders in memoriam, never editable */
  deceased?: { date: string; note?: string };
  /** profile cover theme key (PROFILE_THEMES) — special profile theme control */
  profileTheme?: string;
  /** when the member last confirmed their info — powers the "info is N months old" prompt */
  profileUpdatedAt?: string;
  /** coarse coordinates for the Nearby-people feature */
  lat?: number;
  lng?: number;
}

export interface Experience {
  id: string;
  memberId: string;
  title: string;
  company: string;
  from: string;
  to: string | "present";
  type: "Full-time" | "Part-time" | "Contract" | "Internship" | "Freelance";
  leftReason?: "resigned" | "laid-off" | "retired" | "moved";
  rating?: number; // 1..5 feedback left when job ended
  note?: string;
}

/* ---------------- Trust & reputation ---------------- */

/** A community report/flag against a member. Active reports subtract ranking points. */
export interface ReportItem {
  id: string;
  memberId: string;
  reporterId: string;
  reason: "Spam" | "Misconduct" | "False profile info" | "Harassment" | "Duplicate account";
  details: string;
  date: string;
  status: "active" | "reviewed" | "dismissed";
  pointsPenalty: number;
}

export interface RoleDef {
  key: string;
  scope: Scope;
  name: string;
  description: string;
  users: number;
  source: "default" | "custom";
  capabilities: { name: string; value: boolean; inherited?: string }[];
}

export interface MemberType {
  id: string;
  title: string;
  description: string;
  view: "Public" | "Members only" | "Directory only";
  directory: boolean;
  status: "active" | "draft";
  members: number;
  permissions: Record<string, string[]>;
}

export interface MembershipPlan {
  id: string;
  name: string;
  price: string;
  description: string;
  status: "active" | "draft" | "retired";
  members: number;
  duration: string;
  eligibility: string;
  grace: string;
  audience: string;
  conditions?: ConditionRule[];
}

export interface ProfileField {
  id: string;
  label: string;
  type: "text" | "textarea" | "email" | "phone" | "url" | "number" | "date" | "select" | "radio" | "checkbox" | "file";
  required: boolean;
  placeholder?: string;
  access: "Public" | "Members only" | "Admins only" | "Self only";
  conditional?: ConditionGroup;
  section: string;
  core: boolean;
}

/* ---------------- Content ---------------- */

export type ContentStatus = "published" | "draft" | "scheduled" | "pending" | "trash";

export interface Block {
  id: string;
  type: "paragraph" | "heading" | "image" | "quote" | "list" | "columns" | "embed-unknown" | "button" | "spacer";
  text?: string;
  level?: number;
  mediaName?: string;
  items?: string[];
  unknown?: string;
  label?: string;
}

export interface ContentItem {
  id: string;
  type: string;
  title: string;
  slug: string;
  excerpt: string;
  status: ContentStatus;
  authorId: string;
  date: string;
  categories: string[];
  tags: string[];
  comments: number;
  locale: Locale;
  translations?: Partial<Record<Locale, { title: string; state: "fallback" | "saved" }>>;
  featured?: string;
  blocks: Block[];
  wordCount: number;
  views: number;
}

export interface TaxonomyTerm { id: string; name: string; slug: string; count: number; description: string; }
export interface CommentItem {
  id: string; postId: string; postTitle: string; author: string; authorId?: string;
  date: string; status: "pending" | "approved" | "spam" | "trash"; body: string; replies: number; hue: number;
}
export interface MediaItem {
  id: string; name: string; type: "image" | "file"; dimensions: string; size: string;
  uploaded: string; uploadedBy: string; hue: number; usedIn: string; alt: string;
}

/* ---------------- Jobs & Business ---------------- */

/** Legacy company kinds stay valid for every existing API and linked object. */
export type CompanyKind = "company" | "institute" | "vendor";

/**
 * Pages broaden the company directory without renaming its underlying API.
 * `company` remains the compatibility value used by existing jobs, finance,
 * products and founder-mode data; new pages may use the wider kinds below.
 */
export type PageKind = CompanyKind | "business" | "community" | "brand" | "public-figure";

export type PageRoleLevel = "admin" | "editor" | "moderator" | "analyst" | "advertiser";

export interface PageRole {
  memberId: string;
  role: PageRoleLevel;
  since: string;
  active: boolean;
}

export interface Company {
  id: string;
  name: string;
  /** company = employer; institute = academic institute; vendor = transaction party / supplier */
  kind: PageKind;
  categories: string[];
  address: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  contactPerson: string;
  contactPosition: string;
  contactType: string;
  description: string;
  associatedMembers: number;
  hue: number;
  logo: string;
  social: string[];
  map: { x: number; y: number };
  status: "verified" | "pending" | "unverified";
  /* directory enrichment */
  size?: "Startup" | "Small" | "Mid-size" | "Large" | "Enterprise";
  founded?: number;
  sector?: string;
  perks?: string[];
  rating?: number;
  reviewCount?: number;
  openings?: number;
  services?: string[];
  reviews?: CompanyReview[];
  lat?: number;
  lng?: number;
  /* entrepreneurship: founder-run listings (product showcase, registry sync) */
  founderId?: string;
  products?: CompanyProduct[];
  apiSync?: { source: string; lastSync: string };
  /* LinkedIn-style page: followers + the page's own activity feed */
  followers?: string[];
  pagePosts?: CompanyPagePost[];
  /** richer public-page presentation and people/permissions, added incrementally */
  roles?: PageRole[];
  photos?: string[];
  tagline?: string;
  cta?: "message" | "follow" | "contact";
}

/** a post published BY the company page (founder/admin speaks as the page) */
export interface CompanyPagePost {
  id: string;
  body: string;
  date: string;
  kind: "update" | "product" | "hiring" | "milestone";
  likes: string[];
  comments?: number;
  shares?: number;
  photo?: string;
  pinned?: boolean;
  authorId?: string;
  link?: { kind: "job" | "event" | "article" | "product"; id: string; label: string };
}

/** Page-facing aliases keep new UI terminology separate from legacy company contracts. */
export type Page = Company;
export type PagePost = CompanyPagePost;

/** community-submitted banner template for special-event auto banners (doodle-like) */
export interface BannerTemplate {
  id: string;
  name: string;
  authorId: string;
  style: "confetti" | "ribbon" | "bold-type" | "minimal";
  accent: string;
  status: "pending" | "approved" | "declined";
  date: string;
}

export interface CompanyProduct {
  id: string;
  name: string;
  tagline: string;
  price: string;
  stage: "Idea" | "Beta" | "Live";
  hue: number;
}

export interface CompanyReview {
  id: string;
  memberId: string;
  rating: number;
  title: string;
  body: string;
  pros: string;
  cons: string;
  date: string;
  helpful: number;
}

export type JobType = "Full-time" | "Part-time" | "Contract" | "Internship";
export interface Job {
  id: string;
  subject: string;
  companyId: string;
  designation: string;
  experienceLevel: "Entry" | "Mid" | "Senior" | "Lead" | "Executive";
  jobType: JobType;
  employmentNature: "On-site" | "Hybrid" | "Remote";
  industry: string;
  workDays: string;
  workHours: string;
  salaryMin: number;
  salaryMax: number;
  salaryCurrency: string;
  negotiable: boolean;
  skills: string[];
  location: string;
  deadline: string;
  posted: string;
  postedBy: string;
  applicationLink?: string;
  description: string;
  status: "open" | "closing-soon" | "closed" | "draft";
  applications: number;
  map: { x: number; y: number };
}

export type ApplicationStage = "submitted" | "shortlisted" | "interview" | "offer" | "appointed" | "rejected" | "withdrawn";

export interface Application {
  id: string;
  jobId: string;
  applicantId: string;
  submitted: string;
  stage: ApplicationStage;
  cv: string;
  coverLetter: string;
  rating?: number;
  evaluations?: { round: string; score: number; note: string }[];
  offerDate?: string;
  appointmentDate?: string;
  interview?: { date: string; subject: string; vcLink: string; status: "scheduled" | "completed" | "cancelled" };
  remarks: string;
}

/* ---------------- Governance ---------------- */

export interface CommitteePosition {
  id: string;
  title: string;
  category: string; // e.g. Executive, Standing, Ad-hoc
  access: string;  // who can hold/see
  order: number;
  elected: boolean;
}

export interface Committee {
  id: string;
  title: string;
  type: "Executive" | "Standing" | "Ad-hoc" | "Sub";
  category: string;
  scope: string;
  starting: string;
  ending: string;
  context: string;
  electionId?: string;
  members: CommitteeMember[];
  status: "active" | "concluded" | "upcoming";
  charter?: { seats: number; quorum: number; reporting: string; termNote: string; mandate: string[] };
  vacancies?: { position: string; opens: string; note: string }[];
  budget?: { annual: number; spent: number; items: { label: string; amount: number }[] };
  kpis?: { label: string; value: string; tone?: "success" | "warning" | "danger" }[];
}

export interface CommitteeMember {
  memberId: string;
  position: string;
  active: boolean;
  electionId?: string;
  since: string;
}

export interface Meeting {
  id: string;
  committeeId: string;
  /** Optional event integration for town halls and other public sittings. */
  eventId?: string;
  title: string;
  date: string;
  time: string;
  location: string;
  agenda: string[];
  minutes: string;
  status: "upcoming" | "live" | "concluded" | "cancelled";
  attendees: { memberId: string; rsvp: "yes" | "no" | "pending" | "maybe"; presence: "present" | "absent" | "late" | "—"; remarks: string }[];
  quorum: number;
}

export interface EventQuestion {
  id: string;
  eventId: string;
  memberId: string;
  text: string;
  at: string;
  upvotes: number;
  status: "queued" | "answered";
  answer?: string;
}

export type ElectionPhase = "draft" | "nominations" | "campaign" | "voting" | "audit" | "gazetted" | "cancelled";

export interface ElectionCandidate {
  id: string;
  name: string;
  memberId: string;
  position: string;
  email: string;
  statement: string;
  votes?: number;
  batch?: string;
  headline?: string;
  endorsements?: number;
  nominated?: boolean; // accepted nomination
}

export interface Election {
  id: string;
  title: string;
  type: "Election" | "Policy" | "Survey";
  mode: "Online — secret" | "Online — logged" | "Offline — secret";
  subject: string;
  description: string;
  policy?: string;
  opens: string;
  deadline: string;
  eligibility: string;
  access: string;
  status: "draft" | "open" | "closed" | "cancelled";
  phase: ElectionPhase;
  seats?: number;
  candidates: ElectionCandidate[];
  nominations?: { memberId: string; position: string; proposedBy: string; secondedBy: string; accepted: boolean; received: string }[];
  timeline?: { label: string; date: string; note?: string; done?: boolean }[];
  auditLog?: { at: string; actor: string; action: string; hash?: string }[];
  turnoutSeries?: { label: string; votes: number }[];
  segmentBreakdown?: { segment: string; turnout: number }[];
  resultsPublished: boolean;
  totalVoters: number;
  eligibleVoters?: number;
  documents: string[];
  yourVote?: string | null;
}

export interface VoteRecord {
  id: string;
  electionId: string;
  date: string;
  voteFor: string;
  voteBy: string;
  hash: string;
  status: "counted";
}

/* ---------------- Polls & motions ---------------- */

export type PollKind = "single" | "multi" | "rating";

export interface PollOption { label: string; votes: number }

export interface Poll {
  id: string;
  question: string;
  description?: string;
  scope: string; // e.g. "Network — RUAA"
  kind: PollKind;
  options: PollOption[];
  status: "draft" | "scheduled" | "open" | "closed";
  createdBy: string;
  opens: string;
  closes: string;
  anonymity: "Secret" | "Logged";
  resultsVisibility: "live" | "after-close" | "members";
  tags?: string[];
  voters: number;
  myVote?: number[];
  pinned?: boolean;
  discussion?: { id: string; memberId: string; date: string; text: string }[];
}

export type MotionStage = "draft" | "seconded" | "scheduled" | "debated" | "voted" | "carried" | "lost";

export interface Motion {
  id: string;
  code: string; // M-2026-07
  title: string;
  summary: string;
  raisedById: string;
  committeeId: string;
  stage: MotionStage;
  meetingId?: string;
  /** Shared community room link for a town hall or online event. */
  meetingUrl?: string;
  date: string;
  vote?: { yes: number; no: number; abstain: number; yourVote?: "yes" | "no" | "abstain" };
  discussion?: { id: string; memberId: string; date: string; text: string }[];
}

/* ---------------- Finance ---------------- */

export type ProposalType = "Events" | "Donation" | "Visit" | "Publication" | "Establishment" | "Meeting";

export interface Proposal {
  id: string;
  type: ProposalType;
  companyId?: string;
  date: string;
  subject: string;
  details: string;
  submittedTo: string;
  submittedBy: string;
  meetingDate: string;
  approvalDate: string;
  status: "draft" | "submitted" | "under-review" | "approved" | "rejected";
  proposedAmount: number;
  amountDetail: string;
  documents: string[];
  remarks: string;
}

export interface Budget {
  id: string;
  subject: string;
  allocated: number;
  approvalDate: string;
  approvedBy: string;
  status: "draft" | "active" | "exhausted" | "closed";
  proposalId?: string;
  account: string;
  spent: number;
  documents: string[];
  remarks: string;
}

export interface LedgerEntry {
  id: string;
  date: string;
  account: string;
  tenure: string;
  type: "Debit" | "Credit";
  payee: string;
  paidTo: string;
  mode: "bKash" | "Card" | "Bank transfer" | "Cash" | "Cheque";
  amount: number;
  subject: string;
  description: string;
  budgetId?: string;
  proposalId?: string;
  slip: "attached" | "pending" | "not-required";
  entryBy: string;
  entryDate: string;
  approvalBy: string;
  approvalDate: string;
  signs: { payee: boolean; payer: boolean; finance: boolean };
  status: "draft" | "pending-approval" | "approved";
  remarks: string;
}

export interface Account {
  id: string;
  name: string;
  type: "Bank" | "Mobile financial service" | "Cash";
  balance: number;
  manageAuthority: string;
  approvalAuthority: string;
  documents: string[];
  status: "active" | "frozen";
}

/* ---------------- Payments / Shop ---------------- */

export interface PaymentTxn {
  id: string;
  date: string;
  purpose: string;
  kind: "membership" | "event-ticket" | "donation" | "shop" | "fee" | "course" | "fundraiser" | "ad";
  amount: number;
  method: string;
  status: "paid" | "pending" | "failed" | "refunded";
  invoice: string;
  /** cross-module link — the entity this payment belongs to (event/course/product id) */
  refId?: string;
  memberId?: string;
  anonymous?: boolean;
  message?: string;
}

export interface Product {
  id: string;
  name: string;
  kind: "merch" | "ticket" | "digital" | "donation";
  price: number;
  description: string;
  hue: number;
  stock: number | "unlimited";
}

/* ---------------- Groups ---------------- */

export interface Group {
  id: string;
  name: string;
  category: string;
  privacy: "Public" | "Members only";
  members: number;
  posts: number;
  activity: "Very active" | "Active" | "Quiet";
  description: string;
  hue: number;
  joined: boolean;
  organizerId: string;
  status: "active" | "paused" | "archived";
  /** optional uploaded group photo (data URL) — shown on the card & detail header */
  photoUrl?: string;
  /** detail page content */
  rules?: string[];
  recentPosts?: { id: string; authorId: string; text: string; date: string; likes: number; comments: number }[];
}

/* ---------------- Blood bank / CV bank ---------------- */

export interface BloodDonorEntry {
  memberId: string;
  bloodGroup: string;
  lastDonation: string;
  available: boolean;
  donations: number;
}

export interface CvEntry {
  memberId: string;
  file: string;
  updated: string;
  views: number;
}

/* ---------------- Events / Mentorship ---------------- */

export type EventKind = "meetup" | "reunion" | "webinar" | "workshop" | "cultural" | "sports" | "fundraiser" | "volunteer";

export interface EventDonation {
  id: string;
  memberId?: string;
  name: string;
  amount: number;
  date: string;
  anonymous: boolean;
  message?: string;
}

export interface TicketTier {
  type: string;
  fee: number;
  left: number;
  conditions?: ConditionRule[];
  description?: string;
}

export interface FundraisingTier {
  label: string;
  amount: number;
  perks: string[];
  conditions?: ConditionRule[];
}

export interface EventItem {
  id: string;
  title: string;
  organizer: string;
  date: string;
  time: string;
  location: string;
  online: boolean;
  description: string;
  tickets: TicketTier[];
  paymentOptions: string[];
  globalPayment: boolean;
  attendance: number;
  status: "upcoming" | "live" | "concluded" | "cancelled";
  rsvp: "yes" | "no" | "maybe" | null;
  map: { x: number; y: number };
  kind?: EventKind;
  /** fundraising campaign attached to a fundraiser-kind event */
  fundraising?: {
    goal: number;
    raised: number;
    donorCount: number;
    ends: string;
    recipient: string;
    allowAnonymous: boolean;
    tiers?: FundraisingTier[];
    donations: EventDonation[];
  };
  lat?: number;
  lng?: number;
  /** detail page content */
  category?: string;
  agenda?: { time: string; title: string; note?: string }[];
  attendees?: string[];
  organizerId?: string;
  /** Governance meeting authority when this event is a town hall or public sitting. */
  meetingId?: string;
  /** Shared community room link for a town hall or online event. */
  meetingUrl?: string;
  whatToBring?: string[];
  /** live town-hall questions and answers; kept on the canonical event record */
  questions?: EventQuestion[];
}

export interface MentorshipOffer {
  id: string;
  mentorId: string;
  subject: string;
  requirement: string;
  areas: string[];
  slots: number;
  taken: number;
  attachment?: string;
  status: "open" | "full" | "closed";
}

/* ---------------- Points / Gamification ---------------- */

export interface PointRule {
  id: string;
  hook: string;
  event: string;
  points: number;
  active: boolean;
  scope: string;
}

export interface PointLogEntry {
  id: string;
  memberId: string;
  hook: string;
  points: number;
  date: string;
  object: string;
}

/* ---------------- Documents ---------------- */

export interface DocumentItem {
  id: string;
  name: string;
  kind: "PDF" | "DOCX" | "XLSX" | "ZIP";
  category: string;
  size: string;
  updated: string;
  access: "Public" | "Members only" | "Admins only";
  masked: boolean;
  downloads: number;
  hue: number;
  /** owner — documents shown on the member profile "Documents" tab */
  ownerId?: string;
  /** where it came from: uploaded by the member or an association record */
  origin?: "association" | "member" | "admin";
}

/* ---------------- Messaging & calls ---------------- */

export type MessageKind = "text" | "voice" | "file" | "call-note" | "offer" | "job-card" | "image" | "shared";

/** one emoji reaction + the member ids who used it (Slack / WhatsApp style) */
export interface ChatReaction {
  emoji: string;
  memberIds: string[];
}

export interface ChatMessage {
  id: string;
  /** "me" = the signed-in persona; otherwise the sender's member id */
  fromId: string;
  text: string;
  at: string;
  day: "Today" | "Yesterday" | string;
  kind?: MessageKind;
  /** for kind=shared: any platform object attached to the message */
  shared?: SharedRef;
  /** for kind=voice: seconds */
  seconds?: number;
  /** for kind=file: name + size */
  file?: { name: string; size: string };
  /** for kind=image: uploaded image (data URL) + caption */
  image?: { url: string; caption?: string };
  /** for kind=call-note: the call summary */
  call?: { kind: "voice" | "video"; duration: string; missed?: boolean };
  /** for kind=offer: Fiverr-style service offer */
  offer?: ChatOffer;
  /** for kind=job-card: shared job */
  jobId?: string;
  /** emoji reactions — any message kind can carry them */
  reactions?: ChatReaction[];
  /** Slack-style thread: replies live on the parent message */
  threadReplies?: ChatMessage[];
  /** ids of members who have replied in the thread (avatars row) */
  threadParticipants?: string[];
  /** pinned by anyone in the conversation */
  pinned?: boolean;
  /** saved-for-later (Slack "Save for later" / WhatsApp star) */
  starred?: boolean;
  /** soft-deleted — renders as a tombstone */
  deleted?: boolean;
  /** edited afterwards (shows “edited”) */
  edited?: boolean;
  /** member ids @-mentioned in the text */
  mentions?: string[];
  /** system / event messages (“Priya added Rui”) render centered */
  system?: boolean;
  /** forwarded from another conversation */
  forwardedFrom?: string;
  read?: boolean;
}

/** Any object that can be shared into a chat / feed / post — "support for all objects" */
export type SharedKind =
  | "member" | "job" | "event" | "group" | "company" | "article"
  | "committee" | "document" | "form" | "product" | "cause" | "channel";

export interface SharedRef {
  kind: SharedKind;
  id: string;
  /** optional sender note shown above the card */
  note?: string;
}

export interface ChatOffer {
  title: string;
  description: string;
  amount: number;
  currency: string;
  days: number;
  status: "pending" | "accepted" | "declined";
  /** optional object the offer is tied to (job id, group id…) */
  refId?: string;
}

/* ---- unified conversation model: DMs (LinkedIn), groups (WhatsApp), channels (Slack) ---- */

export type ConversationType = "dm" | "group" | "channel";
export type ChannelVisibility = "public" | "private";

/** channel directory categories (Slack “Browse channels” topics) */
export type ChannelCategory =
  | "Official" | "Community" | "Careers" | "Events" | "Class years" | "Causes" | "Interests" | "Marketplace" | "Chapters" | "Mentorship";

export interface Conversation {
  id: string;
  /** the other party (a member id) — DMs only */
  memberId?: string;
  /** what kind of conversation this is */
  type?: ConversationType;
  /** provenance — where the conversation started (each object can chat) */
  context?: { label: string; to?: string };
  messages: ChatMessage[];
  unread: number;
  pinned?: boolean;
  typing?: boolean;
  /** for groups: which member is typing right now */
  typingWho?: string;
  /** connects the thread into the current persona member id */
  mine?: boolean;

  /* ---- group & channel fields ---- */
  /** display name (group title or channel name without #) */
  title?: string;
  /** avatar colour hue */
  hue?: number;
  /** short description shown under the title / in the directory */
  description?: string;
  /** live topic line (Slack channel topic / WhatsApp group “about”) */
  topic?: string;
  /** participants (member ids, excluding “me”; me is implied when joined) */
  memberIds?: string[];
  /** group admins (can edit info, remove members, post in announcement groups) */
  adminIds?: string[];
  /** channels: public shows in the topics directory; private is invite-only */
  visibility?: ChannelVisibility;
  /** channels: directory category */
  category?: ChannelCategory;
  /** who created it (member id) */
  createdById?: string;
  /** when it was created */
  createdAt?: string;
  /** WhatsApp announcement group — only admins can post */
  announcement?: boolean;
  /** muted — no badges/toasts, list row shows a bell-off chip */
  muted?: boolean;
  /** archived — hidden from the main list, kept under “Archived” */
  archived?: boolean;
  /** channels the current member has NOT joined — browsable in the directory */
  joined?: boolean;
  /** group invite code (WhatsApp-style join link) */
  inviteCode?: string;
  /** messages-per-minute cap (Slack slow mode) — display only */
  slowMode?: boolean;
  /** linked website group (/network/groups) — this chat IS that group's room */
  groupId?: string;
}

export type CallKind = "voice" | "video";
export type CallPhase = "outgoing" | "incoming" | "active" | "ended";

export interface ActiveCall {
  memberId: string;
  kind: CallKind;
  phase: CallPhase;
  /** epoch ms — set when the call connects */
  connectedAt?: number;
  muted?: boolean;
  cameraOff?: boolean;
  /* ---- group huddle (WhatsApp group call / Slack huddle) ---- */
  /** when set, this is a group/channel huddle instead of a 1:1 call */
  convoId?: string;
  /** huddle title (group / channel name) */
  title?: string;
  /** huddle hue for theming */
  hue?: number;
  /** who is in the huddle (member ids, joined progressively) */
  participantIds?: string[];
  /** total members who could join */
  potentialCount?: number;
}

/* ---------------- Feed / Social ---------------- */

export interface FeedItem {
  id: string;
  kind: "post" | "job" | "event" | "member-joined" | "position" | "poll";
  authorId: string;
  date: string;
  text?: string;
  /** optional uploaded image (data URL) */
  image?: string;
  contentId?: string;
  eventId?: string;
  jobId?: string;
  likes: number;
  comments: number;
  liked?: boolean;
  poll?: { question: string; options: { label: string; votes: number }[]; voted?: number };
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  date: string;
  read: boolean;
  kind: "reply" | "publish" | "membership" | "mention" | "digest" | "job" | "governance" | "payment" | "rewards";
  hue: number;
}

export interface ActivityLogEntry {
  id: string;
  memberId: string;
  action: string;
  object: string;
  date: string;
  ip: string;
}

export interface ProfileVisit {
  id: string;
  memberId: string;
  visitedAt: string;
  count: number;
}

export interface ContactRequest {
  id: string;
  fromId: string;
  toId: string;
  kind: "message" | "vc" | "contact";
  note: string;
  date: string;
  status: "pending" | "accepted" | "declined";
}

/* ---------------- Forms (advanced builder) ---------------- */

export type FieldType =
  | "text" | "email" | "phone" | "textarea" | "number" | "date" | "url"
  | "select" | "radio" | "checkbox" | "checkbox-group"
  | "consent" | "file" | "rating" | "scale"
  | "autosuggest" | "object"
  | "repeater" | "heading" | "divider";

export type FieldWidth = "full" | "half" | "third";

/** Advanced visibility: show this field only when rules pass. */
export type FieldCondition = ConditionGroup;

/** Datasources an autosuggest / object field can draw from. */
export type FormDatasource = "members" | "companies" | "jobs" | "events" | "groups" | "cities";

export interface FieldSource {
  /** Autosuggest / object picker datasource. */
  datasource?: FormDatasource;
  /** Auto-populate from the signed-in member profile (property key). */
  autofill?: string;
  /** Write the answer into a linked object property on submission. */
  linkObject?: { kind: FormDatasource; property: string; id?: string };
}

export interface FormFieldDef {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  placeholder?: string;
  help?: string;
  options?: string[];
  default?: string;
  width: FieldWidth;
  conditional?: FieldCondition;
  /** Child fields for repeaters. */
  fields?: FormFieldDef[];
  repeater?: { min: number; max: number; addLabel: string; itemLabel: string };
  source?: FieldSource;
  /** Validation. */
  min?: number;
  max?: number;
  pattern?: string;
  patternHint?: string;
  /** Render control. */
  variant?: "default" | "line" | "box";
  rows?: number;
  hidden?: boolean;
  adminOnly?: boolean;
}

export interface FormPage {
  id: string;
  title: string;
  description?: string;
  fields: FormFieldDef[];
}

export interface FormSettings {
  successTitle: string;
  successBody: string;
  submitLabel: string;
  visibility: "public" | "members";
  requireSignIn: boolean;
  oneResponsePerMember: boolean;
  responseLimit?: number;
  closesAt?: string;
  notifyEmail: string;
  theme: "clean" | "boxed" | "conversational";
  progressBar: boolean;
}

export interface FormSubmission {
  id: string;
  date: string;
  memberId?: string;
  name: string;
  email: string;
  status: "new" | "read";
  summary: string;
  values: Record<string, string>;
}

export interface FormDef {
  id: string;
  title: string;
  description?: string;
  status: "published" | "draft" | "closed";
  responses: number;
  updated: string;
  pages: FormPage[];
  settings: FormSettings;
  submissions: FormSubmission[];
}

/** Blank page / field factories used by the builder. */
export function newFormPage(index: number): FormPage {
  return { id: `p-${Date.now()}-${index}`, title: `Page ${index}`, description: "", fields: [] };
}

export function newFormField(type: FieldType, index: number): FormFieldDef {
  const base: FormFieldDef = { id: `ff-${Date.now()}-${index}`, type, label: `New ${type} field`, required: false, width: "full" };
  if (type === "select" || type === "radio" || type === "checkbox-group") base.options = ["Option 1", "Option 2"];
  if (type === "repeater") {
    base.label = "Repeater group";
    base.repeater = { min: 1, max: 5, addLabel: "Add another", itemLabel: "Entry" };
    base.fields = [{ id: `ff-${Date.now()}-${index}-1`, type: "text", label: "Item name", required: false, width: "half" }];
  }
  if (type === "heading") { base.label = "Section heading"; base.required = false; }
  if (type === "divider") base.label = "Divider";
  if (type === "scale") { base.min = 1; base.max = 5; }
  if (type === "rating") base.max = 5;
  if (type === "autosuggest") base.source = { datasource: "members" };
  if (type === "object") base.source = { datasource: "members", linkObject: { kind: "members", property: "name" } };
  return base;
}

/* ---------------- Extensions / Ops ---------------- */

export interface Extension {
  id: string;
  family: "plugin" | "theme" | "locale";
  name: string;
  description: string;
  version: string;
  installedVersion?: string;
  inventory: "available" | "coming-soon" | "deprecated";
  networkAvailable: boolean;
  siteState: "active" | "inactive" | "not-installed" | "update" | "error";
  hasSettings: boolean;
  updateVersion?: string;
  issue?: string;
  coverage?: number;
  navContribution?: string;
}

export type TaskStatus = "pending" | "running" | "retrying" | "failed" | "completed";

export interface Task {
  id: string;
  type: string;
  label: string;
  status: TaskStatus;
  queue: string;
  attempts: number;
  maxAttempts: number;
  scheduled: string;
  updated: string;
  lastError?: string;
  detail?: string;
  worker?: string;
}

/* ---------------- Connections (LinkedIn degrees) ---------------- */

export interface Connection {
  id: string;
  aId: string;
  bId: string;
  status: "accepted";
  since: string;
  note?: string;
}

export interface ConnectionInvitation {
  id: string;
  fromId: string;
  toId: string;
  note: string;
  sentAt: string;
  status: "pending" | "accepted" | "declined" | "withdrawn";
}

export type ConnectionDegree = 1 | 2 | 3;

/* ---------------- Contact book ---------------- */

export interface ContactBookEntry {
  id: string;
  memberId?: string;
  name: string;
  headline: string;
  org: string;
  email: string;
  phone: string;
  city: string;
  /** where the contact came from */
  source: "connection" | "card-qr" | "manual" | "webmail";
  tags: string[];
  favorite: boolean;
  addedAt: string;
}

/* ---------------- Rewards / achievements ---------------- */

export type RewardLevelKey = "bronze" | "silver" | "gold" | "platinum" | "founders";

export interface RewardLevel {
  key: RewardLevelKey;
  label: string;
  min: number;
  color: string;
  perks: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  category: "Profile" | "Community" | "Network" | "Contribution" | "Career";
  icon: string; // lucide icon name mapped in UI
  /** how much of the goal is done (0..goal) — computed live by a rule function key */
  rule: string;
  goal: number;
  points: number;
  hue: number;
}

export interface RewardItem {
  id: string;
  name: string;
  cost: number;
  kind: "voucher" | "merch" | "ticket" | "donation" | "perk";
  description: string;
  stock: number | "unlimited";
  hue: number;
}

/* ---------------- Invoices & payments ---------------- */

export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "void";

export interface InvoiceLine {
  label: string;
  qty: number;
  unit: number;
}

export interface Invoice {
  id: string;
  number: string;
  memberId: string;
  issued: string;
  due: string;
  lines: InvoiceLine[];
  taxRate: number;
  status: InvoiceStatus;
  /** what this invoice is for */
  purpose: string;
  kind: "membership" | "event-ticket" | "shop" | "donation" | "fee";
  method?: string;
  txnId?: string;
}

export interface PaymentMethod {
  id: string;
  kind: "Card" | "bKash" | "Nagad" | "Bank transfer" | "Cash";
  label: string;
  detail: string;
  isDefault: boolean;
}

/* ---------------- Job alerts ---------------- */

export interface JobAlert {
  id: string;
  memberId: string;
  name: string;
  keywords: string[];
  frequency: "instant" | "daily" | "weekly";
  channels: NotifChannel[];
  active: boolean;
  created: string;
  lastMatch?: string;
}

/* ---------------- Notification preferences (BuddyBoss-style) ---------------- */

export type NotifChannel = "in-app" | "push" | "sms" | "email" | "whatsapp";

export type NotifCategory =
  | "mentions" | "messages" | "connections" | "jobs" | "events" | "groups"
  | "governance" | "payments" | "rewards" | "digest";

export type NotificationPrefMap = Record<NotifCategory, Record<NotifChannel, boolean>>;

/* ---------------- Webmail ---------------- */

export interface WebmailAddress { name: string; email: string }

export interface WebmailMessage {
  id: string;
  from: WebmailAddress;
  to: WebmailAddress[];
  cc?: WebmailAddress[];
  subject: string;
  body: string;
  date: string;
  read: boolean;
  starred: boolean;
  folder: "inbox" | "sent" | "archive" | "trash";
  attachments?: { name: string; size: string }[];
  threadId: string;
}

/* ---------------- Articles (LinkedIn-style publishing) ---------------- */

export type ArticleBlockKind = "p" | "h" | "quote" | "li" | "img";

export interface ArticleBlock {
  id: string;
  kind: ArticleBlockKind;
  text?: string;
  /** for kind=img: image url (data URL or gradient seed) */
  url?: string;
  caption?: string;
}

export interface Article {
  id: string;
  authorId: string;
  title: string;
  excerpt: string;
  /** uploaded cover (data URL); falls back to a deterministic gradient */
  coverUrl?: string;
  body: ArticleBlock[];
  tags: string[];
  status: "published" | "draft";
  publishedAt: string;
  readMinutes: number;
  likes: number;
  liked?: boolean;
  comments: { id: string; authorId: string; text: string; at: string }[];
  topic: string;
  featured?: boolean;
}

/* ---------------- Support & feedback ---------------- */

export type TicketCategory = "Account" | "Payments" | "Membership" | "Technical" | "Abuse" | "Other";
export type TicketPriority = "low" | "normal" | "high" | "urgent";
export type TicketStatus = "open" | "pending" | "resolved" | "closed";

export interface TicketMessage {
  id: string;
  fromId: string; // member id or "staff"
  staff?: boolean;
  text: string;
  at: string;
}

export interface SupportTicket {
  id: string;
  ref: string;
  memberId: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  openedAt: string;
  updatedAt: string;
  /** object the ticket is about (job/event/invoice…) */
  about?: SharedRef;
  messages: TicketMessage[];
  assignedTo?: string;
}

export type FeedbackStatus = "received" | "planned" | "in-review" | "shipped" | "declined";

export interface FeedbackEntry {
  id: string;
  memberId: string;
  kind: "idea" | "issue" | "praise";
  title: string;
  body: string;
  rating?: number; // 1..5 for kind=praise/issue
  status: FeedbackStatus;
  votes: number;
  voted?: boolean;
  date: string;
  staffNote?: string;
}

export interface FaqItem {
  id: string;
  category: "Account" | "Membership" | "Payments" | "Privacy" | "Community";
  q: string;
  a: string;
  helpful: number;
  link?: { label: string; to: string };
}

/* ---------------- Saved items (My items) ---------------- */

export interface SavedItem {
  id: string;
  memberId: string;
  kind: SharedKind;
  refId: string;
  savedAt: string;
}

/* ---------------- Public website: results & leaderboard ---------------- */

export interface BatchResultRow {
  batch: string;
  year: string;
  /** seats per department shorthand (CSE/EEE/CE/ME/BBA) */
  seats: Record<string, number>;
  total: number;
  graduated: number | "ongoing";
  retakes: number | "—";
  rate: string;
}

export interface TopperRow {
  rank: number;
  batch: string;
  name: string;
  dept: string;
  cgpa: number;
}

export interface LeaderboardVote {
  memberId: string; // voter
  targetId: string; // alumni voted for
  year: string;
}

export interface AwardShowcase {
  id: string;
  category: "Academic" | "Professional" | "Entrepreneur" | "Organisation";
  memberId: string;
  summary: string;
  metric: string;
  year: string;
}

/* ---------------- Public website content ---------------- */

export interface Cause {
  id: string;
  title: string;
  goal: number;
  raised: number;
  donors: number;
  deadline: string;
  description: string;
  hue: number;
  category: string;
}

export interface PartnerItem {
  id: string;
  name: string;
  tier: "Professional" | "Corporate" | "Founding";
  since: string;
  hue: number;
}

export interface SiteStat { label: string; value: string; hint: string }

/* ---------------- Campus database & BUTEX results sync (admin-only pipeline) ---------------- */

export interface Campus {
  id: string;
  name: string;
  shortName: string;
  code: string;
  district: string;
  students: number;
  batches: string[];
  hue: number;
  active: boolean;
}

export type ResultSource = "butex-sync" | "manual" | "campus-registry";

export interface CourseGrade {
  code: string;
  title: string;
  credits: number;
  grade: string;
  point: number;
}

export interface SemesterRecord {
  id: string;
  level: string;
  term: string;
  year: string;
  gpa: number;
  courses: CourseGrade[];
}

export interface ResultRecord {
  id: string;
  rollNo: string;
  name: string;
  campusId: string;
  batch: string;
  dept: string;
  prog: string;
  cgpa: number;
  semesters: SemesterRecord[];
  graduated: boolean;
  gradYear?: string;
  retakes: number;
  publishedAt: string;
  lastSyncId?: string;
  source: ResultSource;
  verified: boolean;
}

export type SyncStatus = "queued" | "ocr" | "parsed" | "review" | "committed" | "failed";

export interface ParsedResultRow {
  rollNo: string;
  name: string;
  dept: string;
  cgpa: number;
  semester: string;
  gpa: number;
  courses: number;
  status: "new" | "update" | "conflict";
  note?: string;
}

export interface SyncRun {
  id: string;
  source: "pdf" | "portal";
  file: { name: string; pages: number; sizeKb: number };
  campusId: string;
  batch: string;
  dept: string;
  status: SyncStatus;
  progress: number;
  rowsFound: number;
  rowsNew: number;
  rowsUpdated: number;
  rowsConflict: number;
  startedAt: string;
  durationSec: number;
  by: string;
  parsed: ParsedResultRow[];
  committedAt?: string;
  error?: string;
}

export interface RegistrationCheck {
  rollNo: string;
  campusId: string;
  found: boolean;
  nameMatch: boolean;
  name?: string;
  batch?: string;
  dept?: string;
  cgpa?: number;
  graduated?: boolean;
  checkedAt: string;
  method: "campus-db" | "manual-review";
}

export interface ButexSourceDoc {
  id: string;
  label: string;
  kind: "result-sheet" | "transcript" | "notice";
  term: string;
  pages: number;
  rows: number;
  status: "awaiting" | "synced";
}


/* ---------------- Courses (network learning) ---------------- */

export type CourseLevel = "Beginner" | "Intermediate" | "Advanced";

export interface CourseLesson {
  id: string;
  title: string;
  minutes: number;
  kind: "video" | "reading" | "quiz" | "assignment";
  free?: boolean;
}

export interface CourseModule {
  id: string;
  title: string;
  lessons: CourseLesson[];
}

export interface Course {
  id: string;
  title: string;
  subtitle: string;
  instructorId: string;
  category: string;
  level: CourseLevel;
  description: string;
  outcomes: string[];
  prerequisites: string[];
  modules: CourseModule[];
  price: number; // BDT; 0 = free
  pointsPrice: number; // points alternative (0 = not redeemable by points)
  durationMinutes: number;
  enrolled: number;
  rating: number;
  ratingCount: number;
  status: "published" | "draft" | "archived";
  updated: string;
  hue: number;
  tags: string[];
  certificate: boolean;
}

export interface CourseEnrollment {
  courseId: string;
  memberId: string;
  enrolled: string;
  completedLessons: string[];
  status: "active" | "completed";
  certificateId?: string;
}

/* ---------------- Games & quizzes (play & earn points) ---------------- */

export type GameKind = "quiz" | "memory" | "word" | "reaction" | "typing" | "trivia" | "chess";

export interface GameDef {
  id: string;
  title: string;
  kind: GameKind;
  description: string;
  category: string; // Alumni trivia, Brain, Skill, Skill duels
  difficulty: "Easy" | "Medium" | "Hard";
  pointsPerPlay: number;
  pointsCap: number; // max earn per day
  plays: number;
  likes: number;
  hue: number;
  status: "live" | "soon";
}

/** A member-submitted game or quiz idea — reviewed in the games admin. */
export interface GameIdea {
  id: string;
  title: string;
  kind: GameKind;
  category: string;
  description: string;
  submittedById: string;
  date: string;
  status: "new" | "approved" | "declined";
}

/** PC opponent levels for duels — also used when an alumni match is not found. */
export type PcLevel = "casual" | "sharp" | "master";

export interface GamePlayLog {
  id: string;
  gameId: string;
  memberId: string;
  score: number;
  pointsEarned: number;
  date: string;
}

export interface GameLeaderEntry {
  memberId: string;
  gameId?: string;
  score: number;
}

/* ---------------- Ads (revenue) ---------------- */

export type AdPlacement = "feed-top" | "sidebar" | "events" | "jobs" | "directory" | "public-hero" | "public-mid" | "public-footer" | "messages";

export interface AdCampaign {
  id: string;
  advertiser: string;
  title: string;
  body: string;
  cta: string;
  ctaTarget: string; // internal route
  placement: AdPlacement;
  hue: number;
  emoji: string;
  impressions: number;
  clicks: number;
  cpm: number; // cost per 1,000 impressions (BDT)
  budget: number;
  spent: number;
  starts: string;
  ends: string;
  status: "active" | "paused" | "ended" | "draft";
  audience: string;
}

/* ---------------- AI assistant (points-metered) ---------------- */

export interface AiChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  streaming?: boolean;
  date: string;
  error?: boolean;
  seconds?: number;
}

export interface AiUsageEntry {
  id: string;
  memberId: string;
  kind: "chat" | "summary" | "draft";
  pointsCost: number;
  date: string;
  note: string;
}

/* ---------------- Cart / checkout (unified across modules) ---------------- */

export type CartKind = "product" | "ticket" | "course" | "donation" | "membership";

export interface CartLine {
  key: string; // unique line key
  kind: CartKind;
  refId: string; // product / event / course id
  label: string;
  sub?: string;
  unit: number; // BDT; donation lines set their amount as unit
  qty: number;
  hue?: number;
  emoji?: string;
  seller?: string; // organiser / shop
}
