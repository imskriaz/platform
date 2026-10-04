'use client';

import { Button, ErrorState, Input } from '@platform/ui';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import {
  AdminListEmpty,
  AdminListBottomControls,
  AdminListPagination,
  AdminListTable,
  AdminListToolbar,
  type AdminListColumn,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useAdminForm, useAdminForms, useFormSubmission, useFormSubmissions } from './hooks';
import { getFormSubmission, listFormSubmissions } from './api';
import { formatSubmissionTime } from './model';
import type { FormDefinition, FormSubmissionDetail, FormSubmissionSummary } from './types';

import { FormWorkspaceHeader, FormSwitcher, SettingsMenu, toolbarItemClass } from './FormWorkspaceHeader';

const pageSize = 20;
const exportPageSize = 100;
const maximumExportSubmissions = 5_000;
const maximumExportBytes = 16 * 1024 * 1024;

function submissionColumns(__: ReturnType<typeof useAdminTranslations>, onView: (key: string) => void): AdminListColumn<FormSubmissionSummary>[] { return [
  {
    key: 'received',
    header: 'Received',
    primary: true,
    headerClassName: 'w-[45%] px-4 py-2',
    className: 'px-4 py-3 font-medium text-[var(--text-primary)]',
    render: (submission) => formatSubmissionTime(submission.submitted_at),
  },
  {
    key: 'submitted-by',
    header: 'Submitted by',
    headerClassName: 'w-[30%] px-3 py-2',
    className: 'px-3 py-3 text-[var(--text-secondary)]',
    render: (submission) => __(submission.submitted_by_user_id ? 'Signed-in member' : 'Unavailable'),
  },
  {
    key: 'answers',
    header: 'Answers',
    headerClassName: 'w-[25%] px-3 py-2',
    className: 'px-3 py-3 text-[var(--text-secondary)]',
    render: (submission) => submission.answer_count,
  },
  {
    key: 'actions', header: 'Actions', kind: 'actions', align: 'end',
    render: (submission) => <Button type="button" size="sm" variant="outline" className="rounded-[2px]" onClick={() => onView(submission.submission_key)}>{__('View')}</Button>,
  },
]; }

export function FormSubmissionsWorkspace({ formId }: { formId: string }) {
  const __ = useAdminTranslations();
  const [offset, setOffset] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKey = searchParams.get('response') ?? '';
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
  const submissions = useFormSubmissions(formId, { limit: pageSize, offset, search: search.trim() || undefined });
  const detail = useFormSubmission(formId, selectedKey);
  const title = form.data ? __('{name} responses', { name: form.data.name }) : __('Form responses');
  useEffect(() => () => exportAbort.current?.abort(), [formId]);
  const exportResponses = async () => {
    if (!submissions.data?.page.total || exportAbort.current) return;
    const controller = new AbortController();
    let timedOut = false;
    const deadline = window.setTimeout(() => { timedOut = true; controller.abort(); }, 120_000);
    exportAbort.current = controller;
    setExportError(false);
    setExportPending(true);
    try {
      const total = submissions.data.page.total;
      if (total > maximumExportSubmissions) throw new Error('export_limit');
      const rows: FormSubmissionDetail[] = [];
      const keys = new Set<string>();
      let bytes = 0;
      for (let offset = 0; offset < total; offset += exportPageSize) {
        const page = await listFormSubmissions(formId, { limit: exportPageSize, offset, search: search.trim() || undefined }, controller.signal);
        controller.signal.throwIfAborted();
        if (page.page.total !== total || page.items.length !== Math.min(exportPageSize, total - offset)) throw new Error('export_changed');
        for (const item of page.items) {
          if (keys.has(item.submission_key)) throw new Error('export_changed');
          keys.add(item.submission_key);
          const detail = await getFormSubmission(formId, item.submission_key, controller.signal);
          controller.signal.throwIfAborted();
          if (detail.submission_key !== item.submission_key || detail.answers.length !== detail.answer_count) throw new Error('export_changed');
          bytes += new TextEncoder().encode(JSON.stringify(detail)).byteLength;
          if (bytes > maximumExportBytes) throw new Error('export_limit');
          rows.push(detail);
        }
      }
      const csv = submissionAnswerCsv(rows);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${slugify(form.data?.name ?? 'form')}-responses.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      if (!controller.signal.aborted || timedOut) setExportError(true);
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
      action={<Link href={`/admin/forms/${formId}`} className="inline-flex min-h-11 items-center border border-[var(--teal-600)] px-3 text-[13px] font-medium text-[var(--link)] hover:bg-[var(--accent-subtle)] sm:min-h-8">{__('Edit form')}</Link>}
      listControls={<div className="flex flex-wrap items-center gap-2"><AdminListToolbar label="Responses" total={submissions.data?.page.total} /><Input type="search" value={search} className="h-9 w-full rounded-[2px] sm:w-64" placeholder={__('Search responses')} aria-label={__('Search responses')} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /><Button type="button" size="sm" variant="outline" className="rounded-[2px]" disabled={!submissions.data?.page.total || exportPending} onClick={() => void exportResponses()}><Download size={15} aria-hidden="true" /> {__(exportPending ? 'Exporting…' : 'Export all')}</Button>{exportPending && <Button type="button" size="sm" variant="ghost" className="rounded-[2px]" onClick={() => exportAbort.current?.abort()}>{__('Cancel')}</Button>}</div>}
    >
      {exportError && <p className="mb-3 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__('The response export could not be completed. Try again or narrow the search.')}</p>}
      {form.error ? (
        <ErrorState title={__('Form unavailable')} onRetry={() => form.refetch()} />
      ) : submissions.isLoading || form.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-[var(--surface)] py-10 text-center text-[13px] text-[var(--text-secondary)]" role="status">{__('Loading responses…')}</p>
      ) : submissions.error ? (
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
      {selectedKey && <SubmissionDetailPanel detail={detail.data} loading={detail.isLoading} error={detail.error} onRetry={() => detail.refetch()} onClose={() => setSelectedKey('')} />}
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
      {form?.schema.groups.map((group, index) => <Link key={group.key} href={`${editHref}?page=${encodeURIComponent(group.key)}`} className={toolbarItemClass(false)}>{group.label || __('Page {number}', { number: index + 1 })}</Link>)}
    </div>}
    actions={<>
      <SettingsMenu section="edit" onSelect={(section) => navigate(siteHref(`${editHref}?section=${section}`))} />
      <span className={toolbarItemClass(true)} aria-current="page">{__('Entries')}</span>
      <Button size="sm" className="min-h-10 rounded-[2px] px-3 sm:min-h-8" disabled>{__('Save form')}</Button>
    </>}
  />;
}

function SubmissionDetailPanel({ detail, loading, error, onRetry, onClose }: { detail?: FormSubmissionDetail; loading: boolean; error: Error | null; onRetry: () => void; onClose: () => void }) {
  const __ = useAdminTranslations();
  return <section className="mt-3 border border-[var(--border-strong)] bg-[var(--surface)] p-4" aria-labelledby="submission-detail-heading">
    <div className="flex items-center justify-between gap-2"><h2 id="submission-detail-heading" className="text-base font-semibold">{__('Response details')}</h2><Button type="button" size="sm" variant="outline" className="rounded-[2px]" onClick={onClose}>{__('Close')}</Button></div>
    {loading ? <p className="mt-3 text-sm text-[var(--text-secondary)]" role="status">{__('Loading response…')}</p> : error ? <ErrorState title={__('Response unavailable')} onRetry={onRetry} /> : detail ? detail.answers.length === 0 ? <p className="mt-3 text-sm text-[var(--text-secondary)]">{__('This response has no answers.')}</p> : <dl className="mt-3 grid gap-2 text-sm">{detail.answers.map((answer) => <div key={`${answer.field_key}:${answer.occurrence_path.join('/')}`} className="grid gap-1 border-t border-[var(--border)] pt-2"><dt className="font-semibold">{answer.field_key}</dt><dd className="break-words text-[var(--text-secondary)]">{formatAnswer(answer.value)}</dd></div>)}</dl> : null}
  </section>;
}

function formatAnswer(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try { return JSON.stringify(value); } catch { return String(value); }
}

export function submissionCsv(items: readonly FormSubmissionSummary[]): string {
  const rows = [
    ['Submission key', 'Submitted at', 'Submitted by', 'Answers'],
    ...items.map((item) => [item.submission_key, item.submitted_at, item.submitted_by_user_id ?? '', String(item.answer_count)]),
  ];
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function submissionAnswerCsv(items: readonly FormSubmissionDetail[]): string {
  const rows: string[][] = [['Submission key', 'Submitted at', 'Submitted by', 'Field', 'Occurrence', 'Value']];
  for (const item of items) {
    if (item.answers.length === 0) rows.push([item.submission_key, item.submitted_at, item.submitted_by_user_id ?? '', '', '', '']);
    for (const answer of item.answers) rows.push([
      item.submission_key,
      item.submitted_at,
      item.submitted_by_user_id ?? '',
      answer.field_key,
      answer.occurrence_path.join('.'),
      formatAnswer(answer.value),
    ]);
  }
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function csvCell(value: string): string {
  if (/^\s*[=+\-@]|^[\t\r\n]/u.test(value)) value = `'${value}`;
  return /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'form';
}
