'use client';

import type { FieldDefinition, FieldSchemaDefinition } from '@alumnicommons/field';
import {
  AdminSchemaForm,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
} from '@alumnicommons/ui';
import { FileText, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import {
  AdminListEmpty,
  AdminListFilters,
  AdminListBottomControls,
  AdminListPagination,
  AdminListPrimaryAction,
  AdminListRowActions,
  AdminListSearch,
  AdminListTable,
  AdminListToolbar,
  type AdminListColumn,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { FormApiError } from './api';
import { useAdminForms, useCreateForm } from './hooks';
import { formSlug, formStatusLabel } from './model';
import type { FormStatus, FormSummary } from './types';

const pageSize = 20;
type StatusFilter = 'all' | FormStatus;

export function FormsWorkspace() {
  const router = useRouter();
  const siteHref = useSiteHref();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const query = useAdminForms({
    limit: pageSize,
    offset,
    ...(status === 'all' ? {} : { status }),
    ...(search ? { search } : {}),
  });

  return (
    <AdminWorkspace
      title="Forms"
      description="Create forms and review submissions for this Site."
      help="Draft forms remain private. Publish a form when it is ready to accept responses."
      action={<Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => setCreateOpen(true)}><Plus size={15} aria-hidden="true" /> Create form</Button>}
      searchControls={<AdminListSearch label="Forms" value={searchInput} onChange={setSearchInput} onSearch={() => { setOffset(0); setSearch(searchInput.trim()); }} />}
      filterControls={
        <AdminListFilters label="Filter forms by status">
          {(['all', 'draft', 'published', 'archived'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-current={status === item ? 'page' : undefined}
              className={status === item ? 'font-semibold text-[var(--teal-700)]' : 'text-[var(--text-secondary)] hover:text-[var(--teal-700)]'}
              onClick={() => { setOffset(0); setStatus(item); }}
            >
              {item === 'all' ? 'All' : formStatusLabel(item)}
            </button>
          ))}
        </AdminListFilters>
      }
      listControls={<AdminListToolbar label="Forms" total={query.data?.page.total} />}
    >
      {query.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-white py-10 text-center text-[13px] text-[var(--text-secondary)]" role="status">Loading forms…</p>
      ) : query.error ? (
        <ErrorState title="Forms unavailable" onRetry={() => query.refetch()} />
      ) : query.data?.items.length === 0 ? (
        <AdminListEmpty
          title={emptyTitle(status, search)}
          description={search || status !== 'all' ? 'Change the search or filter to see other forms.' : 'Create a form to start collecting responses.'}
          action={!search && status === 'all' ? { label: 'Create form', onClick: () => setCreateOpen(true) } : undefined}
        />
      ) : (
        <>
          <FormsTable items={query.data?.items ?? []} />
          {query.data && (
            <AdminListBottomControls>
              <AdminListPagination embedded label="Forms" limit={pageSize} offset={offset} total={query.data.page.total} onOffsetChange={setOffset} />
            </AdminListBottomControls>
          )}
        </>
      )}
      <CreateFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(formId) => router.push(siteHref(`/admin/forms/${encodeURIComponent(formId)}`))}
      />
    </AdminWorkspace>
  );
}

function FormsTable({ items }: { items: FormSummary[] }) {
  const columns: AdminListColumn<FormSummary>[] = [
    {
      key: 'form',
      header: 'Form',
      primary: true,
      headerClassName: 'w-[46%] px-4 py-2',
      className: 'px-4 py-3',
      render: (form) => (
        <div className="flex gap-2">
          <FileText className="mt-0.5 shrink-0 text-[var(--text-secondary)]" size={16} aria-hidden="true" />
          <div className="min-w-0">
            <AdminListPrimaryAction>
              <Link href={`/admin/forms/${form.id}`}>{form.name}</Link>
            </AdminListPrimaryAction>
            <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">/forms/{form.slug}</p>
            <AdminListRowActions>
              <Link href={`/admin/forms/${form.id}`} className="text-[var(--teal-700)]">Edit</Link>
              <Link href={`/admin/forms/${form.id}/submissions`} className="text-[var(--teal-700)]">View responses</Link>
              {form.status === 'published' && <Link href={`/forms/${form.slug}`} className="text-[var(--teal-700)]">View form</Link>}
            </AdminListRowActions>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      headerClassName: 'w-[16%] px-3 py-2',
      className: 'px-3 py-3',
      render: (form) => <StatusBadge status={form.status} />,
    },
    {
      key: 'responses',
      header: 'Responses',
      headerClassName: 'w-[18%] px-3 py-2',
      className: 'px-3 py-3 text-[var(--text-secondary)]',
      render: (form) => form.submission_count,
    },
    {
      key: 'updated',
      header: 'Updated',
      headerClassName: 'w-[20%] px-3 py-2',
      className: 'px-3 py-3 text-xs text-[var(--text-secondary)]',
      render: (form) => formatDate(form.updated_at),
    },
  ];

  return (
    <AdminListTable
      listId="site-forms"
      caption="Forms for the current Site"
      items={items}
      getRowKey={(form) => form.id}
      columns={columns}
      className="min-w-[720px]"
      rowClassName="align-top"
    />
  );
}

function CreateFormDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (formId: string) => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const create = useCreateForm({ onSuccess: (form) => { onOpenChange(false); onCreated(form.id); } });
  const close = () => {
    if (create.isPending) return;
    onOpenChange(false);
    create.reset();
    setName('');
    setSlug('');
    setSlugEdited(false);
  };
  return (
    <Dialog open={open} onOpenChange={(next) => next ? onOpenChange(true) : close()}>
      <DialogContent closeDisabled={create.isPending}>
        <DialogHeader><DialogTitle>Create form</DialogTitle><DialogDescription>Name the form now. Questions and publishing settings come next.</DialogDescription></DialogHeader>
        <DialogBody>
          {create.error && <p className="mb-4 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{createError(create.error)}</p>}
          <AdminSchemaForm
            schema={createFormSchema}
            values={{ name, slug }}
            actions={<DialogFooter><Button type="button" variant="outline" disabled={create.isPending} onClick={close}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create form'}</Button></DialogFooter>}
            onValuesChange={(values, changedFieldKey) => {
              const nextName = typeof values.name === 'string' ? values.name : '';
              const nextSlug = typeof values.slug === 'string' ? values.slug : '';
              setName(nextName);
              if (changedFieldKey === 'slug') {
                setSlugEdited(true);
                setSlug(formSlug(nextSlug));
              } else if (!slugEdited) {
                setSlug(formSlug(nextName));
              }
            }}
            onSubmit={(values) => {
              const normalizedName = typeof values.name === 'string' ? values.name.trim() : '';
              const normalizedSlug = formSlug(typeof values.slug === 'string' ? values.slug : normalizedName);
              if (!normalizedName || !normalizedSlug) return;
              create.mutate({ name: normalizedName, slug: normalizedSlug });
            }}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ status }: { status: FormStatus }) {
  const className = status === 'published' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : status === 'archived' ? 'border-slate-300 bg-slate-100 text-slate-700' : 'border-amber-300 bg-amber-50 text-amber-900';
  return <span className={`inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${className}`}>{formStatusLabel(status)}</span>;
}

function emptyTitle(status: StatusFilter, search: string): string {
  if (search) return 'No forms match your search';
  if (status !== 'all') return `No ${formStatusLabel(status).toLocaleLowerCase()} forms`;
  return 'Create your first form';
}

function createError(error: Error): string {
  if (error instanceof FormApiError && error.status === 409) return 'That form address is already in use. Choose another address.';
  if (error instanceof FormApiError && error.status === 403) return 'Your access changed before the form could be created.';
  return 'The form could not be created. Check the details and try again.';
}

const createFormSchema: FieldSchemaDefinition = {
  context_key: 'admin.forms.create',
  schema_key: 'create-form',
  revision: '1',
  groups: [{
    key: 'details',
    label: 'Form details',
    description: '',
    sort_order: 0,
    groups: [],
    fields: [
      createFormField('name', 'Name', 'text_input', 'text', 0),
      createFormField('slug', 'Address', 'text_input', 'text', 1, 'Use a short address for the public form link.'),
    ],
  }],
};

function createFormField(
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
    value_kind: 'text',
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
      required: true,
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

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}
