'use client';

import { ApiError, type AdminTerm, useActiveLanguages, useAdminTerms, useCreateAdminTerm } from '@platform/api-client';
import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from '@platform/ui';
import { useMemo, useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { contentSlug } from './contentModel';
import { useAdminTranslations } from './adminLocalization';

export function PostCategoriesPanel({ locale, value, onChange }: { locale: string; value: string[]; onChange: (value: string[]) => void }) {
  const __ = useAdminTranslations();
  const activeLanguages = useActiveLanguages({ retry: false });
  const localeAvailable = activeLanguages.data?.some((language) => language.locale === locale) ?? false;
  const terms = useAdminTerms({ taxonomy: 'category', locale, limit: 100, offset: 0 }, { enabled: Boolean(locale) && localeAvailable });
  const create = useCreateAdminTerm();
  const [tab, setTab] = useState<'all' | 'used'>('all');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [parentTermID, setParentTermID] = useState('');
  const ordered = useMemo(() => categoryOrder(terms.data?.items ?? []), [terms.data?.items]);
  const visible = tab === 'used'
    ? [...ordered].sort((left, right) => right.term.post_count - left.term.post_count || left.term.name.localeCompare(right.term.name))
    : ordered;

  async function addCategory() {
    if (!localeAvailable) return;
    const trimmedName = name.trim();
    const slug = contentSlug(trimmedName);
    if (!trimmedName || !slug) return;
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
      onChange([...new Set([...value, created.id])]);
      setName('');
      setParentTermID('');
      setAdding(false);
    } catch {
      // The inline error keeps the draft and selection intact for retry.
    }
  }

  return (
    <div className="p-3">
      <Tabs value={tab} onValueChange={(next) => setTab(next as 'all' | 'used')}>
        <TabsList aria-label={__('Category choices')} className="text-xs" >
          <TabsTrigger value="all">{__('All Categories')}</TabsTrigger>
          <TabsTrigger value="used">{__('Most Used')}</TabsTrigger>
        </TabsList>
        <TabsContent value={tab} className="max-h-44 overflow-y-auto border border-t-0 border-[var(--border)] bg-[var(--surface)] p-2">
        {(activeLanguages.isLoading || terms.isLoading) && <p className="py-2 text-xs text-[var(--text-secondary)]">{__('Loading categories…')}</p>}
        {visible.map(({ term, depth }) => (
          <label key={term.id} className="flex min-h-7 items-center gap-2 text-[13px]" style={{ paddingLeft: `${depth * 14}px` }}>
            <input type="checkbox" checked={value.includes(term.id)} onChange={(event) => onChange(event.target.checked ? [...new Set([...value, term.id])] : value.filter((id) => id !== term.id))} />
            <span>{term.name}</span>
          </label>
        ))}
        {!activeLanguages.isLoading && !terms.isLoading && !localeAvailable && <p className="py-2 text-xs text-[var(--text-secondary)]">{__('Enable a Site language before choosing categories.')}</p>}
        {!activeLanguages.isLoading && !terms.isLoading && localeAvailable && visible.length === 0 && <p className="py-2 text-xs text-[var(--text-secondary)]">{__('No categories yet.')}</p>}
        </TabsContent>
      </Tabs>
      <button type="button" className="mt-2 text-xs text-[var(--link)] underline disabled:cursor-not-allowed disabled:opacity-60" disabled={!localeAvailable} onClick={() => setAdding((current) => !current)}>+ {__('Add Category')}</button>
      {adding && (
        <div className="mt-2 space-y-2 border-l-2 border-[var(--teal-600)] pl-2">
          <label className="sr-only" htmlFor="new-post-category">{__('New category name')}</label>
          <Input id="new-post-category" className="h-9 rounded-none text-xs" maxLength={160} value={name} onChange={(event) => setName(event.target.value)} />
          <label className="sr-only" htmlFor="new-post-category-parent">{__('Parent category')}</label>
          <select id="new-post-category-parent" className="h-9 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs" value={parentTermID} onChange={(event) => setParentTermID(event.target.value)}>
            <option value="">{__('Parent Category')}</option>
            {ordered.map(({ term, depth }) => <option key={term.id} value={term.id}>{'— '.repeat(depth)}{term.name}</option>)}
          </select>
          <Button type="button" size="sm" variant="outline" className="h-9 rounded-none" disabled={!name.trim() || create.isPending} onClick={addCategory}>{__('Add New Category')}</Button>
        </div>
      )}
      {terms.error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{__('Categories could not be loaded.')}</p>}
      {create.error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{__(termMutationError(create.error))}</p>}
      <Link className="mt-3 block text-xs text-[var(--link)] underline" href="/admin/posts/categories">{__('Manage Categories')}</Link>
    </div>
  );
}

export function PostTagsPanel({ locale, value, onChange }: { locale: string; value: string[]; onChange: (value: string[]) => void }) {
  const __ = useAdminTranslations();
  const activeLanguages = useActiveLanguages({ retry: false });
  const localeAvailable = activeLanguages.data?.some((language) => language.locale === locale) ?? false;
  const terms = useAdminTerms({ taxonomy: 'tag', locale, limit: 100, offset: 0 }, { enabled: Boolean(locale) && localeAvailable });
  const create = useCreateAdminTerm();
  const [input, setInput] = useState('');
  const [showPopular, setShowPopular] = useState(false);
  const items = terms.data?.items ?? [];
  const selected = items.filter((term) => value.includes(term.id));
  const popular = [...items].sort((left, right) => right.post_count - left.post_count || left.name.localeCompare(right.name)).slice(0, 12);

  async function addTags() {
    if (!localeAvailable) return;
    const names = [...new Set(input.split(',').map((name) => name.trim()).filter(Boolean))].slice(0, 20);
    if (names.length === 0) return;
    const nextIDs = [...value];
    try {
      for (const name of names) {
        const existing = items.find((term) => term.name.localeCompare(name, undefined, { sensitivity: 'accent' }) === 0);
        if (existing) {
          nextIDs.push(existing.id);
          continue;
        }
        const slug = contentSlug(name);
        if (!slug) continue;
        const created = await create.mutateAsync({ taxonomy: 'tag', locale, parent_term_id: null, name, slug, description: '', sort_order: 0 });
        nextIDs.push(created.id);
      }
      onChange([...new Set(nextIDs)]);
      setInput('');
    } catch {
      // Successfully resolved tags stay selected; the remaining names can be retried.
      onChange([...new Set(nextIDs)]);
    }
  }

  return (
    <div className="p-3">
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor="post-tags">{__('Tags')}</label>
        <Input id="post-tags" className="h-10 min-w-0 flex-1 rounded-none" disabled={!localeAvailable} value={input} maxLength={500} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTags(); } }} />
        <Button type="button" size="sm" variant="outline" className="h-10 rounded-none" disabled={!localeAvailable || !input.trim() || create.isPending} onClick={addTags}>{__('Add')}</Button>
      </div>
      <p className="mt-2 text-xs text-[var(--text-secondary)]">{__('Separate tags with commas.')}</p>
      {selected.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1" aria-label={__('Selected tags')}>
          {selected.map((term) => <button key={term.id} type="button" className="border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs hover:border-[var(--danger-border)]" aria-label={`${__('Remove')} ${term.name}`} onClick={() => onChange(value.filter((id) => id !== term.id))}>{term.name} ×</button>)}
        </div>
      )}
      <button type="button" className="mt-3 text-xs text-[var(--link)] underline" onClick={() => setShowPopular((current) => !current)}>{__('Choose from the most used tags')}</button>
      {showPopular && (
        <div className="mt-2 flex flex-wrap gap-1">
          {popular.map((term) => <button key={term.id} type="button" className="px-1 py-0.5 text-xs text-[var(--link)] underline disabled:text-[var(--text-secondary)]" disabled={value.includes(term.id)} onClick={() => onChange([...new Set([...value, term.id])])}>{term.name}</button>)}
          {popular.length === 0 && <span className="text-xs text-[var(--text-secondary)]">{__('No tags yet.')}</span>}
        </div>
      )}
      {!activeLanguages.isLoading && !localeAvailable && <p className="mt-2 text-xs text-[var(--text-secondary)]" role="status">{__('Enable a Site language before adding tags.')}</p>}
      {terms.error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{__('Tags could not be loaded.')}</p>}
      {create.error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{__(termMutationError(create.error))}</p>}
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
