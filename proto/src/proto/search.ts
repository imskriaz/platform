import type { Company, Course, DocumentItem, EventItem, GameDef, Group, Job, Member, ReportItem } from "./types";
import {
  companies, content, courses, documents, events, games, groups, jobs, memberReports as staticReports, members,
} from "./data";

/* Point-ranked search across every entity type.
   Final score = match score + standing (community points / trust signals) − report penalties.
   Active reports subtract ranking points, so flagged members rank BELOW cleaner matches. */

export type HitKind = "member" | "company" | "job" | "course" | "group" | "event" | "document" | "post" | "game";

export interface SearchHit {
  kind: HitKind;
  id: string;
  title: string;
  sub: string;
  score: number;      // final ranking score
  match: number;      // how well the query matched
  standing: number;   // points / trust component
  penalty: number;    // active-report penalty (negative points)
  rating?: number;    // member rating (1..5)
  reports?: number;   // count of ACTIVE reports
  hue: number;
  to: string;         // hash route
}

export const KIND_LABELS: Record<HitKind, string> = {
  member: "People",
  company: "Pages",
  job: "Jobs",
  course: "Courses",
  group: "Groups",
  event: "Events",
  document: "Documents",
  post: "Posts",
  game: "Games",
};

const KIND_ORDER: HitKind[] = ["member", "company", "job", "course", "group", "event", "document", "post", "game"];

/* ---------------- match scoring ---------------- */

function matchScore(q: string, title: string, subtext: string, extra?: string): number {
  if (!q) return 0;
  const t = title.toLowerCase();
  const needle = q.toLowerCase().trim();
  if (!needle) return 0;
  if (t === needle) return 100;
  if (t.startsWith(needle)) return 84;
  const words = t.split(/\s+/);
  if (words.some((w) => w.startsWith(needle))) return 68;
  if (t.includes(needle)) return 54;
  if (subtext.toLowerCase().includes(needle)) return 36;
  if (extra && extra.toLowerCase().includes(needle)) return 24;
  return 0;
}

/* ---------------- trust & standing ---------------- */

export function activeReportsFor(memberId: string, reports: ReportItem[] = staticReports) {
  return reports.filter((r) => r.memberId === memberId && r.status === "active");
}

function memberStanding(m: Member) {
  const rating = m.rating ?? 0;
  return Math.round(m.points / 10 + rating * 4 + (m.membershipStatus === "active" ? 4 : 0));
}

function companyStanding(c: Company) {
  const base = Math.round(c.associatedMembers / 5);
  const status = c.status === "verified" ? 14 : c.status === "pending" ? -10 : 0;
  const kindBonus = c.kind === "institute" ? 10 : 0;
  return base + status + kindBonus;
}

/* ---------------- entity hit builders ---------------- */

function memberHit(m: Member, q: string, reports: ReportItem[]): SearchHit | null {
  const match = matchScore(q, m.name, `${m.headline} ${m.company} ${m.city} ${m.batch} ${m.dept}`, m.skills.join(" "));
  if (q && match === 0) return null;
  const active = activeReportsFor(m.id, reports);
  const penalty = active.reduce((s, r) => s + r.pointsPenalty, 0);
  const standing = memberStanding(m);
  return {
    kind: "member", id: m.id, title: m.name, sub: m.headline,
    score: match + standing - penalty, match, standing, penalty,
    rating: m.rating, reports: active.length || undefined, hue: m.hue,
    to: `/member/${m.id}`,
  };
}

function companyHit(c: Company, q: string): SearchHit | null {
  const match = matchScore(q, c.name, `${c.categories.join(" ")} ${c.city} ${c.contactPerson} ${c.contactPosition} ${c.kind}`, c.description);
  if (q && match === 0) return null;
  const standing = companyStanding(c);
  const kindLabel = c.kind === "institute" ? "Academic institute"
    : c.kind === "vendor" ? "Transaction party"
    : c.kind === "public-figure" ? "Public figure"
    : c.kind === "community" ? "Community"
    : c.kind === "brand" ? "Brand"
    : c.categories[0] ?? "Business";
  return {
    kind: "company", id: c.id, title: c.name, sub: `${kindLabel} · ${c.city}`,
    score: match + standing, match, standing, penalty: 0, hue: c.hue,
    to: `/pages/${c.id}`,
  };
}

function jobHit(j: Job, q: string): SearchHit | null {
  const company = companies.find((c) => c.id === j.companyId);
  const match = matchScore(q, j.subject, `${j.designation} ${company?.name ?? ""} ${j.location} ${j.industry}`, j.skills.join(" "));
  if (q && match === 0) return null;
  const status = j.status === "open" ? 12 : j.status === "closing-soon" ? 7 : 0;
  const standing = status + Math.min(j.applications, 50) / 5;
  return {
    kind: "job", id: j.id, title: j.subject,
    sub: `${company?.name ?? ""} · ${j.location} · ${j.experienceLevel} ${j.jobType}`,
    score: Math.round(match + standing), match, standing: Math.round(standing), penalty: 0,
    hue: company?.hue ?? 200, to: `/jobs/${j.id}`,
  };
}

function groupHit(g: Group, q: string): SearchHit | null {
  const match = matchScore(q, g.name, `${g.category} ${g.privacy}`, g.description);
  if (q && match === 0) return null;
  const standing = Math.round(g.members / 50 + (g.joined ? 5 : 0) + (g.activity === "Very active" ? 6 : 2));
  return {
    kind: "group", id: g.id, title: g.name, sub: `${g.category} · ${g.members.toLocaleString()} members · ${g.privacy}`,
    score: match + standing, match, standing, penalty: 0, hue: g.hue,
    to: "/network/groups",
  };
}

function eventHit(e: EventItem, q: string): SearchHit | null {
  const match = matchScore(q, e.title, `${e.organizer} ${e.location} ${e.description}`);
  if (q && match === 0) return null;
  const status = e.status === "upcoming" ? 10 : 0;
  const standing = status + e.attendance / 50;
  return {
    kind: "event", id: e.id, title: e.title, sub: `${e.date} · ${e.online ? "Online" : e.location}`,
    score: Math.round(match + standing), match, standing: Math.round(standing), penalty: 0,
    hue: 260, to: "/events",
  };
}

function documentHit(d: DocumentItem, q: string): SearchHit | null {
  const match = matchScore(q, d.name, `${d.category} ${d.kind}`);
  if (q && match === 0) return null;
  const standing = Math.round(d.downloads / 10);
  return {
    kind: "document", id: d.id, title: d.name, sub: `${d.category} · ${d.kind} · ${d.size} · ${d.access}`,
    score: match + standing, match, standing, penalty: 0, hue: 30, to: `/documents/${d.id}`,
  };
}

function postHit(c: (typeof content)[number], q: string): SearchHit | null {
  if (c.status !== "published") return null;
  const match = matchScore(q, c.title, c.excerpt, c.tags.join(" "));
  if (q && match === 0) return null;
  const standing = Math.min(Math.round(c.views / 100), 12);
  return {
    kind: "post", id: c.id, title: c.title, sub: c.excerpt.slice(0, 90),
    score: match + standing, match, standing, penalty: 0, hue: 320, to: `/post/${c.id}`,
  };
}

function courseHit(c: Course, q: string): SearchHit | null {
  const match = matchScore(q, c.title, `${c.subtitle} ${c.category} ${c.level} ${c.tags.join(" ")}`, c.description);
  if (q && match === 0) return null;
  const standing = Math.round(c.enrolled / 20 + c.rating * 4);
  return {
    kind: "course", id: c.id, title: c.title, sub: `${c.category} · ${c.level} · ${c.enrolled.toLocaleString()} learners`,
    score: Math.round(match + standing), match, standing, penalty: 0, hue: c.hue,
    to: `/courses/${c.id}`,
  };
}

function gameHit(g: GameDef, q: string): SearchHit | null {
  const match = matchScore(q, g.title, `${g.category} ${g.kind} ${g.description}`);
  if (q && match === 0) return null;
  const standing = Math.round(g.plays / 30 + g.likes / 20);
  return {
    kind: "game", id: g.id, title: g.title, sub: `${g.category} · +${g.pointsPerPlay} pts/play`,
    score: Math.round(match + standing), match, standing, penalty: 0, hue: g.hue,
    to: "/games",
  };
}

/* ---------------- public API ---------------- */

export function searchAll(q: string, reports: ReportItem[] = staticReports): SearchHit[] {
  const hits = [
    ...members.filter((m) => m.status !== "pending").map((m) => memberHit(m, q, reports)),
    ...companies.map((c) => companyHit(c, q)),
    ...jobs.map((j) => jobHit(j, q)),
    ...courses.map((c) => courseHit(c, q)),
    ...groups.map((g) => groupHit(g, q)),
    ...events.map((e) => eventHit(e, q)),
    ...documents.map((d) => documentHit(d, q)),
    ...content.map((c) => postHit(c, q)),
    ...games.map((g) => gameHit(g, q)),
  ].filter((h): h is SearchHit => h !== null);
  return hits.sort((a, b) => b.score - a.score);
}

/** When the user just clicks search with an empty box, show the best of each category. */
export function suggestedHits(reports: ReportItem[] = staticReports): SearchHit[] {
  return searchAll("", reports).sort((a, b) => b.score - a.score);
}

export function groupByKind(hits: SearchHit[]): { kind: HitKind; label: string; hits: SearchHit[] }[] {
  return KIND_ORDER
    .map((kind) => ({ kind, label: KIND_LABELS[kind], hits: hits.filter((h) => h.kind === kind) }))
    .filter((g) => g.hits.length > 0);
}

export function hitKindIcon(kind: HitKind): string {
  switch (kind) {
    case "member": return "M";
    case "company": return "C";
    case "job": return "J";
    case "course": return "K";
    case "group": return "G";
    case "event": return "E";
    case "document": return "D";
    case "post": return "P";
    case "game": return "A";
  }
}
