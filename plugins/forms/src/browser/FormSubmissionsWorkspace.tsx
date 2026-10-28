'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, Input } from '@platform/ui';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { SiteLink as Link, useSiteHref } from './host.tsx';
import { useFormsHost, type AdminListColumn } from './host.tsx';
import { useAdminTranslations } from './host.tsx';
import { useAdminForm, useAdminForms, useFormSubmission, useFormSubmissionAudit, useFormSubmissions, useFormDrafts, useDeleteFormDraft, useRedactFormSubmission } from './hooks.ts';
import { exportFormSubmissions } from './api.ts';
import { formExportPolicy } from '@platform/api-client/form-export-policy';
import { formatSubmissionTime } from './model.ts';
import type { FormDefinition, FormSubmissionDetail, FormSubmissionSummary, FormDraftSummary } from './types.ts';
import { AttachmentDownload } from './AttachmentDownload.tsx';

import { FormWorkspaceHeader, FormSwitcher, SettingsMenu, toolbarItemClass } from './FormWorkspaceHeader.tsx';

const pageSize = 20;

function submissionColumns(__: ReturnType<typeof useAdminTranslations>, onView: (key: string) => void): AdminListColumn<FormSubmissionSummary>[] { return [
  {
    key: 'received',
    header: 'Received',
    primary: true,
    className: 'font-medium tabular-nums text-[var(--text-primary)]',
    render: (submission) => formatSubmissionTime(submission.submitted_at),
  },
  {
    key: 'submitted-by',
    header: 'Submitted by',
    className: 'text-[var(--text-secondary)]',
    render: (submission) => __(submission.submitted_by_user_id ? 'Signed-in member' : 'Unavailable'),
  },
  {
    key: 'answers',
    header: 'Answers',
    kind: 'number', align: 'end',
    className: 'tabular-nums text-[var(--text-secondary)]',
    render: (submission) => submission.answer_count,
  },
  {
    key: 'state',
    header: 'State',
    kind: 'status',
    className: 'text-[var(--text-secondary)]',
    render: (submission) => <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${submission.state === 'redacted' ? 'border-[var(--danger-border)] text-[var(--danger)]' : 'border-[var(--border-strong)] text-[var(--text-secondary)]'}`}>{__(submission.state === 'redacted' ? 'Redacted' : 'Active')}</span>,
  },
  {
    key: 'actions', header: 'Actions', kind: 'actions', align: 'end',
    render: (submission) => <Button type="button" size="sm" variant="outline" onClick={() => onView(submission.submission_key)}>{__('View')}</Button>,
  },
]; }

function draftColumns(__: ReturnType<typeof useAdminTranslations>, onDelete: (id: string) => void): AdminListColumn<FormDraftSummary>[] { return [
  { key: 'updated', header: 'Last saved', primary: true, render: (draft) => formatSubmissionTime(draft.updated_at) },
  { key: 'owner', header: 'Member', render: (draft) => draft.owner_user_id },
  { key: 'answers', header: 'Saved answers', kind: 'number', align: 'end', className: 'tabular-nums', render: (draft) => draft.answer_count },
  { key: 'expires', header: 'Expires', render: (draft) => formatSubmissionTime(draft.expires_at) },
  { key: 'state', header: 'State', render: () => <span className="text-[var(--text-secondary)]">{__('In progress')}</span> },
  { key: 'actions', header: 'Actions', kind: 'actions', align: 'end', render: (draft) => <Button type="button" size="sm" variant="outline" className="text-[var(--danger)]" onClick={() => onDelete(draft.id)}>{__('Delete')}</Button> },
]; }

export function FormSubmissionsWorkspace({ formId }: { formId: string }) {
  return <FormResponses key={formId} formId={formId} />;
}

function FormResponses({ formId }: { formId: string }) {
  const { AdminWorkspace, AdminListToolbar, AdminListEmpty, AdminListTable, AdminListBottomControls, AdminListPagination } = useFormsHost();
  const __ = useAdminTranslations();
  const [offset, setOffset] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKey = searchParams.get('response') ?? '';
  const showingDrafts = searchParams.get('view') === 'drafts';
  const setSelectedKey = (key: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current);
    if (key) next.set('response', key);
    else next.delete('response');
    return next;
  });
  const [search, setSearch] = useState('');
  const [exportPending, setExportPending] = useState(false);
  const [exportError, setExportError] = useState(false);
  const exportAbort = useRef<AbortController | undefined>(undefined);
  const form = useAdminForm(formId);
  const submissions = useFormSubmissions(formId, { limit: pageSize, offset, search: search.trim() || undefined }, !showingDrafts);
  const drafts = useFormDrafts(formId, { limit: pageSize, offset, search: search.trim() || undefined }, showingDrafts);
  const deleteDraft = useDeleteFormDraft();
  const [draftDeleteTarget, setDraftDeleteTarget] = useState('');
  useEffect(() => { setOffset(0); setSearch(''); }, [showingDrafts]);
  const detail = useFormSubmission(formId, selectedKey);
  const redact = useRedactFormSubmission();
  const [redactTarget, setRedactTarget] = useState('');
  const redactAbort = useRef<AbortController | undefined>(undefined);
  const resetRedact = redact.reset;
  useEffect(() => {
    resetRedact();
    setRedactTarget('');
    return () => {
      redactAbort.current?.abort();
      redactAbort.current = undefined;
    };
  }, [selectedKey, resetRedact]);
  const title = form.data ? __('{name} responses', { name: form.data.name }) : __('Form responses');
  useEffect(() => {
    setExportPending(false);
    setExportError(false);
    return () => { exportAbort.current?.abort(); exportAbort.current = undefined; };
  }, [search, showingDrafts]);
  const exportResponses = async () => {
    if (!submissions.data?.page.total || exportAbort.current) return;
    const controller = new AbortController();
    let timedOut = false;
    const deadline = window.setTimeout(() => { timedOut = true; controller.abort(); }, formExportPolicy.timeoutMs);
    exportAbort.current = controller;
    setExportError(false);
    setExportPending(true);
    try {
      const result = await exportFormSubmissions(formId, search.trim() || undefined, controller.signal);
      controller.signal.throwIfAborted();
      const csv = result.csv;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      try {
        link.href = url;
        link.download = `${slugify(form.data?.name ?? 'form')}-responses.csv`;
        link.click();
      } finally { URL.revokeObjectURL(url); }
    } catch {
      if (exportAbort.current === controller && (!controller.signal.aborted || timedOut)) setExportError(true);
    } finally {
      window.clearTimeout(deadline);
      if (exportAbort.current === controller) {
        exportAbort.current = undefined;
        setExportPending(false);
      }
    }
  };

  return (
    <AdminWorkspace
      title={title}
      description="Review responses received by this form."
      help="Responses are read-only. Each row shows when a response arrived and how many answers it contains."
      hidePageHeader
      header={<FormEntriesHeader formId={formId} form={form.data} />}
      action={<Button asChild variant="outline" size="sm"><Link href={`/admin/forms/${formId}`}>{__('Edit form')}</Link></Button>}
      listControls={<AdminListToolbar label={showingDrafts ? 'Partial entries' : 'Responses'} total={(showingDrafts ? drafts.data?.page.total : submissions.data?.page.total)} actions={<nav className="flex min-w-0 flex-wrap items-center gap-1" aria-label={__('Entries')}>
          <Button asChild variant="ghost" className={toolbarItemClass(!showingDrafts)}><Link href={`/admin/forms/${formId}/submissions`} aria-current={!showingDrafts ? 'page' : undefined}>{__('Responses')}</Link></Button>
          <Button asChild variant="ghost" className={toolbarItemClass(showingDrafts)}><Link href={`/admin/forms/${formId}/submissions?view=drafts`} aria-current={showingDrafts ? 'page' : undefined}>{__('Partial entries')}</Link></Button>
        </nav>} extensions={<div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
          <Input type="search" value={search} className="min-w-0 flex-1" placeholder={__(showingDrafts ? 'Search member IDs' : 'Search responses')} aria-label={__(showingDrafts ? 'Search member IDs' : 'Search responses')} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} />
          {!showingDrafts && <><Button type="button" size="sm" variant="outline" disabled={!submissions.data?.page.total || exportPending} onClick={() => void exportResponses()}><Download size={15} aria-hidden="true" /> {__(exportPending ? 'Exporting…' : 'Export all')}</Button>{exportPending && <Button type="button" size="sm" variant="ghost" onClick={() => exportAbort.current?.abort()}>{__('Cancel')}</Button>}</>}
        </div>} />}
    >
      {exportError && <p className="mb-3 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__('The response export could not be completed. Try again or narrow the search.')}</p>}
      {form.error ? (
        <ErrorState title={__('Form unavailable')} onRetry={() => form.refetch()} />
      ) : (showingDrafts ? drafts.isLoading : submissions.isLoading) || form.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-[var(--surface)] py-10 text-center text-[13px] text-[var(--text-secondary)]" role="status">{__('Loading responses…')}</p>
      ) : showingDrafts ? drafts.error ? (
        <ErrorState title={__('Partial entries unavailable')} onRetry={() => drafts.refetch()} />
      ) : drafts.data?.items.length === 0 ? (
        <AdminListEmpty title="No partial entries" description="Saved responses appear here while members continue a form." />
      ) : <><AdminListTable listId="form-drafts" caption={__('Partial entries for {name}', { name: form.data?.name ?? __('this form') })} items={drafts.data?.items ?? []} getRowKey={(draft) => draft.id} columns={draftColumns(__, setDraftDeleteTarget)} className="min-w-[620px]" /><AdminListBottomControls><AdminListPagination embedded label="Partial entries" limit={pageSize} offset={offset} total={drafts.data?.page.total ?? 0} onOffsetChange={setOffset} /></AdminListBottomControls></>
      : submissions.error ? (
        <ErrorState title={__('Responses unavailable')} onRetry={() => submissions.refetch()} />
      ) : submissions.data?.items.length === 0 ? (
        <AdminListEmpty title="No responses yet" description="Responses will appear here after members submit this form." />
      ) : (
        <>
          <AdminListTable
            listId="form-submissions"
            caption={__('Responses received by {name}', { name: form.data?.name ?? __('this form') })}
            items={submissions.data?.items ?? []}
            getRowKey={(submission) => submission.submission_key}
            columns={submissionColumns(__, setSelectedKey)}
            className="min-w-[620px]"
          />
          {submissions.data && (
            <AdminListBottomControls>
              <AdminListPagination embedded label="Responses" limit={pageSize} offset={offset} total={submissions.data.page.total} onOffsetChange={setOffset} />
            </AdminListBottomControls>
          )}
        </>
      )}
      {!showingDrafts && selectedKey && <SubmissionDetailPanel key={selectedKey} formId={formId} submissionKey={selectedKey} detail={detail.data} loading={detail.isLoading} error={detail.error} redactPending={redact.isPending} onRetry={() => detail.refetch()} onClose={() => setSelectedKey('')} onRedact={() => setRedactTarget(selectedKey)} />}
      <Dialog open={redactTarget !== '' && redactTarget === selectedKey} onOpenChange={(next) => !next && !redact.isPending && setRedactTarget('')}>
        <DialogContent closeDisabled={redact.isPending}>
          <DialogHeader><DialogTitle>{__('Redact this response?')}</DialogTitle><DialogDescription>{__('This permanently removes the stored answers and marks the response as redacted. The action cannot be undone.')}</DialogDescription></DialogHeader>
          <DialogBody><p className="text-sm text-[var(--text-secondary)]">{selectedKey}</p></DialogBody>
          {redact.error && <p role="alert" className="px-4 text-sm text-[var(--danger)]">{__('The response could not be redacted. Retry to check its current state.')}</p>}
          <DialogFooter><Button type="button" variant="outline" disabled={redact.isPending} onClick={() => setRedactTarget('')}>{__('Cancel')}</Button><Button type="button" variant="outline" className="text-[var(--danger)]" disabled={redact.isPending || !selectedKey || !detail.data?.can_redact || detail.data.state !== 'active'} onClick={() => {
            const controller = new AbortController();
            redactAbort.current = controller;
            redact.mutate({ formId, submissionKey: selectedKey, signal: controller.signal }, {
              onSuccess: () => { if (redactAbort.current === controller) setRedactTarget(''); },
              onSettled: () => { if (redactAbort.current === controller) redactAbort.current = undefined; },
            });
          }}>{__(redact.isPending ? 'Redacting…' : 'Redact response')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={draftDeleteTarget !== ''} onOpenChange={(next) => !next && !deleteDraft.isPending && setDraftDeleteTarget('')}>
        <DialogContent closeDisabled={deleteDraft.isPending}>
          <DialogHeader><DialogTitle>{__('Delete partial entry?')}</DialogTitle><DialogDescription>{__('This removes the saved answers and resume link. The member can start a new saved response.')}</DialogDescription></DialogHeader>
          {deleteDraft.error && <p role="alert" className="px-4 text-sm text-[var(--danger)]">{__('The partial entry could not be deleted. Retry to check its current state.')}</p>}
          <DialogFooter><Button type="button" variant="outline" disabled={deleteDraft.isPending} onClick={() => setDraftDeleteTarget('')}>{__('Cancel')}</Button><Button type="button" variant="outline" className="text-[var(--danger)]" disabled={deleteDraft.isPending} onClick={() => { const target = draftDeleteTarget; deleteDraft.mutate({ formId, draftId: target }, { onSuccess: () => setDraftDeleteTarget('') }); }}>{__(deleteDraft.isPending ? 'Deleting…' : 'Delete partial entry')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function FormEntriesHeader({ formId, form }: { formId: string; form?: FormDefinition }) {
  const __ = useAdminTranslations();
  const navigate = useNavigate();
  const siteHref = useSiteHref();
  const forms = useAdminForms({ limit: 100, offset: 0 });
  const options = forms.data?.items.some((item) => item.id === formId)
    ? forms.data.items
    : [{ id: formId, name: form?.name ?? __('Form responses') }, ...(forms.data?.items ?? [])];
  const editHref = `/admin/forms/${encodeURIComponent(formId)}`;
  return <FormWorkspaceHeader
    switcher={<FormSwitcher formId={formId} forms={options} onSelect={(id) => navigate(siteHref(`/admin/forms/${encodeURIComponent(id)}/submissions`))} />}
    pages={<div className="flex min-w-0 max-w-full items-center overflow-x-auto" aria-label={__('Form pages')}>
      {form?.schema.groups.map((group, index) => <Button key={group.key} asChild variant="ghost" className={toolbarItemClass(false)}><Link href={`${editHref}?page=${encodeURIComponent(group.key)}`}>{group.label || __('Page {number}', { number: index + 1 })}</Link></Button>)}
    </div>}
    actions={<>
      <SettingsMenu section="edit" onSelect={(section) => navigate(siteHref(`${editHref}?section=${section}`))} />
      <span className={toolbarItemClass(true)} aria-current="page">{__('Entries')}</span>
    </>}
  />;
}

function SubmissionDetailPanel({ formId, submissionKey, detail, loading, error, redactPending, onRetry, onClose, onRedact }: { formId: string; submissionKey: string; detail?: FormSubmissionDetail; loading: boolean; error: Error | null; redactPending: boolean; onRetry: () => void; onClose: () => void; onRedact: () => void }) {
  const { AdminListPagination } = useFormsHost();
  const __ = useAdminTranslations();
  const [auditOffset, setAuditOffset] = useState(0);
  const audit = useFormSubmissionAudit(formId, submissionKey, auditOffset);
  return <section className="mt-3 overflow-hidden rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4" aria-labelledby="submission-detail-heading">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><h2 id="submission-detail-heading" className="text-base font-semibold">{__('Response details')}</h2>{detail && <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${detail.state === 'redacted' ? 'border-[var(--danger-border)] text-[var(--danger)]' : 'border-[var(--border-strong)] text-[var(--text-secondary)]'}`}>{__(detail.state === 'redacted' ? 'Redacted' : 'Active')}</span>}</div><div className="flex items-center gap-2">{detail?.can_redact && detail.state === 'active' && <Button type="button" size="sm" variant="outline" className="text-[var(--danger)]" disabled={redactPending} onClick={onRedact}>{__('Redact')}</Button>}<Button type="button" size="sm" variant="outline" onClick={onClose}>{__('Close')}</Button></div></div>
    {loading ? <p className="mt-3 text-sm text-[var(--text-secondary)]" role="status">{__('Loading response…')}</p> : error ? <ErrorState title={__('Response unavailable')} onRetry={onRetry} /> : detail ? detail.state === 'redacted' ? <p className="mt-3 text-sm text-[var(--text-secondary)]">{__('The answers were redacted and are no longer available.')}</p> : detail.answers.length === 0 ? <p className="mt-3 text-sm text-[var(--text-secondary)]">{__('This response has no answers.')}</p> : <dl className="mt-3 grid divide-y divide-[var(--border)] text-sm">{detail.answers.map((answer) => <div key={`${answer.field_key}:${answer.occurrence_path.join('/')}`} className="grid min-w-0 gap-1 py-2 sm:grid-cols-3 sm:gap-3"><dt className="min-w-0 break-words font-medium">{answer.field_label.trim() ? answer.field_label : answer.field_key}</dt><dd className="min-w-0 whitespace-pre-wrap break-words text-[var(--text-secondary)] sm:col-span-2">{answer.attachment ? <AttachmentDownload attachment={answer.attachment} /> : formatAnswer(answer.value)}</dd></div>)}</dl> : null}
    <div className="mt-4 border-t border-[var(--border)] pt-3" aria-labelledby="submission-audit-heading">
      <h3 id="submission-audit-heading" className="text-sm font-semibold">{__('Audit history')}</h3>
      {audit.isLoading ? <p className="mt-2 text-sm text-[var(--text-secondary)]" role="status">{__('Loading {label}…', { label: __('Audit history') })}</p>
        : audit.error ? <ErrorState title={__('Details unavailable')} onRetry={() => audit.refetch()} />
        : audit.data && <>
          {audit.data.items.length === 0 ? <p className="mt-2 text-sm text-[var(--text-secondary)]">{__('No audit events yet.')}</p>
            : <ul className="mt-2 grid gap-1 text-xs text-[var(--text-secondary)]">{audit.data.items.map((event) => <li key={event.id} className="flex flex-wrap gap-x-2">
              <span>{__(event.event_type === 'submitted' ? 'Submitted' : event.event_type === 'redacted' ? 'Redacted' : 'Exported')}</span>
              <time dateTime={event.event_at}>{formatSubmissionTime(event.event_at)}</time>
              {event.reason && <span>{__(event.reason === 'manual' ? 'Manual redaction' : event.reason === 'retention' ? 'Retention policy' : 'Unavailable')}</span>}
            </li>)}</ul>}
          {audit.data.page.total > pageSize && <AdminListPagination label="Audit history" embedded limit={pageSize} offset={auditOffset} total={audit.data.page.total} onOffsetChange={setAuditOffset} />}
        </>}
    </div>
  </section>;
}

function formatAnswer(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try { return JSON.stringify(value); } catch { return String(value); }
}

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'form';
}
