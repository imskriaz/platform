'use client';

import {
  ApiError,
  type AdminTerm,
  useActiveLanguages,
  useAdminTerms,
  useCreateAdminTerm,
  useDeleteAdminTerm,
  useUpdateAdminTerm,
} from '@platform/api-client';
import { adminTermFieldLimits } from '@platform/api-client/validation';
import { Button, ErrorState, Input, NativeSelect, Textarea } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import {
  AdminListBottomControls,
  type AdminListColumn,
  AdminListEmpty,
  AdminListMeta,
  AdminListPagination,
  AdminListPrimaryAction,
  AdminListRowActions,
  AdminListSearch,
  AdminListTable,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { termSlug } from './contentModel';
import { useAdminTermChoices } from './adminTermChoices';
import { AdminTermChoiceControls } from './AdminTermChoiceControls';
import { useAdminLocale, useAdminTranslations } from './adminLocalization';

type Taxonomy = 'category' | 'tag';

const emptyTermDraft = {
  name: '',
  slug: '',
  description: '',
  parentTermID: '',
  translationTermID: null as string | null,
};

export function TaxonomyWorkspace({ taxonomy }: { taxonomy: Taxonomy }) {
  const __ = useAdminTranslations();
  const locale = useAdminLocale();
  const activeLanguages = useActiveLanguages({ retry: false });
  const localeAvailable = activeLanguages.data?.some((language) => language.locale === locale) ?? false;
  const languagesLoading = activeLanguages.isLoading;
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
  const [bulkPending, setBulkPending] = useState(false);
  const list = useAdminTerms({ taxonomy, locale, search: search || undefined, limit: pageSize, offset }, { enabled: Boolean(locale) && localeAvailable });
  const availableParents = useAdminTermChoices('category', locale, taxonomy === 'category' && localeAvailable, draft.parentTermID);
  const identity = `${availableParents.identity}:${taxonomy}`;
  const scope = useRef(identity); scope.current = identity;
  const create = useCreateAdminTerm();
  const update = useUpdateAdminTerm();
  const remove = useDeleteAdminTerm();
  const pending = create.isPending || update.isPending || remove.isPending || bulkPending;

  useEffect(() => {
    setEditing(null); setDraft(emptyTermDraft); setSelected([]); setOffset(0); setNotice('');
  }, [identity]);

  function resetForm() {
    setEditing(null);
    setDraft(emptyTermDraft);
  }

  function editTerm(term: AdminTerm) {
    setEditing(term.translation_missing ? null : term);
    setDraft({
      name: term.name,
      slug: term.slug,
      description: term.description ?? '',
      parentTermID: term.parent_term_id ?? '',
      translationTermID: term.translation_missing ? term.id : null,
    });
    setNotice('');
  }

  async function saveTerm() {
    if (!localeAvailable || pending) return;
    const name = draft.name.trim();
    const slug = termSlug(draft.slug || name);
    if (!name || !slug) return;
    const submittedScope = identity;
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
        if (scope.current !== submittedScope) return;
        setNotice(`${singular} updated.`);
      } else {
        await create.mutateAsync({
          taxonomy,
          locale,
          parent_term_id: taxonomy === 'category' ? draft.parentTermID || null : null,
          translation_term_id: draft.translationTermID,
          name,
          slug,
          description: draft.description.trim(),
          sort_order: 0,
        });
        if (scope.current !== submittedScope) return;
        setNotice(`${singular} added.`);
      }
      resetForm();
    } catch {
      // The shared error boundary below keeps the form available for retry.
    }
  }

  async function deleteTerm(term: AdminTerm) {
    if (pending) return;
    const submittedScope = identity;
    try {
      await remove.mutateAsync({ termId: term.id, revision: term.revision });
      if (scope.current !== submittedScope) return;
      setSelected((current) => current.filter((id) => id !== term.id));
      if (editing?.id === term.id) resetForm();
      setNotice(`${singular} deleted.`);
    } catch {
      // The shared error boundary below keeps the action retryable.
    }
  }

  async function applyBulkAction() {
    if (pending || bulkAction !== 'delete' || selected.length === 0 || !list.data) return;
    setBulkPending(true);
    const submittedScope = identity;
    const selectedTerms = list.data.items.filter((term) => selected.includes(term.id));
    const failedIds: string[] = [];
    for (const term of selectedTerms) {
      if (scope.current !== submittedScope) break;
      try {
        await remove.mutateAsync({ termId: term.id, revision: term.revision });
      } catch {
        failedIds.push(term.id);
      }
    }
    if (scope.current !== submittedScope) { setBulkPending(false); return; }
    const succeeded = selectedTerms.length - failedIds.length;
    if (failedIds.length > 0) {
      setSelected(failedIds);
      setNotice(__('{succeeded} deleted; {failed} failed. Review the error and retry.', { succeeded, failed: failedIds.length }));
    } else {
      setNotice(`${selectedTerms.length} ${selectedTerms.length === 1 ? singular : label} deleted.`);
      setSelected([]);
      if (editing && selected.includes(editing.id)) resetForm();
    }
    setBulkAction('');
    setBulkPending(false);
  }

  const bulkControls = (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={`${taxonomy}-bulk-action`}>{__('Bulk actions')}</label>
      <select
        id={`${taxonomy}-bulk-action`}
        className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm sm:h-8"
        value={bulkAction}
        disabled={pending || !localeAvailable}
        onChange={(event) => setBulkAction(event.target.value)}
      >
        <option value="">{__('Bulk actions')}</option>
        <option value="delete">{__('Delete')}</option>
      </select>
      <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={bulkAction !== 'delete' || selected.length === 0 || pending} onClick={applyBulkAction}>{__('Apply')}</Button>
    </div>
  );

  const error = create.error ?? update.error ?? remove.error;
  const columns: Array<AdminListColumn<AdminTerm>> = [
    {
      key: 'name',
      header: 'Name',
      primary: true,
      headerClassName: 'h-9 px-3',
      className: 'px-3 py-2 align-top',
      render: (term) => (
        <>
            <AdminListPrimaryAction>
            {(term.inherited && !term.translation_missing) ? <span>{term.name}</span> : <button type="button" disabled={pending} className={term.translation_missing ? 'text-[var(--text-secondary)] opacity-70' : undefined} onClick={() => editTerm(term)}>{term.name}</button>}
            </AdminListPrimaryAction>
          {term.translation_missing && <p className="text-xs text-[var(--text-secondary)]">{__('Primary-language fallback; save to create this translation')}</p>}
          {term.inherited && <p className="text-xs text-[var(--text-secondary)]">{__('Inherited from an ancestor Network')}</p>}
          <AdminListRowActions>
            {term.inherited && !term.translation_missing ? (
              <span className="text-[var(--text-secondary)]">{__('Managed by its owning Network')}</span>
            ) : (
              <>
                <button type="button" disabled={pending} onClick={() => editTerm(term)}>{__(term.translation_missing ? 'Translate' : 'Edit')}</button>
                {!term.translation_missing && <button type="button" className="text-[var(--danger)]" disabled={pending} onClick={() => deleteTerm(term)}>{__('Delete')}</button>}
              </>
            )}
          </AdminListRowActions>
        </>
      ),
    },
    { key: 'description', header: 'Description', headerClassName: 'h-9 px-3', className: 'px-3 py-2 align-top', render: (term) => <AdminListMeta><span className="line-clamp-3">{term.description || '—'}</span></AdminListMeta> },
    { key: 'slug', header: 'Slug', headerClassName: 'h-9 w-44 px-3', className: 'px-3 py-2 align-top font-mono text-xs', render: (term) => term.slug },
    { key: 'count', header: 'Count', headerClassName: 'h-9 w-20 px-3 text-right', className: 'px-3 py-2 text-right align-top', render: (term) => term.post_count },
  ];

  return (
    <AdminWorkspace
      title={label}
      description={`Manage the ${label.toLowerCase()} available to posts in this Network.`}
      help={`${label} are shared by Sites in the current Network. ${taxonomy === 'category' ? 'Categories may have a parent.' : 'Tags are flat and have no parent.'}`}
      screenOptions={(
        <label className="grid gap-1 text-xs font-semibold text-[var(--text-primary)]">
          {__('Items per page')}
          <select className="h-11 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm sm:h-8" disabled={pending} value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); setSelected([]); }}>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </label>
      )}
      searchControls={<AdminListSearch label={label} maxLength={adminTermFieldLimits.search * 2} value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); setSelected([]); }} />}
    >
      {notice && <p className="mb-3 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm" role="status">{notice}</p>}
      {error && <p className="mb-3 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__(taxonomyError(error))}</p>}
      {languagesLoading && <p className="border border-[var(--border-strong)] bg-[var(--surface)] py-8 text-center text-sm text-[var(--text-secondary)]">{__('Checking available languages')}…</p>}
      {!languagesLoading && activeLanguages.error && <ErrorState title={__('Languages unavailable')} onRetry={() => activeLanguages.refetch()} />}
      {!languagesLoading && !activeLanguages.error && !localeAvailable && <AdminListEmpty title={__('No active language')} description={__('Enable a Site language before adding categories or tags.')} />}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(18rem,30rem)_minmax(0,1fr)] xl:items-start">
        <TermForm
          taxonomy={taxonomy}
          editing={editing}
          draft={draft}
          parents={availableParents}
          pending={pending}
          onCancel={resetForm}
          onChange={setDraft}
          onSave={saveTerm}
          disabled={!localeAvailable}
        />
        <section className="min-w-0" aria-label={`${label} list`}>
          <AdminListToolbar actions={bulkControls} label={label} total={list.data?.page.total} />
          {localeAvailable && list.isLoading && <p className="border border-[var(--border-strong)] bg-[var(--surface)] py-8 text-center text-sm text-[var(--text-secondary)]">{__('Loading')} {__(label)}…</p>}
          {list.error && <ErrorState title={`${__(label)} ${__('unavailable')}`} onRetry={() => list.refetch()} />}
          {list.data?.items.length === 0 && <AdminListEmpty title={`No ${label.toLowerCase()} found`} description={`Add the first ${singular.toLowerCase()} or change the current search.`} />}
          {list.data && list.data.items.length > 0 && (
            <>
            <AdminListTable listId={`taxonomy-${taxonomy}`} caption={label} items={list.data.items} getRowKey={(term) => term.id} columns={columns} selection={{ selectedKeys: selected, onSelectionChange: (keys) => setSelected(keys.map(String)), getLabel: (term) => term.name, isDisabled: (term) => term.inherited || term.translation_missing === true }} className="min-w-[620px] table-fixed" />
              <AdminListBottomControls actions={bulkControls}>
                <AdminListPagination label={label} limit={pageSize} offset={offset} total={list.data.page.total} maximumOffset={adminTermFieldLimits.offset} onOffsetChange={(nextOffset) => { if (!pending) { setOffset(nextOffset); setSelected([]); } }} embedded />
              </AdminListBottomControls>
            </>
          )}
        </section>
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
  disabled,
}: {
  taxonomy: Taxonomy;
  editing: AdminTerm | null;
  draft: typeof emptyTermDraft;
  parents: ReturnType<typeof useAdminTermChoices>;
  pending: boolean;
  onCancel: () => void;
  onChange: (draft: typeof emptyTermDraft) => void;
  onSave: () => void;
  disabled: boolean;
}) {
  const __ = useAdminTranslations();
  const singular = taxonomy === 'category' ? 'Category' : 'Tag';
  return (
    <section aria-labelledby="term-form-title">
      <h2 id="term-form-title" className="mb-3 text-sm font-semibold">{__(editing ? 'Edit {item}' : 'Add {item}', { item: __(singular) })}</h2>
      <div className="space-y-4">
        <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-name">
          {__('Name')}
          <Input id="term-name" className="rounded-none bg-[var(--surface)] font-normal" maxLength={adminTermFieldLimits.name * 2} required disabled={disabled || pending} value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} />
          <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">{__('The name is how it appears on your Site.')}</span>
        </label>
        <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-slug">
          {__('Slug')}
          <Input id="term-slug" className="rounded-none bg-[var(--surface)] font-mono font-normal" maxLength={adminTermFieldLimits.slug} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" disabled={disabled || pending} value={draft.slug} onChange={(event) => onChange({ ...draft, slug: termSlug(event.target.value) })} />
          <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">{__('The slug is the URL-friendly version of the name.')}</span>
        </label>
        {taxonomy === 'category' && (
          <div className="grid min-w-0 gap-1 text-[13px] font-semibold">
            <label htmlFor="term-parent">{__('Parent Category')}</label>
            <NativeSelect id="term-parent" className="rounded-none font-normal" disabled={disabled || pending || parents.loading} value={draft.parentTermID} onChange={(event) => {
              const selected = parents.items.find(term => term.id === event.target.value); if (selected) parents.remember(selected);
              onChange({ ...draft, parentTermID: event.target.value });
            }}>
              <option value="">{__('None')}</option>
              {draft.parentTermID && !parents.items.some(term => term.id === draft.parentTermID) && <option value={draft.parentTermID} disabled>{__('Categories could not be loaded.')}</option>}
              {parents.items.filter((term) => term.id !== editing?.id).map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </NativeSelect>
            <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">{__('Categories may be arranged in a hierarchy.')}</span>
            <AdminTermChoiceControls choices={parents} taxonomy="category" label="Parent Category" disabled={disabled || pending} />
          </div>
        )}
        <label className="grid gap-1 text-[13px] font-semibold" htmlFor="term-description">
          {__('Description')}
          <Textarea id="term-description" className="min-h-28 rounded-none font-normal" disabled={disabled || pending} maxLength={adminTermFieldLimits.description * 2} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} />
          <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">{__('The description is optional and may be shown by the active theme.')}</span>
        </label>
        <div className="flex items-center gap-2">
          <Button type="button" className="rounded-none" disabled={disabled || pending || !draft.name.trim()} onClick={onSave}>{__(editing ? 'Update {item}' : 'Add {item}', { item: __(singular) })}</Button>
          {editing && <Button type="button" variant="outline" className="rounded-none" disabled={pending} onClick={onCancel}>{__('Cancel')}</Button>}
        </div>
      </div>
    </section>
  );
}

function taxonomyError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'term_changed') return 'This item changed after you opened it. Reload it before saving again.';
    if (error.code === 'term_in_use') return 'This item is still assigned to posts. Remove those assignments before deleting it.';
    return error.message;
  }
  return 'The taxonomy action could not be completed. Try again.';
}
