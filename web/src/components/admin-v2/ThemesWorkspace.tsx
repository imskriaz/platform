'use client';

import { type AdminTheme, useAdminEnvironment, useAdminTheme, useAdminThemes, useInstallThemeMarketplaceRelease, useThemeMarketplace, useUpdateAdminThemeState, useUpdateThemeUpdatePolicy } from '@platform/api-client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, LoadingState } from '@platform/ui';
import { Download, Palette, Settings2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { SiteLink } from '@/components/SitePathProvider';
import { AdminListEmpty, AdminListFilters, AdminListSearch } from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { lifecycleRequiresConfirmation, LifecycleActions, LifecycleConfirmation, useLifecycleSelection } from './ExtensionLifecycleControls';
import { ExtensionReleaseChannelSelect, ExtensionUpdateControls } from './ExtensionMarketplaceControls';
import { useAdminTranslations } from './adminLocalization';
import { extensionMarketplaceRelease } from './extensionMarketplace';
import { ExtensionSettingsDialog } from './ExtensionSettingsDialog';

type Scope = 'site' | 'network' | 'platform';

export function ThemesWorkspace({ scopeType }: { scopeType: Scope }) {
  const __ = useAdminTranslations();
  const environment = useAdminEnvironment();
  const [filter, setFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [detailsKey, setDetailsKey] = useState('');
  const detailsTriggerRef = useRef<HTMLElement | null>(null);
  const [pending, setPending] = useLifecycleSelection<AdminTheme>();
  const themes = useAdminThemes({ scope_type: scopeType, state: filter === 'all' ? undefined : filter, search: search || undefined, limit: 50, offset: 0 });
  const details = useAdminTheme(detailsKey, { scope_type: scopeType }, { enabled: Boolean(detailsKey) });
  const update = useUpdateAdminThemeState({ onSuccess: async (theme) => { await themes.refetch(); setPending(null); setNotice(`${theme.name} updated.`); } });
  const scopeLabel = scopeType === 'platform' ? environment.data?.site_name || 'Platform' : scopeType === 'network' ? environment.data?.network_name || 'Current Network' : environment.data?.site_name || 'Current Site';
  const apply = async () => {
    if (!pending) return;
    await update.mutateAsync({ themeKey: pending.resource.theme_key, input: { scope: { scope_type: scopeType }, desired_state: pending.desiredState, revision: pending.resource.revision } });
  };
  function requestChange(resource: AdminTheme, desiredState: 'inherit' | 'enabled' | 'disabled') {
    if (lifecycleRequiresConfirmation(resource, desiredState)) setPending({ resource, desiredState });
    else void update.mutateAsync({ themeKey: resource.theme_key, input: { scope: { scope_type: scopeType }, desired_state: desiredState, revision: resource.revision } });
  }

  return <AdminWorkspace title={`${__(scopeType === 'platform' ? 'Platform' : scopeType === 'network' ? 'Network' : 'Site')} ${__('Themes')}`} description={__('Choose the presentation available to {scope}.', { scope: scopeLabel })} help={__('The active Theme controls the public Site presentation. Preview its details before activation.')} action={scopeType === 'platform' ? <Button size="sm" onClick={() => setMarketplaceOpen(true)}><Download size={15} /> {__('Add Theme')}</Button> : scopeType === 'site' ? <Button asChild size="sm" variant="outline"><SiteLink href="/admin/customiser">{__('Customise')}</SiteLink></Button> : undefined} searchControls={<AdminListSearch label="Themes" value={input} onChange={setInput} onSearch={() => setSearch(input.trim())} />} filterControls={<AdminListFilters label={__('Theme status')}>{(['all', 'enabled', 'disabled'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? 'font-semibold' : 'text-[var(--link)] hover:underline'} onClick={() => setFilter(value)}>{__(value === 'all' ? 'All' : value === 'enabled' ? 'Active' : 'Inactive')}</button>)}</AdminListFilters>}>
    {notice && <p className="mb-3 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm" role="status">{notice}</p>}
    {themes.isLoading ? <LoadingState message={__('Loading Themes…')} /> : themes.error ? <ErrorState title={__('Themes unavailable')} onRetry={() => themes.refetch()} /> : themes.data?.items.length === 0 ? <AdminListEmpty title={search ? __('No Themes match your search') : __('No Themes installed')} description={__('Install a Theme from the Marketplace or change the current filters.')} /> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{themes.data?.items.map((theme) => { const active = themeIsActive(theme, scopeType); const enabled = themeIsEnabled(theme, scopeType); return <article key={theme.theme_key} className={`border bg-[var(--surface)] ${active ? 'border-[var(--teal-600)] ring-1 ring-[var(--teal-600)]' : 'border-[var(--border-strong)]'}`}><div className="grid aspect-[16/10] place-items-center bg-[var(--accent-subtle)] text-[var(--link)]"><Palette size={48} strokeWidth={1.4} /></div><div className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border)] px-3 py-2"><div className="min-w-0 max-w-full flex-[1_0_auto] [overflow-wrap:anywhere]"><h2 className="text-sm font-semibold">{theme.name}</h2><p className="text-xs text-[var(--text-secondary)]">{active ? __('Active Theme') : enabled ? __('Enabled for Sites') : `${__('Version')} ${theme.version}`}</p></div><div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--link)] [overflow-wrap:anywhere] [&>button]:h-auto [&>button]:min-h-11 [&>button]:min-w-11 [&>button]:max-w-full [&>button]:whitespace-normal">{active && <SiteLink className="inline-flex min-h-11 min-w-11 max-w-full items-center" href="/admin/customiser">{__('Customise')}</SiteLink>}<Button size="sm" variant="ghost" aria-label={`${__('Settings')}: ${theme.name}`} onClick={(event) => { detailsTriggerRef.current = event.currentTarget; setDetailsKey(theme.theme_key); }}><Settings2 size={15} aria-hidden="true" /> <span className="sr-only sm:not-sr-only">{__('Settings')}</span></Button><LifecycleActions resource={theme} scopeType={scopeType} onChange={(desiredState) => requestChange(theme, desiredState)} /></div></div></article>; })}</div>}
    <LifecycleConfirmation resource={pending?.resource ?? null} desiredState={pending?.desiredState ?? null} scopeLabel={scopeLabel} pending={update.isPending} onCancel={() => setPending(null)} onConfirm={() => void apply()} />
    <ExtensionSettingsDialog family="theme" resource={details.data} loading={details.isLoading} error={Boolean(details.error)} returnFocusRef={detailsTriggerRef} onRetry={() => void details.refetch()} onClose={() => setDetailsKey('')} />
    <ThemeMarketplaceDialog open={marketplaceOpen} onClose={() => setMarketplaceOpen(false)} onInstalled={(name) => { setMarketplaceOpen(false); setNotice(`${name} installed.`); void themes.refetch(); }} />
  </AdminWorkspace>;
}

function themeIsActive(theme: AdminTheme, scope: Scope): boolean {
  return scope === 'site' && theme.effective_state === 'enabled';
}

function themeIsEnabled(theme: AdminTheme, scope: Scope): boolean {
  return themeIsActive(theme, scope) || (scope !== 'site' && theme.exact_state === 'enabled');
}

function ThemeMarketplaceDialog({ open, onClose, onInstalled }: { open: boolean; onClose: () => void; onInstalled: (name: string) => void }) {
  const __ = useAdminTranslations();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState<'stable' | 'beta'>('stable');
  const marketplace = useThemeMarketplace({ search: search || undefined, limit: 20, offset: 0 }, { enabled: open });
  const install = useInstallThemeMarketplaceRelease();
  const policy = useUpdateThemeUpdatePolicy();
  return <Dialog open={open} onOpenChange={(next) => !next && onClose()}><DialogContent><DialogHeader><DialogTitle>{__('Add Theme')}</DialogTitle><DialogDescription>{__('Browse Themes from the Marketplace.')}</DialogDescription></DialogHeader><DialogBody><form className="mb-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(input.trim()); }}><input className="h-9 flex-1 border border-[var(--border-strong)] px-2" aria-label={__('Search Themes')} value={input} onChange={(event) => setInput(event.target.value)} /><Button size="sm">{__('Search')}</Button></form><ExtensionReleaseChannelSelect channel={channel} onChange={setChannel} translate={__} />{marketplace.isLoading ? <LoadingState message={__('Searching Marketplace…')} /> : marketplace.error ? <ErrorState title={__('Marketplace unavailable')} onRetry={() => marketplace.refetch()} /> : <div className="grid gap-3 sm:grid-cols-2">{marketplace.data?.items.map((theme) => { const selectedChannel = theme.installed_version ? theme.update_channel : channel; const release = extensionMarketplaceRelease(theme, selectedChannel); const installed = Boolean(theme.installed_version); return <article key={theme.theme_key} className="border border-[var(--border-strong)] bg-[var(--surface)] p-3"><strong>{theme.name}</strong><p className="my-2 text-sm text-[var(--text-secondary)]">{theme.summary}</p><p className="text-xs text-[var(--text-secondary)]">{installed ? `${__('Installed')} ${theme.installed_version}` : __('Not installed')} · {release?.version ?? __('unavailable')}</p>{installed && theme.installation_revision && <ExtensionUpdateControls autoUpdate={theme.auto_update} channel={theme.update_channel} disabled={policy.isPending} translate={__} onChange={(next) => policy.mutate({ themeKey: theme.theme_key, input: { auto_update: next.autoUpdate, update_channel: next.channel, revision: theme.installation_revision! } })} />}<Button size="sm" disabled={!release || install.isPending || (installed && !theme.update_available)} onClick={() => release && install.mutate({ slug: theme.slug, releaseId: release.releaseId }, { onSuccess: () => onInstalled(theme.name) })}>{installed ? theme.update_available ? __('Update') : __('Up to date') : __('Install')}</Button></article>; })}</div>}</DialogBody><DialogFooter><Button variant="outline" onClick={onClose}>{__('Close')}</Button></DialogFooter></DialogContent></Dialog>;
}
