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
  AdminListPagination,
  AdminListSearch,
  AdminListTable,
  AdminListTableFoot,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { adminSiteTarget, siteIconTarget } from './adminToolbarModel';
import {
  initialSiteConfiguration,
  SiteConfigurationFields,
} from './SiteConfigurationFields';

const initialCreateInput: CreateNetworkSiteInput = {
  ...initialSiteConfiguration,
  status: 'active',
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
      surface: site.surface,
      access_mode: site.access_mode,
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

  return (
    <AdminWorkspace
      title="Sites"
      description="Manage Sites in the current Network."
      help="Each Site has one canonical address. The permanent primary root Site identifies the Network; its experience and access remain configurable like any other Site."
      screenOptions={
        <label className="flex items-center gap-3 text-sm">
          Sites per page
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
          Add New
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
            onSubmit={(event) => {
              event.preventDefault();
              createSite.mutate(createInput, {
                onSuccess: () => {
                  setNotice(`Site “${createInput.name.trim()}” created.`);
                  setCreateOpen(false);
                  setCreateInput(initialCreateInput);
                },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Add Site</DialogTitle>
              <DialogDescription>
                Configure a Site in this Network. Network ownership is set automatically.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-3.5 sm:grid-cols-2">
              <SiteConfigurationFields
                autoFocus
                disabled={createSite.isPending}
                value={createInput}
                onChange={(configuration) => setCreateInput({ ...createInput, ...configuration })}
              />
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                Status
                <select
                  className="h-11 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
                  disabled={createSite.isPending}
                  value={createInput.status}
                  onChange={(event) => setCreateInput({
                    ...createInput,
                    status: event.target.value as CreateNetworkSiteInput['status'],
                  })}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
              {createSite.error && (
                <p className="border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2" role="alert">
                  We could not create this Site. Check the details and try again.
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button className="h-11 sm:h-10" disabled={createSite.isPending} type="button" variant="outline" onClick={closeCreate}>
                Cancel
              </Button>
              <Button className="h-11 sm:h-10" disabled={createSite.isPending} type="submit">
                {createSite.isPending ? 'Creating…' : 'Add Site'}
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
              onSubmit={(event) => {
                event.preventDefault();
                updateSite.mutate(
                  { siteId: editingSite.id, input: editInput },
                  {
                    onSuccess: () => {
                      setNotice(`Site “${editInput.name.trim()}” updated.`);
                      setEditingSite(undefined);
                      setEditInput(undefined);
                    },
                  },
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>Edit Site</DialogTitle>
                <DialogDescription>Update this Site’s details and URL aliases.</DialogDescription>
              </DialogHeader>
              <DialogBody className="grid gap-3.5 sm:grid-cols-2">
                <SiteConfigurationFields
                  autoFocus
                  disabled={updateSite.isPending}
                  iconURL={editingSite.icon_url}
                  showCanonicalURL={false}
                  value={editInput}
                  onChange={(configuration) => setEditInput({ ...editInput, ...configuration })}
                />
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                  Status
                  <select
                    className="h-11 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
                    disabled={updateSite.isPending || editingSite.primary}
                    value={editInput.status}
                    onChange={(event) => setEditInput({
                      ...editInput,
                      status: event.target.value as UpdateNetworkSiteInput['status'],
                    })}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="archived">Archived</option>
                  </select>
                  {editingSite.primary && (
                    <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">
                      The permanent root Site must remain active.
                    </span>
                  )}
                </label>
                <div className="border-t border-[var(--border)] pt-4 sm:col-span-2">
                  {editingSite.primary ? (
                    <p className="text-sm leading-5 text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">Root Site protected.</strong>{' '}
                      Every Network must retain its root Site, so this Site cannot be deleted.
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
                      Delete Site…
                    </Button>
                  )}
                </div>
                {updateSite.error && (
                  <p className="border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2" role="alert">
                    We could not update this Site. Check the details and try again.
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button className="h-11 sm:h-10" disabled={updateSite.isPending} type="button" variant="outline" onClick={closeEdit}>
                  Cancel
                </Button>
                <Button className="h-11 sm:h-10" disabled={updateSite.isPending} type="submit">
                  {updateSite.isPending ? 'Saving…' : 'Update Site'}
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
              <DialogTitle>Delete {deletingSite.name}?</DialogTitle>
              <DialogDescription>
                This permanently removes the Site and its configuration. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            {deleteSite.error && (
              <DialogBody>
                <p className="border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                  We could not delete this Site. Confirm it is not the Network root Site and try again.
                </p>
              </DialogBody>
            )}
            <DialogFooter>
              <Button disabled={deleteSite.isPending} type="button" variant="outline" onClick={closeDelete}>
                Cancel
              </Button>
              <Button
                disabled={deleteSite.isPending}
                type="button"
                variant="destructive"
                onClick={() => deleteSite.mutate(deletingSite.id, {
                  onSuccess: () => {
                    setNotice(`Site “${deletingSite.name}” deleted.`);
                    setDeletingSite(undefined);
                  },
                })}
              >
                {deleteSite.isPending ? 'Deleting…' : 'Delete permanently'}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {sites.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-white p-5 text-sm text-[var(--text-secondary)]" role="status">
          Loading Sites…
        </p>
      ) : sites.data?.items.length === 0 ? (
        <AdminListEmpty
          title={search ? 'No matching Sites' : 'No Sites'}
          description={search ? 'Try a different search or clear the current search.' : 'Add the first Site to this Network.'}
          action={search ? { label: 'Clear search', onClick: () => { setSearchInput(''); setSearch(''); setOffset(0); } } : undefined}
        />
      ) : (
        <AdminListTable className="min-w-[520px]">
          <caption className="sr-only">Sites in the current Network</caption>
          <AdminListTableHead>
            <SiteTableColumns />
          </AdminListTableHead>
          <tbody>
            {sites.data?.items.map((site) => {
              const address = siteAddress(site.url);
              const dashboardTarget = environment.data
                ? adminSiteTarget(site.url, environment.data.site_url, '/admin')
                : undefined;
              const iconTarget = siteIconTarget(site.url, site.icon_url);
              return (
                <AdminListTableRow key={site.id}>
                  <td className="px-3 py-2 align-top">
                    <div className="flex min-w-0 items-start gap-2">
                      <SiteIcon iconURL={iconTarget} name={site.name} />
                      <div className="min-w-0">
                        <a
                          aria-disabled={!dashboardTarget}
                          className="font-semibold text-[var(--teal-700)] hover:underline aria-disabled:pointer-events-none aria-disabled:opacity-50"
                          href={dashboardTarget}
                        >
                          {site.name}
                        </a>
                        {site.primary && <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">— Root Site · protected</span>}
                        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                          <button type="button" className="text-[var(--teal-700)] hover:underline" onClick={(event) => openEdit(site, event.currentTarget)}>
                            Edit
                          </button>
                          <a
                            aria-disabled={!dashboardTarget}
                            className="text-[var(--teal-700)] hover:underline aria-disabled:pointer-events-none aria-disabled:opacity-50"
                            href={dashboardTarget}
                          >
                            Dashboard
                          </a>
                          <a className="text-[var(--teal-700)] hover:underline" href={site.url}>Visit</a>
                          {site.primary && (
                            <span className="text-[var(--text-secondary)]">Cannot delete root Site</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="break-all px-3 py-2 align-top text-[var(--teal-700)]">{address.domain}</td>
                  <td className="hidden break-all px-3 py-2 align-top sm:table-cell">{address.path}</td>
                  <td className="hidden px-3 py-2 align-top capitalize md:table-cell">{site.status}</td>
                </AdminListTableRow>
              );
            })}
          </tbody>
          <AdminListTableFoot>
            <SiteTableColumns />
          </AdminListTableFoot>
        </AdminListTable>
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

function SiteTableColumns() {
  return (
    <tr>
      <th className="w-[46%] px-3 py-2 sm:w-[38%]" scope="col">Site Title</th>
      <th className="w-[34%] px-3 py-2 sm:w-[27%]" scope="col">Domain</th>
      <th className="hidden w-[20%] px-3 py-2 sm:table-cell" scope="col">Path</th>
      <th className="hidden w-[15%] px-3 py-2 md:table-cell" scope="col">Status</th>
    </tr>
  );
}

function Notice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3 border border-[var(--border-strong)] border-l-4 border-l-emerald-600 bg-white px-3 py-2 text-sm" role="status">
      <p>{message}</p>
      <button type="button" className="min-h-9 px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
