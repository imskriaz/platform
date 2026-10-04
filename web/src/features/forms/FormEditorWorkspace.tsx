'use client';

import {
  flattenFields,
  type FieldDefinition,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValueMap,
} from '@platform/field';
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
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsContent,
} from '@platform/ui';
import { CheckCircle2, ChevronDown, Circle, CircleAlert, FileDown, LoaderCircle, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { localizeAdminSchema, useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { FIELD_PALETTE_DRAG_TYPE, FieldSchemaBuilder } from '@/components/fields/FieldSchemaBuilder';
import { addPage } from '@/components/fields/fieldBuilderModel';
import { FormApiError } from './api';
import { useAdminForm, useAdminForms, useUpdateForm } from './hooks';
import type { FormDefinition, FormStatus, UpdateFormInput } from './types';
import { PdfExportPreview } from './PdfExportPreview';

type EditorSection = 'edit' | 'settings' | 'confirmations' | 'pdf';

const editorSections = new Set<EditorSection>(['edit', 'settings', 'confirmations', 'pdf']);

function editorSectionFromSearch(searchParams: URLSearchParams): EditorSection {
  const value = searchParams.get('section');
  return value && editorSections.has(value as EditorSection) ? value as EditorSection : 'edit';
}

export function FormEditorWorkspace({ formId }: { formId: string }) {
  const __ = useAdminTranslations();
  const navigate = useNavigate();
  const siteHref = useSiteHref();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useAdminForm(formId);
  const formsQuery = useAdminForms({ limit: 100, offset: 0 });
  const update = useUpdateForm({ onSuccess: (saved) => { setDraft(saved); setReviewOpen(false); } });
  const [draft, setDraft] = useState<FormDefinition>();
  const [section, setSectionState] = useState<EditorSection>(() => editorSectionFromSearch(searchParams));
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [activePageKey, setActivePageKey] = useState<string>();

  const setSection = (next: EditorSection) => {
    setSectionState(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'edit') params.delete('section');
    else params.set('section', next);
    setSearchParams(params);
  };

  useEffect(() => {
    setSectionState(editorSectionFromSearch(searchParams));
  }, [searchParams]);

  useEffect(() => {
    if (query.data && !draft) {
      const schema = query.data.schema.groups.length > 0
        ? query.data.schema
        : addPage(query.data.schema as FieldSchemaDefinition).schema;
      setDraft({ ...query.data, schema: schema as FormDefinition['schema'] });
    }
  }, [draft, query.data]);

  useEffect(() => {
    if (!draft?.schema.groups.length) {
      setActivePageKey(undefined);
      return;
    }
    if (!draft.schema.groups.some((group) => group.key === activePageKey)) {
      setActivePageKey(draft.schema.groups[0]?.key);
    }
  }, [activePageKey, draft]);

  const dirty = Boolean(draft && query.data && !sameForm(draft, query.data));
  const publishing = draft?.status === 'published' && query.data?.status !== 'published';
  const publishReady = Boolean(draft && flattenFields(draft.schema.groups as FieldGroupDefinition[]).length > 0);
  useUnsavedChanges(dirty && !update.isPending, __('Discard your unsaved form changes?'));

  const save = () => {
    if (!draft) return;
    update.mutate({ formId, input: updateInput(draft) });
  };

  const switchForm = (nextFormId: string) => {
    if (nextFormId === formId) return;
    navigate(siteHref(`/admin/forms/${encodeURIComponent(nextFormId)}`));
  };

  const addFormPage = () => {
    const result = addPage(draft!.schema as FieldSchemaDefinition);
    update.reset();
    setDraft((current) => current ? { ...current, schema: result.schema as FormDefinition['schema'] } : current);
    setActivePageKey(result.groupKey);
    setSection('edit');
  };

  if (query.isLoading || (!draft && !query.error)) {
    return <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5"><p className="border border-[var(--border-strong)] bg-[var(--surface)] py-12 text-center text-[13px] text-[var(--text-secondary)]" role="status">{__('Loading form…')}</p></main>;
  }
  if (query.error || !draft) {
    return <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5"><ErrorState title={__('Form unavailable')} onRetry={() => query.refetch()} /></main>;
  }
  const formOptions = formsQuery.data?.items.some((form) => form.id === formId)
    ? formsQuery.data.items
    : [{ id: formId, name: draft.name }, ...(formsQuery.data?.items ?? [])];

  return (
    <>
    <main id="admin-main" tabIndex={-1} className={`relative p-2 sm:p-3${pdfPreviewOpen ? ' print:hidden' : ''}`}>
      <Tabs value={section} onValueChange={(next) => setSection(next as EditorSection)}>
        <h1 className="sr-only">{__('Edit form')}</h1>
        <div className="sticky top-0 z-30 mb-1 flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto border border-[var(--border-strong)] bg-[var(--surface)] p-1 shadow-sm">
          <FormSwitcher formId={formId} forms={formOptions} onSelect={switchForm} />
          <span className="mx-0.5 hidden h-6 w-px bg-[var(--border)] sm:block" aria-hidden="true" />
          <PageToolbar
            activePageKey={activePageKey}
            active={section === 'edit'}
            groups={draft.schema.groups as FieldGroupDefinition[]}
            onAdd={addFormPage}
            onSelect={(pageKey) => { setActivePageKey(pageKey); setSection('edit'); }}
          />
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <SettingsMenu section={section} onSelect={setSection} />
            <Link href={`/admin/forms/${formId}/submissions`} className={toolbarItemClass(false)}>{__('Entries')}</Link>
            <Button size="sm" className="min-h-10 rounded-[2px] px-3 sm:min-h-8" disabled={!dirty || update.isPending || (publishing && !publishReady)} onClick={() => publishing ? setReviewOpen(true) : save()}>{__(update.isPending ? 'Saving…' : publishing ? 'Review and publish' : 'Save form')}</Button>
            <SaveStateIcon error={update.error} saved={update.isSuccess} dirty={dirty} saving={update.isPending} blocked={publishing && !publishReady} />
          </div>
        </div>

        <TabsContent value="edit" className="max-w-full overflow-x-auto">
          <FieldSchemaBuilder
            activePageKey={activePageKey}
            definition={draft.schema as FieldSchemaDefinition}
            mode="definition"
            schemaLabel={__('Form')}
            showPageNavigation={false}
            onActivePageChange={setActivePageKey}
            onChange={(schema) => { update.reset(); setDraft((current) => current ? { ...current, schema: schema as FormDefinition['schema'] } : current); }}
          />
        </TabsContent>
        <TabsContent value="settings"><FormSettings draft={draft} onChange={(next) => { update.reset(); setDraft(next); }} /></TabsContent>
        <TabsContent value="confirmations"><FormConfirmations draft={draft} onChange={(next) => { update.reset(); setDraft(next); }} /></TabsContent>
        <TabsContent value="pdf"><FormPdfSettings draft={draft} onPreview={() => setPdfPreviewOpen(true)} /></TabsContent>
      </Tabs>

      <PublishDialog open={reviewOpen} pending={update.isPending} draft={draft} onOpenChange={setReviewOpen} onConfirm={save} />
    </main>
    <PdfExportPreview open={pdfPreviewOpen} draft={draft} onClose={() => setPdfPreviewOpen(false)} />
    </>
  );
}

function PageToolbar({ activePageKey, active, groups, onAdd, onSelect }: { activePageKey?: string; active: boolean; groups: FieldGroupDefinition[]; onAdd: () => void; onSelect: (pageKey: string) => void }) {
  const __ = useAdminTranslations();
  return (
    <div className="flex min-w-0 max-w-full items-center overflow-x-auto" aria-label={__('Form pages')}>
      {groups.map((group) => (
        <button key={group.key} type="button" className={toolbarItemClass(active && group.key === activePageKey)} aria-current={active && group.key === activePageKey ? 'page' : undefined} onDragEnter={(event) => { if (event.dataTransfer.types.includes(FIELD_PALETTE_DRAG_TYPE)) onSelect(group.key); }} onDragOver={(event) => { if (event.dataTransfer.types.includes(FIELD_PALETTE_DRAG_TYPE)) event.preventDefault(); }} onClick={() => onSelect(group.key)}>
          {group.label || __('Page {number}', { number: group.sort_order + 1 })}
        </button>
      ))}
      <button type="button" className="grid min-h-10 min-w-10 shrink-0 place-items-center rounded-[2px] text-[var(--link)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] sm:min-h-8 sm:min-w-8" aria-label={__('Add page')} title={__('Add page')} onClick={onAdd}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function FormSwitcher({ formId, forms, onSelect }: { formId: string; forms: Array<{ id: string; name: string }>; onSelect: (formId: string) => void }) {
  const __ = useAdminTranslations();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const currentForm = forms.find((form) => form.id === formId) ?? forms[0];
  const normalizedSearch = search.trim().toLowerCase();
  const visibleForms = forms.filter((form) => form.name.toLowerCase().includes(normalizedSearch));

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setSearch(''); }}>
      <PopoverTrigger asChild>
        <button type="button" id="form-switcher" className="flex min-h-10 min-w-36 max-w-[min(20rem,60vw)] shrink-0 items-center gap-2 rounded-[2px] px-2.5 text-left text-[13px] font-semibold hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:min-h-8 sm:max-w-[min(26rem,40vw)]" aria-label={__('Switch form. Current form: {name}', { name: currentForm?.name ?? __('Untitled form') })}>
          <span className="truncate">{currentForm?.name ?? __('Untitled form')}</span>
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={5} className="w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-[2px] p-0">
        <div className="relative border-b border-[var(--border)] p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
          <Input type="search" value={search} className="h-10 rounded-[2px] pl-8 text-[13px]" placeholder={__('Search forms')} aria-label={__('Search forms')} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="max-h-64 overflow-y-auto p-1" role="listbox" aria-label={__('Forms')}>
          {visibleForms.map((form) => (
            <button key={form.id} type="button" role="option" aria-selected={form.id === formId} className={`flex min-h-10 w-full items-center rounded-[2px] px-3 text-left text-[13px] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${form.id === formId ? 'bg-[var(--surface-2)] font-semibold text-[var(--link)]' : ''}`} onClick={() => { setOpen(false); onSelect(form.id); }}>
              <span className="truncate">{form.name}</span>
            </button>
          ))}
          {visibleForms.length === 0 && <p className="px-3 py-5 text-center text-[13px] text-[var(--text-secondary)]">{__('No forms match “{search}”.', { search: search.trim() })}</p>}
        </div>
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] p-2"><Link href="/admin/forms" className="inline-flex min-h-9 items-center px-2 text-[13px] font-medium text-[var(--link)] hover:underline">{__('Manage all forms')}</Link></div>
      </PopoverContent>
    </Popover>
  );
}

function SettingsMenu({ section, onSelect }: { section: EditorSection; onSelect: (section: EditorSection) => void }) {
  const __ = useAdminTranslations();
  const [open, setOpen] = useState(false);
  const active = section === 'settings' || section === 'confirmations' || section === 'pdf';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`${toolbarItemClass(active)} gap-1`} aria-current={active ? 'page' : undefined}>{__('Settings')} <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={5} className="w-56 rounded-[2px] p-1">
        <button type="button" className={settingsMenuItemClass(section === 'settings')} onClick={() => { onSelect('settings'); setOpen(false); }}>{__('Form settings')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'confirmations')} onClick={() => { onSelect('confirmations'); setOpen(false); }}>{__('Confirmations')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'pdf')} onClick={() => { onSelect('pdf'); setOpen(false); }}>{__('PDF')}</button>
      </PopoverContent>
    </Popover>
  );
}

function toolbarItemClass(active: boolean): string {
  return `inline-flex min-h-10 shrink-0 items-center justify-center rounded-[2px] px-2.5 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] sm:min-h-8 ${active ? 'bg-[var(--surface-2)] text-[var(--link)]' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--link)]'}`;
}

function settingsMenuItemClass(active: boolean): string {
  return `flex min-h-10 w-full items-center rounded-[2px] px-3 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${active ? 'bg-[var(--surface-2)] font-semibold text-[var(--link)]' : 'hover:bg-[var(--surface-2)]'}`;
}

function FormConfirmations({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  return (
    <section className="max-w-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-4" aria-labelledby="form-confirmations-heading">
      <h2 id="form-confirmations-heading" className="text-base font-semibold">{__('Default confirmation')}</h2>
      <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{__('Shown after a response is accepted.')}</p>
      <label htmlFor="form-confirmation-message" className="mt-4 block text-[13px] font-semibold">{__('Message')}</label>
      <textarea
        id="form-confirmation-message"
        className="mt-1 min-h-28 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-[14px] focus:border-[var(--focus)] focus:outline-none focus:ring-1 focus:ring-[var(--focus)]"
        value={draft.confirmation_message}
        onChange={(event) => onChange({ ...draft, confirmation_message: event.target.value })}
      />
    </section>
  );
}

function FormSettings({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  return (
    <section className="max-w-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 sm:p-5" aria-labelledby="form-settings-heading">
      <h2 id="form-settings-heading" className="text-base font-semibold">{__('Form settings')}</h2>
      <AdminSchemaForm
        schema={localizeAdminSchema(formSettingsSchema, __)}
        values={formSettingsValues(draft)}
        onValuesChange={(values) => onChange(formFromSettingsValues(draft, values))}
      />
    </section>
  );
}

function FormPdfSettings({ draft, onPreview }: { draft: FormDefinition; onPreview: () => void }) {
  const __ = useAdminTranslations();
  return (
    <section className="max-w-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 sm:p-5" aria-labelledby="form-pdf-heading">
      <h2 id="form-pdf-heading" className="text-base font-semibold">{__('PDF design and export')}</h2>
      <p className="mt-1 max-w-xl text-[13px] leading-5 text-[var(--text-secondary)]">
        {__('The PDF uses this form’s title, description, sections, and fields in a print-ready layout.')}
      </p>
      <div className="mt-4 border border-[var(--border)] bg-[var(--surface-2)] p-3">
        <p className="text-[13px] font-semibold text-[var(--text-primary)]">{draft.name}</p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {__('{sections} {sectionLabel} · {fields} fields', { sections: draft.schema.groups.length, sectionLabel: __(draft.schema.groups.length === 1 ? 'section' : 'sections'), fields: flattenFields(draft.schema.groups as FieldGroupDefinition[]).length })}
        </p>
      </div>
      <Button type="button" size="sm" className="mt-4 rounded-[2px]" onClick={onPreview}>
        <FileDown size={15} aria-hidden="true" /> {__('Preview and export PDF')}
      </Button>
    </section>
  );
}

function PublishDialog({ open, pending, draft, onOpenChange, onConfirm }: { open: boolean; pending: boolean; draft: FormDefinition; onOpenChange: (open: boolean) => void; onConfirm: () => void }) {
  const __ = useAdminTranslations();
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader><DialogTitle>{__('Publish {name}?', { name: draft.name })}</DialogTitle><DialogDescription>{__('The form will accept responses wherever it is embedded.')}</DialogDescription></DialogHeader>
        <DialogBody><dl className="grid grid-cols-2 gap-3 text-center"><Summary label="Sections" value={draft.schema.groups.length} /><Summary label="Fields" value={flattenFields(draft.schema.groups as FieldGroupDefinition[]).length} /></dl></DialogBody>
        <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>{__('Keep editing')}</Button><Button type="button" disabled={pending} onClick={onConfirm}>{__(pending ? 'Publishing…' : 'Publish form')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value }: { label: string; value: React.ReactNode }) {
  const __ = useAdminTranslations();
  return <div className="min-w-0 border border-[var(--border)] bg-[var(--surface-2)] p-3"><dt className="text-xs text-[var(--text-secondary)]">{__(label)}</dt><dd className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">{value}</dd></div>;
}

function SaveStateIcon({ error, saved, dirty, saving, blocked }: { error: Error | null; saved: boolean; dirty: boolean; saving: boolean; blocked: boolean }) {
  const __ = useAdminTranslations();
  const state = saveState(error, saved, dirty, saving, blocked);
  const Icon = state.icon;
  return (
    <span className={`grid min-h-10 min-w-10 shrink-0 place-items-center sm:min-h-8 sm:min-w-8 ${state.className}`} role={error ? 'alert' : 'status'} aria-label={__(state.message)} title={__(state.message)}>
      <Icon className={`h-4 w-4 ${saving ? 'animate-spin' : ''}`} aria-hidden="true" />
    </span>
  );
}

function saveState(error: Error | null, saved: boolean, dirty: boolean, saving: boolean, blocked: boolean) {
  if (saving) return { icon: LoaderCircle, message: 'Saving form', className: 'text-[var(--link)]' };
  if (error) {
    const message = error instanceof FormApiError && error.status === 409
      ? 'Save conflict. This form changed elsewhere; your changes are preserved. Reload and compare before saving again.'
      : 'Form could not be saved. Try again.';
    return { icon: CircleAlert, message, className: 'text-[var(--danger)]' };
  }
  if (blocked) return { icon: CircleAlert, message: 'Add at least one field before publishing.', className: 'text-[var(--warning)]' };
  if (dirty) return { icon: Circle, message: 'Unsaved changes', className: 'text-amber-600' };
  if (saved) return { icon: CheckCircle2, message: 'Form saved', className: 'text-[var(--success)]' };
  return { icon: CheckCircle2, message: 'All changes saved', className: 'text-[var(--text-secondary)]' };
}

function updateInput(form: FormDefinition): UpdateFormInput {
  return {
    revision: form.revision,
    name: form.name.trim(),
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
      settingsField('description', 'Description', 'textarea', 'textarea', 1),
      settingsField('submit_label', 'Submit button', 'text_input', 'text', 2, 'The action label shown to members.'),
      {
        ...settingsField('status', 'Status', 'select', 'select', 3),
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
      required: key === 'name',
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
    description: text('description', draft.description),
    submit_label: text('submit_label', draft.submit_label),
    status: text('status', draft.status) as FormStatus,
  };
}
