'use client';

import {
  ApiError,
  type AdminTerm,
  useAdminTerms,
  useCreateAdminTerm,
  useDeleteAdminTerm,
  useUpdateAdminTerm,
} from '@alumnicommons/api-client';
import { Button, ErrorState, Input } from '@alumnicommons/ui';
import { useState } from 'react';
import {
  AdminListBottomControls,
  AdminListEmpty,
  AdminListPagination,
  AdminListSearch,
  AdminListTable,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
  AdminListViewProvider,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { contentSlug } from './contentModel';

type Taxonomy = 'category' | 'tag';

const emptyTermDraft = {
  name: '',
  slug: '',
  description: '',
  parentTermID: '',
};

export function TaxonomyWorkspace({ taxonomy }: { taxonomy: Taxonomy }) {
  const label = taxonomy === 'category' ? 'Categories' : 'Tags';
  const singular = taxonomy === 'category' ? 'Category' : 'Tag';
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [editing, setEditing] = useState<AdminTerm | null>(null);
  const [draft, setDraft] = useState(emptyTermDraft);
  const [notice, setNotice] = useState('');
  const list = useAdminTerms({ taxonomy, search: search || undefined, limit: pageSize, offset });
  const availableParents = useAdminTerms({ taxonomy: 'category', limit: 100, offset: 0 });
  const create = useCreateAdminTerm();
  const update = useUpdateAdminTerm();
  const remove = useDeleteAdminTerm();
  const pending = create.isPending || update.isPending || remove.isPending;
  const pageIDs = list.data?.items.map((term) => term.id) ?? [];
  const allSelected = pageIDs.length > 0 && pageIDs.every((id) => selected.includes(id));

  function resetForm() {
    setEditing(null);
    setDraft(emptyTermDraft);
  }

  function editTerm(term: AdminTerm) {
    setEditing(term);
    setDraft({
      name: term.name,
      slug: term.slug,
      description: term.description ?? '',
      parentTermID: term.parent_term_id ?? '',
    });
    setNotice('');
  }

  async function saveTerm() {
    const name = draft.name.trim();
    const slug = contentSlug(draft.slug || name);
    if (!name || !slug) return;
    try {
      if (editing) {
        await update.mutateAsync({
          termId: editing.id,
          input: {
            revision: editing.revision,
            parent_term_id: taxonomy === 'category' ? draft.parentTermID || null : null,
            name,
            slug,
            description: draft.description.trim(),
            sort_order: editing.sort_order,
            status: editing.status,
          },
        });
        setNotice(`${singular} updated.`);
      } else {
        await create.mutateAsync({
          taxonomy,
          parent_term_id: taxonomy === 'category' ? draft.parentTermID || null : null,
          name,
          slug,
          description: draft.description.trim(),
          sort_order: 0,
        });
        setNotice(`${singular} added.`);
      }
      resetForm();
    } catch {
      // The shared error boundary below keeps the form available for retry.
    }
  }

  async function deleteTerm(term: AdminTerm) {
    try {
      await remove.mutateAsync({ termId: term.id, revision: term.revision });
      setSelected((current) => current.filter((id) => id !== term.id));
      if (editing?.id === term.id) resetForm();
      setNotice(`${singular} deleted.`);
    } catch {
      // The shared error boundary below keeps the action retryable.
    }
  }

  async function applyBulkAction() {
    if (bulkAction !== 'delete' || selected.length === 0 || !list.data) return;
    const selectedTerms = list.data.items.filter((term) => selected.includes(term.id));
    try {
      for (const term of selectedTerms) {
        await remove.mutateAsync({ termId: term.id, revision: term.revision });
      }
      setNotice(`${selectedTerms.length} ${selectedTerms.length === 1 ? singular : label} deleted.`);
      setSelected([]);
      setBulkAction('');
      if (editing && selected.includes(editing.id)) resetForm();
    } catch {
      // Successful deletions remain deleted; the remaining selection can be retried.
    }
  }

  const bulkControls = (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={`${taxonomy}-bulk-action`}>Bulk actions</label>
      <select
        id={`${taxonomy}-bulk-action`}
        className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-8"
        value={bulkAction}
        disabled={pending}
        onChange={(event) => setBulkAction(event.target.value)}
      >
        <option value="">Bulk actions</option>
        <option value="delete">Delete</option>
      </select>
      <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={bulkAction !== 'delete' || selected.length === 0 || pending} onClick={applyBulkAction}>Apply</Button>
    </div>
  );

  const error = create.error ?? update.error ?? remove.error;

  return (
    <AdminWorkspace
      title={label}
      description={`Manage the ${label.toLowerCase()} available to posts in this Network.`}
      help={`${label} are shared by Sites in the current Network. ${taxonomy === 'category' ? 'Categories may have a parent.' : 'Tags are flat and have no parent.'}`}
      screenOptions={(
        <label className="grid gap-1 text-xs font-semibold text-slate-700">
          Items per page
          <select className="h-11 border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-8" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); setSelected([]); }}>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </label>
      )}
      searchControls={<AdminListSearch label={label} value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); setSelected([]); }} />}
    >
      {notice && <p className="mb-3 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm" role="status">{notice}</p>}
      {error && <p className="mb-3 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{taxonomyError(error)}</p>}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(18rem,30rem)_minmax(0,1fr)] xl:items-start">
        <TermForm
          taxonomy={taxonomy}
          editing={editing}
          draft={draft}
          parents={availableParents.data?.items ?? []}
          pending={pending}
          onCancel={resetForm}
          onChange={setDraft}
          onSave={saveTerm}
        />
        <AdminListViewProvider>
          <section className="min-w-0" aria-label={`${label} list`}>
            <AdminListToolbar actions={bulkControls} label={label} total={list.data?.page.total} />
            {list.isLoading && <p className="border border-[var(--border-strong)] bg-white py-8 text-center text-sm text-[var(--text-secondary)]">Loading {label.toLowerCase()}…</p>}
            {list.error && <ErrorState title={`${label} unavailable`} onRetry={() => list.refetch()} />}
            {list.data?.items.length === 0 && <AdminListEmpty title={`No ${label.toLowerCase()} found`} description={`Add the first ${singular.toLowerCase()} or change the current search.`} />}
            {list.data && list.data.items.length > 0 && (
              <>
                <AdminListTable className="min-w-[620px]">
                  <caption className="sr-only">{label}</caption>
                  <AdminListTableHead>
                    <TermTableHeader label={label} checked={allSelected} onChecked={(checked) => setSelected(checked ? [...new Set([...selected, ...pageIDs])] : selected.filter((id) => !pageIDs.includes(id)))} />
                  </AdminListTableHead>
                  <tbody>
                    {list.data.items.map((term) => (
                      <AdminListTableRow key={term.id}>
                        <td className="w-10 px-3 py-2 align-top"><input aria-label={`Select ${term.name}`} type="checkbox" checked={selected.includes(term.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...new Set([...current, term.id])] : current.filter((id) => id !== term.id))} /></td>
                        <td className="px-3 py-2 align-top">
                          <button type="button" className="font-semibold text-[var(--teal-700)] hover:underline" onClick={() => editTerm(term)}>{term.name}</button>
                          <div className="mt-1 text-xs"><button type="button" className="text-[var(--teal-700)] hover:underline" onClick={() => editTerm(term)}>Edit</button> <span aria-hidden="true">|</span> <button type="button" className="text-red-700 hover:underline" disabled={pending} onClick={() => deleteTerm(term)}>Delete</button></div>
                        </td>
                        <td className="px-3 py-2 align-top text-[var(--text-secondary)]">{term.description || '—'}</td>
                        <td className="px-3 py-2 align-top font-mono text-xs">{term.slug}</td>
                        <td className="px-3 py-2 text-right align-top">{term.post_count}</td>
                      </AdminListTableRow>
                    ))}
                  </tbody>
                </AdminListTable>
                <AdminListBottomControls actions={bulkControls}>
                  <AdminListPagination label={label} limit={pageSize} offset={offset} total={list.data.page.total} onOffsetChange={(nextOffset) => { setOffset(nextOffset); setSelected([]); }} embedded />
                </AdminListBottomControls>
              </>
            )}
          </section>
        </AdminListViewProvider>
      </div>
    </AdminWorkspace>
  );
}

function TermForm({
  taxonomy,
  editing,
  draft,
  parents,
  pending,
  onCancel,
  onChange,
  onSave,
}: {
  taxonomy: Taxonomy;
  editing: AdminTerm | null;
  draft: typeof emptyTermDraft;
  parents: AdminTerm[];
  pending: boolean;
  onCancel: () => void;
  onChange: (draft: typeof emptyTermDraft) => void;
  onSave: () => void;
}) {
  const singular = taxonomy === 'category' ? 'Category' : 'Tag';
  return (
    <section aria-labelledby="term-form-title">
      <h2 id="term-form-title" className="mb-3 text-sm font-semibold">{editing ? `Edit ${singular}` : `Add ${singular}`}</h2>
      <div className="space-y-4">
        <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-name">
          Name
          <Input id="term-name" className="h-10 rounded-none bg-white font-normal" maxLength={160} required value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} />
          <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">The name is how it appears on your Site.</span>
        </label>
        <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-slug">
          Slug
          <Input id="term-slug" className="h-10 rounded-none bg-white font-mono font-normal" maxLength={120} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={draft.slug} onChange={(event) => onChange({ ...draft, slug: contentSlug(event.target.value) })} />
          <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">The slug is the URL-friendly version of the name.</span>
        </label>
        {taxonomy === 'category' && (
          <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-parent">
            Parent Category
            <select id="term-parent" className="h-10 max-w-56 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal" value={draft.parentTermID} onChange={(event) => onChange({ ...draft, parentTermID: event.target.value })}>
              <option value="">None</option>
              {parents.filter((term) => term.id !== editing?.id).map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </select>
            <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">Categories may be arranged in a hierarchy.</span>
          </label>
        )}
        <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-description">
          Description
          <textarea id="term-description" className="min-h-28 resize-y rounded-none border border-[var(--border-strong)] bg-white p-2 font-normal outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={2000} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} />
          <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">The description is optional and may be shown by the active theme.</span>
        </label>
        <div className="flex items-center gap-2">
          <Button type="button" className="rounded-none" disabled={pending || !draft.name.trim()} onClick={onSave}>{editing ? `Update ${singular}` : `Add ${singular}`}</Button>
          {editing && <Button type="button" variant="outline" className="rounded-none" disabled={pending} onClick={onCancel}>Cancel</Button>}
        </div>
      </div>
    </section>
  );
}

function TermTableHeader({ label, checked, onChecked }: { label: string; checked: boolean; onChecked: (checked: boolean) => void }) {
  return <tr><th className="h-9 w-10 px-3" scope="col"><input aria-label={`Select all ${label.toLowerCase()} on this page`} type="checkbox" checked={checked} onChange={(event) => onChecked(event.target.checked)} /></th><th className="h-9 px-3" scope="col">Name</th><th className="h-9 px-3" scope="col">Description</th><th className="h-9 w-44 px-3" scope="col">Slug</th><th className="h-9 w-20 px-3 text-right" scope="col">Count</th></tr>;
}

function taxonomyError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'term_changed') return 'This item changed after you opened it. Reload it before saving again.';
    if (error.code === 'term_in_use') return 'This item is still assigned to posts. Remove those assignments before deleting it.';
    return error.message;
  }
  return 'The taxonomy action could not be completed. Try again.';
}
