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
  Button,
  AdminSchemaForm,
  adminFormAdapter,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
  Input,
  Tabs,
  TabsContent,
} from '@platform/ui';
import { CheckCircle2, Circle, CircleAlert, ClipboardList, FileDown, LoaderCircle, Plus, Save } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { localizeAdminSchema, useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { FIELD_CARD_DRAG_TYPE, FIELD_GROUP_DRAG_TYPE, FIELD_PALETTE_DRAG_TYPE, FieldSchemaBuilder, readFieldPaletteDrag } from '@platform/ui/field-schema-builder';
import { addFieldPreset, addPage, findField, findGroup, moveFieldToGroup, moveGroupToParent } from '@platform/field';
import { FormApiError, getAdminForm, saveFormTemplate } from './api';
import { formQueryKeys, useAdminForm, useAdminForms, useUpdateForm } from './hooks';
import type { FormConfirmation, FormConfirmationCondition, FormConfirmationRule, FormDefinition, FormNotification, FormStatus, UpdateFormInput } from './types';
import { PdfExportPreview } from './PdfExportPreview';
import { FormRespondentPreview } from './FormRespondentPreview';
import { exportFormDefinition, importFormDefinition, maximumDefinitionFileBytes } from './definitionFile';
import { changeConfirmationOperator, moveConfirmationRule } from './confirmationModel';

import { FormWorkspaceHeader, FormSwitcher, SettingsMenu, toolbarItemClass, settingsMenuItemClass, type EditorSection } from './FormWorkspaceHeader';

const editorSections = new Set<EditorSection>(['edit', 'settings', 'confirmations', 'notifications', 'pdf', 'preview']);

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
  const publishIssues = draft ? fieldSubmissionSchemaIssues(draft.schema as FieldSchemaDefinition, { capabilities: { files: true } }) : [];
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
    return <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5"><p className="border border-[var(--border-strong)] bg-[var(--surface)] py-12 text-center text-[13px] text-[var(--text-secondary)]" role="status">{__('Loading form…')}</p></main>;
  }
  if (!draft) {
    return <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5"><ErrorState title={__('Form unavailable')} onRetry={() => query.refetch()} /></main>;
  }
  const formOptions = formsQuery.data?.items.some((form) => form.id === formId)
    ? formsQuery.data.items
    : [{ id: formId, name: draft.name }, ...(formsQuery.data?.items ?? [])];

  return (
    <>
    <main ref={moveBoundaryRef} id="admin-main" tabIndex={-1} className={`relative p-2 sm:p-3${pdfPreviewOpen ? ' print:hidden' : ''}`}>
      <Tabs value={section} onValueChange={(next) => setSection(next as EditorSection)}>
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
            <Link href={`/admin/forms/${formId}/submissions`} aria-label={__('Entries')} title={__('Entries')} className={toolbarItemClass(false)}><ClipboardList className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{__('Entries')}</span></Link>
            <div className="inline-flex shrink-0 items-center gap-1"><Button size="sm" aria-label={__(update.isPending ? 'Saving…' : publishing ? 'Review and publish' : 'Save form')} className="min-h-11 rounded-md border border-[var(--teal-700)] px-3 shadow-sm" disabled={!dirty || !responsePolicyValid(draft) || update.isPending || reloading || conflict} onClick={() => publishing ? setReviewOpen(true) : save()}><Save className="mr-1.5 size-4" aria-hidden="true" /><span className="sm:hidden">{__(update.isPending ? 'Saving…' : publishing ? 'Publish' : 'Save')}</span><span className="hidden sm:inline">{__(update.isPending ? 'Saving…' : publishing ? 'Review and publish' : 'Save form')}</span></Button>
            <SaveStateIcon error={update.error} saved={update.isSuccess} dirty={dirty} saving={update.isPending} blocked={publishing && !publishReady} hasPublishIssues={publishIssues.length > 0} onReload={reload} reloading={reloading} /></div>
          </>}
        />

        {reloadError && <p role="alert" className="text-[13px] text-[var(--danger)]">{__('Form unavailable')}</p>}

        <TabsContent value="edit" className="mx-auto max-w-[var(--site-content-width)]">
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
        </TabsContent>
      </Tabs>

      {section === 'preview' && <FormRespondentPreview draft={draft} />}
      {section !== 'edit' && section !== 'preview' && <SettingsScreen
        section={section}
        draft={draft}
        onSectionChange={setSection}
        onChange={(next) => { resetUpdate(); setDraft(next); }}
        onPreviewPdf={() => setPdfPreviewOpen(true)}
        onImport={(next) => { resetUpdate(); setDraft(next); setSection('edit'); }}
      />}
      <PublishDialog open={reviewOpen} pending={update.isPending} draft={draft} issues={publishIssues} onOpenChange={setReviewOpen} onConfirm={save} />
    </main>
    <PdfExportPreview open={pdfPreviewOpen} draft={draft} onClose={() => setPdfPreviewOpen(false)} />
    </>
  );
}

function SettingsScreen({ section, draft, onSectionChange, onChange, onPreviewPdf, onImport }: { section: Exclude<EditorSection, 'edit' | 'preview'>; draft: FormDefinition; onSectionChange: (section: EditorSection) => void; onChange: (draft: FormDefinition) => void; onPreviewPdf: () => void; onImport: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const items: Array<{ key: Exclude<EditorSection, 'edit' | 'preview'>; label: string }> = [
    { key: 'settings', label: 'General' },
    { key: 'confirmations', label: 'Confirmations' },
    { key: 'notifications', label: 'Notifications' },
    { key: 'pdf', label: 'PDF and export' },
  ];
  return <section className="mt-2 min-w-0 overflow-hidden border border-[var(--border)] bg-[var(--surface)]" aria-labelledby="form-settings-sections-heading">
    <nav className="flex min-w-0 flex-wrap gap-1 border-b border-[var(--border)] px-2 py-1" aria-label={__('Form settings sections')}>
      <h2 id="form-settings-sections-heading" className="sr-only">{__('Form settings')}</h2>
      {items.map((item) => <button key={item.key} type="button" className={settingsMenuItemClass(section === item.key, 'sections')} aria-current={section === item.key ? 'page' : undefined} onClick={() => onSectionChange(item.key)}>{__(item.label)}</button>)}
    </nav>
    <div className="mx-auto min-w-0 max-w-[var(--site-content-width)] p-3 sm:p-4">
      {section === 'settings' && <FormSettings draft={draft} onChange={onChange} />}
      {section === 'confirmations' && <FormConfirmations draft={draft} onChange={onChange} />}
      {section === 'notifications' && <FormNotifications draft={draft} onChange={onChange} />}
      {section === 'pdf' && <FormPdfSettings draft={draft} onPreview={onPreviewPdf} onImport={onImport} />}
    </div>
  </section>;
}

function PageToolbar({ activePageKey, active, groups, onAdd, onSelect, onReorder, onMoveToPage, onInsertField }: { activePageKey?: string; active: boolean; groups: FieldGroupDefinition[]; onAdd: () => void; onSelect: (pageKey: string) => void; onReorder: (groupKey: string, index: number) => void; onMoveToPage: (elementKey: string, pageKey: string, kind: 'field' | 'group') => void; onInsertField: (field: NonNullable<ReturnType<typeof readFieldPaletteDrag>>, pageKey: string) => void }) {
  const __ = useAdminTranslations();
  const [draggedPageKey, setDraggedPageKey] = useState<string>();
  const pageStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const selected = pageStrip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, activePageKey, groups]);
  return (
    <div ref={pageStrip} className="flex min-w-0 max-w-full items-center overflow-x-auto" aria-label={__('Form pages')}>
      {groups.map((group) => (
        <button key={group.key} data-page-key={group.key} type="button" draggable className={toolbarItemClass(active && group.key === activePageKey)} aria-current={active && group.key === activePageKey ? 'page' : undefined} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData(FIELD_GROUP_DRAG_TYPE, group.key); setDraggedPageKey(group.key); }} onDragEnd={() => setDraggedPageKey(undefined)} onDragEnter={(event) => { if (event.dataTransfer.types.includes(FIELD_PALETTE_DRAG_TYPE)) onSelect(group.key); }} onDragOver={(event) => { const types = event.dataTransfer.types; if ((draggedPageKey && draggedPageKey !== group.key) || types.includes(FIELD_PALETTE_DRAG_TYPE) || types.includes(FIELD_CARD_DRAG_TYPE) || types.includes(FIELD_GROUP_DRAG_TYPE)) { event.preventDefault(); onSelect(group.key); } }} onDrop={(event) => { event.preventDefault(); const palette = readFieldPaletteDrag(event.dataTransfer, { files: true }); if (palette) { onInsertField(palette, group.key); setDraggedPageKey(undefined); return; } const hasField = event.dataTransfer.types.includes(FIELD_CARD_DRAG_TYPE); const elementKey = event.dataTransfer.getData(hasField ? FIELD_CARD_DRAG_TYPE : FIELD_GROUP_DRAG_TYPE); const sourcePageKey = event.dataTransfer.getData(FIELD_GROUP_DRAG_TYPE); const targetIndex = groups.findIndex((page) => page.key === group.key); const after = event.clientX >= event.currentTarget.getBoundingClientRect().x + event.currentTarget.getBoundingClientRect().width / 2; if (!hasField && sourcePageKey && groups.some((page) => page.key === sourcePageKey)) onReorder(sourcePageKey, targetIndex + (after ? 1 : 0)); else if (elementKey && (hasField || elementKey !== group.key)) onMoveToPage(elementKey, group.key, hasField ? 'field' : 'group'); setDraggedPageKey(undefined); }} onClick={() => onSelect(group.key)}>
          {group.label || __('Page {number}', { number: group.sort_order + 1 })}
        </button>
      ))}
      <button type="button" className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-[2px] text-[var(--link)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" aria-label={__('Add page')} title={__('Add page')} onClick={onAdd}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function FormNotifications({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const notifications = draft.notifications ?? [];
  const [newNotificationKey, setNewNotificationKey] = useState<string>();
  const fields = flattenFields(draft.schema.groups as FieldGroupDefinition[]).filter((field) => !field.input.remove_field).map((field) => ({ key: field.key, label: field.general.label }));
  const setNotifications = (next: FormNotification[]) => onChange({ ...draft, notifications: next });
  const updateNotification = (index: number, next: FormNotification) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? next : item));
  return <section className="min-w-0" aria-labelledby="form-notifications-heading">
    <h2 id="form-notifications-heading" className="text-base font-semibold">{__('Notifications')}</h2>
    <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{__('Send an email after a response is saved.')}</p>
    <MergeTagHints fields={fields} />
    <Accordion className="mt-3 border-y border-[var(--border)]">
      {notifications.map((notification, index) => <AccordionItem key={notification.key} open={notification.key === newNotificationKey}>
        <AccordionTrigger className="min-h-11 break-words px-0 py-2 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"><span>{notification.subject || __('Notifications')}</span><span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">{__(notification.enabled ? 'Enabled' : 'Inactive')}{notification.condition && <> · {notification.condition.conditions.length} {__(notification.condition.match === 'all' ? 'All conditions' : 'Any condition')}</>}</span></AccordionTrigger>
        <AccordionContent className="px-0 py-3">
        <div className="flex items-center justify-between gap-2"><label className="flex min-h-11 items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={notification.enabled} onChange={(event) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? { ...item, enabled: event.target.checked } : item))} />{__('Enabled')}</label><button type="button" className="min-h-11 text-xs text-[var(--danger)] underline" onClick={() => setNotifications(notifications.filter((_, itemIndex) => itemIndex !== index))}>{__('Remove notification')}</button></div>
        <label htmlFor={`${notification.key}-recipients`} className="mt-3 block text-[13px] font-semibold">{__('Recipients')}</label><NotificationRecipientsInput id={`${notification.key}-recipients`} value={notification.to} onChange={(to) => updateNotification(index, { ...notification, to })} />
        <label htmlFor={`${notification.key}-subject`} className="mt-3 block text-[13px] font-semibold">{__('Subject')}</label><Input id={`${notification.key}-subject`} className="mt-1 min-h-11 rounded-[2px]" value={notification.subject} onChange={(event) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? { ...item, subject: event.target.value } : item))} />
        <label htmlFor={`${notification.key}-body`} className="mt-3 block text-[13px] font-semibold">{__('Body')}</label><textarea id={`${notification.key}-body`} className="mt-1 min-h-24 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-[14px]" value={notification.body} onChange={(event) => setNotifications(notifications.map((item, itemIndex) => itemIndex === index ? { ...item, body: event.target.value } : item))} />
        <label className="mt-3 flex min-h-11 items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={notification.condition !== undefined} onChange={(event) => {
          if (event.target.checked) updateNotification(index, { ...notification, condition: { match: 'all', conditions: [] } });
          else { const { condition: _condition, ...unconditional } = notification; void _condition; updateNotification(index, unconditional); }
        }} />{__('Send only when conditions match')}</label>
        {notification.condition && <ConditionGroupEditor prefix={notification.key} group={notification.condition} fields={fields} onChange={(condition) => updateNotification(index, { ...notification, condition })} />}
        </AccordionContent>
      </AccordionItem>)}
    </Accordion>
    <Button type="button" size="sm" variant="outline" className="mt-3 min-h-11 rounded-[2px]" disabled={notifications.length >= 20} onClick={() => { const key = `notification-${crypto.randomUUID()}`; setNewNotificationKey(key); setNotifications([...notifications, { key, enabled: true, to: [''], subject: '', body: '' }]); }}>{__('Add notification')}</Button>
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
  return <Input id={id} className="mt-1 min-h-11 rounded-[2px]" value={text} onChange={(event) => {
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
      <h2 id="form-confirmations-heading" className="text-base font-semibold">{__('Confirmations')}</h2>
      <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{__('Choose the first matching confirmation after a response. Rules are evaluated in order; the default is used when none match.')}</p>
      <MergeTagHints fields={fields} />
      <div className="mt-3 border-t border-[var(--border)] py-3">
        <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{__('Default confirmation')}</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">{__('Shown when no conditional rule matches.')}</p></div><span className="text-xs text-[var(--text-secondary)]">{__('Always')}</span></div>
        <ConfirmationEditor prefix="default" confirmation={confirmation} fields={fields} onChange={updateConfirmation} />
      </div>
      <Accordion className="border-y border-[var(--border)]">
        {rules.map((rule, index) => <AccordionItem key={rule.key} open={rule.key === newRuleKey}>
          <AccordionTrigger className="min-h-11 break-words px-0 py-2 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">{rule.name}<span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">{__('Rule {number} · evaluated in order', { number: index + 1 })} · {rule.conditions.length} {__(rule.match === 'all' ? 'All conditions' : 'Any condition')}</span></AccordionTrigger>
          <AccordionContent className="px-0 py-3">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1"><Input aria-label={__('Confirmation rule name')} value={rule.name} className="min-h-11 rounded-[2px] font-semibold" onChange={(event) => updateRules(rules.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} /></div><Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[2px] text-[var(--danger)]" onClick={() => updateRules(rules.filter((_, itemIndex) => itemIndex !== index))}>{__('Remove')}</Button></div>
          <div className="mt-3 flex gap-2"><Button type="button" size="sm" variant="outline" className="min-h-11" disabled={index === 0} onClick={() => updateRules(moveConfirmationRule(rules, index, -1))}>{__('Move up')}</Button><Button type="button" size="sm" variant="outline" className="min-h-11" disabled={index === rules.length - 1} onClick={() => updateRules(moveConfirmationRule(rules, index, 1))}>{__('Move down')}</Button></div>
          <ConditionGroupEditor prefix={rule.key} group={rule} fields={fields} onChange={(group) => updateRules(rules.map((item, itemIndex) => itemIndex === index ? { ...item, ...group } : item))} />
          <ConfirmationEditor prefix={rule.key} confirmation={rule.confirmation} fields={fields} onChange={(next) => updateRules(rules.map((item, itemIndex) => itemIndex === index ? { ...item, confirmation: next } : item))} />
          </AccordionContent>
        </AccordionItem>)}
      </Accordion>
      <Button type="button" size="sm" variant="outline" className="mt-3 min-h-11 rounded-[2px]" onClick={addRule} disabled={rules.length >= 20}>{__('Add conditional confirmation')}</Button>
    </section>
  );
}

function MergeTagHints({ fields }: { fields: Array<{ key: string; label: string }> }) {
  const __ = useAdminTranslations();
  const [selected, setSelected] = useState('{{ form.name }}');
  const tags = [{ value: '{{ form.name }}', label: __('Form name') }, { value: '{{ form.id }}', label: __('Form ID') }, ...fields.map((field) => ({ value: `{{ field(${JSON.stringify(field.key)}) }}`, label: field.label }))];
  const value = tags.some((tag) => tag.value === selected) ? selected : tags[0]!.value;
  return <Accordion className="mt-3 border border-[var(--border)]"><AccordionItem>
    <AccordionTrigger>{__('Merge tags')}</AccordionTrigger><AccordionContent>
    <p className="mt-2 text-xs text-[var(--text-secondary)]">{__('Copy a tag into a message, email subject or body. Links and recipients stay unchanged.')}</p>
    <div className="mt-2 grid gap-2 sm:grid-cols-2"><select aria-label={__('Select a merge tag')} className="min-h-11 min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px]" value={value} onChange={(event) => setSelected(event.target.value)}>{tags.map((tag) => <option key={tag.value} value={tag.value}>{tag.label}</option>)}</select><Input aria-label={__('Merge tag')} readOnly className="min-h-11 min-w-0 rounded-[2px]" value={value} onFocus={(event) => event.currentTarget.select()} onClick={(event) => event.currentTarget.select()} /></div>
  </AccordionContent></AccordionItem></Accordion>;
}

function ConditionGroupEditor({ prefix, group, fields, onChange }: { prefix: string; group: { match: 'all' | 'any'; conditions: FormConfirmationCondition[] }; fields: Array<{ key: string; label: string }>; onChange: (group: { match: 'all' | 'any'; conditions: FormConfirmationCondition[] }) => void }) {
  const __ = useAdminTranslations();
  return <div>
    <div className="mt-3 flex flex-wrap items-center gap-2"><label htmlFor={`${prefix}-match`} className="text-[13px] font-semibold">{__('Match')}</label><select id={`${prefix}-match`} className="min-h-11 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px]" value={group.match} onChange={(event) => onChange({ ...group, match: event.target.value as 'all' | 'any' })}><option value="all">{__('All conditions')}</option><option value="any">{__('Any condition')}</option></select></div>
    {group.conditions.length === 0 && <p className="mt-2 text-xs text-[var(--text-secondary)]">{__('Add a condition. Empty rules do not match any response.')}</p>}
    <div className="mt-3 grid gap-2">{group.conditions.map((condition, index) => <ConditionEditor key={`${prefix}-${index}`} condition={condition} fields={fields} onChange={(next) => onChange({ ...group, conditions: group.conditions.map((entry, entryIndex) => entryIndex === index ? next : entry) })} onRemove={() => onChange({ ...group, conditions: group.conditions.filter((_, entryIndex) => entryIndex !== index) })} />)}</div>
    <Button type="button" size="sm" variant="outline" className="mt-3 min-h-11 rounded-[2px]" onClick={() => onChange({ ...group, conditions: [...group.conditions, { field_key: fields[0]?.key ?? '', operator: 'equals', value: '' }] })} disabled={!fields.length || group.conditions.length >= 20}>{__('Add condition')}</Button>
  </div>;
}

function ConditionEditor({ condition, fields, onChange, onRemove }: { condition: FormConfirmationCondition; fields: Array<{ key: string; label: string }>; onChange: (condition: FormConfirmationCondition) => void; onRemove: () => void }) {
  const __ = useAdminTranslations();
  return <div className="grid min-w-0 grid-cols-2 items-center gap-2 border-b border-[var(--border)] pb-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
    <select aria-label={__('Field')} className="min-h-11 min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px]" value={condition.field_key} onChange={(event) => onChange({ ...condition, field_key: event.target.value })}>
      {!fields.some((field) => field.key === condition.field_key) && <option value={condition.field_key}>{condition.field_key}</option>}
      {fields.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}
    </select>
    <select aria-label={__('Operator')} className="min-h-11 min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px]" value={condition.operator} onChange={(event) => onChange(changeConfirmationOperator(condition, event.target.value as FormConfirmationCondition['operator']))}>
      <option value="equals">{__('Equals')}</option><option value="not_equals">{__('Does not equal')}</option><option value="contains">{__('Contains')}</option><option value="is_empty">{__('Is empty')}</option><option value="is_not_empty">{__('Is not empty')}</option>
    </select>
    {condition.operator !== 'is_empty' && condition.operator !== 'is_not_empty' ? <Input aria-label={__('Value')} className="min-h-11 min-w-0 rounded-[2px]" value={condition.value ?? ''} onChange={(event) => onChange({ ...condition, value: event.target.value })} placeholder={__('Value')} /> : <span className="text-xs text-[var(--text-secondary)]">{__('No value required')}</span>}
    <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[2px] text-[var(--danger)]" onClick={onRemove}>{__('Remove')}</Button>
  </div>;
}

function ConfirmationEditor({ prefix, confirmation, onChange }: { prefix: string; confirmation: FormConfirmation; fields: Array<{ key: string; label: string }>; onChange: (confirmation: FormConfirmation) => void }) {
  const __ = useAdminTranslations();
  return <div className={`mt-3 grid min-w-0 gap-3 ${confirmation.type === 'message' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
    <div className="min-w-0"><label htmlFor={`${prefix}-type`} className="text-[13px] font-semibold">{__('Confirmation type')}</label><select id={`${prefix}-type`} className="mt-1 min-h-11 w-full min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[14px]" value={confirmation.type} onChange={(event) => { const type = event.target.value as FormConfirmation['type']; onChange(type === 'page' ? { type, message: confirmation.message, page: confirmation.page ?? '/' } : type === 'redirect' ? { type, message: confirmation.message, url: confirmation.url ?? 'https://' } : { type: 'message', message: confirmation.message }); }}><option value="message">{__('Show message')}</option><option value="page">{__('Show page')}</option><option value="redirect">{__('Redirect')}</option></select></div>
    {confirmation.type === 'page' && <div className="min-w-0"><label htmlFor={`${prefix}-page`} className="text-[13px] font-semibold">{__('Page path')}</label><Input id={`${prefix}-page`} className="mt-1 min-h-11 min-w-0 rounded-[2px]" value={confirmation.page ?? ''} onChange={(event) => onChange({ ...confirmation, page: event.target.value })} /></div>}
    {confirmation.type === 'redirect' && <div className="min-w-0"><label htmlFor={`${prefix}-url`} className="text-[13px] font-semibold">{__('Redirect URL')}</label><Input id={`${prefix}-url`} className="mt-1 min-h-11 min-w-0 rounded-[2px]" type="url" value={confirmation.url ?? ''} onChange={(event) => onChange({ ...confirmation, url: event.target.value })} /></div>}
    <div className="min-w-0 sm:col-span-2"><label htmlFor={prefix === 'default' ? 'form-confirmation-message' : `${prefix}-message`} className="text-[13px] font-semibold">{__('Message')}</label><textarea id={prefix === 'default' ? 'form-confirmation-message' : `${prefix}-message`} className="mt-1 min-h-24 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-[14px]" value={confirmation.message} onChange={(event) => onChange({ ...confirmation, message: event.target.value })} /></div>
  </div>;
}

function FormSettings({ draft, onChange }: { draft: FormDefinition; onChange: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  return (
    <section className="min-w-0" aria-labelledby="form-settings-heading">
      <h2 id="form-settings-heading" className="text-base font-semibold">{__('Form settings')}</h2>
      <AdminSchemaForm
        schema={localizeAdminSchema(formSettingsSchema, __)}
        values={formSettingsValues(draft)}
        onValuesChange={(values) => onChange(formFromSettingsValues(draft, values))}
      />
      <fieldset className="mt-4 grid min-w-0 gap-3 sm:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold">{__('Response availability and privacy')}</legend>
        {(['opens_at', 'closes_at'] as const).map((key) => <div key={key} className="min-w-0">
          <adminFormAdapter.Label controlId={`form-settings-${key}`} id={`form-settings-${key}-label`} hidden={false} required={false}>{key === 'opens_at' ? __('Opens at (UTC)') : __('Closes at (UTC)')}</adminFormAdapter.Label>
          <Input id={`form-settings-${key}`} className={`${adminFormAdapter.controlClassName} min-h-11`} type="datetime-local" step="any" min="0001-01-01T00:00" max="9999-12-31T23:59:59.999" value={draft[key]?.replace(/(?::00)?\.000Z$/u, '').replace(/Z$/u, '') ?? ''} onChange={(event) => {
            const value = event.currentTarget.value;
            if (!value) onChange({ ...draft, [key]: null });
            else if (event.currentTarget.validity.valid) onChange({ ...draft, [key]: new Date(`${value}Z`).toISOString() });
          }} />
        </div>)}
        <div className="min-w-0">
          <adminFormAdapter.Label controlId="form-settings-response-limit" id="form-settings-response-limit-label" hidden={false} required={false}>{__('Total response limit')}</adminFormAdapter.Label>
          <Input id="form-settings-response-limit" className={`${adminFormAdapter.controlClassName} min-h-11`} type="number" min="1" max="1000000" step="1" value={draft.response_limit ?? ''} onChange={(event) => {
            if (!event.currentTarget.value) onChange({ ...draft, response_limit: null });
            else onChange({ ...draft, response_limit: Number(event.currentTarget.value) });
          }} />
        </div>
        <div className="min-w-0">
          <adminFormAdapter.Label controlId="form-settings-retention-days" id="form-settings-retention-days-label" hidden={false} required={false}>{__('Response retention (days)')}</adminFormAdapter.Label>
          <Input id="form-settings-retention-days" className={`${adminFormAdapter.controlClassName} min-h-11`} type="number" min="1" max="3650" step="1" value={draft.retention_days ?? ''} onChange={(event) => {
            if (!event.currentTarget.value) onChange({ ...draft, retention_days: null });
            else onChange({ ...draft, retention_days: Number(event.currentTarget.value) });
          }} />
        </div>
        <p className="text-sm text-[var(--text-secondary)] sm:col-span-4">{__('Leave blank for no schedule, limit, or automatic response expiry. Saved answers do not reserve a response slot.')}</p>
        <label className="flex min-h-11 items-center gap-2 text-[13px] font-semibold sm:col-span-4">
          <input type="checkbox" checked={draft.spam_protection?.honeypot === true} onChange={(event) => onChange({ ...draft, spam_protection: { honeypot: event.target.checked } })} />
          {__('Enable honeypot spam protection')}
        </label>
        <p className="text-sm text-[var(--text-secondary)] sm:col-span-4">{__('Adds a hidden website field and rejects automated responses that fill it.')}</p>
        {!responsePolicyValid(draft) && <p role="alert" className="text-sm text-[var(--danger)] sm:col-span-4">{__('Closing must follow opening. The response limit must be a whole number from 1 to 1,000,000. Retention must be a whole number from 1 to 3,650 days.')}</p>}
      </fieldset>
    </section>
  );
}

function FormPdfSettings({ draft, onPreview, onImport }: { draft: FormDefinition; onPreview: () => void; onImport: (draft: FormDefinition) => void }) {
  const __ = useAdminTranslations();
  const [importError, setImportError] = useState(false);
  const [importPending, setImportPending] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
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
      <h2 id="form-pdf-heading" className="text-base font-semibold">{__('PDF design and export')}</h2>
      <p className="mt-1 text-[13px] leading-5 text-[var(--text-secondary)]">
        {__('The PDF uses this form’s title, description, sections, and fields in a print-ready layout.')}
      </p>
      <div className="mt-3 border-y border-[var(--border)] py-3">
        <p className="text-[13px] font-semibold text-[var(--text-primary)]">{draft.name}</p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {__('{sections} {sectionLabel} · {fields} fields', { sections: draft.schema.groups.length, sectionLabel: __(draft.schema.groups.length === 1 ? 'section' : 'sections'), fields: flattenFields(draft.schema.groups as FieldGroupDefinition[]).length })}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" className="min-h-11 rounded-[2px]" onClick={onPreview}>
        <FileDown size={15} aria-hidden="true" /> {__('Preview and export PDF')}
      </Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[2px]" onClick={() => downloadFormDefinition(draft)}>{__('Export definition')}</Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[2px]" onClick={() => setTemplateOpen(true)}>{__('Save as template')}</Button>
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[2px] border border-[var(--border-strong)] px-3 text-[13px] font-medium hover:bg-[var(--surface-2)] focus-within:ring-2 focus-within:ring-[var(--focus)]">{__('Import definition')}<input type="file" accept="application/json,.json" className="sr-only" disabled={importPending} aria-busy={importPending} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importDefinition(file); event.currentTarget.value = ''; }} /></label>
      </div>
      {importError && <p className="mt-2 text-[13px] text-[var(--danger)]" role="alert">{__('Invalid form definition file')}</p>}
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
  useEffect(() => { if (open) { setName(draft.name); setDescription(draft.description); setError(false); } }, [draft, open]);
  const submit = async () => {
    if (!name.trim() || pending) return;
    setPending(true); setError(false);
    try { await saveFormTemplate({ name: name.trim(), description: description.trim(), schema: draft.schema }); onOpenChange(false); }
    catch { setError(true); }
    finally { setPending(false); }
  };
  return <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
    <DialogContent closeDisabled={pending}>
      <DialogHeader><DialogTitle>{__('Save as reusable template')}</DialogTitle><DialogDescription>{__('Save this validated field layout for your future forms. It is private to your account on this Site.')}</DialogDescription></DialogHeader>
      <DialogBody className="space-y-3">
        <div><label htmlFor="form-template-name" className="text-[13px] font-semibold">{__('Template name')}</label><Input id="form-template-name" className="mt-1 min-h-11 rounded-[2px]" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></div>
        <div><label htmlFor="form-template-description" className="text-[13px] font-semibold">{__('Description')}</label><textarea id="form-template-description" className="mt-1 min-h-20 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-[14px]" maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} /></div>
        {error && <p className="text-[13px] text-[var(--danger)]" role="alert">{__('The template could not be saved. Try again.')}</p>}
      </DialogBody>
      <DialogFooter><Button className="min-h-11" type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>{__('Cancel')}</Button><Button className="min-h-11" type="button" disabled={pending || !name.trim()} onClick={() => void submit()}>{__(pending ? 'Saving…' : 'Save template')}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function downloadFormDefinition(draft: FormDefinition): void {
  const url = URL.createObjectURL(new Blob([exportFormDefinition(draft)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `${draft.name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-') || 'form'}.json`; link.click(); URL.revokeObjectURL(url);
}

function PublishDialog({ open, pending, draft, issues, onOpenChange, onConfirm }: { open: boolean; pending: boolean; draft: FormDefinition; issues: readonly { code: string; field_key?: string }[]; onOpenChange: (open: boolean) => void; onConfirm: () => void }) {
  const __ = useAdminTranslations();
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader><DialogTitle>{__('Publish {name}?', { name: draft.name })}</DialogTitle><DialogDescription>{__('The form will accept responses wherever it is embedded.')}</DialogDescription></DialogHeader>
        <DialogBody><dl className="grid grid-cols-2 gap-3 text-center"><Summary label="Sections" value={draft.schema.groups.length} /><Summary label="Fields" value={flattenFields(draft.schema.groups as FieldGroupDefinition[]).length} /></dl>{issues.length > 0 && <div className="mt-4 border border-[var(--warning-border)] bg-[var(--warning-surface)] p-3 text-sm text-[var(--warning)]" role="alert"><p className="font-semibold">{__('Resolve these field issues before publishing.')}</p><ul className="mt-2 list-disc pl-5">{issues.map((issue, index) => <li key={`${issue.field_key ?? 'schema'}-${index}`}>{issue.field_key ? `${issue.field_key}: ` : ''}{issue.code}</li>)}</ul></div>}</DialogBody>
        <DialogFooter><Button className="min-h-11" type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>{__('Keep editing')}</Button><Button className="min-h-11" type="button" disabled={pending || issues.length > 0} onClick={onConfirm}>{__(pending ? 'Publishing…' : 'Publish form')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value }: { label: string; value: React.ReactNode }) {
  const __ = useAdminTranslations();
  return <div className="min-w-0 border border-[var(--border)] bg-[var(--surface-2)] p-3"><dt className="text-xs text-[var(--text-secondary)]">{__(label)}</dt><dd className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">{value}</dd></div>;
}

function SaveStateIcon({ error, saved, dirty, saving, blocked, hasPublishIssues, onReload, reloading = false }: { error: Error | null; saved: boolean; dirty: boolean; saving: boolean; blocked: boolean; hasPublishIssues: boolean; onReload: () => void; reloading?: boolean }) {
  const __ = useAdminTranslations();
  const state = saveState(error, saved, dirty, saving, blocked, hasPublishIssues);
  const Icon = state.icon;
  const conflict = error instanceof FormApiError && error.status === 409;
  return conflict ? (
    <button type="button" className={`inline-flex min-h-11 shrink-0 items-center gap-1 px-2 text-xs font-medium ${state.className}`} aria-label={__('Reload server version')} title={__(state.message)} disabled={reloading} onClick={onReload}>
      <Icon className="h-4 w-4" aria-hidden="true" /> {__(reloading ? 'Reloading…' : 'Reload')}
    </button>
  ) : (
    <span className={`grid min-h-11 min-w-11 shrink-0 place-items-center ${state.className}`} role={error ? 'alert' : 'status'} aria-label={__(state.message)} title={__(state.message)}>
      <Icon className={`h-4 w-4 ${saving ? 'animate-spin' : ''}`} aria-hidden="true" />
    </span>
  );
}

function saveState(error: Error | null, saved: boolean, dirty: boolean, saving: boolean, blocked: boolean, hasPublishIssues: boolean) {
  if (saving) return { icon: LoaderCircle, message: 'Saving form', className: 'text-[var(--link)]' };
  if (error) {
    const message = error instanceof FormApiError && error.status === 409
      ? 'Save conflict. This form changed elsewhere; your changes are preserved. Reload and compare before saving again.'
      : 'Form could not be saved. Try again.';
    return { icon: CircleAlert, message, className: 'text-[var(--danger)]' };
  }
  if (blocked) return { icon: CircleAlert, message: hasPublishIssues ? 'Review unsupported fields before publishing.' : 'Add at least one field before publishing.', className: 'text-[var(--warning)]' };
  if (dirty) return { icon: Circle, message: 'Unsaved changes', className: 'text-[var(--warning)]' };
  if (saved) return { icon: CheckCircle2, message: 'Form saved', className: 'text-[var(--success)]' };
  return { icon: CheckCircle2, message: 'All changes saved', className: 'text-[var(--text-secondary)]' };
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
