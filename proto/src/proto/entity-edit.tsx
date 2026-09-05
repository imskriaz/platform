"use client";

import React, { useState } from "react";
import { Save } from "lucide-react";
import { Btn, Field, Modal, Select, TextInput, Textarea, Toggle } from "./ui";

/**
 * Generic schema-driven edit modal for admin tables.
 * Every admin entry can "open in modal to edit" — the schema lists the fields,
 * the draft is keyed per entity (remount on entity change), and onSave receives
 * a Partial<T> to patch the live store.
 */

export interface EditFieldDef<T> {
  key: keyof T & string;
  label: string;
  type?: "text" | "number" | "textarea" | "select" | "toggle";
  options?: readonly string[];
  placeholder?: string;
  hint?: string;
  required?: boolean;
  /** span both grid columns */
  wide?: boolean;
}

export function EntityEditModal<T extends { id: string }>({ entity, title, description, fields, onClose, onSave }:
  {
    entity: T | null;
    title: string;
    description?: string;
    fields: EditFieldDef<T>[];
    onClose: () => void;
    onSave: (patch: Partial<T>) => void;
  }) {
  if (!entity) return null;
  return (
    <Modal open={!!entity} onClose={onClose} title={title} description={description} size="md"
      footer={<>
        <Btn variant="quiet" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" icon={<Save size={14} aria-hidden />} form="entity-edit-form" type="submit">Save changes</Btn>
      </>}>
      <EditForm key={entity.id} entity={entity} fields={fields} onSubmit={(patch) => { onSave(patch); onClose(); }} />
    </Modal>
  );
}

function EditForm<T extends { id: string }>({ entity, fields, onSubmit }: {
  entity: T;
  fields: EditFieldDef<T>[];
  onSubmit: (patch: Partial<T>) => void;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => {
    const d: Record<string, unknown> = {};
    fields.forEach((f) => {
      const v = entity[f.key as keyof T];
      /* array fields (tags/skills) edit as comma-separated text */
      d[f.key] = Array.isArray(v) ? v.join(", ") : v;
    });
    return d;
  });
  const set = (k: string, v: unknown) => setDraft((prev) => ({ ...prev, [k]: v }));

  const missing = fields.filter((f) => f.required && (draft[f.key] === "" || draft[f.key] === undefined || draft[f.key] === null));

  return (
    <form id="entity-edit-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      if (missing.length > 0) return;
      const patch: Record<string, unknown> = {};
      fields.forEach((f) => {
        const v = draft[f.key];
        const orig = entity[f.key as keyof T];
        if (Array.isArray(orig)) {
          patch[f.key] = String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        } else {
          patch[f.key] = f.type === "number" ? (v === "" || v === undefined ? undefined : Number(v)) : v;
        }
      });
      onSubmit(patch as Partial<T>);
    }}>
      {fields.map((f) => {
        const span = f.wide ? "sm:col-span-2" : undefined;
        const fid = `ef-${entity.id}-${f.key}`;
        if (f.type === "toggle") {
          return (
            <Field key={f.key} label={f.label} hint={f.hint} required={f.required} className={span}>
              <Toggle checked={!!draft[f.key]} label={f.label} onChange={(v) => set(f.key, v)} />
            </Field>
          );
        }
        if (f.type === "select" && f.options) {
          return (
            <Field key={f.key} label={f.label} hint={f.hint} required={f.required} className={span} htmlFor={fid}>
              <Select id={fid} value={String(draft[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)}>
                {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </Select>
            </Field>
          );
        }
        if (f.type === "textarea") {
          return (
            <Field key={f.key} label={f.label} hint={f.hint} required={f.required} className={span} htmlFor={fid}>
              <Textarea id={fid} rows={3} value={String(draft[f.key] ?? "")} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />
            </Field>
          );
        }
        return (
          <Field key={f.key} label={f.label} hint={f.hint} required={f.required} className={span} htmlFor={fid}>
            <TextInput id={fid} type={f.type === "number" ? "number" : "text"} value={String(draft[f.key] ?? "")} placeholder={f.placeholder}
              onChange={(e) => set(f.key, e.target.value)} />
          </Field>
        );
      })}
      {missing.length > 0 && <p className="text-[12.5px] text-[var(--st-danger)] sm:col-span-2">Fill the required fields to save.</p>}
    </form>
  );
}
