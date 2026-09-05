"use client";

import React, { useState } from "react";
import { Archive, Eye, Pencil, Settings, Sparkles } from "lucide-react";
import { useApp } from "./store";
import { Btn, IconButton, Menu, MenuItem } from "./ui";
import { EntityEditModal, type EditFieldDef } from "./entity-edit";

/* ============================================================
   Object settings — every tabbed entity (company, group, event,
   course, job) carries a settings gear in its header. Owners
   and admins manage it HERE, in the frontend — no detour into
   the admin console for everyday edits.
   ============================================================ */

type Entity = { id: string } & Record<string, unknown>;

const FIELDS: Record<string, EditFieldDef<Entity>[]> = {
  company: [
    { key: "name", label: "Company name", required: true },
    { key: "contactPerson", label: "Main contact" },
    { key: "description", label: "About", type: "textarea", wide: true },
    { key: "city", label: "City" },
    { key: "phone", label: "Phone" },
    { key: "website", label: "Website" },
    { key: "status", label: "Verification", type: "select", options: ["verified", "pending", "unverified"] },
  ],
  group: [
    { key: "name", label: "Group name", required: true },
    { key: "category", label: "Category" },
    { key: "description", label: "Description", type: "textarea", wide: true },
    { key: "privacy", label: "Privacy", type: "select", options: ["Public", "Members only"] },
    { key: "status", label: "Status", type: "select", options: ["active", "paused", "archived"] },
  ],
  event: [
    { key: "title", label: "Event title", required: true },
    { key: "location", label: "Location" },
    { key: "description", label: "Description", type: "textarea", wide: true },
    { key: "date", label: "Date" },
    { key: "time", label: "Time" },
    { key: "status", label: "Status", type: "select", options: ["upcoming", "live", "concluded", "cancelled"] },
  ],
  course: [
    { key: "title", label: "Course title", required: true },
    { key: "category", label: "Category" },
    { key: "description", label: "Description", type: "textarea", wide: true },
    { key: "price", label: "Price (BDT)", type: "number" },
    { key: "level", label: "Level", type: "select", options: ["Beginner", "Intermediate", "Advanced"] },
    { key: "status", label: "Status", type: "select", options: ["published", "draft", "archived"] },
  ],
  job: [
    { key: "subject", label: "Role title", required: true },
    { key: "deadline", label: "Deadline" },
    { key: "description", label: "Description", type: "textarea", wide: true },
    { key: "jobType", label: "Type", type: "select", options: ["Full-time", "Part-time", "Contract", "Internship"] },
    { key: "status", label: "Status", type: "select", options: ["open", "closing-soon", "closed"] },
  ],
};

const TITLES: Record<string, string> = {
  company: "Company settings",
  group: "Group settings",
  event: "Event settings",
  course: "Course settings",
  job: "Role settings",
};

export function ObjectSettingsGear<T extends { id: string }>({ kind, entity, canManage, onPatch, label }: {
  kind: keyof typeof FIELDS;
  entity: T | null;
  canManage: boolean;
  onPatch: (patch: Partial<T>) => void;
  label?: string;
}) {
  const { toast } = useApp();
  const [editOpen, setEditOpen] = useState(false);
  if (!entity || !canManage) return null;

  const fields = FIELDS[kind] as unknown as EditFieldDef<T>[];
  const statusField = fields.find((f) => f.key === "status");
  const currentStatus = String((entity as Record<string, unknown>).status ?? "");
  const pauseValue =
    kind === "event" ? "concluded" :
    kind === "job" ? "closed" :
    kind === "course" ? "archived" : "archived";
  const liveValue =
    kind === "event" ? "upcoming" :
    kind === "job" ? "open" :
    kind === "course" ? "published" : "active";

  return (
    <>
      <Menu align="end" width={230} trigger={
        <IconButton label={label ?? "Settings — manage this page"}><Settings size={16} aria-hidden /></IconButton>
      }>
        {(close) => (<>
          <MenuItem icon={<Pencil size={14} />} onClick={() => { setEditOpen(true); close(); }}>Edit details</MenuItem>
          {statusField && currentStatus !== pauseValue && (
            <MenuItem icon={<Archive size={14} />} onClick={() => { onPatch({ status: pauseValue } as unknown as Partial<T>); toast("info", `Status set to ${pauseValue}`); close(); }}>
              {kind === "job" ? "Close this role" : "Pause / archive"}
            </MenuItem>
          )}
          {statusField && currentStatus === pauseValue && (
            <MenuItem icon={<Sparkles size={14} />} onClick={() => { onPatch({ status: liveValue } as unknown as Partial<T>); toast("success", `Back to ${liveValue}`); close(); }}>
              Make it live again
            </MenuItem>
          )}
          <MenuItem icon={<Eye size={14} />} onClick={() => { toast("info", "Visibility follows your member-type permissions — managed in Network settings"); close(); }}>
            Visibility info
          </MenuItem>
        </>)}
      </Menu>

      <EntityEditModal entity={entity} title={TITLES[kind] ?? "Settings"} description="Changes are live immediately — members see them on refresh."
        fields={fields}
        onClose={() => setEditOpen(false)}
        onSave={(patch) => { onPatch(patch); setEditOpen(false); toast("success", "Saved — your changes are live"); }} />
    </>
  );
}
