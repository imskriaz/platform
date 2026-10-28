'use client';

import {
  flattenFields,
  fieldSubmissionSchemaIssues,
  type FieldDefinition,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValueMap,
} from '@platform/field';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
  AdminSchemaForm,
  adminFormAdapter,
  createDialogFocusHandlers,
  type FormControlRegistry,
  type FormControlRendererProps,
} from '@platform/ui';
import { Box, Button, Callout, Checkbox, Dialog, Flex, Heading, IconButton, Select, TabNav, Tabs, Text, TextArea, TextField, Theme } from '@radix-ui/themes';
import { Bell, CheckCircle2, Circle, CircleAlert, ClipboardList, FileDown, LoaderCircle, Plus, Save, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { SiteLink as Link, useSiteHref } from './host.tsx';
import { useUnsavedChanges } from './host.tsx';
import { useFormsHost, useAdminTranslations } from './host.tsx';
import { FIELD_CARD_DRAG_TYPE, FIELD_GROUP_DRAG_TYPE, FIELD_PALETTE_DRAG_TYPE, FieldSchemaBuilder, readFieldPaletteDrag } from '@platform/ui/field-schema-builder';
import { addFieldPreset, addPage, findField, findGroup, moveFieldToGroup, moveGroupToParent } from '@platform/field';
import { FormApiError, getAdminForm, saveFormTemplate } from './api.ts';
import { formQueryKeys, useAdminForm, useAdminForms, useUpdateForm } from './hooks.ts';
import type { FormConfirmation, FormConfirmationCondition, FormConfirmationRule, FormDefinition, FormNotification, FormStatus, UpdateFormInput } from './types.ts';
import { PdfExportPreview } from './PdfExportPreview.tsx';
import { exportFormDefinition, importFormDefinition, maximumDefinitionFileBytes } from './definitionFile.ts';
import { changeConfirmationOperator, moveConfirmationRule } from './confirmationModel.ts';

import { FormWorkspaceHeader, FormSwitcher, SettingsMenu, type EditorSection } from './FormWorkspaceHeader.tsx';

const Input = TextField.Root;
const Textarea = TextArea;

const formSettingsControls: FormControlRegistry = {
  text_input: ({ controlId, describedBy, disabled, invalid, labelledBy, name, resolved, onChange }: FormControlRendererProps) =>
    <Input id={controlId} name={name} aria-describedby={describedBy} aria-invalid={invalid || undefined} aria-labelledby={labelledBy} disabled={disabled} readOnly={resolved.readOnly} required={resolved.required} placeholder={resolved.general.placeholder || undefined} value={typeof resolved.value === 'string' ? resolved.value : ''} onChange={(event) => onChange(event.currentTarget.value)} />,
  textarea: ({ controlId, describedBy, disabled, invalid, labelledBy, name, resolved, onChange }: FormControlRendererProps) =>
    <Textarea id={controlId} name={name} aria-describedby={describedBy} aria-invalid={invalid || undefined} aria-labelledby={labelledBy} disabled={disabled} readOnly={resolved.readOnly} required={resolved.required} rows={3} placeholder={resolved.general.placeholder || undefined} value={typeof resolved.value === 'string' ? resolved.value : ''} onChange={(event) => onChange(event.currentTarget.value)} />,
  select: ({ controlId, describedBy, disabled, invalid, labelledBy, name, options, resolved, onChange }: FormControlRendererProps) =>
    <Select.Root name={name} disabled={disabled || resolved.readOnly} required={resolved.required} value={typeof resolved.value === 'string' ? resolved.value : ''} onValueChange={onChange}><Select.Trigger id={controlId} aria-describedby={describedBy} aria-invalid={invalid || undefined} aria-labelledby={labelledBy} /><Select.Content>{options.map((option) => <Select.Item key={option.value} value={option.value}>{option.label}</Select.Item>)}</Select.Content></Select.Root>,
  toggle: ({ controlId, describedBy, disabled, invalid, labelledBy, name, resolved, onChange }: FormControlRendererProps) =>
    <Checkbox id={controlId} name={name} aria-describedby={describedBy} aria-invalid={invalid || undefined} aria-labelledby={labelledBy} disabled={disabled || resolved.readOnly} required={resolved.required} checked={resolved.value === true} onCheckedChange={(checked) => onChange(checked === true)} />,
};

const editorSections = new Set<EditorSection>(['edit', 'settings', 'confirmations', 'notifications', 'pdf']);

function editorSectionFromSearch(searchParams: URLSearchParams): EditorSection {
  const value = searchParams.get('section');
  return value && editorSections.has(value as EditorSection) ? value as EditorSection : 'edit';
}

export function FormEditorWorkspace({ formId }: { formId: string }) {
  const moveBoundaryRef = useRef<HTMLElement | null>(null);
  const __ = useAdminTranslations();
  const navigate = useNavigate();
  const siteHref = useSiteHref();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useAdminForm(formId);
  const formsQuery = useAdminForms({ limit: 100, offset: 0 });
  const update = useUpdateForm({ onSuccess: (saved, submitted) => {
    setDraft((current) => current && JSON.stringify(updateInput(current)) !== JSON.stringify(submitted.input)
      ? { ...current, revision: saved.revision, schema: { ...current.schema, revision: saved.schema.revision } }
      : saved);
    setReviewOpen(false);
  } });
  const [draft, setDraft] = useState<FormDefinition>();
  const [section, setSectionState] = useState<EditorSection>(() => editorSectionFromSearch(searchParams));
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [recentFieldKeys, setRecentFieldKeys] = useState<string[]>([]);
  const [favoriteFieldKeys, setFavoriteFieldKeys] = useState<string[]>([]);
  const requestedPageKey = searchParams.get('page') ?? undefined;
  const [activePageKey, setActivePageKey] = useState<string | undefined>(requestedPageKey);
  const latestDraft = useRef(draft);
  const saveInFlight = useRef(false);
  const reloadInFlight = useRef<AbortController | undefined>(undefined);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState(false);
  const mounted = useRef(false);
  const owner = siteHref(`/admin/forms/${encodeURIComponent(formId)}`);
  const scope = useRef({ owner, version: 0 });
  if (scope.current.owner !== owner) scope.current = { owner, version: scope.current.version + 1 };
  const scopeVersion = scope.current.version;
  latestDraft.current = draft;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; reloadInFlight.current?.abort(); reloadInFlight.current = undefined; };
  }, []);
  useEffect(() => {
    const readKeys = (storageKey: string, maximum: number) => {
      try {
        const value: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
        return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string').slice(0, maximum) : [];
      } catch { return []; }
    };
    setRecentFieldKeys(readKeys('platform.form-builder.recent-fields', 5));
    setFavoriteFieldKeys(readKeys('platform.form-builder.favorite-fields', 20));
  }, []);
  const rememberRecentField = (key: string) => setRecentFieldKeys((current) => {
    const next = [key, ...current.filter((item) => item !== key)].slice(0, 5);
    try { window.localStorage.setItem('platform.form-builder.recent-fields', JSON.stringify(next)); } catch { /* optional browser preference */ }
    return next;
  });
  const toggleFavoriteField = (key: string) => setFavoriteFieldKeys((current) => {
    const next = current.includes(key) ? current.filter((item) => item !== key) : [key, ...current].slice(0, 20);
    try { window.localStorage.setItem('platform.form-builder.favorite-fields', JSON.stringify(next)); } catch { /* optional browser preference */ }
    return next;
  });
  const conflict = update.error instanceof FormApiError && update.error.status === 409;
  const resetUpdate = () => { if (!saveInFlight.current && !conflict) update.reset(); };

  useEffect(() => {
    setActivePageKey(requestedPageKey);
  }, [requestedPageKey]);

  const setSection = (next: EditorSection, pageKey?: string) => {
    setSectionState(next);
    const params = new URLSearchParams(searchParams);
    if (pageKey) params.set('page', pageKey);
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
    if (!draft) return;
    if (!draft.schema.groups.length) {
      setActivePageKey(undefined);
      return;
    }
    if (!draft.schema.groups.some((group) => group.key === activePageKey)) {
      setActivePageKey(draft.schema.groups[0]?.key);
    }
  }, [activePageKey, draft]);

  const dirty = Boolean(conflict || draft && query.data && !sameForm(draft, query.data));
  const publishing = draft?.status === 'published' && query.data?.status !== 'published';
  const publishIssues = draft ? fieldSubmissionSchemaIssues(draft.schema as FieldSchemaDefinition, { capabilities: { files: true, edit_locks: true, dynamic_sources: true, suggestions: true } }) : [];
  const publishReady = Boolean(draft && flattenFields(draft.schema.groups as FieldGroupDefinition[]).length > 0 && publishIssues.length === 0);
  useUnsavedChanges(dirty, __('Discard your unsaved form changes?'), false);

  const save = () => {
    if (!draft || !responsePolicyValid(draft) || saveInFlight.current || reloadInFlight.current || conflict) return;
    saveInFlight.current = true;
    update.mutate({ formId, input: updateInput(draft) }, { onSettled: () => { saveInFlight.current = false; } });
  };

  const reload = async () => {
    if (!mounted.current || scope.current.owner !== owner || scope.current.version !== scopeVersion || reloadInFlight.current || saveInFlight.current) return;
    const retained = latestDraft.current;
    if (!retained || retained.id !== formId) return;
    if (dirty && !window.confirm(__('Discard your unsaved form changes?'))) return;
    const token = new AbortController(); reloadInFlight.current = token; setReloading(true); setReloadError(false);
    const current = () => mounted.current && scope.current.owner === owner && scope.current.version === scopeVersion && reloadInFlight.current === token;
    try {
      if (!navigator.onLine) throw new Error('offline');
      await queryClient.cancelQueries({ queryKey: formQueryKeys.adminDetail(formId), exact: true });
      if (!current()) return;
      const saved = await getAdminForm(formId, token.signal);
      if (!current()) return;
      // The API validates the full reply; a conflict cannot recover its rejected revision.
      if (!saved || saved.id !== formId || conflict && saved.revision === retained.revision
        || !latestDraft.current || !sameForm(latestDraft.current, retained)) throw new Error('unavailable');
      queryClient.setQueryData(formQueryKeys.adminDetail(formId), saved);
      latestDraft.current = saved; setDraft(saved); update.reset();
    } catch {
      if (current()) setReloadError(true);
    } finally {
      token.abort();
      if (reloadInFlight.current === token) { reloadInFlight.current = undefined; if (mounted.current) setReloading(false); }
    }
  };

  const switchForm = (nextFormId: string) => {
    if (nextFormId === formId) return;
    navigate(siteHref(`/admin/forms/${encodeURIComponent(nextFormId)}`));
  };

  const addFormPage = () => {
    const current = latestDraft.current;
    if (!current) return;
    const result = addPage(current.schema as FieldSchemaDefinition);
    resetUpdate();
    setDraft((current) => current ? { ...current, schema: result.schema as FormDefinition['schema'] } : current);
    setActivePageKey(result.groupKey);
    setSection('edit', result.groupKey);
  };

  if (!draft && (query.isLoading || !query.error)) {
    return <Theme><Box asChild p="3"><main id="admin-main" tabIndex={-1}><Text role="status">{__('Loading form…')}</Text></main></Box></Theme>;
  }
  if (!draft) {
    return <Theme><Box asChild p="3"><main id="admin-main" tabIndex={-1}><Callout.Root color="red"><Callout.Text>{__('Form unavailable')}</Callout.Text><Button type="button" onClick={() => void query.refetch()}>{__('Retry')}</Button></Callout.Root></main></Box></Theme>;
  }
  const formOptions = formsQuery.data?.items.some((form) => form.id === formId)
    ? formsQuery.data.items
    : [{ id: formId, name: draft.name }, ...(formsQuery.data?.items ?? [])];

  return (
    <Theme>
    <Box asChild p="3"><main ref={moveBoundaryRef} id="admin-main" tabIndex={-1} className={pdfPreviewOpen ? 'relative print:hidden' : 'relative'}>
      <div className="min-w-0 max-w-full">
        <h1 className="sr-only">{__('Edit form')}</h1>
        <FormWorkspaceHeader
          switcher={<FormSwitcher formId={formId} forms={formOptions} onSelect={switchForm} />}
          pages={<PageToolbar
            activePageKey={activePageKey}
            active={section === 'edit'}
            groups={draft.schema.groups as FieldGroupDefinition[]}
            onAdd={addFormPage}
            onSelect={(pageKey) => { setActivePageKey(pageKey); setSection('edit', pageKey); }}
            onInsertField={(field, pageKey) => { resetUpdate(); setDraft((current) => current ? { ...current, schema: addFieldPreset(current.schema as FieldSchemaDefinition, pageKey, field.type, field.label, field.preset).schema as FormDefinition['schema'] } : current); setActivePageKey(pageKey); }}
            onReorder={(groupKey, index) => { resetUpdate(); setDraft((current) => current ? { ...current, schema: moveGroupToParent(current.schema as FieldSchemaDefinition, groupKey, null, index) as FormDefinition['schema'] } : current); setActivePageKey(groupKey); setSection('edit', groupKey); }}
            onMoveToPage={(elementKey, pageKey, kind) => { resetUpdate(); setDraft((current) => {
              if (!current) return current;
              const schema = current.schema as FieldSchemaDefinition;
              if (kind === 'field') return findField(schema, elementKey) ? { ...current, schema: moveFieldToGroup(schema, elementKey, pageKey, schema.groups.find((group) => group.key === pageKey)?.fields.length ?? 0) as FormDefinition['schema'] } : current;
              if (schema.groups.some((group) => group.key === elementKey)) return current;
              if (!findGroup(schema, elementKey)) return current;
              return { ...current, schema: moveGroupToParent(schema, elementKey, pageKey, schema.groups.find((group) => group.key === pageKey)?.groups.length ?? 0) as FormDefinition['schema'] };
            }); setActivePageKey(pageKey); }}
          />}
          actions={<>
            <SettingsMenu section={section} onSelect={setSection} />
            <Button asChild variant="ghost"><Link href={`/admin/forms/${formId}/submissions`} aria-label={__('Entries')} title={__('Entries')}><ClipboardList className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{__('Entries')}</span></Link></Button>
            <div className="inline-flex shrink-0 items-center gap-1"><Button aria-label={__(update.isPending ? 'Saving…' : publishing ? 'Review and publish' : 'Save form')} disabled={!dirty || !responsePolicyValid(draft) || update.isPending || reloading || conflict} onClick={() => publishing ? setReviewOpen(true) : save()}><Save className="mr-1.5 size-4" aria-hidden="true" /><span className="sm:hidden">{__(update.isPending ? 'Saving…' : publishing ? 'Publish' : 'Save')}</span><span className="hidden sm:inline">{__(update.isPending ? 'Saving…' : publishing ? 'Review and publish' : 'Save form')}</span></Button>
            <SaveStateIcon error={update.error} saved={update.isSuccess} dirty={dirty} saving={update.isPending} blocked={publishing && !publishReady} hasPublishIssues={publishIssues.length > 0} onReload={reload} reloading={reloading} /></div>
          </>}
        />

        {reloadError && <Callout.Root color="red" role="alert"><Callout.Text>{__('Form unavailable')}</Callout.Text></Callout.Root>}

        {section === 'edit' && <section aria-label={__('Edit form')} className="mx-auto max-w-[var(--site-content-width)]">
          <FieldSchemaBuilder translate={__} capabilities={{ files: true }} moveBoundaryRef={moveBoundaryRef}
            recentFieldKeys={recentFieldKeys}
            onRecentFieldKey={rememberRecentField}
            favoriteFieldKeys={favoriteFieldKeys}
            onToggleFavorite={toggleFavoriteField}
            activePageKey={activePageKey}
            definition={draft.schema as FieldSchemaDefinition}
            mode="definition"
            schemaLabel={__('Form')}
            showPageNavigation={false}
            onActivePageChange={(pageKey) => { setActivePageKey(pageKey); if (pageKey) setSection('edit', pageKey); }}
            onChange={(schema) => { resetUpdate(); setDraft((current) => current ? { ...current, schema: schema as FormDefinition['schema'] } : current); }}
          />
        </section>}
      </div>

      {section !== 'edit' && <SettingsScreen
        section={section}
        draft={draft}
        onSectionChange={setSection}
        onChange={(next) => { resetUpdate(); setDraft(next); }}
        onPreviewPdf={() => setPdfPreviewOpen(true)}
        onImport={(next) => { resetUpdate(); setDraft(next); setSection('edit'); }}
      />}
      <PublishDialog open={reviewOpen} pending={update.isPending} draft={draft} issues={publishIssues} onOpenChange={(next) => { if (!saveInFlight.current) setReviewOpen(next); }} onConfirm={save} />
    </main></Box>
    <PdfExportPreview open={pdfPreviewOpen} draft={draft} onClose={() => setPdfPreviewOpen(false)} />
    </Theme>
  );
}

function SettingsScreen({ section, draft, onSectionChange, onChange, onPreviewPdf, onImport }: { section: Exclude<EditorSection, 'edit'>; draft: FormDefinition; onSectionChange: (section: EditorSection) => void; onChange: (draft: FormDefinition) => void; onPreviewPdf: () => void; onImport: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const items = [
    { key: 'settings', label: 'General', icon: SlidersHorizontal },
    { key: 'confirmations', label: 'Confirmations', icon: ClipboardList },
    { key: 'notifications', label: 'Notifications', icon: Bell },
    { key: 'pdf', label: 'PDF and export', icon: FileDown },
  ] as const;
  return <Tabs.Root value={section} onValueChange={(value) => onSectionChange(value as Exclude<EditorSection, 'edit'>)}>
      <Heading as="h2" size="4" id="form-settings-sections-heading" className="sr-only">{__('Form settings')}</Heading>
    <Tabs.List aria-label={__('Form settings sections')} wrap="wrap">
      {items.map((item) => <Tabs.Trigger key={item.key} value={item.key}><Flex gap="2" align="center"><item.icon className="size-4 shrink-0" aria-hidden="true" />{__(item.label)}</Flex></Tabs.Trigger>)}
    </Tabs.List>
    <Box pt="3" className="mx-auto w-full min-w-0 max-w-[var(--site-content-width)]">
      <Tabs.Content value="settings" forceMount hidden={section !== 'settings'}>{section === 'settings' && <FormSettings draft={draft} onChange={onChange} />}</Tabs.Content>
      <Tabs.Content value="confirmations" forceMount hidden={section !== 'confirmations'}>{section === 'confirmations' && <FormConfirmations draft={draft} onChange={onChange} />}</Tabs.Content>
      <Tabs.Content value="notifications" forceMount hidden={section !== 'notifications'}>{section === 'notifications' && <><FormNotifications draft={draft} onChange={onChange} /><FormIntegrations draft={draft} onChange={onChange} /></>}</Tabs.Content>
      <Tabs.Content value="pdf" forceMount hidden={section !== 'pdf'}>{section === 'pdf' && <FormPdfSettings draft={draft} onPreview={onPreviewPdf} onImport={onImport} />}</Tabs.Content>
    </Box>
  </Tabs.Root>;
}

function PageToolbar({ activePageKey, active, groups, onAdd, onSelect, onReorder, onMoveToPage, onInsertField }: { activePageKey?: string; active: boolean; groups: FieldGroupDefinition[]; onAdd: () => void; onSelect: (pageKey: string) => void; onReorder: (groupKey: string, index: number) => void; onMoveToPage: (elementKey: string, pageKey: string, kind: 'field' | 'group') => void; onInsertField: (field: NonNullable<ReturnType<typeof readFieldPaletteDrag>>, pageKey: string) => void }) {
  const __ = useAdminTranslations();
  const [draggedPageKey, setDraggedPageKey] = useState<string>();
  const pageStrip = useRef<HTMLElement>(null);
  useEffect(() => {
    const selected = pageStrip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, activePageKey, groups]);
  return (
    <Flex align="center" gap="2" className="min-w-0 max-w-full">
    <TabNav.Root ref={pageStrip} className="min-w-0 overflow-x-auto" aria-label={__('Form pages')}>
      {groups.map((group) => (
        <TabNav.Link key={group.key} active={active && group.key === activePageKey} asChild><button data-page-key={group.key} type="button" draggable aria-current={active && group.key === activePageKey ? 'page' : undefined} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData(FIELD_GROUP_DRAG_TYPE, group.key); setDraggedPageKey(group.key); }} onDragEnd={() => setDraggedPageKey(undefined)} onDragEnter={(event) => { if (event.dataTransfer.types.includes(FIELD_PALETTE_DRAG_TYPE)) onSelect(group.key); }} onDragOver={(event) => { const types = event.dataTransfer.types; if ((draggedPageKey && draggedPageKey !== group.key) || types.includes(FIELD_PALETTE_DRAG_TYPE) || types.includes(FIELD_CARD_DRAG_TYPE) || types.includes(FIELD_GROUP_DRAG_TYPE)) { event.preventDefault(); onSelect(group.key); } }} onDrop={(event) => { event.preventDefault(); const palette = readFieldPaletteDrag(event.dataTransfer, { files: true }); if (palette) { onInsertField(palette, group.key); setDraggedPageKey(undefined); return; } const hasField = event.dataTransfer.types.includes(FIELD_CARD_DRAG_TYPE); const elementKey = event.dataTransfer.getData(hasField ? FIELD_CARD_DRAG_TYPE : FIELD_GROUP_DRAG_TYPE); const sourcePageKey = event.dataTransfer.getData(FIELD_GROUP_DRAG_TYPE); const targetIndex = groups.findIndex((page) => page.key === group.key); const after = event.clientX >= event.currentTarget.getBoundingClientRect().x + event.currentTarget.getBoundingClientRect().width / 2; if (!hasField && sourcePageKey && groups.some((page) => page.key === sourcePageKey)) onReorder(sourcePageKey, targetIndex + (after ? 1 : 0)); else if (elementKey && (hasField || elementKey !== group.key)) onMoveToPage(elementKey, group.key, hasField ? 'field' : 'group'); setDraggedPageKey(undefined); }} onClick={() => onSelect(group.key)}>
          {group.label || __('Page {number}', { number: group.sort_order + 1 })}
        </button></TabNav.Link>
      ))}
    </TabNav.Root>
      <IconButton variant="ghost" type="button" aria-label={__('Add page')} title={__('Add page')} onClick={onAdd}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </IconButton>
    </Flex>
  );
}

function FormNotifications({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const notifications = draft.notifications ?? [];
  const [newNotificationKey, setNewNotificationKey] = useState<string>();
  const fields = flattenFields(draft.schema.groups as FieldGroupDefinition[]).filter((field) => !field.input.remove_field).map((field) => ({ key: field.key, label: field.general.label }));
  const fileFields = flattenFields(draft.schema.groups as FieldGroupDefinition[]).filter(field => !field.input.remove_field && field.field_type === 'file');
  const setNotifications = (next: FormNotification[]) => onChange({ ...draft, notifications: next });
  const updateNotification = (index: number, next: FormNotification) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? next : item));
  return <section className="min-w-0" aria-labelledby="form-notifications-heading">
    <Heading as="h2" size="4" id="form-notifications-heading" >{__('Notifications')}</Heading>
    <p className="mt-1">{__('Send an email after a response is saved.')}</p>
    <MergeTagHints fields={fields} />
    <Accordion className="mt-3">
      {notifications.map((notification, index) => <AccordionItem key={notification.key} open={notification.key === newNotificationKey}>
        <AccordionTrigger className="break-words [&>span]:min-w-0"><span>{notification.subject || __('Notifications')}</span><span className="ml-2">{__(notification.enabled ? 'Enabled' : 'Inactive')}{notification.condition && <> · {notification.condition.conditions.length} {__(notification.condition.match === 'all' ? 'All conditions' : 'Any condition')}</>}</span></AccordionTrigger>
        <AccordionContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2"><Checkbox checked={notification.enabled} onCheckedChange={(checked) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? { ...item, enabled: checked === true } : item))} />{__('Enabled')}</label><Button variant="ghost" type="button"  onClick={() => setNotifications(notifications.filter((_, itemIndex) => itemIndex !== index))}>{__('Remove notification')}</Button></div>
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <div className="min-w-0"><label htmlFor={`${notification.key}-recipients`} className="block">{__('Recipients')}</label><NotificationRecipientsInput id={`${notification.key}-recipients`} value={notification.to} onChange={(to) => updateNotification(index, { ...notification, to })} /></div>
          <div className="min-w-0"><label htmlFor={`${notification.key}-subject`} className="block">{__('Subject')}</label><Input id={`${notification.key}-subject`} className="mt-1" value={notification.subject} onChange={(event) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? { ...item, subject: event.target.value } : item))} /></div>
          <div className="min-w-0 md:col-span-2"><label htmlFor={`${notification.key}-body`} className="block">{__('Body')}</label><Textarea id={`${notification.key}-body`} className="mt-1" value={notification.body} onChange={(event) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? { ...item, body: event.target.value } : item))} /></div>
        </div>
        {fileFields.length > 0 && <fieldset className="mt-3"><legend >{__('Email attachments')}</legend><p >{__('Selected private files are sent with the email. Delivered copies cannot be recalled.')}</p><div className="grid min-w-0 gap-x-4 sm:grid-cols-2">{fileFields.map(field => <label key={field.key} className="flex min-w-0 items-center gap-2 break-words"><Checkbox checked={notification.attachments?.includes(field.key) ?? false} disabled={!notification.attachments?.includes(field.key) && (notification.attachments?.length ?? 0) >= 10} onCheckedChange={checked => updateNotification(index, { ...notification, attachments: checked === true ? [...(notification.attachments ?? []), field.key] : notification.attachments?.filter(key => key !== field.key) })} />{field.general.label || field.key}</label>)}</div></fieldset>}
        <label className="mt-3 flex items-center gap-2"><Checkbox checked={notification.condition !== undefined} onCheckedChange={(checked) => {
          if (checked === true) updateNotification(index, { ...notification, condition: { match: 'all', conditions: [] } });
          else { const { condition: _condition, ...unconditional } = notification; void _condition; updateNotification(index, unconditional); }
        }} />{__('Send only when conditions match')}</label>
        {notification.condition && <ConditionGroupEditor prefix={notification.key} group={notification.condition} fields={fields} onChange={(condition) => updateNotification(index, { ...notification, condition })} />}
        </AccordionContent>
      </AccordionItem>)}
    </Accordion>
    <Button type="button" variant="outline" className="mt-3" disabled={notifications.length >= 20} onClick={() => { const key = `notification-${crypto.randomUUID()}`; setNewNotificationKey(key); setNotifications([...notifications, { key, enabled: true, to: [''], subject: '', body: '' }]); }}>{__('Add notification')}</Button>
  </section>;
}

function FormIntegrations({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const webhooks = draft.webhooks ?? [];
  const fields = flattenFields(draft.schema.groups as FieldGroupDefinition[]).filter(field => !field.input.remove_field && field.field_type !== 'file');
  const update = (index: number, value: (typeof webhooks)[number]) => onChange({ ...draft, webhooks: webhooks.map((item, i) => i === index ? value : item) });
  return <section className="mt-4 min-w-0 pt-3" aria-labelledby="form-integrations-heading">
    <Heading as="h2" size="4" id="form-integrations-heading" >{__('Integrations')}</Heading>
    <p className="mt-1">{__('Send selected answers through the configured CRM webhook channel. Use its routing key; configure credentials and destination in Channels.')}</p>
    <Accordion className="mt-3">{webhooks.map((webhook, index) => <AccordionItem key={webhook.key}>
      <AccordionTrigger className="break-words [&>span]:min-w-0">{webhook.destination || __('Integration')}</AccordionTrigger>
      <AccordionContent >
        <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2"><Checkbox checked={webhook.enabled} onCheckedChange={checked => update(index, { ...webhook, enabled: checked === true })} />{__('Enabled')}</label><Button type="button" variant="ghost" onClick={() => onChange({ ...draft, webhooks: webhooks.filter((_, i) => i !== index) })}>{__('Remove integration')}</Button></div>
        <label className="block" htmlFor={`${webhook.key}-destination`}>{__('Routing key')}</label>
        <Input className="mt-1" id={`${webhook.key}-destination`} maxLength={120} value={webhook.destination} onChange={event => update(index, { ...webhook, destination: event.target.value })} />
        <fieldset className="mt-3"><legend >{__('Included fields')}</legend><div className="grid gap-x-4 sm:grid-cols-2">{fields.map(field => <label key={field.key} className="flex min-w-0 items-center gap-2"><Checkbox checked={webhook.fields.includes(field.key)} disabled={!webhook.fields.includes(field.key) && webhook.fields.length >= 100} onCheckedChange={checked => update(index, { ...webhook, fields: checked === true ? [...webhook.fields, field.key] : webhook.fields.filter(key => key !== field.key) })} /><span className="break-words">{field.general.label || field.key}</span></label>)}</div></fieldset>
      </AccordionContent>
    </AccordionItem>)}</Accordion>
    <Button type="button" variant="outline" className="mt-3" disabled={webhooks.length >= 20} onClick={() => onChange({ ...draft, webhooks: [...webhooks, { key: `integration-${crypto.randomUUID()}`, enabled: false, destination: '', fields: [] }] })}>{__('Add integration')}</Button>
  </section>;
}

function NotificationRecipientsInput({ id, value, onChange }: { id: string; value: string[]; onChange: (value: string[]) => void }) {
  const [text, setText] = useState(() => value.join(', '));
  const latestValue = useRef(JSON.stringify(value));
  useEffect(() => {
    const incoming = JSON.stringify(value);
    if (incoming !== latestValue.current) {
      latestValue.current = incoming;
      setText(value.join(', '));
    }
  }, [value]);
  return <Input id={id} className="mt-1" value={text} onChange={(event) => {
    const nextText = event.target.value;
    const next = nextText.split(',').map((recipient) => recipient.trim()).filter(Boolean);
    latestValue.current = JSON.stringify(next);
    setText(nextText);
    onChange(next);
  }} onBlur={() => setText(value.join(', '))} />;
}

function FormConfirmations({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const confirmation: FormConfirmation = draft.confirmation ?? { type: 'message', message: draft.confirmation_message };
  const rules = draft.confirmations ?? [];
  const [newRuleKey, setNewRuleKey] = useState<string>();
  const fields = flattenFields(draft.schema.groups as FieldGroupDefinition[]).filter((field) => !field.input.remove_field).map((field) => ({ key: field.key, label: field.general.label }));
  const updateConfirmation = (next: FormConfirmation) => onChange({ ...draft, confirmation: next, confirmation_message: next.message });
  const updateRules = (next: FormConfirmationRule[]) => onChange({ ...draft, confirmations: next });
  const addRule = () => { const key = `confirmation-${crypto.randomUUID()}`; setNewRuleKey(key); updateRules([...rules, { key, name: `Confirmation ${rules.length + 1}`, match: 'all', conditions: [], confirmation: { type: 'message', message: draft.confirmation_message } }]); };
  return (
    <section className="min-w-0" aria-labelledby="form-confirmations-heading">
      <Heading as="h2" size="4" id="form-confirmations-heading" >{__('Confirmations')}</Heading>
      <p className="mt-1">{__('Choose the first matching confirmation after a response. Rules are evaluated in order; the default is used when none match.')}</p>
      <MergeTagHints fields={fields} />
      <div className="mt-3">
        <div className="flex items-start justify-between gap-3"><div><h3 >{__('Default confirmation')}</h3><p className="mt-1">{__('Shown when no conditional rule matches.')}</p></div><span >{__('Always')}</span></div>
        <ConfirmationEditor prefix="default" confirmation={confirmation} fields={fields} onChange={updateConfirmation} />
      </div>
      <Accordion >
        {rules.map((rule, index) => <AccordionItem key={rule.key} open={rule.key === newRuleKey}>
          <AccordionTrigger className="break-words [&>span]:min-w-0">{rule.name}<span className="ml-2">{__('Rule {number} · evaluated in order', { number: index + 1 })} · {rule.conditions.length} {__(rule.match === 'all' ? 'All conditions' : 'Any condition')}</span></AccordionTrigger>
          <AccordionContent >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input aria-label={__('Confirmation rule name')} value={rule.name} className="min-w-0 flex-[1_1_12rem]" onChange={(event) => updateRules(rules.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} />
            <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" disabled={index === 0} onClick={() => updateRules(moveConfirmationRule(rules, index, -1))}>{__('Move up')}</Button><Button type="button" variant="outline" disabled={index === rules.length - 1} onClick={() => updateRules(moveConfirmationRule(rules, index, 1))}>{__('Move down')}</Button><Button type="button" variant="ghost" className="ml-auto" onClick={() => updateRules(rules.filter((_, itemIndex) => itemIndex !== index))}>{__('Remove')}</Button></div>
          </div>
          <ConditionGroupEditor prefix={rule.key} group={rule} fields={fields} onChange={(group) => updateRules(rules.map((item, itemIndex) => itemIndex === index ? { ...item, ...group } : item))} />
          <ConfirmationEditor prefix={rule.key} confirmation={rule.confirmation} fields={fields} onChange={(next) => updateRules(rules.map((item, itemIndex) => itemIndex === index ? { ...item, confirmation: next } : item))} />
          </AccordionContent>
        </AccordionItem>)}
      </Accordion>
      <Button type="button" variant="outline" className="mt-3" onClick={addRule} disabled={rules.length >= 20}>{__('Add conditional confirmation')}</Button>
    </section>
  );
}

function MergeTagHints({ fields }: { fields: Array<{ key: string; label: string }> }) {
  const __ = useAdminTranslations();
  const [selected, setSelected] = useState('{{ form.name }}');
  const tags = [{ value: '{{ form.name }}', label: __('Form name') }, { value: '{{ form.id }}', label: __('Form ID') }, ...fields.map((field) => ({ value: `{{ field(${JSON.stringify(field.key)}) }}`, label: field.label }))];
  const value = tags.some((tag) => tag.value === selected) ? selected : tags[0]!.value;
  return <Accordion className="mt-2"><AccordionItem>
    <AccordionTrigger >{__('Merge tags')}</AccordionTrigger><AccordionContent >
    <p >{__('Copy a tag into a message, email subject or body. Links and recipients stay unchanged.')}</p>
    <div className="mt-2 grid gap-2 sm:grid-cols-2"><Select.Root value={value} onValueChange={(value) => setSelected(value)}><Select.Trigger aria-label={__('Select a merge tag')} /><Select.Content>{tags.map((tag) => <Select.Item key={tag.value} value={tag.value}>{tag.label}</Select.Item>)}</Select.Content></Select.Root><Input aria-label={__('Merge tag')} readOnly className="min-w-0" value={value} onFocus={(event) => event.currentTarget.select()} onClick={(event) => event.currentTarget.select()} /></div>
  </AccordionContent></AccordionItem></Accordion>;
}

function ConditionGroupEditor({ prefix, group, fields, onChange }: { prefix: string; group: { match: 'all' | 'any'; conditions: FormConfirmationCondition[] }; fields: Array<{ key: string; label: string }>; onChange: (group: { match: 'all' | 'any'; conditions: FormConfirmationCondition[] }) => void }) {
  const __ = useAdminTranslations();
  return <div>
    <div className="mt-3 flex flex-wrap items-center gap-2"><label htmlFor={`${prefix}-match`} >{__('Match')}</label><Select.Root value={group.match} onValueChange={(value) => onChange({ ...group, match: value as 'all' | 'any' })}><Select.Trigger id={`${prefix}-match`} className="w-auto max-w-full" /><Select.Content><Select.Item value="all">{__('All conditions')}</Select.Item><Select.Item value="any">{__('Any condition')}</Select.Item></Select.Content></Select.Root></div>
    {group.conditions.length === 0 && <p className="mt-2">{__('Add a condition. Empty rules do not match any response.')}</p>}
    <div className="mt-3 grid gap-2">{group.conditions.map((condition, index) => <ConditionEditor key={`${prefix}-${index}`} condition={condition} fields={fields} onChange={(next) => onChange({ ...group, conditions: group.conditions.map((entry, entryIndex) => entryIndex === index ? next : entry) })} onRemove={() => onChange({ ...group, conditions: group.conditions.filter((_, entryIndex) => entryIndex !== index) })} />)}</div>
    <Button type="button" variant="outline" className="mt-3" onClick={() => onChange({ ...group, conditions: [...group.conditions, { field_key: fields[0]?.key ?? '', operator: 'equals', value: '' }] })} disabled={!fields.length || group.conditions.length >= 20}>{__('Add condition')}</Button>
  </div>;
}

function ConditionEditor({ condition, fields, onChange, onRemove }: { condition: FormConfirmationCondition; fields: Array<{ key: string; label: string }>; onChange: (condition: FormConfirmationCondition) => void; onRemove: () => void }) {
  const __ = useAdminTranslations();
  return <div className="flex min-w-0 flex-wrap items-center gap-2 pb-2 [&>select]:min-w-0 [&>select]:flex-[1_1_8rem] [&>input]:flex-[1_1_8rem] [&>button]:shrink-0">
    <Select.Root value={condition.field_key} onValueChange={(value) => onChange({ ...condition, field_key: value })}><Select.Trigger aria-label={__('Field')} placeholder={__('Field')} /><Select.Content>
      {condition.field_key && !fields.some((field) => field.key === condition.field_key) && <Select.Item value={condition.field_key}>{condition.field_key}</Select.Item>}
      {fields.map((field) => <Select.Item key={field.key} value={field.key}>{field.label}</Select.Item>)}
    </Select.Content></Select.Root>
    <Select.Root value={condition.operator} onValueChange={(value) => onChange(changeConfirmationOperator(condition, value as FormConfirmationCondition['operator']))}><Select.Trigger aria-label={__('Operator')} /><Select.Content>
      <Select.Item value="equals">{__('Equals')}</Select.Item><Select.Item value="not_equals">{__('Does not equal')}</Select.Item><Select.Item value="contains">{__('Contains')}</Select.Item><Select.Item value="is_empty">{__('Is empty')}</Select.Item><Select.Item value="is_not_empty">{__('Is not empty')}</Select.Item>
    </Select.Content></Select.Root>
    {condition.operator !== 'is_empty' && condition.operator !== 'is_not_empty' ? <Input aria-label={__('Value')} className="min-w-0" value={condition.value ?? ''} onChange={(event) => onChange({ ...condition, value: event.target.value })} placeholder={__('Value')} /> : <span >{__('No value required')}</span>}
    <Button type="button" variant="outline"  onClick={onRemove}>{__('Remove')}</Button>
  </div>;
}

function ConfirmationEditor({ prefix, confirmation, onChange }: { prefix: string; confirmation: FormConfirmation; fields: Array<{ key: string; label: string }>; onChange: (confirmation: FormConfirmation) => void }) {
  const __ = useAdminTranslations();
  return <div className={`mt-3 grid min-w-0 gap-3 ${confirmation.type === 'message' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
    <div className="min-w-0"><label htmlFor={`${prefix}-type`} >{__('Confirmation type')}</label><Select.Root value={confirmation.type} onValueChange={(value) => { const type = value as FormConfirmation['type']; onChange(type === 'page' ? { type, message: confirmation.message, page: confirmation.page ?? '/' } : type === 'redirect' ? { type, message: confirmation.message, url: confirmation.url ?? 'https://' } : { type: 'message', message: confirmation.message }); }}><Select.Trigger id={`${prefix}-type`} className="mt-1" /><Select.Content><Select.Item value="message">{__('Show message')}</Select.Item><Select.Item value="page">{__('Show page')}</Select.Item><Select.Item value="redirect">{__('Redirect')}</Select.Item></Select.Content></Select.Root></div>
    {confirmation.type === 'page' && <div className="min-w-0"><label htmlFor={`${prefix}-page`} >{__('Page path')}</label><Input id={`${prefix}-page`} className="mt-1 min-w-0" value={confirmation.page ?? ''} onChange={(event) => onChange({ ...confirmation, page: event.target.value })} /></div>}
    {confirmation.type === 'redirect' && <div className="min-w-0"><label htmlFor={`${prefix}-url`} >{__('Redirect URL')}</label><Input id={`${prefix}-url`} className="mt-1 min-w-0" type="url" value={confirmation.url ?? ''} onChange={(event) => onChange({ ...confirmation, url: event.target.value })} /></div>}
    <div className="min-w-0 sm:col-span-2"><label htmlFor={prefix === 'default' ? 'form-confirmation-message' : `${prefix}-message`} >{__('Message')}</label><Textarea id={prefix === 'default' ? 'form-confirmation-message' : `${prefix}-message`} className="mt-1" value={confirmation.message} onChange={(event) => onChange({ ...confirmation, message: event.target.value })} /></div>
  </div>;
}

function FormSettings({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const { localizeAdminSchema } = useFormsHost();
  const __ = useAdminTranslations();
  const schema = useMemo(() => localizeAdminSchema(formSettingsSchema, __), [localizeAdminSchema, __]);
  return (
    <section className="min-w-0" aria-labelledby="form-settings-heading">
      <Heading as="h2" size="4" id="form-settings-heading" >{__('Form settings')}</Heading>
      <AdminSchemaForm
        controls={formSettingsControls}
        schema={schema}
        values={formSettingsValues(draft)}
        onValuesChange={(values) => onChange(formFromSettingsValues(draft, values))}
      />
      <fieldset className="mt-3 grid min-w-0 gap-3 pt-3 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
        <legend className="mb-2">{__('Response availability and privacy')}</legend>
        {(['opens_at', 'closes_at'] as const).map((key) => <div key={key} className="min-w-0">
          <adminFormAdapter.Label controlId={`form-settings-${key}`} id={`form-settings-${key}-label`} hidden={false} required={false}>{key === 'opens_at' ? __('Opens at (UTC)') : __('Closes at (UTC)')}</adminFormAdapter.Label>
          <Input id={`form-settings-${key}`}  type="datetime-local" step="any" min="0001-01-01T00:00" max="9999-12-31T23:59:59.999" value={draft[key]?.replace(/(?::00)?\.000Z$/u, '').replace(/Z$/u, '') ?? ''} onChange={(event) => {
            const value = event.currentTarget.value;
            if (!value) onChange({ ...draft, [key]: null });
            else if (event.currentTarget.validity.valid) onChange({ ...draft, [key]: new Date(`${value}Z`).toISOString() });
          }} />
        </div>)}
        <div className="min-w-0">
          <adminFormAdapter.Label controlId="form-settings-response-limit" id="form-settings-response-limit-label" hidden={false} required={false}>{__('Total response limit')}</adminFormAdapter.Label>
          <Input id="form-settings-response-limit"  type="number" min="1" max="1000000" step="1" value={draft.response_limit ?? ''} onChange={(event) => {
            if (!event.currentTarget.value) onChange({ ...draft, response_limit: null });
            else onChange({ ...draft, response_limit: Number(event.currentTarget.value) });
          }} />
        </div>
        <div className="min-w-0">
          <adminFormAdapter.Label controlId="form-settings-retention-days" id="form-settings-retention-days-label" hidden={false} required={false}>{__('Response retention (days)')}</adminFormAdapter.Label>
          <Input id="form-settings-retention-days"  type="number" min="1" max="3650" step="1" value={draft.retention_days ?? ''} onChange={(event) => {
            if (!event.currentTarget.value) onChange({ ...draft, retention_days: null });
            else onChange({ ...draft, retention_days: Number(event.currentTarget.value) });
          }} />
        </div>
        <p className="col-span-full">{__('Leave blank for no schedule, limit, or automatic response expiry. Saved answers do not reserve a response slot.')}</p>
        <div className="min-w-0 pt-1 col-span-full"><label className="flex items-center gap-2">
          <Checkbox checked={draft.spam_protection?.honeypot === true} onCheckedChange={(checked) => onChange({ ...draft, spam_protection: { honeypot: checked === true } })} />
          {__('Enable honeypot spam protection')}
        </label>
        <p >{__('Adds a hidden website field and rejects automated responses that fill it.')}</p></div>
        {!responsePolicyValid(draft) && <p role="alert" className="col-span-full">{__('Closing must follow opening. The response limit must be a whole number from 1 to 1,000,000. Retention must be a whole number from 1 to 3,650 days.')}</p>}
      </fieldset>
    </section>
  );
}

function FormPdfSettings({ draft, onPreview, onImport }: { draft: FormDefinition; onPreview: () => void; onImport: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const [importError, setImportError] = useState(false);
  const [importPending, setImportPending] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const importGeneration = useRef(0);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  useEffect(() => () => { importGeneration.current++; }, []);
  const importDefinition = async (file: File) => {
    const generation = ++importGeneration.current;
    const destination = draft;
    setImportPending(true);
    setImportError(false);
    try {
      if (file.size > maximumDefinitionFileBytes) throw new Error('oversized');
      const text = await file.text();
      if (generation !== importGeneration.current) return;
      if (latestDraft.current !== destination) throw new Error('Draft changed');
      const imported = importFormDefinition(text, destination);
      onImport(imported);
    } catch { if (generation === importGeneration.current) setImportError(true); }
    finally { if (generation === importGeneration.current) setImportPending(false); }
  };
  return (
    <section className="min-w-0" aria-labelledby="form-pdf-heading">
      <Heading as="h2" size="4" id="form-pdf-heading" >{__('PDF design and export')}</Heading>
      <p className="mt-1 leading-5">
        {__('The PDF uses this form’s title, description, sections, and fields in a print-ready layout.')}
      </p>
      <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><p className="break-words">{draft.name}</p>
        <p >
          {__('{sections} {sectionLabel} · {fields} fields', { sections: draft.schema.groups.length, sectionLabel: __(draft.schema.groups.length === 1 ? 'section' : 'sections'), fields: flattenFields(draft.schema.groups as FieldGroupDefinition[]).length })}
        </p></div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button type="button" onClick={onPreview}>
        <FileDown size={15} aria-hidden="true" /> {__('Preview and export PDF')}
      </Button>
        <Button type="button" variant="outline" onClick={() => downloadFormDefinition(draft)}>{__('Export definition')}</Button>
        <Button type="button" variant="outline" onClick={() => setTemplateOpen(true)}>{__('Save as template')}</Button>
        <Button type="button" variant="outline" disabled={importPending} aria-busy={importPending} onClick={() => importInput.current?.click()}>{__('Import definition')}</Button><input ref={importInput} type="file" accept="application/json,.json" hidden aria-label={__('Import definition')} disabled={importPending} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importDefinition(file); event.currentTarget.value = ''; }} />
      </div>
      </div>
      {importError && <Callout.Root color="red" role="alert" mt="2"><Callout.Text>{__('Invalid form definition file')}</Callout.Text></Callout.Root>}
      <SaveTemplateDialog open={templateOpen} draft={draft} onOpenChange={setTemplateOpen} />
    </section>
  );
}

function SaveTemplateDialog({ open, draft, onOpenChange }: { open: boolean; draft: FormDefinition; onOpenChange: (open: boolean) => void }) {
  const __ = useAdminTranslations();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const templateSaving = useRef(false);
  const templateMounted = useRef(false);
  const templateOwner = useRef(draft);
  templateOwner.current = draft;
  const focusHandlers = useRef<ReturnType<typeof createDialogFocusHandlers> | null>(null);
  focusHandlers.current ??= createDialogFocusHandlers();
  useEffect(() => { templateMounted.current = true; return () => { templateMounted.current = false; }; }, []);
  useEffect(() => { if (open) { setName(draft.name); setDescription(draft.description); setError(false); } }, [draft, open]);
  const submit = async () => {
    if (!name.trim() || templateSaving.current) return;
    templateSaving.current = true;
    const retained = draft;
    setPending(true); setError(false);
    try {
      await saveFormTemplate({ name: name.trim(), description: description.trim(), schema: draft.schema });
      if (templateMounted.current && templateOwner.current === retained) onOpenChange(false);
    }
    catch { if (templateMounted.current && templateOwner.current === retained) setError(true); }
    finally { templateSaving.current = false; if (templateMounted.current) setPending(false); }
  };
  return <Dialog.Root open={open} onOpenChange={(next) => { if (!templateSaving.current) onOpenChange(next); }}>
    <Dialog.Content
      onOpenAutoFocus={(event) => focusHandlers.current!.open(event, undefined)}
      onCloseAutoFocus={(event) => focusHandlers.current!.close(event, undefined, true)}
      onEscapeKeyDown={(event) => { if (templateSaving.current) event.preventDefault(); }}
      onInteractOutside={(event) => { if (templateSaving.current) event.preventDefault(); }}
    >
      <Dialog.Title>{__('Save as reusable template')}</Dialog.Title><Dialog.Description mb="4">{__('Save this validated field layout for your future forms. It is private to your account on this Site.')}</Dialog.Description>
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <Flex direction="column" gap="3">
        <Flex direction="column" gap="1"><Text as="label" htmlFor="form-template-name">{__('Template name')}</Text><Input id="form-template-name" required maxLength={100} value={name} disabled={pending} onChange={(event) => setName(event.target.value)} /></Flex>
        <Flex direction="column" gap="1"><Text as="label" htmlFor="form-template-description">{__('Description')}</Text><Textarea id="form-template-description" maxLength={500} value={description} disabled={pending} onChange={(event) => setDescription(event.target.value)} /></Flex>
        {error && <Callout.Root color="red" role="alert"><Callout.Text>{__('The template could not be saved. Try again.')}</Callout.Text></Callout.Root>}
      </Flex>
      <Flex justify="end" wrap="wrap" gap="3" mt="4"><Button type="button" variant="outline" disabled={pending} onClick={() => { if (!templateSaving.current) onOpenChange(false); }}>{__('Cancel')}</Button><Button type="submit" disabled={pending || !name.trim()}>{__(pending ? 'Saving…' : 'Save template')}</Button></Flex>
      </form>
    </Dialog.Content>
  </Dialog.Root>;
}

function downloadFormDefinition(draft: FormDefinition): void {
  const url = URL.createObjectURL(new Blob([exportFormDefinition(draft)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `${draft.name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-') || 'form'}.json`; link.click(); URL.revokeObjectURL(url);
}

function PublishDialog({ open, pending, draft, issues, onOpenChange, onConfirm }: { open: boolean; pending: boolean; draft: FormDefinition; issues: readonly { code: string; field_key?: string }[]; onOpenChange: (open: boolean) => void; onConfirm: () => void }) {
  const __ = useAdminTranslations();
  const focusHandlers = useRef<ReturnType<typeof createDialogFocusHandlers> | null>(null);
  focusHandlers.current ??= createDialogFocusHandlers();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <Dialog.Content
        onOpenAutoFocus={(event) => focusHandlers.current!.open(event, undefined)}
        onCloseAutoFocus={(event) => focusHandlers.current!.close(event, undefined, true)}
        onEscapeKeyDown={(event) => { if (pending) event.preventDefault(); }}
        onInteractOutside={(event) => { if (pending) event.preventDefault(); }}
      >
        <Dialog.Title className="[overflow-wrap:anywhere]">{__('Publish {name}?', { name: draft.name })}</Dialog.Title><Dialog.Description mb="4">{__('The form will accept responses wherever it is embedded.')}</Dialog.Description>
        <dl className="grid grid-cols-2 gap-3"><Summary label="Sections" value={draft.schema.groups.length} /><Summary label="Fields" value={flattenFields(draft.schema.groups as FieldGroupDefinition[]).length} /></dl>
        {issues.length > 0 && <Callout.Root color="red" role="alert" mt="4"><Callout.Text>{__('Resolve these field issues before publishing.')}</Callout.Text><ul className="list-disc pl-5">{issues.map((issue, index) => <li key={`${issue.field_key ?? 'schema'}-${index}`}>{issue.field_key ? `${issue.field_key}: ` : ''}{issue.code}</li>)}</ul></Callout.Root>}
        <Flex justify="end" wrap="wrap" gap="3" mt="4"><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>{__('Keep editing')}</Button><Button type="button" disabled={pending || issues.length > 0} onClick={onConfirm}>{__(pending ? 'Publishing…' : 'Publish form')}</Button></Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}

function Summary({ label, value }: { label: string; value: React.ReactNode }) {
  const __ = useAdminTranslations();
  return <div className="min-w-0"><dt >{__(label)}</dt><dd className="mt-1 truncate">{value}</dd></div>;
}

function SaveStateIcon({ error, saved, dirty, saving, blocked, hasPublishIssues, onReload, reloading = false }: { error: Error | null; saved: boolean; dirty: boolean; saving: boolean; blocked: boolean; hasPublishIssues: boolean; onReload: () => void; reloading?: boolean }) {
  const __ = useAdminTranslations();
  const state = saveState(error, saved, dirty, saving, blocked, hasPublishIssues);
  const Icon = state.icon;
  const conflict = error instanceof FormApiError && error.status === 409;
  return conflict ? (
    <Button variant="ghost" color={state.color} type="button" aria-label={__('Reload server version')} title={__(state.message)} disabled={reloading} onClick={onReload}>
      <Icon className="h-4 w-4" aria-hidden="true" /> {__(reloading ? 'Reloading…' : 'Reload')}
    </Button>
  ) : (
    <Flex asChild align="center" gap="2"><Text size="2" color={state.color} role={error ? 'alert' : 'status'} aria-label={__(state.message)} title={__(state.message)}>
      <Icon className={`h-4 w-4 shrink-0 ${saving ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span className="hidden max-w-44 truncate sm:inline">{__(state.message)}</span>
    </Text></Flex>
  );
}

function saveState(error: Error | null, saved: boolean, dirty: boolean, saving: boolean, blocked: boolean, hasPublishIssues: boolean) {
  if (saving) return { icon: LoaderCircle, message: 'Saving form', color: 'indigo' as const };
  if (error) {
    const message = error instanceof FormApiError && error.status === 409
      ? 'Save conflict. This form changed elsewhere; your changes are preserved. Reload and compare before saving again.'
      : 'Form could not be saved. Try again.';
    return { icon: CircleAlert, message, color: 'red' as const };
  }
  if (blocked) return { icon: CircleAlert, message: hasPublishIssues ? 'Review unsupported fields before publishing.' : 'Add at least one field before publishing.', color: 'amber' as const };
  if (dirty) return { icon: Circle, message: 'Unsaved changes', color: 'amber' as const };
  if (saved) return { icon: CheckCircle2, message: 'Form saved', color: 'green' as const };
  return { icon: CheckCircle2, message: 'All changes saved', color: 'gray' as const };
}

function responsePolicyValid(form: FormDefinition): boolean {
  return (form.opens_at === null || form.closes_at === null || form.closes_at > form.opens_at)
    && (form.response_limit === null || (Number.isSafeInteger(form.response_limit) && form.response_limit >= 1 && form.response_limit <= 1_000_000))
    && (form.retention_days === null || (Number.isSafeInteger(form.retention_days) && form.retention_days >= 1 && form.retention_days <= 3_650));
}

function updateInput(form: FormDefinition): UpdateFormInput {
  return {
    revision: form.revision,
    name: form.name.trim(),
    status: form.status,
    save_and_continue: form.save_and_continue === true,
    opens_at: form.opens_at,
    closes_at: form.closes_at,
    response_limit: form.response_limit,
    retention_days: form.retention_days ?? null,
    description: form.description.trim(),
    submit_label: form.submit_label.trim(),
    confirmation_message: form.confirmation_message.trim(),
    ...(form.confirmation ? { confirmation: form.confirmation } : {}),
    ...(form.confirmations ? { confirmations: form.confirmations } : {}),
    ...(form.notifications ? { notifications: form.notifications } : {}),
    ...(form.webhooks ? { webhooks: form.webhooks } : {}),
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
    label: '',
    description: '',
    sort_order: 0,
    groups: [],
    fields: [
      settingsField('name', 'Name', 'text_input', 'text', 0, '', 8),
      {
        ...settingsField('status', 'Status', 'select', 'select', 1, '', 4),
        options: { type: 'entries', entries: [{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }, { value: 'archived', label: 'Archived' }] },
      },
      settingsField('description', 'Description', 'textarea', 'textarea', 2),
      settingsField('submit_label', 'Submit button', 'text_input', 'text', 3, 'The action label shown to members.', 6),
      settingsField('save_and_continue', 'Save and Continue', 'toggle', 'toggle', 4, 'Allow signed-in members to save answers and return within 30 days.', 6),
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
  width: FieldDefinition['general']['width'] = 12,
): FieldDefinition {
  return {
    key,
    field_type: fieldType,
    value_kind: fieldType === 'toggle' ? 'boolean' : 'text',
    sort_order: sortOrder,
    general: {
      label,
      render_type: renderType,
      description,
      placeholder: '',
      description_placement: 'after',
      size: fieldType === 'textarea' ? 'small' : 'medium',
      label_visibility: 'visible',
      width,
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
    save_and_continue: draft.save_and_continue === true,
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
    save_and_continue: values.save_and_continue === true,
  };
}
