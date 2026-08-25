'use client';

import {
  flattenFields,
  type FieldDefinition,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValueMap,
} from '@alumnicommons/field';
import {
  Button,
  AdminSchemaForm,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@alumnicommons/ui';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { AdminPageHeader } from '@/components/admin-v2/AdminPageHeader';
import { AdminScreenMeta } from '@/components/admin-v2/AdminScreenMeta';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { FieldSchemaBuilder } from '@/components/fields/FieldSchemaBuilder';
import { FormApiError } from './api';
import { useAdminForm, useAdminForms, useUpdateForm } from './hooks';
import { formSlug, formStatusLabel } from './model';
import type { FormDefinition, FormStatus, UpdateFormInput } from './types';

type EditorSection = 'edit' | 'settings' | 'confirmations';

export function FormEditorWorkspace({ formId }: { formId: string }) {
  const router = useRouter();
  const siteHref = useSiteHref();
  const query = useAdminForm(formId);
  const formsQuery = useAdminForms({ limit: 100, offset: 0 });
  const update = useUpdateForm({ onSuccess: (saved) => { setDraft(saved); setReviewOpen(false); } });
  const [draft, setDraft] = useState<FormDefinition>();
  const [section, setSection] = useState<EditorSection>('edit');
  const [reviewOpen, setReviewOpen] = useState(false);

  useEffect(() => {
    if (query.data && !draft) setDraft(query.data);
  }, [draft, query.data]);

  const dirty = Boolean(draft && query.data && !sameForm(draft, query.data));
  const publishing = draft?.status === 'published' && query.data?.status !== 'published';
  const publishReady = Boolean(draft && flattenFields(draft.schema.groups as FieldGroupDefinition[]).length > 0);
  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved form changes?');

  const save = () => {
    if (!draft) return;
    update.mutate({ formId, input: updateInput(draft) });
  };

  const switchForm = (nextFormId: string) => {
    if (nextFormId === formId) return;
    if (dirty && !window.confirm('Discard your unsaved form changes?')) return;
    router.push(siteHref(`/admin/forms/${encodeURIComponent(nextFormId)}`));
  };

  if (query.isLoading || (!draft && !query.error)) {
    return <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5"><p className="border border-[var(--border-strong)] bg-white py-12 text-center text-[13px] text-[var(--text-secondary)]" role="status">Loading form…</p></main>;
  }
  if (query.error || !draft) {
    return <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5"><ErrorState title="Form unavailable" onRetry={() => query.refetch()} /></main>;
  }
  const formOptions = formsQuery.data?.items.some((form) => form.id === formId)
    ? formsQuery.data.items
    : [{ id: formId, name: draft.name }, ...(formsQuery.data?.items ?? [])];

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="Build the form, review its public wording, then publish it when it is ready to accept responses." />
      <div className="mb-1 flex min-w-0 items-center gap-2 text-[12px]">
        <label htmlFor="form-switcher" className="font-semibold text-[var(--text-secondary)]">Form</label>
        <select
          id="form-switcher"
          className="h-8 min-w-0 max-w-sm border border-[var(--border-strong)] bg-white px-2 text-[13px] font-semibold focus:border-[#2271b1] focus:outline-none focus:ring-1 focus:ring-[#2271b1]"
          value={formId}
          onChange={(event) => switchForm(event.target.value)}
        >
          {formOptions.map((form) => <option key={form.id} value={form.id}>{form.name}</option>)}
        </select>
        <Link href="/admin/forms" className="shrink-0 text-[#2271b1] hover:underline">All forms</Link>
      </div>
      <AdminPageHeader
        title="Edit form"
        action={<Button size="sm" className="rounded-none" disabled={!dirty || update.isPending || (publishing && !publishReady)} onClick={() => publishing ? setReviewOpen(true) : save()}>{update.isPending ? 'Saving…' : publishing ? 'Review and publish' : 'Save changes'}</Button>}
      />

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <div className="flex items-center gap-2"><StatusBadge status={draft.status} /><span className="text-[var(--text-secondary)]">/forms/{draft.slug}</span></div>
        {draft.status === 'published' && <Link href={`/forms/${draft.slug}`} className="min-h-9 py-2 text-[var(--teal-700)] hover:underline">View form</Link>}
      </div>
      <MutationNotice error={update.error} success={update.isSuccess} dirty={dirty} />
      {publishing && !publishReady && <p className="mb-2 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-[13px] text-amber-950" role="status">Add at least one field before publishing this form.</p>}

      <Tabs value={section} onValueChange={(next) => setSection(next as EditorSection)}>
        <div className="mb-2 flex min-w-0 items-end border-b border-[var(--border-strong)] bg-[#f6f7f7]">
        <TabsList aria-label="Form editor" className="min-w-0 flex-1 border-0 bg-transparent">
          <TabsTrigger value="edit">Edit</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="confirmations">Confirmations</TabsTrigger>
        </TabsList>
        <Link href={`/admin/forms/${formId}/submissions`} className="inline-flex min-h-11 shrink-0 items-center border-l border-[var(--border)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:bg-white hover:text-[#2271b1] sm:min-h-9">Entries</Link>
        </div>
        <TabsContent value="edit" className="max-w-full overflow-x-auto">
          <FieldSchemaBuilder
            definition={draft.schema as FieldSchemaDefinition}
            mode="definition"
            schemaLabel="Form"
            onChange={(schema) => { update.reset(); setDraft((current) => current ? { ...current, schema: schema as FormDefinition['schema'] } : current); }}
          />
        </TabsContent>
        <TabsContent value="settings"><FormSettings draft={draft} onChange={(next) => { update.reset(); setDraft(next); }} /></TabsContent>
        <TabsContent value="confirmations"><FormConfirmations draft={draft} onChange={(next) => { update.reset(); setDraft(next); }} /></TabsContent>
      </Tabs>

      <PublishDialog open={reviewOpen} pending={update.isPending} draft={draft} onOpenChange={setReviewOpen} onConfirm={save} />
    </main>
  );
}

function FormConfirmations({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  return (
    <section className="max-w-2xl border border-[var(--border-strong)] bg-white p-4" aria-labelledby="form-confirmations-heading">
      <h2 id="form-confirmations-heading" className="text-base font-semibold">Default confirmation</h2>
      <p className="mt-1 text-[13px] text-[var(--text-secondary)]">Shown after a response is accepted.</p>
      <label htmlFor="form-confirmation-message" className="mt-4 block text-[13px] font-semibold">Message</label>
      <textarea
        id="form-confirmation-message"
        className="mt-1 min-h-28 w-full border border-[var(--border-strong)] bg-white px-3 py-2 text-[14px] focus:border-[#2271b1] focus:outline-none focus:ring-1 focus:ring-[#2271b1]"
        value={draft.confirmation_message}
        onChange={(event) => onChange({ ...draft, confirmation_message: event.target.value })}
      />
    </section>
  );
}

function FormSettings({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  return (
    <section className="max-w-2xl border border-[var(--border-strong)] bg-white p-4 sm:p-5" aria-labelledby="form-settings-heading">
      <h2 id="form-settings-heading" className="text-base font-semibold">Form settings</h2>
      <AdminSchemaForm
        schema={formSettingsSchema}
        values={formSettingsValues(draft)}
        onValuesChange={(values) => onChange(formFromSettingsValues(draft, values))}
      />
    </section>
  );
}

function PublishDialog({ open, pending, draft, onOpenChange, onConfirm }: { open: boolean; pending: boolean; draft: FormDefinition; onOpenChange: (open: boolean) => void; onConfirm: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader><DialogTitle>Publish {draft.name}?</DialogTitle><DialogDescription>Signed-in members with the form link will be able to submit responses.</DialogDescription></DialogHeader>
        <DialogBody><dl className="grid grid-cols-2 gap-3 text-center"><Summary label="Sections" value={draft.schema.groups.length} /><Summary label="Address" value={`/forms/${draft.slug}`} /></dl></DialogBody>
        <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Keep editing</Button><Button type="button" disabled={pending} onClick={onConfirm}>{pending ? 'Publishing…' : 'Publish form'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0 border border-slate-200 bg-slate-50 p-3"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 truncate text-sm font-semibold text-slate-950">{value}</dd></div>;
}

function MutationNotice({ error, success, dirty }: { error: Error | null; success: boolean; dirty: boolean }) {
  if (error) {
    const message = error instanceof FormApiError && error.status === 409 ? 'This form changed elsewhere. Your draft is preserved; reload and compare before saving again.' : 'The form could not be saved. Check the details and try again.';
    return <p className="mb-2 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-900" role="alert">{message}</p>;
  }
  if (success && !dirty) return <p className="mb-2 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900" role="status">Form saved.</p>;
  if (dirty) return <p className="mb-2 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-[13px] text-amber-950" role="status">Unsaved form changes.</p>;
  return null;
}

function StatusBadge({ status }: { status: FormStatus }) {
  return <span className="inline-flex rounded-full border border-[var(--border-strong)] bg-white px-2 py-1 text-xs font-semibold">{formStatusLabel(status)}</span>;
}

function updateInput(form: FormDefinition): UpdateFormInput {
  return {
    revision: form.revision,
    name: form.name.trim(),
    slug: formSlug(form.slug),
    status: form.status,
    description: form.description.trim(),
    submit_label: form.submit_label.trim(),
    confirmation_message: form.confirmation_message.trim(),
    schema: form.schema,
  };
}

function sameForm(left: FormDefinition, right: FormDefinition): boolean {
  return JSON.stringify(updateInput(left)) === JSON.stringify(updateInput(right));
}

const formSettingsSchema: FieldSchemaDefinition = {
  context_key: 'admin.form.settings',
  schema_key: 'form-settings',
  revision: '1',
  groups: [{
    key: 'settings',
    label: 'Form settings',
    description: '',
    sort_order: 0,
    groups: [],
    fields: [
      settingsField('name', 'Name', 'text_input', 'text', 0),
      settingsField('slug', 'Address', 'text_input', 'text', 1, 'The public form address, without spaces.'),
      settingsField('description', 'Description', 'textarea', 'textarea', 2),
      settingsField('submit_label', 'Submit button', 'text_input', 'text', 3, 'The action label shown to members.'),
      {
        ...settingsField('status', 'Status', 'select', 'select', 4),
        options: { type: 'entries', entries: [{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }, { value: 'archived', label: 'Archived' }] },
      },
    ],
  }],
};

function settingsField(
  key: string,
  label: string,
  renderType: FieldDefinition['general']['render_type'],
  fieldType: FieldDefinition['field_type'],
  sortOrder: number,
  description = '',
): FieldDefinition {
  return {
    key,
    field_type: fieldType,
    value_kind: fieldType === 'select' ? 'text' : 'text',
    sort_order: sortOrder,
    general: {
      label,
      render_type: renderType,
      description,
      placeholder: '',
      description_placement: 'after',
      size: 'medium',
      label_visibility: 'visible',
      width: 12,
      break_before: false,
    },
    input: {
      required: key === 'name' || key === 'slug',
      mask: '',
      read_only: false,
      password: false,
      edit_lock: 'none',
      redact: false,
      moderation: false,
      remove_field: false,
    },
    conditions: [],
    visibility: [],
  };
}

function formSettingsValues(draft: FormDefinition): FieldValueMap {
  return {
    name: draft.name,
    slug: draft.slug,
    description: draft.description,
    submit_label: draft.submit_label,
    status: draft.status,
  };
}

function formFromSettingsValues(draft: FormDefinition, values: FieldValueMap): FormDefinition {
  const text = (key: string, fallback: string): string => typeof values[key] === 'string' ? values[key] : fallback;
  return {
    ...draft,
    name: text('name', draft.name),
    slug: formSlug(text('slug', draft.slug)),
    description: text('description', draft.description),
    submit_label: text('submit_label', draft.submit_label),
    status: text('status', draft.status) as FormStatus,
  };
}
