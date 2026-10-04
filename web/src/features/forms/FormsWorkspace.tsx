'use client';

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
  Input,
} from '@platform/ui';
import { FileText, Plus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { createFormDuplicationCommandKey, formDuplicationCommandPolicy } from '@platform/api-client/form-duplication-command';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { buildCSV } from '../../lib/csv.ts';
import { formatMediumDate } from '../../lib/dateFormat.ts';
import {
  AdminListEmpty,
  AdminListFilters,
  AdminListBottomControls,
  AdminListPagination,
  AdminListPrimaryAction,
  AdminListPrimaryLine,
  AdminListRowActions,
  AdminListSearch,
  AdminListStatus,
  AdminListTable,
  AdminListToolbar,
  type AdminListColumn,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { duplicateForm, FormApiError } from './api';
import { useAdminForms, useCreateForm } from './hooks';
import { formStatusLabel } from './model';
import { formCopyFragment, pendingFormCopy, type PendingFormCopy } from './duplicationRecovery';
import type { FormStatus, FormSummary } from './types';

const pageSize = 20;
type StatusFilter = 'all' | FormStatus;
type CopyError = '' | 'storage' | 'forbidden' | 'missing' | 'conflict' | 'capacity' | 'uncertain' | 'clear';

export function FormsWorkspace() {
  const __ = useAdminTranslations();
  const navigate = useNavigate();
  const location = useLocation();
  const siteHref = useSiteHref();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [duplicatePending, setDuplicatePending] = useState(false);
  const [duplicateError, setDuplicateError] = useState<CopyError>('');
  const [copyCommand, setCopyCommand] = useState<PendingFormCopy | null>(null);
  const [copyInvalid, setCopyInvalid] = useState(false);
  const duplicateAbort = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const restore = () => {
      duplicateAbort.current?.abort();
      const command = pendingFormCopy(window.location.hash);
      setCopyCommand(command);
      setCopyInvalid(!command && new URLSearchParams(window.location.hash.slice(1)).has('form-copy'));
    };
    restore();
    window.addEventListener('popstate', restore);
    window.addEventListener('hashchange', restore);
    return () => {
      mounted.current = false;
      duplicateAbort.current?.abort();
      window.removeEventListener('popstate', restore);
      window.removeEventListener('hashchange', restore);
    };
  }, [location.key]);
  const query = useAdminForms({
    limit: pageSize,
    offset,
    ...(status === 'all' ? {} : { status }),
    ...(search ? { search } : {}),
  });
  const preserveCopy = (command: PendingFormCopy | null) => {
    const url = new URL(window.location.href);
    url.hash = formCopyFragment(url.hash, command);
    window.history.replaceState(window.history.state, '', url);
    setCopyCommand(command);
    setCopyInvalid(false);
  };
  const duplicateSelected = async (existing?: PendingFormCopy) => {
    if (duplicateAbort.current || (!existing && selectedIds.length !== 1)) return;
    const controller = new AbortController();
    duplicateAbort.current = controller;
    setDuplicatePending(true);
    setDuplicateError('');
    let dispatched = false;
    let activeCommand: PendingFormCopy | null = null;
    const deadline = window.setTimeout(() => controller.abort(), formDuplicationCommandPolicy.requestTimeoutMs);
    try {
      const command = existing ?? { sourceId: selectedIds[0]!, commandKey: createFormDuplicationCommandKey() };
      preserveCopy(command);
      activeCommand = command;
      dispatched = true;
      const copied = await duplicateForm(command.sourceId, command.commandKey, controller.signal);
      const current = pendingFormCopy(window.location.hash);
      if (!mounted.current || controller.signal.aborted || current?.sourceId !== command.sourceId || current.commandKey !== command.commandKey) return;
      await navigate(siteHref(`/admin/forms/${encodeURIComponent(copied.id)}`));
    } catch (error) {
      if (!mounted.current) return;
      if (dispatched && pendingFormCopy(window.location.hash)?.commandKey !== activeCommand?.commandKey) return;
      setDuplicateError(!dispatched ? 'storage'
        : error instanceof FormApiError && error.status === 403 ? 'forbidden'
        : error instanceof FormApiError && error.status === 404 ? 'missing'
        : error instanceof FormApiError && error.status === 409 ? 'conflict'
        : error instanceof FormApiError && error.status === 429 ? 'capacity' : 'uncertain');
    } finally {
      window.clearTimeout(deadline);
      if (duplicateAbort.current === controller) {
        duplicateAbort.current = null;
        if (mounted.current) setDuplicatePending(false);
      }
    }
  };
  const applyBulkAction = () => {
    if (bulkAction === 'duplicate') {
      if (!copyCommand && !copyInvalid) void duplicateSelected();
    } else exportForms(query.data?.items ?? [], selectedIds, __);
  };

  return (
    <AdminWorkspace
      title="Forms"
      description="Create forms and review submissions for this Site."
      help="Draft forms remain private. Publish a form when it is ready to accept responses."
      action={<Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => setCreateOpen(true)}><Plus size={15} aria-hidden="true" /> {__('Create form')}</Button>}
      searchControls={<AdminListSearch label="Forms" value={searchInput} onChange={setSearchInput} onSearch={() => { setOffset(0); setSelectedIds([]); setBulkAction(''); setSearch(searchInput.trim()); }} />}
      filterControls={
        <AdminListFilters label="Filter forms by status">
          {(['all', 'draft', 'published', 'archived'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-current={status === item ? 'page' : undefined}
              className={status === item ? 'font-semibold text-[var(--link)]' : 'text-[var(--text-secondary)] hover:text-[var(--link)]'}
              onClick={() => { setOffset(0); setSelectedIds([]); setBulkAction(''); setStatus(item); }}
            >
              {__(item === 'all' ? 'All' : formStatusLabel(item))}
            </button>
          ))}
        </AdminListFilters>
      }
      listControls={<AdminListToolbar label="Forms" total={query.data?.page.total} actions={formsBulkControls('forms-bulk-action-top', selectedIds, bulkAction, setBulkAction, applyBulkAction, query.isLoading || duplicatePending || !!copyCommand || copyInvalid, __)} />}
    >
      {duplicateError && <p className="mb-3 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{copyErrorMessage(duplicateError, __)}</p>}
      {(copyCommand || copyInvalid) && <section className="mb-3 border border-[var(--border)] bg-[var(--surface)] p-3" aria-label={__('Recover form copy')}>
        {copyInvalid && <p role="alert">{__('The copy recovery address is invalid. Check the forms list before starting another copy.')}</p>}
        <p className="text-sm text-[var(--text-secondary)]">{__('A form copy is awaiting confirmation. Retry retrieves the same copy. Dismissing this request can leave an existing copy in the list.')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={duplicatePending || !copyCommand} onClick={() => { if (copyCommand) void duplicateSelected(copyCommand); }}>{__(duplicatePending ? 'Copying…' : 'Retry copy')}</Button>
          {duplicatePending && <Button type="button" size="sm" variant="outline" onClick={() => duplicateAbort.current?.abort()}>{__('Cancel')}</Button>}
          <Button type="button" size="sm" variant="outline" disabled={duplicatePending} onClick={() => {
            try { preserveCopy(null); setDuplicateError(''); } catch { setDuplicateError('clear'); }
          }}>{__('Dismiss request')}</Button>
        </div>
      </section>}
      {query.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-[var(--surface)] py-10 text-center text-[13px] text-[var(--text-secondary)]" role="status">{__('Loading forms…')}</p>
      ) : query.error ? (
        <ErrorState title={__('Forms unavailable')} onRetry={() => query.refetch()} />
      ) : query.data?.items.length === 0 ? (
        <AdminListEmpty
          title={emptyTitle(status, search, __)}
          description={search || status !== 'all' ? 'Change the search or filter to see other forms.' : 'Create a form to start collecting responses.'}
          action={!search && status === 'all' ? { label: 'Create form', onClick: () => setCreateOpen(true) } : undefined}
        />
      ) : (
        <>
          <FormsTable items={query.data?.items ?? []} selectedIds={selectedIds} onSelectedIdsChange={setSelectedIds} />
          {query.data && (
            <AdminListBottomControls actions={formsBulkControls('forms-bulk-action-bottom', selectedIds, bulkAction, setBulkAction, applyBulkAction, query.isLoading || duplicatePending || !!copyCommand || copyInvalid, __)}>
              <AdminListPagination embedded label="Forms" limit={pageSize} offset={offset} total={query.data.page.total} onOffsetChange={(nextOffset) => { setOffset(nextOffset); setSelectedIds([]); setBulkAction(''); }} />
            </AdminListBottomControls>
          )}
        </>
      )}
      <CreateFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(formId) => navigate(siteHref(`/admin/forms/${encodeURIComponent(formId)}`))}
      />
    </AdminWorkspace>
  );
}

function FormsTable({ items, selectedIds, onSelectedIdsChange }: { items: FormSummary[]; selectedIds: string[]; onSelectedIdsChange: (ids: string[]) => void }) {
  const __ = useAdminTranslations();
  const columns: AdminListColumn<FormSummary>[] = [
    {
      key: 'form_title',
      header: 'Form Title',
      primary: true,
      headerClassName: 'w-[46%] px-4 py-2',
      className: 'px-4 py-3',
      render: (form) => (
        <div className="flex gap-2">
          <FileText className="mt-0.5 shrink-0 text-[var(--text-secondary)]" size={16} aria-hidden="true" />
          <div className="min-w-0">
            <AdminListPrimaryLine>
              <AdminListPrimaryAction>
                <Link href={`/admin/forms/${form.id}`}>{form.name}</Link>
              </AdminListPrimaryAction>
            </AdminListPrimaryLine>
            <AdminListRowActions>
              <Link href={`/admin/forms/${form.id}`} className="text-[var(--link)]">{__('Edit')}</Link>
              <Link href={`/admin/forms/${form.id}/submissions`} className="text-[var(--link)]">{__('View responses')}</Link>
            </AdminListRowActions>
          </div>
        </div>
      ),
    },
    {
      key: 'created_at',
      kind: 'text',
      header: 'Create Date',
      headerClassName: 'w-[18%] px-3 py-2',
      className: 'px-3 py-3 text-xs text-[var(--text-secondary)]',
      render: (form) => formatMediumDate(form.created_at),
    },
    {
      key: 'view_count',
      kind: 'number',
      align: 'center',
      header: 'Views',
      headerClassName: 'w-[12%] px-3 py-2',
      className: 'px-3 py-3 text-[var(--text-secondary)]',
      render: (form) => form.view_count,
    },
    {
      key: 'entries',
      kind: 'number',
      align: 'center',
      header: 'Entries',
      headerClassName: 'w-[12%] px-3 py-2',
      className: 'px-3 py-3 text-[var(--text-secondary)]',
      render: (form) => form.submission_count,
    },
    {
      key: 'status',
      kind: 'status',
      header: 'Status',
      headerClassName: 'w-[14%] px-3 py-2',
      className: 'px-3 py-3',
      render: (form) => <StatusBadge status={form.status} />,
    },
  ];

  return (
    <AdminListTable
      listId="site-forms"
      caption="Forms for the current Site"
      items={items}
      getRowKey={(form) => form.id}
      columns={columns}
      selection={{ selectedKeys: selectedIds, onSelectionChange: (keys) => onSelectedIdsChange(keys.map(String)), getLabel: (form) => form.name }}
      className="min-w-[820px]"
      rowClassName="align-top"
    />
  );
}

function formsBulkControls(id: string, selectedIds: string[], action: string, onActionChange: (value: string) => void, onApply: () => void, pending: boolean, __: ReturnType<typeof useAdminTranslations>) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={id}>{__('Bulk actions')}</label>
      <select id={id} className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm sm:h-9" value={action} disabled={pending} onChange={(event) => onActionChange(event.target.value)}>
        <option value="">{__('Bulk actions')}</option>
        <option value="export">{__('Export selected')}</option>
        <option value="duplicate">{__('Duplicate selected')}</option>
      </select>
      <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={pending || (action === 'duplicate' ? selectedIds.length !== 1 : action !== 'export' || selectedIds.length === 0)} onClick={onApply}>{__('Apply')}</Button>
    </div>
  );
}

function exportForms(items: FormSummary[], ids: string[], __: ReturnType<typeof useAdminTranslations>) {
  const selected = items.filter((item) => ids.includes(item.id));
  if (selected.length === 0) return;
  const csv = buildCSV(
    ['Form Title', 'Create Date', 'Views', 'Entries', 'Status'].map((label) => __(label)),
    selected.map((item) => [item.name, item.created_at, item.view_count, item.submission_count, item.status]),
  );
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'forms.csv';
  link.click();
  URL.revokeObjectURL(url);
}

function CreateFormDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (formId: string) => void }) {
  const __ = useAdminTranslations();
  const [name, setName] = useState('');
  const create = useCreateForm({ onSuccess: (form) => { onOpenChange(false); onCreated(form.id); } });
  const close = () => {
    if (create.isPending) return;
    onOpenChange(false);
    create.reset();
    setName('');
  };
  return (
    <Dialog open={open} onOpenChange={(next) => next ? onOpenChange(true) : close()}>
      <DialogContent closeDisabled={create.isPending}>
        <DialogHeader><DialogTitle>{__('Create form')}</DialogTitle><DialogDescription>{__('Name the form now. Fields and settings come next.')}</DialogDescription></DialogHeader>
        <DialogBody>
          {create.error && <p className="mb-4 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__(createError(create.error))}</p>}
          <form onSubmit={(event) => {
            event.preventDefault();
            const normalizedName = name.trim();
            if (!normalizedName) return;
            create.mutate({ name: normalizedName });
          }}>
            <label htmlFor="create-form-name" className="block text-[13px] font-semibold text-[var(--text-primary)]">{__('Name')} <span aria-hidden="true">*</span></label>
            <Input id="create-form-name" autoFocus required maxLength={200} value={name} className="mt-1 h-11 rounded-[2px] sm:h-10" onChange={(event) => setName(event.target.value)} />
            <DialogFooter><Button type="button" variant="outline" disabled={create.isPending} onClick={close}>{__('Cancel')}</Button><Button type="submit" disabled={create.isPending}>{__(create.isPending ? 'Creating…' : 'Create form')}</Button></DialogFooter>
          </form>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ status }: { status: FormStatus }) {
  const __ = useAdminTranslations();
  const tone = status === 'published' ? 'success' : status === 'archived' ? 'neutral' : 'warning';
  return <AdminListStatus tone={tone}>{__(formStatusLabel(status))}</AdminListStatus>;
}

function emptyTitle(status: StatusFilter, search: string, __: ReturnType<typeof useAdminTranslations>): string {
  if (search) return __('No forms match your search');
  if (status !== 'all') return __('No {status} forms', { status: __(formStatusLabel(status)).toLowerCase() });
  return __('Create your first form');
}

function createError(error: Error): string {
  if (error instanceof FormApiError && error.status === 403) return 'Your access changed before the form could be created.';
  return 'The form could not be created. Check the details and try again.';
}

function copyErrorMessage(error: CopyError, __: ReturnType<typeof useAdminTranslations>): string {
  switch (error) {
    case 'storage': return __('The recovery address could not be saved. No copy was requested.');
    case 'clear': return __('The recovery address could not be cleared.');
    case 'forbidden': return __('Your access changed before the copy could be recovered.');
    case 'missing': return __('The original form or its copy is unavailable.');
    case 'conflict': return __('This copy request expired or conflicts with an earlier request.');
    case 'capacity': return __('Too many recent copies. Retry this request later.');
    default: return __('The copy may already exist. Retry to recover it.');
  }
}
