'use client';

import { type AdminPlugin, useAdminEnvironment, useAdminPlugin, useAdminPlugins, useInstallPluginMarketplaceRelease, usePluginMarketplace, useUpdateAdminPluginState, useUpdatePluginUpdatePolicy } from '@platform/api-client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, LoadingState } from '@platform/ui';
import { Download, Settings2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { AdminListBottomControls, type AdminListColumn, AdminListEmpty, AdminListFilters, AdminListPagination, AdminListPrimaryAction, AdminListRowActions, AdminListSearch, AdminListTable, AdminListToolbar } from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { lifecycleRequiresConfirmation, LifecycleActions, LifecycleConfirmation, type DesiredLifecycleState, useLifecycleSelection } from './ExtensionLifecycleControls';
import { ExtensionReleaseChannelSelect, ExtensionUpdateControls } from './ExtensionMarketplaceControls';
import { useAdminTranslations } from './adminLocalization';
import { extensionMarketplaceRelease } from './extensionMarketplace';
import { ExtensionSettingsDialog } from './ExtensionSettingsDialog';

const PAGE_SIZE = 50;
type Scope = 'site' | 'network' | 'platform';
type Filter = 'all' | 'enabled' | 'disabled' | 'unavailable';

export function PluginsWorkspace({ scopeType }: { scopeType: Scope }) {
  const __ = useAdminTranslations();
  const environment = useAdminEnvironment();
  const [filter, setFilter] = useState<Filter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<DesiredLifecycleState | ''>('');
  const [pendingChange, setPendingChange] = useLifecycleSelection<AdminPlugin>();
  const [detailsKey, setDetailsKey] = useState('');
  const detailsTriggerRef = useRef<HTMLElement | null>(null);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const query = useMemo(() => ({
    scope_type: scopeType,
    state: filter === 'enabled' || filter === 'disabled' ? filter : undefined,
    availability: filter === 'unavailable' ? ('unavailable' as const) : undefined,
    search: search || undefined,
    limit: PAGE_SIZE,
    offset,
  }), [filter, offset, scopeType, search]);
  const plugins = useAdminPlugins(query);
  const details = useAdminPlugin(detailsKey, { scope_type: scopeType }, { enabled: Boolean(detailsKey) });
  const update = useUpdateAdminPluginState({
    onSuccess: async (plugin) => {
      await plugins.refetch();
      setPendingChange(null);
      setNotice(`${plugin.name} updated.`);
    },
  });
  const scopeLabel = scopeType === 'platform' ? environment.data?.site_name || 'Platform' : scopeType === 'network' ? environment.data?.network_name || 'Current Network' : environment.data?.site_name || 'Current Site';
  const selectedItems = plugins.data?.items.filter((item) => selected.includes(item.plugin_key)) ?? [];

  async function apply(resource: AdminPlugin, desiredState: DesiredLifecycleState) {
    await update.mutateAsync({ pluginKey: resource.plugin_key, input: { scope: { scope_type: scopeType }, desired_state: desiredState, revision: resource.revision } });
  }
  async function applyBulk() {
    if (!bulkAction) return;
    const failedKeys: string[] = [];
    for (const resource of selectedItems) {
      try {
        await apply(resource, bulkAction);
      } catch {
        failedKeys.push(resource.plugin_key);
      }
    }
    const succeeded = selectedItems.length - failedKeys.length;
    if (failedKeys.length > 0) {
      setSelected(failedKeys);
      setNotice(__('{succeeded} updated; {failed} failed. Review the error and retry.', { succeeded, failed: failedKeys.length }));
    } else {
      setNotice(`${selectedItems.length} ${selectedItems.length === 1 ? __('Plugin') : __('Plugins')} updated.`);
      setSelected([]);
    }
    setBulkAction('');
    await plugins.refetch();
  }
  function requestChange(resource: AdminPlugin, desiredState: DesiredLifecycleState) {
    if (lifecycleRequiresConfirmation(resource, desiredState)) setPendingChange({ resource, desiredState });
    else void apply(resource, desiredState);
  }
  const bulkControls = (id: string) => <div className="flex items-center gap-2"><label className="sr-only" htmlFor={id}>{__('Bulk actions')}</label><select id={id} className="h-9 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm" value={bulkAction} onChange={(event) => setBulkAction(event.target.value as DesiredLifecycleState | '')}><option value="">{__('Bulk actions')}</option><option value="enabled">{__('Activate')}</option><option value="disabled">{__('Deactivate')}</option><option value="inherit">{__('Use inherited setting')}</option></select><Button size="sm" variant="outline" className="rounded-none" disabled={!bulkAction || selectedItems.length === 0 || update.isPending} onClick={() => void applyBulk()}>{__('Apply')}</Button></div>;
  const columns: Array<AdminListColumn<AdminPlugin>> = [
    { key: 'plugin', header: 'Plugin', primary: true, headerClassName: 'w-[38%] px-4 py-2', className: 'px-4 py-3', render: (plugin) => <><AdminListPrimaryAction><button type="button" onClick={(event) => { detailsTriggerRef.current = event.currentTarget; setDetailsKey(plugin.plugin_key); }}>{plugin.name}</button></AdminListPrimaryAction><p className="mt-0.5 text-xs text-[var(--text-secondary)]">{__(pluginStatus(plugin, scopeType))}</p></> },
    { key: 'description', header: 'Description', headerClassName: 'w-[62%] px-3 py-2', className: 'px-3 py-3', render: (plugin) => <><p className="text-[13px] leading-5">{__(plugin.summary)}</p><div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]"><span>{__('Version')} {plugin.version || __('unavailable')} · {__('Plugin key')} <code>{plugin.plugin_key}</code></span><AdminListRowActions><Button size="sm" variant="ghost" aria-label={`${__('Settings')}: ${plugin.name}`} onClick={(event) => { detailsTriggerRef.current = event.currentTarget; setDetailsKey(plugin.plugin_key); }}><Settings2 size={15} aria-hidden="true" /> <span className="sr-only sm:not-sr-only">{__('Settings')}</span></Button><button type="button" onClick={(event) => { detailsTriggerRef.current = event.currentTarget; setDetailsKey(plugin.plugin_key); }}>{__('View details')}</button><LifecycleActions resource={plugin} scopeType={scopeType} onChange={(desiredState) => requestChange(plugin, desiredState)} /></AdminListRowActions></div></> },
  ];

  return <AdminWorkspace title={`${__(scopeType === 'platform' ? 'Platform' : scopeType === 'network' ? 'Network' : 'Site')} ${__('Plugins')}`} description={__('Manage Plugins available to {scope}.', { scope: scopeLabel })} help={__('Activate, deactivate, update, and inspect Plugins from this screen.')} action={scopeType === 'platform' ? <Button size="sm" onClick={() => setMarketplaceOpen(true)}><Download size={15} /> {__('Add Plugin')}</Button> : undefined} searchControls={<AdminListSearch label="Plugins" value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); }} />} filterControls={<AdminListFilters label={__('Plugin status')}>{(['all', 'enabled', 'disabled', 'unavailable'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? 'font-semibold' : 'text-[var(--link)] hover:underline'} onClick={() => { setFilter(value); setOffset(0); }}>{__(value === 'all' ? 'All' : value === 'enabled' ? 'Active' : value === 'disabled' ? 'Inactive' : 'Unavailable')}</button>)}</AdminListFilters>} listControls={<AdminListToolbar actions={bulkControls(`${scopeType}-plugins-bulk-top`)} label="Plugins" total={plugins.data?.page.total} />}>
    {notice && <p className="mb-2 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm" role="status">{notice}</p>}
    {plugins.isLoading ? <LoadingState message={__('Loading Plugins…')} /> : plugins.error ? <ErrorState title={__('Plugins unavailable')} onRetry={() => plugins.refetch()} /> : plugins.data?.items.length === 0 ? <AdminListEmpty title={search ? __('No Plugins match your search') : __('No Plugins installed')} description={__('Install a Plugin from the Marketplace or change the current filters.')} /> : <AdminListTable listId={`${scopeType}-plugins`} caption={__('Plugins and activation state for {scope}', { scope: scopeLabel })} items={plugins.data?.items ?? []} getRowKey={(plugin) => plugin.plugin_key} columns={columns} selection={{ selectedKeys: selected, onSelectionChange: (keys) => setSelected(keys.map(String)), getLabel: (plugin) => plugin.name }} rowClassName={(plugin) => plugin.effective_state === 'enabled' ? 'admin-list-row--active' : undefined} className="min-w-[760px]" />}
    {plugins.data && plugins.data.page.total > 0 && <AdminListBottomControls actions={bulkControls(`${scopeType}-plugins-bulk-bottom`)}><AdminListPagination embedded label="Plugins" limit={PAGE_SIZE} offset={offset} total={plugins.data.page.total} onOffsetChange={setOffset} /></AdminListBottomControls>}
    <LifecycleConfirmation resource={pendingChange?.resource ?? null} desiredState={pendingChange?.desiredState ?? null} scopeLabel={scopeLabel} pending={update.isPending} onCancel={() => setPendingChange(null)} onConfirm={() => pendingChange && void apply(pendingChange.resource, pendingChange.desiredState)} />
    <ExtensionSettingsDialog family="plugin" resource={details.data} loading={details.isLoading} error={Boolean(details.error)} returnFocusRef={detailsTriggerRef} onRetry={() => void details.refetch()} onClose={() => setDetailsKey('')} />
    <PluginMarketplaceDialog open={marketplaceOpen} onClose={() => setMarketplaceOpen(false)} onInstalled={(name) => { setMarketplaceOpen(false); setNotice(`${name} installed.`); void plugins.refetch(); }} />
  </AdminWorkspace>;
}

function pluginStatus(plugin: AdminPlugin, scope: Scope): 'Active' | 'Enabled' | 'Inactive' {
  if (scope !== 'platform' && plugin.effective_state === 'enabled') return 'Active';
  if (scope === 'platform' && plugin.exact_state === 'enabled') return 'Enabled';
  return 'Inactive';
}

function PluginMarketplaceDialog({ open, onClose, onInstalled }: { open: boolean; onClose: () => void; onInstalled: (name: string) => void }) {
  const __ = useAdminTranslations(); const inputRef = useRef<HTMLInputElement>(null); const [input, setInput] = useState(''); const [search, setSearch] = useState(''); const [channel, setChannel] = useState<'stable' | 'beta'>('stable'); const marketplace = usePluginMarketplace({ search: search || undefined, limit: 20, offset: 0 }, { enabled: open }); const install = useInstallPluginMarketplaceRelease(); const policy = useUpdatePluginUpdatePolicy();
  return <Dialog open={open} onOpenChange={(next) => !next && onClose()}><DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); inputRef.current?.focus(); }}><DialogHeader><DialogTitle>{__('Add Plugin')}</DialogTitle><DialogDescription>{__('Browse trusted Plugin releases from the Marketplace.')}</DialogDescription></DialogHeader><DialogBody><form className="mb-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(input.trim()); }}><input ref={inputRef} className="h-9 flex-1 border border-[var(--border-strong)] px-2" aria-label={__('Search Plugins')} value={input} onChange={(event) => setInput(event.target.value)} /><Button size="sm">{__('Search')}</Button></form><ExtensionReleaseChannelSelect channel={channel} onChange={setChannel} translate={__} />{marketplace.isLoading ? <LoadingState message={__('Searching Marketplace…')} /> : marketplace.error ? <ErrorState title={__('Marketplace unavailable')} onRetry={() => marketplace.refetch()} /> : <div className="grid gap-2">{marketplace.data?.items.map((plugin) => { const selectedChannel = plugin.installed_version ? plugin.update_channel : channel; const release = extensionMarketplaceRelease(plugin, selectedChannel); const installed = Boolean(plugin.installed_version); return <div key={plugin.plugin_key} className="flex items-center justify-between gap-4 border border-[var(--border)] p-3"><div><strong>{plugin.name}</strong><p className="text-sm text-[var(--text-secondary)]">{plugin.summary}</p><p className="text-xs text-[var(--text-secondary)]">{installed ? `${__('Installed')} ${plugin.installed_version}` : __('Not installed')} · {release?.version ?? __('unavailable')}</p>{installed && plugin.installation_revision && <ExtensionUpdateControls autoUpdate={plugin.auto_update} channel={plugin.update_channel} disabled={policy.isPending} translate={__} onChange={(next) => policy.mutate({ pluginKey: plugin.plugin_key, input: { auto_update: next.autoUpdate, update_channel: next.channel, revision: plugin.installation_revision! } })} />}</div><Button size="sm" disabled={!release || install.isPending || (installed && !plugin.update_available)} onClick={() => release && install.mutate({ slug: plugin.slug, releaseId: release.releaseId }, { onSuccess: () => onInstalled(plugin.name) })}>{installed ? plugin.update_available ? __('Update') : __('Up to date') : __('Install Now')}</Button></div>; })}</div>}</DialogBody><DialogFooter><Button variant="outline" onClick={onClose}>{__('Close')}</Button></DialogFooter></DialogContent></Dialog>;
}
