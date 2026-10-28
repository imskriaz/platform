'use client';

import { ApiError, type AdminTerm, useActiveLanguages, useCreateAdminTerm } from '@platform/api-client';
import { adminTermFieldLimits } from '@platform/api-client/validation';
import { Button, Input, NativeSelect, Tabs, TabsContent, TabsList, TabsTrigger } from '@platform/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { termSlug } from './contentModel';
import { resolveTagNames, selectedTermReferences, type TermReference, useAdminTermChoices } from './adminTermChoices';
import { AdminTermChoiceControls } from './AdminTermChoiceControls';
import { useAdminTranslations } from './adminLocalization';

export function PostCategoriesPanel({ scope: editorScope, beginMutation, endMutation, locale, value, onChange, references = [], disabled = false }: { scope: string; beginMutation: () => boolean; endMutation: () => void; locale: string; value: string[]; onChange: (value: string[]) => void; references?: readonly TermReference[]; disabled?: boolean }) {
  const __ = useAdminTranslations();
  const activeLanguages = useActiveLanguages({ retry: false });
  const localeAvailable = activeLanguages.data?.some((language) => language.locale === locale) ?? false;
  const create = useCreateAdminTerm();
  const [tab, setTab] = useState<'all' | 'used'>('all');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [parentTermID, setParentTermID] = useState('');
  const currentId = parentTermID || value.find(id => !references.some(term => term.id === id)) || '';
  const terms = useAdminTermChoices('category', locale, localeAvailable, currentId);
  const ordered = useMemo(() => categoryOrder(terms.items), [terms.items]);
  const selected = selectedTermReferences(value, references, terms.items);
  const identity = `${editorScope}:${terms.identity}`;
  const scope = useRef(identity); scope.current = identity;
  useEffect(() => { scope.current = identity; return () => { scope.current = ''; }; }, [identity]);
  const visible = tab === 'used'
    ? [...ordered].sort((left, right) => right.term.post_count - left.term.post_count || left.term.name.localeCompare(right.term.name))
    : ordered;

  async function addCategory() {
    if (!localeAvailable || disabled || value.length >= 100) return;
    const trimmedName = name.trim();
    const slug = termSlug(trimmedName);
    if (!trimmedName || !slug) return;
    if (!beginMutation()) return;
    const identity = scope.current;
    try {
      const created = await create.mutateAsync({
        taxonomy: 'category',
        locale,
        parent_term_id: parentTermID || null,
        name: trimmedName,
        slug,
        description: '',
        sort_order: 0,
      });
      if (identity !== scope.current) return;
      terms.remember(created);
      onChange([...new Set([...value, created.id])]);
      setName('');
      setParentTermID('');
      setAdding(false);
    } catch {
      // The inline error keeps the draft and selection intact for retry.
    } finally { endMutation(); }
  }

  return (
    <div className="p-3">
      <Tabs value={tab} onValueChange={(next) => setTab(next as 'all' | 'used')}>
        <TabsList aria-label={__('Category choices')} className="text-xs" >
          <TabsTrigger value="all" disabled={disabled || create.isPending}>{__('All Categories')}</TabsTrigger>
          <TabsTrigger value="used" disabled={disabled || create.isPending}>{__('Most Used')}</TabsTrigger>
        </TabsList>
        {(['all', 'used'] as const).map((section) => <TabsContent key={section} value={section} className="max-h-44 overflow-y-auto border border-t-0 border-[var(--border)] bg-[var(--surface)] p-2">
        {tab === section && <>
        {(activeLanguages.isLoading || terms.loading) && <p className="py-2 text-xs text-[var(--text-secondary)]">{__('Loading categories…')}</p>}
        {visible.map(({ term, depth }) => (
          <label key={term.id} className="flex min-h-11 min-w-0 items-center gap-2 text-[13px]" style={{ paddingInlineStart: `min(calc(${depth} * var(--site-component-gap)), max(0px, calc(100% - 2 * var(--site-control-height))))` }}>
            <input type="checkbox" disabled={disabled || create.isPending || (!value.includes(term.id) && (term.status !== 'active' || value.length >= 100))} checked={value.includes(term.id)} onChange={(event) => { if (event.target.checked) terms.remember(term); onChange(event.target.checked ? [...new Set([...value, term.id])] : value.filter((id) => id !== term.id)); }} />
            <span className="min-w-0 break-words">{term.name}</span>
          </label>
        ))}
        {selected.filter(term => !terms.items.some(choice => choice.id === term.id)).map(term => <label key={term.id} className="flex min-h-11 min-w-0 items-center gap-2 text-[13px]">
          <input type="checkbox" checked disabled={disabled || create.isPending} onChange={() => onChange(value.filter(id => id !== term.id))} /><span className="min-w-0 break-words">{term.name}</span>
        </label>)}
        {!activeLanguages.isLoading && !terms.loading && !localeAvailable && <p className="py-2 text-xs text-[var(--text-secondary)]">{__('Enable a Site language before choosing categories.')}</p>}
        {!activeLanguages.isLoading && !terms.loading && localeAvailable && visible.length === 0 && <p className="py-2 text-xs text-[var(--text-secondary)]">{__('No categories yet.')}</p>}
        </>}
        </TabsContent>)}
      </Tabs>
      <AdminTermChoiceControls choices={terms} taxonomy="category" disabled={disabled || create.isPending} />
      <button type="button" className="mt-2 min-h-11 text-xs text-[var(--link)] underline disabled:cursor-not-allowed disabled:opacity-60" disabled={!localeAvailable || disabled || create.isPending || value.length >= 100} onClick={() => setAdding((current) => !current)}>+ {__('Add Category')}</button>
      {adding && (
        <div className="mt-2 space-y-2 border-l-2 border-[var(--teal-600)] pl-2">
          <label className="sr-only" htmlFor="new-post-category">{__('New category name')}</label>
          <Input id="new-post-category" className="text-xs" disabled={disabled || create.isPending} maxLength={adminTermFieldLimits.name * 2} value={name} onChange={(event) => setName(event.target.value)} />
          <label className="sr-only" htmlFor="new-post-category-parent">{__('Parent category')}</label>
          <NativeSelect id="new-post-category-parent" className="text-xs" disabled={disabled || create.isPending || terms.loading} value={parentTermID} onChange={(event) => setParentTermID(event.target.value)}>
            <option value="">{__('Parent Category')}</option>
            {parentTermID && !terms.items.some(term => term.id === parentTermID) && <option value={parentTermID} disabled>{__('Categories could not be loaded.')}</option>}
            {ordered.map(({ term, depth }) => <option key={term.id} value={term.id}>{'— '.repeat(depth)}{term.name}</option>)}
          </NativeSelect>
          <Button type="button" size="sm" variant="outline" disabled={disabled || !localeAvailable || !name.trim() || create.isPending || value.length >= 100} onClick={addCategory}>{__('Add New Category')}</Button>
        </div>
      )}
      {create.error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{__(termMutationError(create.error))}</p>}
      <Link className="mt-3 block text-xs text-[var(--link)] underline" href="/admin/posts/categories">{__('Manage Categories')}</Link>
    </div>
  );
}

export function PostTagsPanel({ scope: editorScope, beginMutation, endMutation, locale, value, onChange, references = [], disabled = false }: { scope: string; beginMutation: () => boolean; endMutation: () => void; locale: string; value: string[]; onChange: (value: string[]) => void; references?: readonly TermReference[]; disabled?: boolean }) {
  const __ = useAdminTranslations();
  const activeLanguages = useActiveLanguages({ retry: false });
  const localeAvailable = activeLanguages.data?.some((language) => language.locale === locale) ?? false;
  const terms = useAdminTermChoices('tag', locale, localeAvailable);
  const create = useCreateAdminTerm();
  const [input, setInput] = useState('');
  const [showPopular, setShowPopular] = useState(false);
  const [batchPending, setBatchPending] = useState(false);
  const [batchError, setBatchError] = useState<unknown>();
  const identity = `${editorScope}:${terms.identity}`;
  const scope = useRef(identity); scope.current = identity;
  useEffect(() => { scope.current = identity; return () => { scope.current = ''; }; }, [identity]);
  const items = terms.items;
  const selected = selectedTermReferences(value, references, items);
  const popular = [...items].sort((left, right) => right.post_count - left.post_count || left.name.localeCompare(right.name)).slice(0, 12);

  async function addTags() {
    if (!localeAvailable || disabled) return;
    if (!input.trim()) return;
    if (!beginMutation()) return;
    const identity = scope.current;
    try {
      setBatchPending(true); setBatchError(undefined); create.reset();
      const result = await resolveTagNames(input, value, [...items.filter(term => term.status === 'active'), ...selected], async name => {
        const created = await create.mutateAsync({ taxonomy: 'tag', locale, parent_term_id: null, name, slug: termSlug(name), description: '', sort_order: 0 });
        if (identity === scope.current) terms.remember(created);
        return created;
      }, () => identity === scope.current);
      if (identity !== scope.current) return;
      onChange(result.ids);
      setInput(result.remaining);
      setBatchError(result.error);
    } catch (failure) {
      if (identity === scope.current) setBatchError(failure);
    } finally { endMutation(); setBatchPending(false); }
  }

  return (
    <div className="p-3">
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor="post-tags">{__('Tags')}</label>
        <Input id="post-tags" className="min-w-0 flex-1" disabled={!localeAvailable || disabled || batchPending} value={input} maxLength={500} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTags(); } }} />
        <Button type="button" size="sm" variant="outline" disabled={!localeAvailable || disabled || !input.trim() || batchPending || value.length >= 100} onClick={addTags}>{__('Add')}</Button>
      </div>
      <p className="mt-2 text-xs text-[var(--text-secondary)]">{__('Separate tags with commas.')}</p>
      {selected.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1" aria-label={__('Selected tags')}>
          {selected.map((term) => <button key={term.id} type="button" disabled={disabled || batchPending} className="min-h-11 max-w-full break-words rounded-[var(--site-control-radius)] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs hover:border-[var(--danger-border)]" aria-label={`${__('Remove')} ${term.name}`} onClick={() => onChange(value.filter((id) => id !== term.id))}>{term.name} ×</button>)}
        </div>
      )}
      <AdminTermChoiceControls choices={terms} taxonomy="tag" disabled={disabled || batchPending} />
      <button type="button" disabled={disabled || batchPending} className="mt-3 min-h-11 text-xs text-[var(--link)] underline" onClick={() => setShowPopular((current) => !current)}>{__('Choose from the most used tags')}</button>
      {showPopular && (
        <div className="mt-2 flex flex-wrap gap-1">
          {popular.map((term) => <button key={term.id} type="button" className="min-h-11 max-w-full break-words px-1 py-0.5 text-xs text-[var(--link)] underline disabled:text-[var(--text-secondary)]" disabled={disabled || batchPending || value.includes(term.id) || term.status !== 'active' || value.length >= 100} onClick={() => { terms.remember(term); onChange([...new Set([...value, term.id])]); }}>{term.name}</button>)}
          {popular.length === 0 && <span className="text-xs text-[var(--text-secondary)]">{__('No tags yet.')}</span>}
        </div>
      )}
      {!activeLanguages.isLoading && !localeAvailable && <p className="mt-2 text-xs text-[var(--text-secondary)]" role="status">{__('Enable a Site language before adding tags.')}</p>}
      {Boolean(create.error || batchError) && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{__(termMutationError(create.error ?? batchError))}</p>}
      <Link className="mt-3 block text-xs text-[var(--link)] underline" href="/admin/posts/tags">{__('Manage Tags')}</Link>
    </div>
  );
}

function categoryOrder(terms: AdminTerm[]) {
  const children = new Map<string, AdminTerm[]>();
  for (const term of terms) {
    const parent = term.parent_term_id ?? '';
    children.set(parent, [...(children.get(parent) ?? []), term]);
  }
  for (const siblings of children.values()) siblings.sort((left, right) => left.name.localeCompare(right.name));
  const result: Array<{ term: AdminTerm; depth: number }> = [];
  const visited = new Set<string>();
  function append(parent: string, depth: number) {
    for (const term of children.get(parent) ?? []) {
      if (visited.has(term.id)) continue;
      visited.add(term.id);
      result.push({ term, depth });
      append(term.id, depth + 1);
    }
  }
  append('', 0);
  for (const term of terms) if (!visited.has(term.id)) result.push({ term, depth: 0 });
  return result;
}

function termMutationError(error: unknown) {
  if (error instanceof ApiError) return error.message;
  return 'The term could not be added. Try again.';
}
