'use client';

import { type AdminPlugin, useAdminEnvironment, useAdminPlugin, useAdminPlugins, useInstallPluginMarketplaceRelease, usePluginMarketplace, useUpdateAdminPluginState, useUpdatePluginUpdatePolicy } from '@platform/api-client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, LoadingState } from '@platform/ui';
import { Download } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { AdminListBottomControls, type AdminListColumn, AdminListEmpty, AdminListFilters, AdminListPagination, AdminListPrimaryAction, AdminListRowActions, AdminListSearch, AdminListTable, AdminListToolbar } from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { lifecycleRequiresConfirmation, LifecycleActions, LifecycleConfirmation, type DesiredLifecycleState, useLifecycleSelection } from './ExtensionLifecycleControls';
import { useAdminTranslations } from './adminLocalization';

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
  const bulkControls = (id: string) => <div className="flex items-center gap-2"><label className="sr-only" htmlFor={id}>{__('Bulk actions')}</label><select id={id} className="h-9 border border-[var(--border-strong)] bg-white px-2 text-sm" value={bulkAction} onChange={(event) => setBulkAction(event.target.value as DesiredLifecycleState | '')}><option value="">{__('Bulk actions')}</option><option value="enabled">{__('Activate')}</option><option value="disabled">{__('Deactivate')}</option><option value="inherit">{__('Use inherited setting')}</option></select><Button size="sm" variant="outline" className="rounded-none" disabled={!bulkAction || selectedItems.length === 0 || update.isPending} onClick={() => void applyBulk()}>{__('Apply')}</Button></div>;
  const columns: Array<AdminListColumn<AdminPlugin>> = [
    { key: 'plugin', header: 'Plugin', primary: true, headerClassName: 'w-[38%] px-4 py-2', className: 'px-4 py-3', render: (plugin) => <><AdminListPrimaryAction><button type="button" onClick={() => setDetailsKey(plugin.plugin_key)}>{plugin.name}</button></AdminListPrimaryAction><p className="mt-0.5 text-xs text-[var(--text-secondary)]">{__(pluginStatus(plugin, scopeType))}</p></> },
    { key: 'description', header: 'Description', headerClassName: 'w-[62%] px-3 py-2', className: 'px-3 py-3', render: (plugin) => <><p className="text-[13px] leading-5">{__(plugin.summary)}</p><div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]"><span>{__('Version')} {plugin.version || __('unavailable')} · {__('Plugin key')} <code>{plugin.plugin_key}</code></span><AdminListRowActions><button type="button" onClick={() => setDetailsKey(plugin.plugin_key)}>{__('View details')}</button><LifecycleActions resource={plugin} scopeType={scopeType} onChange={(desiredState) => requestChange(plugin, desiredState)} /></AdminListRowActions></div></> },
  ];

  return <AdminWorkspace title={`${__(scopeType === 'platform' ? 'Platform' : scopeType === 'network' ? 'Network' : 'Site')} ${__('Plugins')}`} description={__('Manage Plugins available to {scope}.', { scope: scopeLabel })} help={__('Activate, deactivate, update, and inspect Plugins from this screen.')} action={scopeType === 'platform' ? <Button size="sm" onClick={() => setMarketplaceOpen(true)}><Download size={15} /> {__('Add Plugin')}</Button> : undefined} searchControls={<AdminListSearch label="Plugins" value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); }} />} filterControls={<AdminListFilters label={__('Plugin status')}>{(['all', 'enabled', 'disabled', 'unavailable'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? 'font-semibold' : 'text-[var(--teal-700)] hover:underline'} onClick={() => { setFilter(value); setOffset(0); }}>{__(value === 'all' ? 'All' : value === 'enabled' ? 'Active' : value === 'disabled' ? 'Inactive' : 'Unavailable')}</button>)}</AdminListFilters>} listControls={<AdminListToolbar actions={bulkControls(`${scopeType}-plugins-bulk-top`)} label="Plugins" total={plugins.data?.page.total} />}>
    {notice && <p className="mb-2 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-sm" role="status">{notice}</p>}
    {plugins.isLoading ? <LoadingState message={__('Loading Plugins…')} /> : plugins.error ? <ErrorState title={__('Plugins unavailable')} onRetry={() => plugins.refetch()} /> : plugins.data?.items.length === 0 ? <AdminListEmpty title={search ? __('No Plugins match your search') : __('No Plugins installed')} description={__('Install a Plugin from the Marketplace or change the current filters.')} /> : <AdminListTable listId={`${scopeType}-plugins`} caption={__('Plugins and activation state for {scope}', { scope: scopeLabel })} items={plugins.data?.items ?? []} getRowKey={(plugin) => plugin.plugin_key} columns={columns} selection={{ selectedKeys: selected, onSelectionChange: (keys) => setSelected(keys.map(String)), getLabel: (plugin) => plugin.name }} rowClassName={(plugin) => plugin.effective_state === 'enabled' ? 'plugin-row--active' : undefined} className="min-w-[760px]" />}
    {plugins.data && plugins.data.page.total > 0 && <AdminListBottomControls actions={bulkControls(`${scopeType}-plugins-bulk-bottom`)}><AdminListPagination embedded label="Plugins" limit={PAGE_SIZE} offset={offset} total={plugins.data.page.total} onOffsetChange={setOffset} /></AdminListBottomControls>}
    <LifecycleConfirmation resource={pendingChange?.resource ?? null} desiredState={pendingChange?.desiredState ?? null} scopeLabel={scopeLabel} pending={update.isPending} onCancel={() => setPendingChange(null)} onConfirm={() => pendingChange && void apply(pendingChange.resource, pendingChange.desiredState)} />
    <Dialog open={Boolean(detailsKey)} onOpenChange={(open) => !open && setDetailsKey('')}><DialogContent><DialogHeader><DialogTitle>{__('Plugin details')}</DialogTitle><DialogDescription>{__('Version, scope, and dependency information.')}</DialogDescription></DialogHeader><DialogBody>{details.isLoading ? <LoadingState message={__('Loading details…')} /> : details.error || !details.data ? <ErrorState title={__('Details unavailable')} onRetry={() => details.refetch()} /> : <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm"><dt>{__('Plugin key')}</dt><dd><code>{details.data.plugin_key}</code></dd><dt>{__('Version')}</dt><dd>{details.data.version}</dd></dl>}</DialogBody><DialogFooter><Button variant="outline" onClick={() => setDetailsKey('')}>{__('Close')}</Button></DialogFooter></DialogContent></Dialog>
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
  return <Dialog open={open} onOpenChange={(next) => !next && onClose()}><DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); inputRef.current?.focus(); }}><DialogHeader><DialogTitle>{__('Add Plugin')}</DialogTitle><DialogDescription>{__('Browse trusted Plugin releases from the Marketplace.')}</DialogDescription></DialogHeader><DialogBody><form className="mb-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(input.trim()); }}><input ref={inputRef} className="h-9 flex-1 border border-[var(--border-strong)] px-2" aria-label={__('Search Plugins')} value={input} onChange={(event) => setInput(event.target.value)} /><Button size="sm">{__('Search')}</Button></form><label className="mb-3 flex items-center gap-2 text-sm">{__('Release channel')}<select className="h-9 border border-[var(--border-strong)] bg-white px-2" value={channel} onChange={(event) => setChannel(event.target.value as 'stable' | 'beta')}><option value="stable">{__('Stable')}</option><option value="beta">{__('Beta')}</option></select></label>{marketplace.isLoading ? <LoadingState message={__('Searching Marketplace…')} /> : marketplace.error ? <ErrorState title={__('Marketplace unavailable')} onRetry={() => marketplace.refetch()} /> : <div className="grid gap-2">{marketplace.data?.items.map((plugin) => { const releaseId = channel === 'beta' ? (plugin.beta_release_id ?? plugin.stable_release_id) : plugin.stable_release_id; const installed = Boolean(plugin.installed_version); return <div key={plugin.plugin_key} className="flex items-center justify-between gap-4 border border-[var(--border)] p-3"><div><strong>{plugin.name}</strong><p className="text-sm text-[var(--text-secondary)]">{plugin.summary}</p><p className="text-xs text-[var(--text-secondary)]">{installed ? `${__('Installed')} ${plugin.installed_version}` : __('Not installed')} · {channel === 'beta' ? (plugin.beta_version ?? plugin.stable_version ?? __('unavailable')) : (plugin.stable_version ?? __('unavailable'))}</p>{installed && plugin.installation_revision && <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={plugin.auto_update} disabled={policy.isPending} onChange={(event) => policy.mutate({ pluginKey: plugin.plugin_key, input: { auto_update: event.target.checked, update_channel: channel, revision: plugin.installation_revision! } })} />{__('Enable auto-updates')}</label>}</div><Button size="sm" disabled={!releaseId || install.isPending} onClick={() => releaseId && install.mutate({ slug: plugin.slug, releaseId }, { onSuccess: () => onInstalled(plugin.name) })}>{installed ? __('Update') : __('Install Now')}</Button></div>; })}</div>}</DialogBody><DialogFooter><Button variant="outline" onClick={onClose}>{__('Close')}</Button></DialogFooter></DialogContent></Dialog>;
}
