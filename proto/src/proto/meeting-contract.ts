import type { Committee, Meeting, Persona } from "./types";

export type MeetingDraft = Pick<Meeting, "committeeId" | "title" | "date" | "time" | "location" | "agenda" | "quorum" | "eventId" | "meetingUrl">;

export function normalizeMeetingUrl(value: string): string | undefined {
  const clean = value.trim();
  if (!clean) return undefined;
  if (clean.length > 2048 || /[\u0000-\u0020\u007f]/.test(clean)) throw new Error("Enter a valid HTTPS meeting link.");
  try {
    const url = new URL(clean);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) throw new Error();
    return url.href;
  } catch {
    throw new Error("Enter a valid HTTPS meeting link without embedded sign-in details.");
  }
}

export function canManageMeeting(meeting: Pick<Meeting, "organizerId" | "committeeId">, memberId: string | null | undefined, persona: Persona, committees: Committee[]): boolean {
  if (!memberId || persona === "visitor") return false;
  return persona === "site-admin" || persona === "network-admin" || persona === "platform-admin"
    || meeting.organizerId === memberId
    || committees.some((committee) => committee.id === meeting.committeeId && committee.status === "active" && committee.members.some((member) => member.memberId === memberId && member.active));
}

export function validateMeetingDraft(draft: MeetingDraft): MeetingDraft {
  const title = draft.title.trim();
  const date = draft.date.trim();
  const time = draft.time.trim();
  const location = draft.location.trim();
  if (!title || title.length > 160) throw new Error("Enter a meeting title of up to 160 characters.");
  if (!date || date.length > 40 || Number.isNaN(Date.parse(date))) throw new Error("Choose a valid meeting date.");
  if (!time || time.length > 80) throw new Error("Enter a meeting time of up to 80 characters.");
  if (!location || location.length > 240) throw new Error("Enter a meeting location of up to 240 characters.");
  if (!Number.isInteger(draft.quorum) || draft.quorum < 1 || draft.quorum > 10000) throw new Error("Quorum must be between 1 and 10,000.");
  if (draft.agenda.length > 50 || draft.agenda.some((item) => item.length > 1000)) throw new Error("Keep the agenda to 50 items of up to 1,000 characters each.");
  return { ...draft, committeeId: draft.committeeId.trim(), eventId: draft.eventId?.trim() || undefined, title, date, time, location, agenda: draft.agenda.map((item) => item.trim()).filter(Boolean), meetingUrl: normalizeMeetingUrl(draft.meetingUrl ?? "") };
}
