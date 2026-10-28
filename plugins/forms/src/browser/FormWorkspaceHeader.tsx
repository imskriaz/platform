'use client';
import { Box, Button, Flex, Popover, Text, TextField, Theme } from '@radix-ui/themes';
import { Bell, ChevronDown, ClipboardList, FileDown, FileText, Search, Settings2, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { SiteLink as Link } from './host.tsx';
import { useAdminTranslations } from './host.tsx';
import { useAdminForms } from './hooks.ts';
export type EditorSection = 'edit' | 'settings' | 'confirmations' | 'notifications' | 'pdf';
export function FormWorkspaceHeader({ switcher, pages, actions }: { switcher: ReactNode; pages: ReactNode; actions: ReactNode }) {
  const __ = useAdminTranslations();
  return <Theme asChild><Flex asChild minHeight="0" align="center" wrap="wrap" gap="2" mb="2">
    <header aria-label={__('Form')} data-form-builder-header>
      <Box minWidth="0" width={{ initial: '100%', md: 'auto' }}>{switcher}</Box>
      <Box minWidth="0" flexGrow="1">{pages}</Box>
      <Flex minWidth="0" align="center" justify="end" wrap="wrap" gap="2" ml="auto">{actions}</Flex>
    </header>
  </Flex></Theme>;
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
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (!next) setSearch(''); }}>
      <Popover.Trigger>
        <Button variant="soft" type="button" id="form-switcher" className="max-w-full" aria-label={__('Switch form. Current form: {name}', { name: currentForm?.name ?? __('Untitled form') })}>
          <FileText width="16" height="16" aria-hidden="true" />
          <Text truncate>{currentForm?.name ?? __('Untitled form')}</Text>
          <ChevronDown width="16" height="16" aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Content align="start" width="min(var(--site-navigation-width), calc(100vw - 2rem))">
        <TextField.Root type="search" value={search} placeholder={__('Search forms')} aria-label={__('Search forms')} onChange={(event) => setSearch(event.target.value)}>
          <TextField.Slot><Search width="16" height="16" aria-hidden="true" /></TextField.Slot>
        </TextField.Root>
        <Flex asChild direction="column" gap="2" mt="3" className="max-h-64 overflow-y-auto">
        <nav aria-label={__('Forms')} aria-busy={normalizedSearch ? searchQuery.isFetching : undefined}>
          {normalizedSearch && searchQuery.isFetching && <Text as="p" role="status">{__('Searching forms…')}</Text>}
          {normalizedSearch && searchQuery.error && <Flex direction="column" gap="2"><Text as="p" role="alert">{__('Forms unavailable')}</Text><Button type="button" onClick={() => searchQuery.refetch()}>{__('Retry')}</Button></Flex>}
          {visibleForms.map((form) => (
            <Button variant={form.id === formId ? 'soft' : 'ghost'} key={form.id} type="button" aria-current={form.id === formId ? 'page' : undefined} className="justify-start" onClick={() => { setOpen(false); onSelect(form.id); }}>
              <Text truncate>{form.name}</Text>
            </Button>
          ))}
          {visibleForms.length === 0 && !searchQuery.error && !searchQuery.isFetching && settledSearch === normalizedSearch && <Text as="p">{__('No forms match “{search}”.', { search: search.trim() })}</Text>}
        </nav>
        </Flex>
        <Box mt="3"><Button asChild variant="soft"><Link href="/admin/forms">{__('Manage all forms')}</Link></Button></Box>
      </Popover.Content>
    </Popover.Root>
  );
}

export function SettingsMenu({ section, onSelect }: { section: EditorSection; onSelect: (section: EditorSection) => void }) {
  const __ = useAdminTranslations();
  const [open, setOpen] = useState(false);
  const active = section === 'settings' || section === 'confirmations' || section === 'notifications' || section === 'pdf';
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <Button variant="soft" type="button" aria-label={__('Settings')} title={__('Settings')} aria-current={active ? 'page' : undefined}><Settings2 width="16" height="16" aria-hidden="true" /><span className="hidden sm:inline">{__('Settings')}</span><ChevronDown width="16" height="16" aria-hidden="true" /></Button>
      </Popover.Trigger>
      <Popover.Content align="start" width="min(var(--site-navigation-width), calc(100vw - 2rem))">
        <Flex direction="column" gap="2">
          <Button variant={section === 'settings' ? 'soft' : 'ghost'} type="button" onClick={() => { onSelect('settings'); setOpen(false); }}><SlidersHorizontal width="16" height="16" aria-hidden="true" />{__('Form settings')}</Button>
          <Button variant={section === 'confirmations' ? 'soft' : 'ghost'} type="button" onClick={() => { onSelect('confirmations'); setOpen(false); }}><ClipboardList width="16" height="16" aria-hidden="true" />{__('Confirmations')}</Button>
          <Button variant={section === 'notifications' ? 'soft' : 'ghost'} type="button" onClick={() => { onSelect('notifications'); setOpen(false); }}><Bell width="16" height="16" aria-hidden="true" />{__('Notifications')}</Button>
          <Button variant={section === 'pdf' ? 'soft' : 'ghost'} type="button" onClick={() => { onSelect('pdf'); setOpen(false); }}><FileDown width="16" height="16" aria-hidden="true" />{__('PDF')}</Button>
        </Flex>
      </Popover.Content>
    </Popover.Root>
  );
}

export function toolbarItemClass(active: boolean): string {
  return `inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 border-b-2 px-2.5 text-[13px] font-medium focus-visible:ring-inset focus-visible:ring-offset-0 ${active ? 'border-[var(--link)] bg-[var(--surface-2)] text-[var(--link)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--link)]'}`;
}
