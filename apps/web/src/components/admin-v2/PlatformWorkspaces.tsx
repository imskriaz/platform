'use client';

import { useRef, useState } from 'react';
import {
  type PlatformSite,
  type UpdateSiteInput,
  useCreatePlatformNetwork,
  useCreatePlatformSite,
  usePlatformNetworks,
  usePlatformSites,
  useSetNetworkPrimarySite,
  useUpdatePlatformSite,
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
  Input,
} from '@alumnicommons/ui';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

const initialNetworkInput = {
  name: '',
  default_locale: 'en',
  default_timezone: 'UTC',
};

const initialSiteInput = {
  network_id: '',
  name: '',
  hostname: '',
  path_prefix: '/',
  default_locale: 'en',
  primary: false,
};

export function PlatformNetworksWorkspace() {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const networks = usePlatformNetworks({ limit: pageSize, offset, search });
  const sites = usePlatformSites({ limit: 200, offset: 0 });
  const createNetwork = useCreatePlatformNetwork();
  const setPrimarySite = useSetNetworkPrimarySite();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [networkInput, setNetworkInput] = useState(initialNetworkInput);
  const [notice, setNotice] = useState('');
  const createTriggerRef = useRef<HTMLButtonElement>(null);

  const closeCreateDialog = () => {
    if (createNetwork.isPending) return;
    setIsCreateOpen(false);
    setNetworkInput(initialNetworkInput);
    createNetwork.reset();
  };

  if (networks.error || sites.error) {
    return (
      <Workspace
        title="Networks"
        description="Manage network records and their primary sites."
        action={null}
      >
        <ErrorState
          title="Networks unavailable"
          error={networks.error ?? sites.error}
          onRetry={() => {
            networks.refetch();
            sites.refetch();
          }}
        />
      </Workspace>
    );
  }

  return (
    <Workspace
      title="Networks"
      description="Manage network records and their primary sites."
      help="Networks isolate users, Sites, content, and configuration. Select one primary Site for each Network; that Site is used by the toolbar Network switcher."
      screenOptions={
        <PageSizeOption
          label="Networks per page"
          value={pageSize}
          onChange={(value) => {
            setPageSize(value);
            setOffset(0);
          }}
        />
      }
      action={
        <Button
          ref={createTriggerRef}
          onClick={() => {
            setNetworkInput(initialNetworkInput);
            createNetwork.reset();
            setIsCreateOpen(true);
          }}
        >
          New network
        </Button>
      }
    >
      {notice && <AdminNotice message={notice} onDismiss={() => setNotice('')} />}
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (!open) closeCreateDialog();
        }}
      >
        <DialogContent
          closeDisabled={createNetwork.isPending}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            createTriggerRef.current?.focus();
          }}
        >
          <form
            aria-busy={createNetwork.isPending}
            className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              createNetwork.mutate(networkInput, {
                onSuccess: () => {
                  setNotice(`Network “${networkInput.name}” created.`);
                  setIsCreateOpen(false);
                  setNetworkInput(initialNetworkInput);
                },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Create network</DialogTitle>
              <DialogDescription>
                Add a Network and set its default timezone.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Name
                <Input
                  autoFocus
                  className="h-11 sm:h-10"
                  disabled={createNetwork.isPending}
                  required
                  value={networkInput.name}
                  onChange={(event) =>
                    setNetworkInput((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Timezone
                <Input
                  className="h-11 sm:h-10"
                  disabled={createNetwork.isPending}
                  required
                  value={networkInput.default_timezone}
                  onChange={(event) =>
                    setNetworkInput((current) => ({
                      ...current,
                      default_timezone: event.target.value,
                    }))
                  }
                />
              </label>
              {createNetwork.error && (
                <p
                  className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2"
                  role="alert"
                >
                  {createNetwork.error.message}
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button
                className="h-11 sm:h-10"
                disabled={createNetwork.isPending}
                type="button"
                variant="outline"
                onClick={closeCreateDialog}
              >
                Cancel
              </Button>
              <Button
                className="h-11 sm:h-10"
                disabled={createNetwork.isPending}
                type="submit"
              >
                {createNetwork.isPending ? 'Creating…' : 'Create network'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {setPrimarySite.error && (
        <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {setPrimarySite.error.message}
        </p>
      )}

      <ListTableControls
        label="Networks"
        searchInput={searchInput}
        total={networks.data?.page.total}
        onSearchInputChange={setSearchInput}
        onSearch={() => {
          setSearch(searchInput.trim());
          setOffset(0);
        }}
      />

      {networks.isLoading || sites.isLoading ? (
        <LoadingState message="Loading networks…" />
      ) : networks.data?.items.length === 0 ? (
        <EmptyState title="No networks" description="Create the first network to get started." />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {networks.data?.items.map((network) => (
              <article key={network.id} className="border border-[var(--border-strong)] bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">{network.name}</h2>
                <div className="mt-2 flex gap-3 text-xs">
                  {network.primary_hostname ? (
                    <a href={siteURL(network.primary_hostname, network.primary_path_prefix)} className="text-[var(--teal-700)] hover:underline">
                      Visit primary Site
                    </a>
                  ) : (
                    <span className="text-[var(--text-muted)]">No primary Site</span>
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-[var(--text-secondary)]">Sites</dt>
                    <dd className="mt-0.5 font-semibold">{network.site_count}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-secondary)]">Active users</dt>
                    <dd className="mt-0.5 font-semibold">{network.active_user_count}</dd>
                  </div>
                </dl>
                <label className="mt-3 grid gap-1 text-xs font-medium text-[var(--text-secondary)]">
                  Primary Site
                  <select
                    className="min-h-11 border border-[var(--border-strong)] bg-white px-3 text-sm"
                    disabled={setPrimarySite.isPending}
                    value={network.primary_site_id ?? ''}
                    onChange={(event) => {
                      const siteId = event.target.value || null;
                      setPrimarySite.mutate(
                        { networkId: network.id, siteId },
                        { onSuccess: () => setNotice(`Primary Site updated for ${network.name}.`) },
                      );
                    }}
                  >
                    <option value="">None</option>
                    {sites.data?.items
                      .filter((site) => site.network_id === network.id)
                      .map((site) => (
                        <option key={site.id} value={site.id}>
                          {site.name}
                        </option>
                      ))}
                  </select>
                </label>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm md:block">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Networks and their primary Sites</caption>
            <thead className="border-b border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="px-3 py-2" scope="col">Network</th>
                <th className="px-3 py-2" scope="col">Sites</th>
                <th className="px-3 py-2" scope="col">Users</th>
                <th className="px-3 py-2" scope="col">Primary Site</th>
              </tr>
            </thead>
            <tbody>
              {networks.data?.items.map((network) => (
                <tr key={network.id} className="border-t border-[var(--border)] even:bg-slate-50/60 hover:bg-[var(--accent-subtle)]">
                  <td className="px-4 py-3">
                    <strong className="text-slate-900">{network.name}</strong>
                    <div className="mt-1 flex gap-2 text-xs">
                      {network.primary_hostname ? (
                        <a href={siteURL(network.primary_hostname, network.primary_path_prefix)} className="text-[var(--teal-700)] hover:underline">
                          Visit
                        </a>
                      ) : (
                        <span className="text-[var(--text-muted)]">No primary Site</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">{network.site_count}</td>
                  <td className="px-4 py-3">{network.active_user_count}</td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Primary site for ${network.name}`}
                      className="h-10 border border-[var(--border-strong)] bg-white px-3 text-sm"
                      disabled={setPrimarySite.isPending}
                      value={network.primary_site_id ?? ''}
                      onChange={(event) => {
                        const siteId = event.target.value || null;
                        setPrimarySite.mutate(
                          { networkId: network.id, siteId },
                          { onSuccess: () => setNotice(`Primary Site updated for ${network.name}.`) },
                        );
                      }}
                    >
                      <option value="">None</option>
                      {sites.data?.items
                        .filter((site) => site.network_id === network.id)
                        .map((site) => (
                          <option key={site.id} value={site.id}>
                            {site.name}
                          </option>
                        ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
      {networks.data && (
        <ListPagination
          label="Networks"
          limit={networks.data.page.limit}
          offset={networks.data.page.offset}
          total={networks.data.page.total}
          onOffsetChange={setOffset}
        />
      )}
    </Workspace>
  );
}

export function PlatformSitesWorkspace() {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const sites = usePlatformSites({ limit: pageSize, offset, search });
  const networks = usePlatformNetworks({ limit: 200, offset: 0 });
  const createSite = useCreatePlatformSite();
  const updateSite = useUpdatePlatformSite();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [siteInput, setSiteInput] = useState(initialSiteInput);
  const [siteAddress, setSiteAddress] = useState('');
  const [editingSite, setEditingSite] = useState<PlatformSite>();
  const [editInput, setEditInput] = useState<UpdateSiteInput>();
  const [editAddress, setEditAddress] = useState('');
  const [notice, setNotice] = useState('');
  const dialogTriggerRef = useRef<HTMLButtonElement>(null);

  const closeCreateDialog = () => {
    if (createSite.isPending) return;
    setIsCreateOpen(false);
    setSiteInput(initialSiteInput);
    setSiteAddress('');
    createSite.reset();
  };

  const closeEditDialog = () => {
    if (updateSite.isPending) return;
    setEditingSite(undefined);
    setEditInput(undefined);
    setEditAddress('');
    updateSite.reset();
  };

  const openEditDialog = (site: PlatformSite, trigger: HTMLButtonElement) => {
    dialogTriggerRef.current = trigger;
    setIsCreateOpen(false);
    createSite.reset();
    updateSite.reset();
    setEditAddress(siteAddressValue(site.hostname, site.path_prefix));
    startEditingSite(site, setEditingSite, setEditInput);
  };

  if (sites.error || networks.error) {
    return (
      <Workspace
        title="Sites"
        description="Manage site addresses and network ownership."
        action={null}
      >
        <ErrorState
          title="Sites unavailable"
          error={sites.error ?? networks.error}
          onRetry={() => {
            sites.refetch();
            networks.refetch();
          }}
        />
      </Workspace>
    );
  }

  return (
    <Workspace
      title="Sites"
      description="Manage site addresses and network ownership."
      help="A Site is resolved from its verified hostname and normalized path prefix. Primary Sites represent the member surface for their Network."
      screenOptions={
        <PageSizeOption
          label="Sites per page"
          value={pageSize}
          onChange={(value) => {
            setPageSize(value);
            setOffset(0);
          }}
        />
      }
      action={
        <Button
          onClick={(event) => {
            dialogTriggerRef.current = event.currentTarget;
            setEditingSite(undefined);
            setEditInput(undefined);
            updateSite.reset();
            createSite.reset();
            setSiteInput(initialSiteInput);
            setSiteAddress('');
            setIsCreateOpen(true);
          }}
        >
          New site
        </Button>
      }
    >
      {notice && <AdminNotice message={notice} onDismiss={() => setNotice('')} />}
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (!open) closeCreateDialog();
        }}
      >
        <DialogContent
          closeDisabled={createSite.isPending}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            dialogTriggerRef.current?.focus();
          }}
        >
          <form
            aria-busy={createSite.isPending}
            className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              createSite.mutate({ ...siteInput, ...splitSiteAddress(siteAddress) }, {
                onSuccess: () => {
                  setNotice(`Site “${siteInput.name}” created.`);
                  setIsCreateOpen(false);
                  setSiteInput(initialSiteInput);
                  setSiteAddress('');
                },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Create site</DialogTitle>
              <DialogDescription>
                Add a Site address and assign it to a Network.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-3.5 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                Site name
                <Input
                  autoFocus
                  className="h-11 sm:h-10"
                  disabled={createSite.isPending}
                  required
                  value={siteInput.name}
                  onChange={(event) =>
                    setSiteInput((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                Hostname
                <Input
                  className="h-11 sm:h-10"
                  disabled={createSite.isPending}
                  placeholder="alumni.example.org/community"
                  required
                  value={siteAddress}
                  onChange={(event) => setSiteAddress(event.target.value.toLowerCase())}
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Network
                <select
                  className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
                  disabled={createSite.isPending}
                  required
                  value={siteInput.network_id}
                  onChange={(event) =>
                    setSiteInput((current) => ({
                      ...current,
                      network_id: event.target.value,
                    }))
                  }
                >
                  <option value="">Select network</option>
                  {networks.data?.items.map((network) => (
                    <option key={network.id} value={network.id}>
                      {network.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold text-slate-700 sm:min-h-10">
                <input
                  checked={siteInput.primary}
                  className="h-4 w-4 accent-teal-700"
                  disabled={createSite.isPending}
                  type="checkbox"
                  onChange={(event) =>
                    setSiteInput((current) => ({
                      ...current,
                      primary: event.target.checked,
                    }))
                  }
                />
                Primary member site
              </label>
              {createSite.error && (
                <p
                  className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2"
                  role="alert"
                >
                  {createSite.error.message}
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button
                className="h-11 sm:h-10"
                disabled={createSite.isPending}
                type="button"
                variant="outline"
                onClick={closeCreateDialog}
              >
                Cancel
              </Button>
              <Button
                className="h-11 sm:h-10"
                disabled={createSite.isPending}
                type="submit"
              >
                {createSite.isPending ? 'Creating…' : 'Create site'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editingSite && editInput)}
        onOpenChange={(open) => {
          if (!open) closeEditDialog();
        }}
      >
        {editingSite && editInput && (
          <DialogContent
            closeDisabled={updateSite.isPending}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              dialogTriggerRef.current?.focus();
            }}
          >
            <form
              aria-busy={updateSite.isPending}
              className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                updateSite.mutate(
                  {
                    siteId: editingSite.id,
                    input: { ...editInput, ...splitSiteAddress(editAddress) },
                  },
                  {
                    onSuccess: () => {
                      setNotice(`Site “${editInput.name}” updated.`);
                      setEditingSite(undefined);
                      setEditInput(undefined);
                    },
                  },
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>Edit site</DialogTitle>
                <DialogDescription>
                  Update {editingSite.name}&apos;s address, Network, or status.
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="grid gap-3.5 sm:grid-cols-2">
                <EditField
                  autoFocus
                  disabled={updateSite.isPending}
                  fullWidth
                  label="Site name"
                  value={editInput.name}
                  onChange={(name) => setEditInput({ ...editInput, name })}
                />
                <EditField
                  disabled={updateSite.isPending}
                  fullWidth
                  label="Hostname"
                  placeholder="alumni.example.org/community"
                  value={editAddress}
                  onChange={(address) => setEditAddress(address.toLowerCase())}
                />
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                  Network
                  <select
                    className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
                    disabled={updateSite.isPending}
                    value={editInput.network_id}
                    onChange={(event) =>
                      setEditInput({ ...editInput, network_id: event.target.value })
                    }
                  >
                    {networks.data?.items.map((network) => (
                      <option key={network.id} value={network.id}>
                        {network.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                  Status
                  <select
                    className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
                    disabled={updateSite.isPending}
                    value={editInput.status}
                    onChange={(event) =>
                      setEditInput({ ...editInput, status: event.target.value })
                    }
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
                {updateSite.error && (
                  <p
                    className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2"
                    role="alert"
                  >
                    {updateSite.error.message}
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button
                  className="h-11 sm:h-10"
                  disabled={updateSite.isPending}
                  type="button"
                  variant="outline"
                  onClick={closeEditDialog}
                >
                  Cancel
                </Button>
                <Button
                  className="h-11 sm:h-10"
                  disabled={updateSite.isPending}
                  type="submit"
                >
                  {updateSite.isPending ? 'Saving…' : 'Update site'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <ListTableControls
        label="Sites"
        searchInput={searchInput}
        total={sites.data?.page.total}
        onSearchInputChange={setSearchInput}
        onSearch={() => {
          setSearch(searchInput.trim());
          setOffset(0);
        }}
      />

      {sites.isLoading || networks.isLoading ? (
        <LoadingState message="Loading sites…" />
      ) : sites.data?.items.length === 0 ? (
        <EmptyState title="No sites" description="Create the first site to get started." />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {sites.data?.items.map((site) => (
              <article key={site.id} className="border border-[var(--border-strong)] bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">{site.name}</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{site.network_name}</p>
                <p className="mt-3 break-all font-mono text-xs text-[var(--text-primary)]">
                  {site.hostname}
                  {site.path_prefix}
                </p>
                <div className="mt-3 flex items-center gap-2 text-xs">
                  <span className="border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1">
                    {site.primary ? 'Member' : 'Website'}
                  </span>
                  <span className="capitalize text-[var(--text-secondary)]">{site.status}</span>
                </div>
                <div className="mt-3 flex gap-3 text-xs">
                  <button
                    type="button"
                    className="text-[var(--teal-700)] hover:underline"
                    onClick={(event) => openEditDialog(site, event.currentTarget)}
                  >
                    Edit
                  </button>
                  <a href={siteURL(site.hostname, site.path_prefix)} className="text-[var(--teal-700)] hover:underline">
                    Visit Site
                  </a>
                </div>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm md:block">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Sites, Network ownership, addresses, and status</caption>
            <thead className="border-b border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="px-3 py-2" scope="col">Site</th>
                <th className="px-3 py-2" scope="col">Network</th>
                <th className="px-3 py-2" scope="col">Address</th>
                <th className="px-3 py-2" scope="col">Surface</th>
                <th className="px-3 py-2" scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {sites.data?.items.map((site) => (
                <tr key={site.id} className="border-t border-[var(--border)] even:bg-slate-50/60 hover:bg-[var(--accent-subtle)]">
                  <td className="px-4 py-3">
                    <strong className="text-slate-900">{site.name}</strong>
                    <div className="mt-1 flex gap-2 text-xs">
                      <button
                        type="button"
                        className="text-[var(--teal-700)] hover:underline"
                        onClick={(event) => openEditDialog(site, event.currentTarget)}
                      >
                        Edit
                      </button>
                      <a href={siteURL(site.hostname, site.path_prefix)} className="text-[var(--teal-700)] hover:underline">
                        Visit
                      </a>
                    </div>
                  </td>
                  <td className="px-4 py-3">{site.network_name}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {site.hostname}
                    {site.path_prefix}
                  </td>
                  <td className="px-4 py-3">{site.primary ? 'Member' : 'Website'}</td>
                  <td className="px-4 py-3 capitalize">{site.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
      {sites.data && (
        <ListPagination
          label="Sites"
          limit={sites.data.page.limit}
          offset={sites.data.page.offset}
          total={sites.data.page.total}
          onOffsetChange={setOffset}
        />
      )}
    </Workspace>
  );
}

function Workspace({
  title,
  description,
  help,
  screenOptions,
  action,
  children,
}: {
  title: string;
  description: string;
  help?: React.ReactNode;
  screenOptions?: React.ReactNode;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main id="admin-main" className="p-5 sm:p-6">
      <AdminScreenMeta help={help ?? description} options={screenOptions} />
      <AdminPageHeader title={title} description={description} action={action} />
      {children}
    </main>
  );
}

function PageSizeOption({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-3 text-sm">
      {label}
      <select
        className="min-h-9 border border-[var(--border-strong)] bg-white px-2"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {[20, 50, 100].map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>
    </label>
  );
}

function LoadingState({ message }: { message: string }) {
  return (
    <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
      {message}
    </p>
  );
}

function AdminNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      className="mb-4 flex items-center justify-between gap-3 border border-[var(--border-strong)] border-l-4 border-l-emerald-600 bg-white px-3 py-2 text-sm text-[var(--text-primary)] shadow-sm"
      role="status"
    >
      <p>{message}</p>
      <button
        type="button"
        aria-label="Dismiss notice"
        className="min-h-8 px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        onClick={onDismiss}
      >
        Dismiss
      </button>
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
  );
}

function ListPagination({
  label,
  limit,
  offset,
  total,
  onOffsetChange,
}: {
  label: string;
  limit: number;
  offset: number;
  total: number;
  onOffsetChange: (offset: number) => void;
}) {
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + limit, total);
  return (
    <nav className="mt-3 flex items-center justify-end gap-2 text-xs text-[var(--text-secondary)]" aria-label={`${label} pagination`}>
      <span>
        {first}–{last} of {total}
      </span>
      <button
        type="button"
        className="min-h-8 border border-[var(--border-strong)] bg-white px-3 hover:border-[var(--teal-600)] hover:text-[var(--teal-700)] disabled:cursor-not-allowed disabled:opacity-50"
        disabled={offset === 0}
        onClick={() => onOffsetChange(Math.max(0, offset - limit))}
      >
        Previous
      </button>
      <button
        type="button"
        className="min-h-8 border border-[var(--border-strong)] bg-white px-3 hover:border-[var(--teal-600)] hover:text-[var(--teal-700)] disabled:cursor-not-allowed disabled:opacity-50"
        disabled={offset + limit >= total}
        onClick={() => onOffsetChange(offset + limit)}
      >
        Next
      </button>
    </nav>
  );
}

function ListTableControls({
  label,
  searchInput,
  total,
  onSearchInputChange,
  onSearch,
}: {
  label: string;
  searchInput: string;
  total?: number;
  onSearchInputChange: (value: string) => void;
  onSearch: () => void;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
      <p className="text-xs text-[var(--text-secondary)]">
        {total === undefined ? `Loading ${label.toLowerCase()}…` : `${total} ${label.toLowerCase()}`}
      </p>
      <form
        className="flex items-center gap-2"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch();
        }}
      >
        <label className="sr-only" htmlFor={`${label.toLowerCase()}-search`}>
          Search {label}
        </label>
        <Input
          id={`${label.toLowerCase()}-search`}
          className="h-9 w-52 rounded-none"
          maxLength={100}
          placeholder={`Search ${label}`}
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
        />
        <Button className="h-9 rounded-none px-3" type="submit" variant="outline">
          Search
        </Button>
      </form>
    </div>
  );
}

function EditField({
  autoFocus = false,
  disabled = false,
  fullWidth = false,
  label,
  placeholder,
  value,
  onChange,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label
      className={`grid gap-1.5 text-sm font-semibold text-slate-700${fullWidth ? ' sm:col-span-2' : ''}`}
    >
      {label}
      <Input
        autoFocus={autoFocus}
        className="h-11 sm:h-10"
        disabled={disabled}
        placeholder={placeholder}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function splitSiteAddress(address: string): { hostname: string; path_prefix: string } {
  const normalizedAddress = address.trim().toLowerCase();
  const pathStart = normalizedAddress.indexOf('/');

  if (pathStart === -1) {
    return { hostname: normalizedAddress, path_prefix: '/' };
  }

  return {
    hostname: normalizedAddress.slice(0, pathStart),
    path_prefix: normalizedAddress.slice(pathStart) || '/',
  };
}

function siteAddressValue(hostname: string, pathPrefix?: string): string {
  return `${hostname}${pathPrefix === '/' ? '' : (pathPrefix ?? '')}`;
}

function startEditingSite(
  site: PlatformSite,
  setSite: React.Dispatch<React.SetStateAction<PlatformSite | undefined>>,
  setInput: React.Dispatch<React.SetStateAction<UpdateSiteInput | undefined>>,
) {
  setSite(site);
  setInput({
    network_id: site.network_id,
    name: site.name,
    hostname: site.hostname,
    path_prefix: site.path_prefix,
    status: site.status,
    default_locale: site.default_locale,
  });
}

function siteURL(hostname: string, pathPrefix?: string): string {
  const path = pathPrefix?.startsWith('/') ? pathPrefix : '/';
  const protocol = hostname === 'localhost' || hostname.endsWith('.localhost') ? 'http:' : 'https:';
  return `${protocol}//${hostname}${path}`;
}
