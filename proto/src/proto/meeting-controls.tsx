"use client";

import React, { useId, useState } from "react";
import { Copy, Link2, Video } from "lucide-react";
import { useApp } from "./store";
import { Btn, Field, Modal, TextInput } from "./ui";
import { canManageMeeting, normalizeMeetingUrl } from "./meeting-contract";

/** One room-link control for the hub, meeting detail and linked event. */
export function MeetingLinkControls({ meetingId }: { meetingId: string }) {
  const { meetingList, committeeList, currentMember, persona, signedIn, patchMeeting, toast } = useApp();
  const meeting = meetingList.find((item) => item.id === meetingId);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const formId = useId();
  if (!meeting) return null;
  const canManage = signedIn && canManageMeeting(meeting, currentMember?.id, persona, committeeList);
  const ended = meeting.status === "concluded" || meeting.status === "cancelled";
  let roomUrl: string | undefined;
  try { roomUrl = normalizeMeetingUrl(meeting.meetingUrl ?? ""); } catch { /* Unsafe imported links cannot open. */ }
  const copy = async () => {
    try {
      const link = new URL(window.location.href);
      link.hash = "/governance/meeting/" + meeting.id;
      await navigator.clipboard.writeText(link.href);
      toast("success", "Meeting page link copied");
    } catch { toast("info", "Could not copy the link. Open the meeting page and copy its address."); }
  };
  return <div className="flex flex-wrap items-center gap-2">
    {roomUrl && signedIn && !ended && <a href={roomUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[var(--st-ctl-h)] items-center gap-2 rounded-[var(--st-radius-ctl)] bg-[var(--st-accent)] px-3 text-sm font-semibold text-[var(--st-accent-contrast)]"><Video size={14} aria-hidden />Open meeting</a>}
    {canManage && !ended && <Btn size="sm" variant="secondary" icon={<Link2 size={14} aria-hidden />} onClick={() => { setValue(meeting.meetingUrl ?? ""); setError(""); setEditing(true); }}>{roomUrl ? "Edit room link" : "Add room link"}</Btn>}
    <Btn size="sm" variant="quiet" icon={<Copy size={14} aria-hidden />} onClick={() => void copy()}>Copy meeting link</Btn>
    {!roomUrl && !canManage && !ended && <span className="text-sm text-[var(--st-muted)]">Room link awaiting host</span>}
    <Modal open={editing} onClose={() => setEditing(false)} title="Meeting room link" description="Paste the HTTPS link from your video meeting provider. Members can open it from this meeting." size="sm" footer={<><Btn variant="quiet" onClick={() => setEditing(false)}>Cancel</Btn><Btn variant="primary" type="submit" form={formId}>Save room link</Btn></>}>
      <form id={formId} onSubmit={(event) => {
        event.preventDefault();
        try {
          patchMeeting(meeting.id, { meetingUrl: normalizeMeetingUrl(value) });
          setEditing(false);
          toast("success", value.trim() ? "Meeting room link saved" : "Meeting room link removed");
        } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the room link."); }
      }}>
        <Field label="Room URL" htmlFor={formId + "-url"} hint="Leave blank to remove the room link.">
          <TextInput id={formId + "-url"} value={value} onChange={(event) => setValue(event.target.value)} maxLength={2048} placeholder="https://…" aria-invalid={!!error} aria-describedby={error ? formId + "-error" : undefined} />
        </Field>
        {error && <p id={formId + "-error"} role="alert" className="mt-2 text-sm text-[var(--st-danger)]">{error}</p>}
      </form>
    </Modal>
  </div>;
}
