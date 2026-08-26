'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import {
  type CreateNetworkSiteInput,
  type PlatformSite,
  type UpdateNetworkSiteInput,
  useAdminEnvironment,
  useCreateNetworkSite,
  useDeleteNetworkSite,
  useNetworkSettings,
  useNetworkSites,
  useUpdateNetworkSite,
} from '@alumnicommons/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
} from '@alumnicommons/ui';
import {
  AdminListEmpty,
  AdminListBottomControls,
  type AdminListColumn,
  AdminListPagination,
  AdminListPrimaryAction,
  AdminListRowActions,
  AdminListSearch,
  AdminListTable,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { useAdminTranslations } from './adminLocalization';
import { adminSiteTarget, siteIconTarget } from './adminToolbarModel';
import {
  initialSiteConfiguration,
  SiteConfigurationFields,
} from './SiteConfigurationFields';

const initialCreateInput: CreateNetworkSiteInput = {
  ...initialSiteConfiguration,
};

export function siteAddress(siteURL: string): { domain: string; path: string } {
  try {
    const parsed = new URL(siteURL);
    return { domain: parsed.host, path: parsed.pathname || '/' };
  } catch {
    return { domain: 'Invalid address', path: '—' };
  }
}

export function NetworkSitesWorkspace() {
  const __ = useAdminTranslations();
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createInput, setCreateInput] = useState<CreateNetworkSiteInput>(initialCreateInput);
  const [editingSite, setEditingSite] = useState<PlatformSite>();
  const [editInput, setEditInput] = useState<UpdateNetworkSiteInput>();
  const [deletingSite, setDeletingSite] = useState<PlatformSite>();
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const rowTriggerRef = useRef<HTMLButtonElement>(null);
  const sites = useNetworkSites({ limit: pageSize, offset, search });
  const networkSettings = useNetworkSettings({ retry: false });
  const environment = useAdminEnvironment();
  const createSite = useCreateNetworkSite();
  const updateSite = useUpdateNetworkSite();
  const deleteSite = useDeleteNetworkSite();

  const closeCreate = () => {
    if (createSite.isPending) return;
    setCreateOpen(false);
    setCreateInput(initialCreateInput);
    createSite.reset();
  };

  const closeEdit = () => {
    if (updateSite.isPending) return;
    setEditingSite(undefined);
    setEditInput(undefined);
    updateSite.reset();
  };

  const closeDelete = () => {
    if (deleteSite.isPending) return;
    setDeletingSite(undefined);
    deleteSite.reset();
  };

  const openEdit = (site: PlatformSite, trigger: HTMLButtonElement) => {
    rowTriggerRef.current = trigger;
    setEditingSite(site);
    setEditInput({
      name: site.name,
      url: site.url,
      url_aliases: site.url_aliases,
      status: site.status as UpdateNetworkSiteInput['status'],
      tagline: site.tagline,
      administration_email: site.administration_email,
      phone: site.phone,
      locale: site.locale,
      timezone: site.timezone,
      date_format: site.date_format,
      icon_asset_id: site.icon_asset_id,
    });
    updateSite.reset();
  };

  if (sites.error) {
    return (
      <AdminWorkspace title="Sites" description="Manage Sites in the current Network.">
        <ErrorState title="Sites unavailable" onRetry={() => sites.refetch()} />
      </AdminWorkspace>
    );
  }

  const columns: Array<AdminListColumn<PlatformSite>> = [
    {
      key: 'site',
      header: 'Site Title',
      primary: true,
      headerClassName: 'w-[46%] px-3 py-2 sm:w-[38%]',
      className: 'px-3 py-2 align-top',
      render: (site) => {
        const dashboardTarget = environment.data ? adminSiteTarget(site.url, environment.data.site_url, '/admin') : undefined;
        return (
          <div className="flex min-w-0 items-start gap-2">
            <SiteIcon iconURL={siteIconTarget(site.url, site.icon_url)} name={site.name} />
            <div className="min-w-0">
              <AdminListPrimaryAction>
                <button type="button" onClick={(event) => openEdit(site, event.currentTarget)}>
                  {site.name}
                </button>
              </AdminListPrimaryAction>
              {site.primary && <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">— {__('Root Site')} · {__('Protected')}</span>}
              <AdminListRowActions>
                <button type="button" onClick={(event) => openEdit(site, event.currentTarget)}>{__('Edit')}</button>
                <a aria-disabled={!dashboardTarget} className="aria-disabled:pointer-events-none aria-disabled:opacity-50" href={dashboardTarget}>{__('View')}</a>
                {site.primary && <span className="text-[var(--text-secondary)]">{__('Cannot delete root Site')}</span>}
              </AdminListRowActions>
            </div>
          </div>
        );
      },
    },
    {
      key: 'address',
      header: 'Address',
      headerClassName: 'w-[39%] px-3 py-2 sm:w-[47%]',
      className: 'break-all px-3 py-2 align-top font-mono text-xs',
      render: (site) => <a className="text-[var(--teal-700)] hover:underline" href={site.url}>{site.url}</a>,
    },
    { key: 'status', header: 'Status', headerClassName: 'hidden w-[15%] px-3 py-2 md:table-cell', className: 'hidden px-3 py-2 align-top md:table-cell', render: (site) => __(site.status === 'public' ? 'Public' : 'Private') },
  ];

  return (
    <AdminWorkspace
      title="Sites"
      description="Manage Sites in the current Network."
      help="Each Site has one canonical address. The permanent root Site identifies the Network and must remain public or private."
      screenOptions={
        <label className="flex items-center gap-3 text-sm">
          {__('Sites per page')}
          <select
            className="min-h-9 border border-[var(--border-strong)] bg-white px-2"
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setOffset(0);
            }}
          >
            {[20, 50, 100].map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </label>
      }
      searchControls={
        <AdminListSearch
          label="Sites"
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
          }}
        />
      }
      listControls={<AdminListToolbar label="Sites" total={sites.data?.page.total} />}
      action={
        <Button
          ref={createTriggerRef}
          className="h-11 rounded-none border-[var(--teal-600)] text-[var(--teal-700)] hover:bg-[var(--accent-subtle)] hover:text-[var(--teal-700)] sm:h-8"
          size="sm"
          variant="outline"
          onClick={() => {
            setCreateInput({
              ...initialCreateInput,
              locale: networkSettings.data?.locale ?? initialCreateInput.locale,
              timezone: networkSettings.data?.timezone ?? initialCreateInput.timezone,
            });
            createSite.reset();
            setCreateOpen(true);
          }}
        >
          {__('Add New')}
        </Button>
      }
    >
      {notice && <Notice message={notice} onDismiss={() => setNotice('')} />}

      <Dialog open={createOpen} onOpenChange={(open) => !open && closeCreate()}>
        <DialogContent
          className="max-w-3xl"
          closeDisabled={createSite.isPending}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            createTriggerRef.current?.focus();
          }}
        >
          <form
            aria-busy={createSite.isPending}
            className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              createSite.mutate(createInput, {
                onSuccess: () => {
                  setNotice(__('Site “{name}” created.', { name: createInput.name.trim() }));
                  setCreateOpen(false);
                  setCreateInput(initialCreateInput);
                },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>{__('Add Site')}</DialogTitle>
              <DialogDescription>
                {__('Configure a Site in this Network. Network ownership is set automatically.')}
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid grid-cols-12 gap-3.5">
              <SiteConfigurationFields
                autoFocus
                disabled={createSite.isPending}
                status={createInput.status}
                value={createInput}
                onChange={(configuration) => setCreateInput({ ...createInput, ...configuration })}
                onStatusChange={(status) => setCreateInput({
                  ...createInput,
                  status: status as CreateNetworkSiteInput['status'],
                })}
              />
              {createSite.error && (
                <p className="col-span-12 border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                  {__('We could not create this Site. Check the details and try again.')}
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button className="h-11 sm:h-10" disabled={createSite.isPending} type="button" variant="outline" onClick={closeCreate}>
                {__('Cancel')}
              </Button>
              <Button className="h-11 sm:h-10" disabled={createSite.isPending} type="submit">
                {__(createSite.isPending ? 'Creating…' : 'Add Site')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingSite && editInput)} onOpenChange={(open) => !open && closeEdit()}>
        {editingSite && editInput && (
          <DialogContent
            className="max-w-3xl"
            closeDisabled={updateSite.isPending}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              rowTriggerRef.current?.focus();
            }}
          >
            <form
              aria-busy={updateSite.isPending}
              className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                updateSite.mutate(
                  { siteId: editingSite.id, input: editInput },
                  {
                    onSuccess: () => {
                      setNotice(__('Site “{name}” updated.', { name: editInput.name.trim() }));
                      setEditingSite(undefined);
                      setEditInput(undefined);
                    },
                  },
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>{__('Edit Site')}</DialogTitle>
                <DialogDescription>{__('Update this Site’s details and URL aliases.')}</DialogDescription>
              </DialogHeader>
              <DialogBody className="grid grid-cols-12 gap-3.5">
                <SiteConfigurationFields
                  autoFocus
                  disabled={updateSite.isPending}
                  iconURL={editingSite.icon_url}
                  iconEditable={editingSite.id === environment.data?.site_id}
                  rootSite={editingSite.primary}
                  showCanonicalURL={false}
                  status={editInput.status}
                  value={editInput}
                  onChange={(configuration) => setEditInput({ ...editInput, ...configuration })}
                  onStatusChange={(status) => setEditInput({
                    ...editInput,
                    status: status as UpdateNetworkSiteInput['status'],
                  })}
                />
                <div className="col-span-12 border-t border-[var(--border)] pt-4">
                  {editingSite.primary ? (
                    <p className="text-sm leading-5 text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">{__('Root Site protected.')}</strong>{' '}
                      {__('Every Network must retain its root Site, so this Site cannot be deleted.')}
                    </p>
                  ) : (
                    <Button
                      className="h-11 text-red-700 sm:h-10"
                      disabled={updateSite.isPending}
                      type="button"
                      variant="outline"
                      onClick={() => {
                        closeEdit();
                        setDeletingSite(editingSite);
                      }}
                    >
                      {__('Delete Site…')}
                    </Button>
                  )}
                </div>
                {updateSite.error && (
                  <p className="col-span-12 border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                    {__('We could not update this Site. Check the details and try again.')}
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button className="h-11 sm:h-10" disabled={updateSite.isPending} type="button" variant="outline" onClick={closeEdit}>
                  {__('Cancel')}
                </Button>
                <Button className="h-11 sm:h-10" disabled={updateSite.isPending} type="submit">
                  {__(updateSite.isPending ? 'Saving…' : 'Update Site')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={Boolean(deletingSite)} onOpenChange={(open) => !open && closeDelete()}>
        {deletingSite && (
          <DialogContent closeDisabled={deleteSite.isPending}>
            <DialogHeader>
              <DialogTitle>{__('Delete {name}?', { name: deletingSite.name })}</DialogTitle>
              <DialogDescription>
                {__('This permanently removes the Site and its configuration. This cannot be undone.')}
              </DialogDescription>
            </DialogHeader>
            {deleteSite.error && (
              <DialogBody>
                <p className="border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                  {__('We could not delete this Site. Confirm it is not the Network root Site and try again.')}
                </p>
              </DialogBody>
            )}
            <DialogFooter>
              <Button disabled={deleteSite.isPending} type="button" variant="outline" onClick={closeDelete}>
                {__('Cancel')}
              </Button>
              <Button
                disabled={deleteSite.isPending}
                type="button"
                variant="destructive"
                onClick={() => deleteSite.mutate(deletingSite.id, {
                  onSuccess: () => {
                    setNotice(__('Site “{name}” deleted.', { name: deletingSite.name }));
                    setDeletingSite(undefined);
                  },
                })}
              >
                {__(deleteSite.isPending ? 'Deleting…' : 'Delete permanently')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {sites.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-white p-5 text-sm text-[var(--text-secondary)]" role="status">
          {__('Loading Sites…')}
        </p>
      ) : sites.data?.items.length === 0 ? (
        <AdminListEmpty
          title={search ? 'No matching Sites' : 'No Sites'}
          description={search ? 'Try a different search or clear the current search.' : 'Add the first Site to this Network.'}
          action={search ? { label: 'Clear search', onClick: () => { setSearchInput(''); setSearch(''); setOffset(0); } } : undefined}
        />
      ) : (
        <AdminListTable listId="network-sites" caption="Sites in the current Network" items={sites.data?.items ?? []} getRowKey={(site) => site.id} columns={columns} className="min-w-[520px]" />
      )}
      {sites.data && (
        <AdminListBottomControls>
          <AdminListPagination
            embedded
            label="Sites"
            limit={sites.data.page.limit}
            offset={sites.data.page.offset}
            total={sites.data.page.total}
            onOffsetChange={setOffset}
          />
        </AdminListBottomControls>
      )}
    </AdminWorkspace>
  );
}

function SiteIcon({ iconURL, name }: { iconURL?: string; name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center overflow-hidden border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-secondary)]"
    >
      {iconURL
        ? <Image alt="" className="size-full object-cover" height={32} src={iconURL} unoptimized width={32} />
        : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Notice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const __ = useAdminTranslations();
  return (
    <div className="mb-3 flex items-center justify-between gap-3 border border-[var(--border-strong)] border-l-4 border-l-emerald-600 bg-white px-3 py-2 text-sm" role="status">
      <p>{message}</p>
      <button type="button" className="min-h-9 px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]" onClick={onDismiss}>
        {__('Dismiss')}
      </button>
    </div>
  );
}
