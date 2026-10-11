import { ApiError, type AdminTerm, type Post, useAdminEnvironment, useAdminTerm, useAdminTerms } from '@platform/api-client';
import { adminTermFieldLimits } from '@platform/api-client/validation';
import { useState } from 'react';

export type TermReference = Post['category_terms'][number];

export function mergeTermChoices(taxonomy: AdminTerm['taxonomy'], locale: string,
  page: readonly AdminTerm[], retained: readonly AdminTerm[], current?: AdminTerm, activeOnly = false): AdminTerm[] {
  const terms = new Map<string, AdminTerm>();
  for (const term of [...retained.slice(-100), ...(current ? [current] : []), ...page.slice(0, 100)]) {
    if (term.taxonomy === taxonomy && (term.locale === locale || !activeOnly && term.translation_missing)
      && (!activeOnly || term.status === 'active')) terms.set(term.id, term);
  }
  return [...terms.values()];
}

export function selectedTermReferences(ids: readonly string[], references: readonly TermReference[], choices: readonly AdminTerm[]): TermReference[] {
  const terms = new Map<string, TermReference>(references.map(term => [term.id, term]));
  for (const term of choices) terms.set(term.id, term);
  return [...new Set(ids)].slice(0, 100).flatMap(id => terms.has(id) ? [terms.get(id)!] : []);
}

export async function resolveTagNames(input: string, selected: readonly string[], choices: readonly TermReference[],
  create: (name: string) => Promise<TermReference>, current: () => boolean) {
  const remaining = [...new Set(input.split(',').map(name => name.trim()).filter(Boolean))];
  const ids = new Set(selected);
  const resolved = [...choices];
  let error: unknown;
  try {
    for (let count = 0; remaining.length && count < 20 && ids.size < 100 && current(); count++) {
      const name = remaining[0];
      const term = resolved.find(choice => choice.name.localeCompare(name, undefined, { sensitivity: 'accent' }) === 0)
        ?? await create(name);
      if (!current()) break;
      resolved.push(term); ids.add(term.id); remaining.shift();
    }
  } catch (failure) { error = failure; }
  return { ids: [...ids], remaining: remaining.join(', '), error };
}

export function useAdminTermChoices(taxonomy: AdminTerm['taxonomy'], locale: string, enabled: boolean,
  currentId = '', activeOnly = false) {
  const environment = useAdminEnvironment();
  const identity = `${environment.data?.site_id ?? ''}:${environment.data?.user.id ?? ''}:${taxonomy}:${locale}`;
  const [browse, setBrowse] = useState({ identity, offset: 0, search: '', input: '' });
  const [retained, setRetained] = useState<{ identity: string; terms: AdminTerm[] }>({ identity, terms: [] });
  const current = browse.identity === identity ? browse : { identity, offset: 0, search: '', input: '' };
  const admitted = enabled && Boolean(environment.data) && Boolean(locale);
  const page = useAdminTerms({ taxonomy, locale, status: activeOnly ? 'active' : undefined,
    search: current.search || undefined, limit: 100, offset: current.offset }, { enabled: admitted, retry: false });
  const detail = useAdminTerm(currentId, { enabled: admitted && Boolean(currentId)
    && !page.data?.items.some(term => term.id === currentId), retry: false });
  const remembered = retained.identity === identity ? retained.terms : [];
  const denied = [environment.error, page.error, detail.error].some(error => error instanceof ApiError && [401, 403].includes(error.status));
  const items = admitted && !denied ? mergeTermChoices(taxonomy, locale, page.data?.items ?? [],
    remembered.filter(term => term.id !== currentId || !detail.error), detail.error ? undefined : detail.data, activeOnly) : [];
  const invalidCurrent = Boolean(detail.data && !items.some(term => term.id === currentId));
  return {
    items, page, currentId, identity, input: current.input, offset: current.offset, enabled: admitted,
    error: environment.error ?? page.error ?? detail.error,
    unavailableCurrent: Boolean(currentId && admitted && (detail.error || invalidCurrent)),
    loading: admitted && (page.isLoading || Boolean(currentId) && detail.isLoading),
    setInput: (input: string) => setBrowse({ ...current, input }),
    search: () => setBrowse({ ...current, search: current.input.trim(), offset: 0 }),
    setOffset: (offset: number) => {
      if (Number.isSafeInteger(offset) && offset >= 0 && offset <= adminTermFieldLimits.offset) setBrowse({ ...current, offset });
    },
    remember: (term: AdminTerm) => setRetained(previous => ({ identity,
      terms: mergeTermChoices(taxonomy, locale, [term], previous.identity === identity ? previous.terms : []).slice(-100) })),
    retry: () => { if (environment.error) void environment.refetch(); if (admitted) { void page.refetch(); if (currentId) void detail.refetch(); } },
  };
}
