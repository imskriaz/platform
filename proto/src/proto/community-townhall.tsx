"use client";

import React, { useState } from "react";
import { Calendar, MessageSquare, Plus, ThumbsUp } from "lucide-react";
import { useApp } from "./store";
import { Avatar, Btn, Card, EmptyState, Field, Modal, PageHead, Pill, Select, StatusPill, TextInput, Textarea } from "./ui";
import { MeetingLinkControls } from "./meeting-controls";
import { canManageMeeting, normalizeMeetingUrl } from "./meeting-contract";

export function ScheduleMeetingDialog({ onClose }: { onClose: () => void }) {
  const { currentMember, signedIn, persona, committeeList, eventList, meetingList, createMeeting, navigate, toast } = useApp();
  const [draft, setDraft] = useState({ title: "", committeeId: "", eventId: "", date: "", time: "", location: "", meetingUrl: "", agenda: "" });
  const [error, setError] = useState("");
  const committees = committeeList.filter((committee) => canManageMeeting({ committeeId: committee.id }, currentMember?.id, persona, committeeList));
  const events = eventList.filter((event) => !meetingList.some((meeting) => meeting.eventId === event.id) && (event.organizerId === currentMember?.id || persona.endsWith("-admin")));
  const set = (field: keyof typeof draft, value: string) => setDraft((previous) => ({ ...previous, [field]: value }));
  return <Modal open onClose={onClose} title="Create meeting link" description="Schedule a community meeting and get a page to share. A video room link is optional." footer={<><Btn variant="quiet" onClick={onClose}>Cancel</Btn><Btn variant="primary" type="submit" form="schedule-community-meeting" disabled={!signedIn}>Create meeting</Btn></>}>
    <form id="schedule-community-meeting" className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      try {
        const room = normalizeMeetingUrl(draft.meetingUrl);
        const id = createMeeting({ title: draft.title.trim(), committeeId: draft.committeeId, eventId: draft.eventId || undefined, date: draft.date, time: draft.time, location: draft.location.trim() || (room ? "Online" : "To be confirmed"), agenda: draft.agenda.split("\n").map((line) => line.trim()).filter(Boolean), quorum: 1, meetingUrl: room });
        toast("success", "Meeting created. Copy its link to invite the community.");
        navigate("/governance/meeting/" + id + "?tab=overview");
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create the meeting."); }
    }}>
      <Field label="Meeting title" htmlFor="meeting-title" required className="sm:col-span-2"><TextInput id="meeting-title" required maxLength={160} value={draft.title} onChange={(event) => set("title", event.target.value)} /></Field>
      <Field label="Date" htmlFor="meeting-date" required><TextInput id="meeting-date" type="date" required value={draft.date} onChange={(event) => set("date", event.target.value)} /></Field>
      <Field label="Time" htmlFor="meeting-time" required><TextInput id="meeting-time" type="time" required value={draft.time} onChange={(event) => set("time", event.target.value)} /></Field>
      <Field label="Hosted by" htmlFor="meeting-committee"><Select id="meeting-committee" value={draft.committeeId} onChange={(event) => set("committeeId", event.target.value)}><option value="">Community</option>{committees.map((committee) => <option key={committee.id} value={committee.id}>{committee.title}</option>)}</Select></Field>
      <Field label="Linked event" htmlFor="meeting-event"><Select id="meeting-event" value={draft.eventId} onChange={(event) => set("eventId", event.target.value)}><option value="">No event</option>{events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}</Select></Field>
      <Field label="Location" htmlFor="meeting-location" className="sm:col-span-2"><TextInput id="meeting-location" maxLength={240} value={draft.location} onChange={(event) => set("location", event.target.value)} placeholder="Venue or online" /></Field>
      <Field label="Room URL" htmlFor="meeting-room" hint="Paste an existing HTTPS video meeting link, or add one later." className="sm:col-span-2"><TextInput id="meeting-room" maxLength={2048} value={draft.meetingUrl} onChange={(event) => set("meetingUrl", event.target.value)} placeholder="https://…" /></Field>
      <Field label="Agenda" htmlFor="meeting-agenda" hint="One topic per line" className="sm:col-span-2"><Textarea id="meeting-agenda" rows={3} maxLength={4000} value={draft.agenda} onChange={(event) => set("agenda", event.target.value)} /></Field>
      {error && <p role="alert" className="text-sm text-[var(--st-danger)] sm:col-span-2">{error}</p>}
    </form>
  </Modal>;
}

/** The town hall is the Governance landing workspace, using existing community records. */
export function CommunityTownHall() {
  const { signedIn, currentMember, feedItems, memberList, meetingList, electionList, navigate, query, addFeedPost, toggleLike, toast } = useApp();
  const [message, setMessage] = useState("");
  const [limit, setLimit] = useState(8);
  const mine = query.view === "mine";
  const posts = mine ? feedItems.filter((post) => post.authorId === currentMember?.id) : feedItems;
  const upcoming = meetingList.filter((meeting) => meeting.status === "upcoming" || meeting.status === "live");
  return <>
    <PageHead title="Town hall" description="Your association's shared space to meet, ask questions and take part." action={<Btn variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => navigate(signedIn ? "/governance?tab=activity&new=meeting" : "/login")}>Create meeting link</Btn>} />
    <div className="grid min-w-0 gap-[var(--st-comp-gap)] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section aria-label="Community activity" className="flex min-w-0 flex-col gap-[var(--st-comp-gap)]">
        <Card>
          {signedIn ? <form onSubmit={(event) => {
            event.preventDefault();
            const text = message.trim();
            if (!text) return;
            try {
              addFeedPost(text);
              setMessage(""); toast("success", "Update shared with the community");
            } catch (reason) { toast("info", reason instanceof Error ? reason.message : "Could not share your update."); }
          }}>
            <Field label="Share with the community" htmlFor="town-hall-post"><Textarea id="town-hall-post" rows={2} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Share an update, ask a question or invite people to meet…" /></Field>
            <div className="mt-2 flex justify-end"><Btn type="submit" variant="primary" size="sm" disabled={!message.trim()}>Share update</Btn></div>
          </form> : <EmptyState title="Join the conversation" body="Sign in to share an update, create a meeting and respond to your community." action={<Btn variant="primary" onClick={() => navigate("/login")}>Sign in</Btn>} />}
        </Card>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Community activity</h2><Select aria-label="Activity filter" className="!w-auto" value={mine ? "mine" : "all"} onChange={(event) => { setLimit(8); navigate("/governance?tab=activity&view=" + event.target.value); }}><option value="all">Everyone</option><option value="mine">My updates</option></Select></div>
        {posts.slice(0, limit).map((post) => {
          const author = memberList.find((member) => member.id === post.authorId);
          const to = post.eventId ? "/events/" + post.eventId : post.jobId ? "/jobs/" + post.jobId : post.contentId ? "/post/" + post.contentId : "/post/" + post.id;
          return <Card key={post.id} className="min-w-0">
            <div className="flex items-center gap-3"><Avatar name={author?.name ?? "Member"} hue={author?.hue ?? 140} size={32} /><div className="min-w-0 flex-1"><button type="button" className="font-semibold text-[var(--st-link)]" onClick={() => navigate("/member/" + post.authorId)}>{author?.name ?? "Member"}</button><p className="text-sm text-[var(--st-muted)]">{post.date}</p></div><Pill tone="muted">{post.kind === "member-joined" ? "New member" : post.kind}</Pill></div>
            <p className="my-3 whitespace-pre-wrap break-words text-[var(--st-text-2)]">{post.text ?? post.poll?.question ?? "A community update"}</p>
            <div className="flex flex-wrap gap-2"><Btn size="sm" variant="quiet" aria-pressed={!!post.liked} icon={<ThumbsUp size={14} aria-hidden />} onClick={() => signedIn ? toggleLike(post.id) : navigate("/login")}>{post.likes} likes</Btn><Btn size="sm" variant="quiet" icon={<MessageSquare size={14} aria-hidden />} onClick={() => navigate(to)}>Open update</Btn></div>
          </Card>;
        })}
        {!posts.length && <EmptyState title={mine ? "No updates from you yet" : "No community updates yet"} body="Share a question or invite members to your next meeting." />}
        {posts.length > limit && <Btn variant="secondary" onClick={() => setLimit((count) => count + 8)}>Load more updates</Btn>}
      </section>
      <aside className="flex min-w-0 flex-col gap-[var(--st-comp-gap)]" aria-label="Association meetings and services">
        <Card><div className="flex items-center justify-between gap-2"><h2 className="font-bold">Meet here</h2><Calendar size={18} aria-hidden /></div>
          <div className="mt-3 flex flex-col gap-4">{upcoming.slice(0,4).map((meeting) => <article key={meeting.id} className="border-t border-[var(--st-border)] pt-3 first:border-0 first:pt-0">
            <div className="mb-2 flex flex-wrap gap-2"><StatusPill status={meeting.status} />{meeting.eventId && <Pill tone="muted">Linked event</Pill>}</div>
            <button type="button" className="text-left font-semibold text-[var(--st-link)]" onClick={() => navigate("/governance/meeting/" + meeting.id)}>{meeting.title}</button><p className="my-2 text-sm text-[var(--st-muted)]">{meeting.date} · {meeting.time}</p>
            <MeetingLinkControls meetingId={meeting.id} />
          </article>)}</div>
          {!upcoming.length && <EmptyState title="No upcoming meetings" body="Create a meeting to bring the community together." />}
          <Btn className="mt-3" variant="quiet" onClick={() => navigate("/governance?tab=directory&view=meetings")}>All meetings</Btn>
        </Card>
        <Card><h2 className="mb-3 font-bold">Association desk</h2><nav aria-label="Association services" className="flex flex-col items-start gap-2">
          {[["My service & attendance","/governance?tab=mine"],["Committees","/governance?tab=directory&view=committees"],["Elections & votes","/governance?tab=directory&view=elections"],["Reports & finance","/governance?tab=records&view=reports"],["Fundraising campaigns","/fundraising"],["Events calendar","/events"],["Community groups","/network/groups"],["Documents","/documents"]].map(([label,to]) => <Btn key={to} variant="quiet" size="sm" onClick={() => navigate(to)}>{label}</Btn>)}
        </nav></Card>
        {electionList.some((election) => election.status === "open") && <Card><h2 className="font-bold">Have your say</h2>{electionList.filter((election) => election.status === "open").map((election) => <Btn key={election.id} className="mt-2" variant="quiet" onClick={() => navigate("/governance/election/" + election.id)}>{election.title}</Btn>)}</Card>}
      </aside>
    </div>
  </>;
}
