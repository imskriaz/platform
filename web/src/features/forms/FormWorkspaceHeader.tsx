'use client';
import { ErrorState, Input, Popover, PopoverContent, PopoverTrigger } from '@platform/ui';
import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useAdminForms } from './hooks';
export type EditorSection = 'edit' | 'settings' | 'confirmations' | 'notifications' | 'pdf' | 'preview';
export function FormWorkspaceHeader({ switcher, pages, actions }: { switcher: ReactNode; pages: ReactNode; actions: ReactNode }) {
  return <div className="sticky top-0 z-30 mb-1 grid min-w-0 grid-cols-1 items-start gap-1 border border-[var(--border)] bg-[var(--surface)] p-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center xl:flex xl:flex-nowrap">
    <div className="min-w-0 xl:contents">{switcher}</div>
    <span className="mx-0.5 hidden h-5 w-px bg-[var(--border)] xl:block" aria-hidden="true" />
    <div className="min-w-0 sm:col-span-2 sm:row-start-2 xl:flex-1">{pages}</div>
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:col-start-2 sm:row-start-1 sm:shrink-0 sm:flex-nowrap xl:ml-auto">{actions}</div>
  </div>;
}

export function FormSwitcher({ formId, forms, onSelect }: { formId: string; forms: Array<{ id: string; name: string }>; onSelect: (formId: string) => void }) {
  const __ = useAdminTranslations();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [settledSearch, setSettledSearch] = useState('');
  const normalizedSearch = search.trim().toLowerCase();
  useEffect(() => {
    const timer = setTimeout(() => setSettledSearch(normalizedSearch), 250);
    return () => clearTimeout(timer);
  }, [normalizedSearch]);
  const searchQuery = useAdminForms({ limit: 100, offset: 0, search: settledSearch || undefined }, { enabled: open && settledSearch !== '' });
  const currentForm = forms.find((form) => form.id === formId) ?? forms[0];
  const searchResults = normalizedSearch ? (settledSearch === normalizedSearch && !searchQuery.error ? searchQuery.data?.items ?? [] : []) : forms;
  const visibleForms = searchResults.filter((form) => form.name.toLowerCase().includes(normalizedSearch));

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setSearch(''); }}>
      <PopoverTrigger asChild>
        <button type="button" id="form-switcher" className="flex min-h-11 w-full min-w-0 max-w-none shrink-0 items-center gap-2 rounded-[2px] px-2.5 text-left text-[13px] font-semibold hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:min-h-8 sm:w-auto sm:min-w-0 sm:max-w-[var(--site-navigation-width)]" aria-label={__('Switch form. Current form: {name}', { name: currentForm?.name ?? __('Untitled form') })}>
          <span className="truncate">{currentForm?.name ?? __('Untitled form')}</span>
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={5} className="w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-[2px] p-0">
        <div className="relative border-b border-[var(--border)] p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
          <Input type="search" value={search} className="h-10 rounded-[2px] pl-8 text-[13px]" placeholder={__('Search forms')} aria-label={__('Search forms')} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="max-h-64 overflow-y-auto p-1" role="listbox" aria-label={__('Forms')} aria-busy={normalizedSearch ? searchQuery.isFetching : undefined}>
          {normalizedSearch && searchQuery.isFetching && <p className="px-3 py-2 text-xs text-[var(--text-secondary)]" role="status">{__('Searching forms…')}</p>}
          {normalizedSearch && searchQuery.error && <ErrorState title={__('Forms unavailable')} onRetry={() => searchQuery.refetch()} />}
          {visibleForms.map((form) => (
            <button key={form.id} type="button" role="option" aria-selected={form.id === formId} className={`flex min-h-11 w-full items-center rounded-[2px] px-3 text-left text-[13px] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${form.id === formId ? 'bg-[var(--surface-2)] font-semibold text-[var(--link)]' : ''}`} onClick={() => { setOpen(false); onSelect(form.id); }}>
              <span className="truncate">{form.name}</span>
            </button>
          ))}
          {visibleForms.length === 0 && !searchQuery.error && !searchQuery.isFetching && settledSearch === normalizedSearch && <p className="px-3 py-5 text-center text-[13px] text-[var(--text-secondary)]">{__('No forms match “{search}”.', { search: search.trim() })}</p>}
        </div>
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] p-2"><Link href="/admin/forms" className="inline-flex min-h-9 items-center px-2 text-[13px] font-medium text-[var(--link)] hover:underline">{__('Manage all forms')}</Link></div>
      </PopoverContent>
    </Popover>
  );
}

export function SettingsMenu({ section, onSelect }: { section: EditorSection; onSelect: (section: EditorSection) => void }) {
  const __ = useAdminTranslations();
  const [open, setOpen] = useState(false);
  const active = section === 'settings' || section === 'confirmations' || section === 'notifications' || section === 'pdf' || section === 'preview';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`${toolbarItemClass(active)} gap-1`} aria-current={active ? 'page' : undefined}>{__('Settings')} <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={5} className="w-56 rounded-[2px] p-1">
        <button type="button" className={settingsMenuItemClass(section === 'settings')} onClick={() => { onSelect('settings'); setOpen(false); }}>{__('Form settings')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'confirmations')} onClick={() => { onSelect('confirmations'); setOpen(false); }}>{__('Confirmations')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'notifications')} onClick={() => { onSelect('notifications'); setOpen(false); }}>{__('Notifications')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'pdf')} onClick={() => { onSelect('pdf'); setOpen(false); }}>{__('PDF')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'preview')} onClick={() => { onSelect('preview'); setOpen(false); }}>{__('Respondent preview')}</button>
      </PopoverContent>
    </Popover>
  );
}

export function toolbarItemClass(active: boolean): string {
  return `inline-flex min-h-11 shrink-0 items-center justify-center rounded-[2px] px-2.5 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] sm:min-h-8 ${active ? 'bg-[var(--surface-2)] text-[var(--link)]' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--link)]'}`;
}

export function settingsMenuItemClass(active: boolean, layout: 'menu' | 'sections' = 'menu'): string {
  return `flex min-h-11 items-center rounded-[2px] px-3 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${layout === 'sections' ? 'w-auto whitespace-nowrap sm:min-h-9' : 'w-full'} ${active ? 'bg-[var(--surface-2)] font-semibold text-[var(--link)]' : 'hover:bg-[var(--surface-2)]'}`;
}
