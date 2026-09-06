import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("./meeting-contract.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { canManageMeeting, normalizeMeetingUrl, validateMeetingDraft } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const draft = {
  committeeId: "", title: "Community planning", date: "2026-09-10", time: "19:00",
  location: "Online", agenda: ["Open discussion"], quorum: 1,
};
const committee = {
  id: "committee", title: "Committee", type: "Standing", category: "Standing", scope: "Site",
  starting: "2026-01-01", ending: "2026-12-31", context: "", status: "active",
  members: [{ memberId: "active", active: true, position: "Member", since: "2026-01-01" },
    { memberId: "inactive", active: false, position: "Member", since: "2026-01-01" }],
};

test("optional room links normalize HTTPS and preserve meeting identifiers", () => {
  assert.equal(normalizeMeetingUrl(" \n "), undefined);
  assert.equal(normalizeMeetingUrl("  https://MEET.example.org/room?code=123#join  "), "https://meet.example.org/room?code=123#join");
});

test("room links reject non-HTTPS, credentials, malformed URLs and control characters", () => {
  for (const value of ["http://meet.example.org", "javascript:alert(1)", "//meet.example.org", "/meeting/one",
    "https://", "https://user:pass@meet.example.org", "https://user@meet.example.org",
    "https://meet.example.org/room name", "https://meet.example.org/room\nnext", "https://meet.example.org/\u007f"]) {
    assert.throws(() => normalizeMeetingUrl(value), /HTTPS/, value);
  }
});

test("room links enforce a bounded URL length", () => {
  const prefix = "https://meet.example.org/";
  assert.equal(normalizeMeetingUrl(prefix + "a".repeat(2048 - prefix.length))?.length, 2048);
  assert.throws(() => normalizeMeetingUrl(prefix + "a".repeat(2049 - prefix.length)), /HTTPS/);
});

test("community meeting management requires its organizer or an authenticated administrator", () => {
  const meeting = { committeeId: "", organizerId: "organizer" };
  assert.equal(canManageMeeting(meeting, "organizer", "member", [committee]), true);
  assert.equal(canManageMeeting(meeting, "other", "member", [committee]), false);
  assert.equal(canManageMeeting(meeting, "organizer", "visitor", [committee]), false);
  assert.equal(canManageMeeting(meeting, null, "platform-admin", [committee]), false);
  assert.equal(canManageMeeting(meeting, undefined, "member", [committee]), false);
  for (const persona of ["site-admin", "network-admin", "platform-admin"]) {
    assert.equal(canManageMeeting(meeting, "admin", persona, [committee]), true);
  }
});

test("committee access requires active membership in the matching active committee", () => {
  const meeting = { committeeId: "committee" };
  assert.equal(canManageMeeting(meeting, "active", "member", [committee]), true);
  assert.equal(canManageMeeting(meeting, "inactive", "member", [committee]), false);
  assert.equal(canManageMeeting(meeting, "outsider", "hr", [committee]), false);
  assert.equal(canManageMeeting({ committeeId: "other" }, "active", "member", [committee]), false);
  assert.equal(canManageMeeting(meeting, "active", "member", [{ ...committee, status: "concluded" }]), false);
});

test("draft normalization preserves input and removes blank agenda entries and optional values", () => {
  const input = { ...draft, title: " Planning ", date: " 2026-09-10 ", time: " 19:00 ", location: " Online ",
    committeeId: " committee ", eventId: " event ", meetingUrl: " https://MEET.example.org/room ", agenda: [" First ", " ", " Second "] };
  const copy = structuredClone(input);
  assert.deepEqual(validateMeetingDraft(input), { ...draft, title: "Planning", committeeId: "committee", eventId: "event",
    meetingUrl: "https://meet.example.org/room", agenda: ["First", "Second"] });
  assert.deepEqual(input, copy);
  assert.equal(validateMeetingDraft({ ...draft, eventId: " ", meetingUrl: " " }).eventId, undefined);
});

test("draft validation rejects absent or overlong fields and invalid quorum", () => {
  for (const patch of [{ title: " " }, { title: "a".repeat(161) }, { date: "not a date" }, { date: "" },
    { time: "" }, { time: "a".repeat(81) }, { location: " " }, { location: "a".repeat(241) },
    { quorum: 0 }, { quorum: 10001 }, { quorum: 1.5 }, { quorum: Number.NaN },
    { agenda: Array(51).fill("item") }, { agenda: ["a".repeat(1001)] }, { meetingUrl: "http://meet.example.org" }]) {
    assert.throws(() => validateMeetingDraft({ ...draft, ...patch }), Error);
  }
  assert.doesNotThrow(() => validateMeetingDraft({ ...draft, title: "a".repeat(160), time: "a".repeat(80),
    location: "a".repeat(240), quorum: 10000, agenda: Array(50).fill("a".repeat(1000)) }));
});
