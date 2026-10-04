'use client';

import { type AdminLanguage, useAdminEnvironment, useAdminLanguages, useInstallLanguageMarketplaceRelease, useLanguageMarketplace, useSiteSettings, useUpdateAdminLanguageState, useUpdateLanguageUpdatePolicy } from '@platform/api-client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, LoadingState } from '@platform/ui';
import { Download, Settings2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { AdminListEmpty, type AdminListColumn, AdminListFilters, AdminListPrimaryAction, AdminListRowActions, AdminListSearch, AdminListTable, AdminListToolbar } from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { lifecycleRequiresConfirmation, LifecycleActions, LifecycleConfirmation, useLifecycleSelection } from './ExtensionLifecycleControls';
import { ExtensionReleaseChannelSelect, ExtensionUpdateControls } from './ExtensionMarketplaceControls';
import { LanguageGeneralDialog, LanguageManagementDialog } from './LanguageSettingsWorkspace';
import { useAdminTranslations } from './adminLocalization';
import { extensionMarketplaceRelease } from './extensionMarketplace';

type Scope = 'site' | 'network' | 'platform';

export function LanguagesWorkspace({ scopeType }: { scopeType: Scope }) {
  const __ = useAdminTranslations();
  const environment = useAdminEnvironment();
  const siteSettings = useSiteSettings({ retry: false });
  const [filter, setFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [generalOpen, setGeneralOpen] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<AdminLanguage>();
  const settingsTriggerRef = useRef<HTMLElement | null>(null);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [pending, setPending] = useLifecycleSelection<AdminLanguage>();
  const [notice, setNotice] = useState('');
  const languages = useAdminLanguages({ scope_type: scopeType, state: filter === 'all' ? undefined : filter, search: search || undefined, limit: 50, offset: 0 });
  const update = useUpdateAdminLanguageState({ onSuccess: async (language) => { await languages.refetch(); setPending(null); setNotice(`${language.name} updated.`); } });
  const scopeLabel = scopeType === 'platform' ? environment.data?.site_name || 'Platform' : scopeType === 'network' ? environment.data?.network_name || 'Current Network' : environment.data?.site_name || 'Current Site';
  const columns: Array<AdminListColumn<AdminLanguage>> = [
    { key: 'language', header: 'Language', primary: true, render: (language) => <><AdminListPrimaryAction><span>{language.flag_emoji} {language.name}</span></AdminListPrimaryAction><AdminListRowActions><Button size="sm" variant="ghost" aria-label={`${__('Settings')}: ${language.name}`} onClick={(event) => { settingsTriggerRef.current = event.currentTarget; setSelectedLanguage(language); }}><Settings2 size={15} aria-hidden="true" /> <span className="sr-only sm:not-sr-only">{__('Settings')}</span></Button><LifecycleActions resource={language} scopeType={scopeType} onChange={(desiredState) => requestChange(language, desiredState)} /></AdminListRowActions></> },
    { key: 'locale', header: 'Locale', render: (language) => <code>{language.locale}</code> },
    { key: 'state', header: 'Status', render: (language) => __(languageStatus(language, scopeType)) },
  ];
  const apply = async () => {
    if (!pending) return;
    await update.mutateAsync({ languageKey: pending.resource.language_key, input: { scope: { scope_type: scopeType }, desired_state: pending.desiredState, revision: pending.resource.revision } });
  };
  function requestChange(resource: AdminLanguage, desiredState: 'inherit' | 'enabled' | 'disabled') {
    if (lifecycleRequiresConfirmation(resource, desiredState)) setPending({ resource, desiredState });
    else void update.mutateAsync({ languageKey: resource.language_key, input: { scope: { scope_type: scopeType }, desired_state: desiredState, revision: resource.revision } });
  }

  return <AdminWorkspace title={`${__(scopeType === 'platform' ? 'Platform' : scopeType === 'network' ? 'Network' : 'Site')} ${__('Languages')}`} description={__('Manage Languages available to {scope}.', { scope: scopeLabel })} help={__('Activate Languages here, then configure the primary language and public addresses in General settings.')} action={scopeType === 'platform' ? <Button size="sm" onClick={() => setMarketplaceOpen(true)}><Download size={15} /> {__('Add Language')}</Button> : scopeType === 'site' ? <Button size="sm" variant="outline" onClick={() => setGeneralOpen(true)}>{__('General settings')}</Button> : undefined} searchControls={<AdminListSearch label="Languages" value={input} onChange={setInput} onSearch={() => setSearch(input.trim())} />} filterControls={<AdminListFilters label={__('Language status')}>{(['all', 'enabled', 'disabled'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? 'font-semibold' : 'text-[var(--link)] hover:underline'} onClick={() => setFilter(value)}>{__(value === 'all' ? 'All' : value === 'enabled' ? 'Active' : 'Inactive')}</button>)}</AdminListFilters>} listControls={<AdminListToolbar label="Languages" total={languages.data?.page.total} />}>
    {notice && <p className="mb-2 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm" role="status">{notice}</p>}
    {languages.isLoading ? <LoadingState message={__('Loading Languages…')} /> : languages.error ? <ErrorState title={__('Languages unavailable')} onRetry={() => languages.refetch()} /> : languages.data?.items.length === 0 ? <AdminListEmpty title={search ? __('No Languages match your search') : __('No Languages installed')} description={__('Change the current filters or add a Language at Platform scope.')} /> : <AdminListTable listId={`${scopeType}-languages`} caption={__('Languages and activation state for {scope}', { scope: scopeLabel })} items={languages.data?.items ?? []} getRowKey={(language) => language.language_key} columns={columns} className="min-w-[620px]" />}
    <LifecycleConfirmation resource={pending?.resource ?? null} desiredState={pending?.desiredState ?? null} scopeLabel={scopeLabel} pending={update.isPending} onCancel={() => setPending(null)} onConfirm={() => void apply()} />
    {generalOpen && <LanguageGeneralDialog open onClose={() => setGeneralOpen(false)} />}
    <LanguageManagementDialog language={selectedLanguage} scopeType={scopeType} siteID={environment.data?.site_id} primaryLocale={scopeType === 'site' ? siteSettings.data?.primary_locale : undefined} returnFocusRef={settingsTriggerRef} onClose={() => setSelectedLanguage(undefined)} />
    <LanguageMarketplaceDialog open={marketplaceOpen} onClose={() => setMarketplaceOpen(false)} onInstalled={(name) => { setMarketplaceOpen(false); setNotice(`${name} installed.`); void languages.refetch(); }} />
  </AdminWorkspace>;
}

function languageStatus(language: AdminLanguage, scope: Scope): 'Active' | 'Enabled' | 'Inactive' {
  if (scope !== 'platform' && language.effective_state === 'enabled') return 'Active';
  if (scope === 'platform' && language.exact_state === 'enabled') return 'Enabled';
  return 'Inactive';
}

function LanguageMarketplaceDialog({ open, onClose, onInstalled }: { open: boolean; onClose: () => void; onInstalled: (name: string) => void }) {
  const __ = useAdminTranslations();
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState<'stable' | 'beta'>('stable');
  const marketplace = useLanguageMarketplace({ search: search || undefined, limit: 20, offset: 0 }, { enabled: open });
  const install = useInstallLanguageMarketplaceRelease();
  const policy = useUpdateLanguageUpdatePolicy();
  return <Dialog open={open} onOpenChange={(next) => !next && onClose()}><DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); inputRef.current?.focus(); }}><DialogHeader><DialogTitle>{__('Add Language')}</DialogTitle><DialogDescription>{__('Browse trusted Language releases from the Marketplace.')}</DialogDescription></DialogHeader><DialogBody><form className="mb-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(input.trim()); }}><input ref={inputRef} className="h-9 flex-1 border border-[var(--border-strong)] px-2" aria-label={__('Search Languages')} value={input} onChange={(event) => setInput(event.target.value)} /><Button size="sm">{__('Search')}</Button></form><ExtensionReleaseChannelSelect channel={channel} onChange={setChannel} translate={__} />{marketplace.isLoading ? <LoadingState message={__('Searching Marketplace…')} /> : marketplace.error ? <ErrorState title={__('Marketplace unavailable')} onRetry={() => marketplace.refetch()} /> : marketplace.data?.items.length === 0 ? <AdminListEmpty title={__('No Languages found')} description={__('Try a different search.')} /> : <div className="grid gap-2">{marketplace.data?.items.map((language) => { const selectedChannel = language.installed_version ? language.update_channel : channel; const release = extensionMarketplaceRelease(language, selectedChannel); const installed = Boolean(language.installed_version); return <div key={language.language_key} className="flex items-center justify-between gap-4 border border-[var(--border)] p-3"><div><strong>{language.flag_emoji} {language.name}</strong><p className="text-sm text-[var(--text-secondary)]">{language.summary}</p><p className="text-xs text-[var(--text-secondary)]">{installed ? `${__('Installed')} ${language.installed_version}` : __('Not installed')} · {release?.version ?? __('unavailable')}</p>{installed && language.installation_revision && <ExtensionUpdateControls autoUpdate={language.auto_update} channel={language.update_channel} disabled={policy.isPending} translate={__} onChange={(next) => policy.mutate({ languageKey: language.language_key, input: { auto_update: next.autoUpdate, update_channel: next.channel, revision: language.installation_revision! } })} />}</div><Button size="sm" disabled={!release || install.isPending || (installed && !language.update_available)} onClick={() => release && install.mutate({ slug: language.slug, releaseId: release.releaseId }, { onSuccess: () => onInstalled(language.name) })}>{installed ? language.update_available ? __('Update') : __('Up to date') : __('Install')}</Button></div>; })}</div>}</DialogBody><DialogFooter><Button variant="outline" onClick={onClose}>{__('Close')}</Button></DialogFooter></DialogContent></Dialog>;
}
