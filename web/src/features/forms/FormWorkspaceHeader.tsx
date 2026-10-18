'use client';
import { ErrorState, Input, Popover, PopoverContent, PopoverTrigger } from '@platform/ui';
import { Bell, ChevronDown, ClipboardList, Eye, FileDown, FileText, Search, Settings2, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useAdminForms } from './hooks';
export type EditorSection = 'edit' | 'settings' | 'confirmations' | 'notifications' | 'pdf' | 'preview';
export function FormWorkspaceHeader({ switcher, pages, actions }: { switcher: ReactNode; pages: ReactNode; actions: ReactNode }) {
  return <div className="sticky top-0 z-30 mb-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center xl:flex xl:flex-nowrap">
    <div className="min-w-0 xl:contents">{switcher}</div>
    <span className="mx-0.5 hidden h-5 w-px bg-[var(--border)] xl:block" aria-hidden="true" />
    <div className="col-span-2 row-start-2 min-w-0 xl:flex-1">{pages}</div>
    <div className="col-start-2 row-start-1 flex min-w-0 shrink-0 items-center justify-end gap-1 xl:ml-auto">{actions}</div>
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
        <button type="button" id="form-switcher" className="flex min-h-11 w-full min-w-0 max-w-none shrink-0 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-left text-[13px] font-semibold shadow-sm hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:w-auto sm:min-w-0 sm:max-w-[var(--site-navigation-width)]" aria-label={__('Switch form. Current form: {name}', { name: currentForm?.name ?? __('Untitled form') })}>
          <FileText className="size-4 shrink-0 text-[var(--link)]" aria-hidden="true" />
          <span className="truncate">{currentForm?.name ?? __('Untitled form')}</span>
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={5} className="w-[min(24rem,calc(100vw-2rem))] overflow-x-hidden rounded-[2px] p-0">
        <div className="relative border-b border-[var(--border)] p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
          <Input type="search" value={search} className="min-h-11 rounded-[2px] pl-8 text-[13px]" placeholder={__('Search forms')} aria-label={__('Search forms')} onChange={(event) => setSearch(event.target.value)} />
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
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] p-2"><Link href="/admin/forms" className="inline-flex min-h-11 items-center px-2 text-[13px] font-medium text-[var(--link)] hover:underline">{__('Manage all forms')}</Link></div>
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
        <button type="button" aria-label={__('Settings')} title={__('Settings')} className={`${toolbarItemClass(active)} gap-1`} aria-current={active ? 'page' : undefined}><Settings2 className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{__('Settings')}</span><ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={5} className="w-56 rounded-[2px] p-1">
        <button type="button" className={settingsMenuItemClass(section === 'settings')} onClick={() => { onSelect('settings'); setOpen(false); }}><SlidersHorizontal className="size-4" aria-hidden="true" />{__('Form settings')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'confirmations')} onClick={() => { onSelect('confirmations'); setOpen(false); }}><ClipboardList className="size-4" aria-hidden="true" />{__('Confirmations')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'notifications')} onClick={() => { onSelect('notifications'); setOpen(false); }}><Bell className="size-4" aria-hidden="true" />{__('Notifications')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'pdf')} onClick={() => { onSelect('pdf'); setOpen(false); }}><FileDown className="size-4" aria-hidden="true" />{__('PDF')}</button>
        <button type="button" className={settingsMenuItemClass(section === 'preview')} onClick={() => { onSelect('preview'); setOpen(false); }}><Eye className="size-4" aria-hidden="true" />{__('Respondent preview')}</button>
      </PopoverContent>
    </Popover>
  );
}

export function toolbarItemClass(active: boolean): string {
  return `inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${active ? 'border-[var(--link)] bg-[var(--surface-2)] text-[var(--link)]' : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border)] hover:bg-[var(--surface-2)] hover:text-[var(--link)]'}`;
}

export function settingsMenuItemClass(active: boolean, layout: 'menu' | 'sections' = 'menu'): string {
  return `flex min-h-11 items-center gap-2 rounded-md px-3 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${layout === 'sections' ? 'w-auto whitespace-nowrap' : 'w-full'} ${active ? 'bg-[var(--surface-2)] font-semibold text-[var(--link)]' : 'hover:bg-[var(--surface-2)]'}`;
}
