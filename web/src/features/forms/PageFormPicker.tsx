import { useEffect, useId, useState } from 'react';
import { Button, ErrorState, Input, NativeSelect } from '@platform/ui';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useAdminForm, useAdminForms } from './hooks';

export function PageFormPicker({ value, onChange, disabled = false }: { value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const __ = useAdminTranslations();
  const id = useId();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 25;
  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setOffset(0); }, 250); return () => clearTimeout(timer); }, [search]);
  const forms = useAdminForms({ limit, offset, ...(query ? { search: query } : {}) });
  const current = useAdminForm(value);
  const items = forms.data?.items ?? [];
  return <div className="grid min-w-0 grid-cols-1 gap-1">
    <label htmlFor={`${id}-search`} className="text-sm">{__('Search forms')}</label>
    <Input id={`${id}-search`} type="search" maxLength={160} value={search} disabled={disabled} className="min-h-11" onChange={(event) => setSearch(event.currentTarget.value)} />
    <label htmlFor={id} className="text-sm font-semibold">{__('Form')}</label>
    <NativeSelect id={id} className="min-h-11 max-w-full" value={value} disabled={disabled || forms.isLoading || forms.isFetching || search.trim() !== query || Boolean(forms.error)} onChange={(event) => onChange(event.target.value)}>
      <option value="">{__('Choose a form')}</option>
      {value && !items.some((item) => item.id === value) && <option value={value}>{!current.error && current.data ? current.data.name : __('Form unavailable')}</option>}
      {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </NativeSelect>
    {forms.data && !forms.error && forms.data.page.total > limit && <div className="flex flex-wrap gap-1" aria-label={__('Form pages')}><Button type="button" size="sm" variant="ghost" disabled={disabled || forms.isFetching || offset === 0} onClick={() => setOffset((current) => Math.max(0, current - limit))}>{__('Previous')}</Button><Button type="button" size="sm" variant="ghost" disabled={disabled || forms.isFetching || offset + limit >= forms.data.page.total} onClick={() => setOffset((current) => current + limit)}>{__('Next')}</Button></div>}
    {forms.data && !forms.error && !forms.isFetching && items.length === 0 && <p role="status" className="text-sm text-[var(--text-secondary)]">{__('No forms match your search.')}</p>}
    {forms.error && <ErrorState title={__('Forms unavailable')} onRetry={() => forms.refetch()} />}
  </div>;
}
