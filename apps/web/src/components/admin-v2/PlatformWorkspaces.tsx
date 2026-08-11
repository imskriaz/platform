'use client';

import { useId, useRef, useState } from 'react';
import {
  type PlatformNetwork,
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
import { buildNetworkCSV } from '../../lib/networkCSV';
import { parseCanonicalSiteURL } from '../../lib/siteApplicationURL';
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
  url: '',
  default_locale: 'en',
  primary: false,
};

function primarySiteAddress(value?: string): { domain: string; path: string } {
  if (!value) return { domain: '', path: '—' };
  const site = parseCanonicalSiteURL(value);
  if (!site) return { domain: 'This domain is invalid or inactive.', path: '—' };
  return { domain: site.host, path: site.pathname || '/' };
}

function downloadNetworkCSV(networks: PlatformNetwork[]): void {
  const csv = buildNetworkCSV(
    networks.map((network) => {
      const address = primarySiteAddress(network.primary_url);
      return {
        name: network.name,
        domain: address.domain,
        path: address.path,
        siteCount: network.site_count,
        memberCount: network.active_user_count,
      };
    }),
  );
  const url = URL.createObjectURL(
    new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `networks-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function PlatformNetworksWorkspace() {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const networks = usePlatformNetworks({ limit: pageSize, offset, search });
  const createNetwork = useCreatePlatformNetwork();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState('');
  const [selectedNetworkIds, setSelectedNetworkIds] = useState<string[]>([]);
  const [primaryNetwork, setPrimaryNetwork] = useState<PlatformNetwork>();
  const [networkInput, setNetworkInput] = useState(initialNetworkInput);
  const [notice, setNotice] = useState('');
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const primaryTriggerRef = useRef<HTMLButtonElement>(null);

  const pageNetworkIds = networks.data?.items.map((network) => network.id) ?? [];
  const selectedOnPage = pageNetworkIds.filter((id) => selectedNetworkIds.includes(id));
  const allOnPageSelected =
    pageNetworkIds.length > 0 && selectedOnPage.length === pageNetworkIds.length;
  const someOnPageSelected = selectedOnPage.length > 0 && !allOnPageSelected;
  const selectedNetworks =
    networks.data?.items.filter((network) => selectedNetworkIds.includes(network.id)) ?? [];

  const closeCreateDialog = () => {
    if (createNetwork.isPending) return;
    setIsCreateOpen(false);
    setNetworkInput(initialNetworkInput);
    createNetwork.reset();
  };

  if (networks.error) {
    return (
      <Workspace
        title="Networks"
        description="Manage network records and their primary sites."
        action={null}
      >
        <ErrorState
          title="Networks unavailable"
          onRetry={() => networks.refetch()}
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
            setSelectedNetworkIds([]);
          }}
        />
      }
      searchControls={
        <ListSearchControls
          label="Networks"
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
            setSelectedNetworkIds([]);
          }}
        />
      }
      listControls={
        <ListTableToolbar
          bulkActions={
            <NetworkBulkActions
              action={bulkAction}
              selectedCount={selectedOnPage.length}
              onActionChange={setBulkAction}
              onApply={() => {
                downloadNetworkCSV(selectedNetworks);
                setNotice(
                  `${selectedNetworks.length} ${selectedNetworks.length === 1 ? 'Network' : 'Networks'} exported.`,
                );
                setBulkAction('');
                setSelectedNetworkIds([]);
              }}
            />
          }
          label="Networks"
          total={networks.data?.page.total}
        />
      }
      action={
        <Button
          ref={createTriggerRef}
          className="rounded-none border-[var(--teal-600)] text-[var(--teal-700)] hover:bg-[var(--accent-subtle)] hover:text-[var(--teal-700)]"
          size="sm"
          variant="outline"
          onClick={() => {
            setNetworkInput(initialNetworkInput);
            createNetwork.reset();
            setIsCreateOpen(true);
          }}
        >
          Add New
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
                  maxLength={160}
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
                  We could not create this Network. Check the details and try again.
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

      {primaryNetwork && (
        <PrimarySiteDialog
          network={primaryNetwork}
          triggerRef={primaryTriggerRef}
          onClose={() => setPrimaryNetwork(undefined)}
          onSaved={(message) => {
            setNotice(message);
            setPrimaryNetwork(undefined);
          }}
        />
      )}

      {networks.isLoading ? (
        <LoadingState message="Loading networks…" />
      ) : networks.data?.items.length === 0 ? (
        <EmptyState
          title={search ? 'No matching Networks' : 'No Networks'}
          description={
            search
              ? 'Try a different search or clear the current search.'
              : 'Create the first Network to get started.'
          }
          action={
            search
              ? {
                  label: 'Clear search',
                  onClick: () => {
                    setSearchInput('');
                    setSearch('');
                    setOffset(0);
                    setSelectedNetworkIds([]);
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm">
          <table className="w-full min-w-[360px] table-fixed text-left text-sm md:min-w-[760px]">
            <caption className="sr-only">Networks and their primary Sites</caption>
            <thead className="border-b border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="w-10 px-1" scope="col">
                  <label className="grid min-h-11 place-items-center sm:min-h-9">
                    <span className="sr-only">Select all Networks on this page</span>
                    <input
                      ref={(input) => {
                        if (input) input.indeterminate = someOnPageSelected;
                      }}
                      aria-label="Select all Networks on this page"
                      checked={allOnPageSelected}
                      className="size-4 accent-[var(--teal-600)]"
                      type="checkbox"
                      onChange={(event) =>
                        setSelectedNetworkIds(event.target.checked ? pageNetworkIds : [])
                      }
                    />
                  </label>
                </th>
                <th className="w-[58%] px-2 py-1.5 sm:w-[48%] lg:w-[40%]" scope="col">
                  Network Title
                </th>
                <th className="hidden w-[22%] px-2 py-1.5 md:table-cell" scope="col">
                  Domain
                </th>
                <th className="hidden w-[10%] px-2 py-1.5 lg:table-cell" scope="col">
                  Path
                </th>
                <th className="w-[18%] px-2 py-1.5 text-center sm:w-[10%]" scope="col">
                  Sites
                </th>
                <th
                  className="hidden w-[12%] px-2 py-1.5 text-center sm:table-cell"
                  scope="col"
                >
                  Members
                </th>
              </tr>
            </thead>
            <tbody>
              {networks.data?.items.map((network) => {
                const address = primarySiteAddress(network.primary_url);
                return (
                  <tr
                    key={network.id}
                    className="group border-t border-[var(--border)] even:bg-slate-50/60 hover:bg-[var(--accent-subtle)] focus-within:bg-[var(--accent-subtle)]"
                  >
                    <td className="px-1 align-middle">
                      <label className="grid min-h-11 place-items-center sm:min-h-10">
                        <span className="sr-only">Select {network.name}</span>
                        <input
                          aria-label={`Select ${network.name}`}
                          checked={selectedNetworkIds.includes(network.id)}
                          className="size-4 accent-[var(--teal-600)]"
                          type="checkbox"
                          onChange={(event) =>
                            setSelectedNetworkIds((current) =>
                              event.target.checked
                                ? [...current, network.id]
                                : current.filter((id) => id !== network.id),
                            )
                          }
                        />
                      </label>
                    </td>
                    <td className="px-2 py-1.5 align-middle sm:relative sm:pr-16">
                      <div className="flex min-h-8 flex-col justify-center sm:min-h-7">
                        <strong className="break-words font-semibold text-[var(--text-primary)]">
                          {network.name}
                        </strong>
                        <div className="flex min-h-11 items-center gap-x-2 text-xs sm:absolute sm:right-2 sm:top-1/2 sm:min-h-9 sm:-translate-y-1/2 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <button
                            type="button"
                            aria-label={`Change primary Site for ${network.name}`}
                            className="min-h-11 whitespace-nowrap text-[var(--teal-700)] hover:underline sm:min-h-9"
                            onClick={(event) => {
                              primaryTriggerRef.current = event.currentTarget;
                              setPrimaryNetwork(network);
                            }}
                          >
                            Change
                          </button>
                          {network.primary_url ? (
                            <a
                              href={network.primary_url}
                              aria-label={`Visit ${network.name}`}
                              className="grid min-h-11 place-items-center whitespace-nowrap text-[var(--teal-700)] hover:underline sm:hidden"
                            >
                              Visit
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="hidden break-words px-2 py-1.5 align-middle md:table-cell">
                      {network.primary_url ? (
                        <a
                          href={network.primary_url}
                          className="text-[var(--teal-700)] hover:underline"
                        >
                          {address.domain}
                        </a>
                      ) : (
                        <span className="text-[var(--text-muted)]">No primary Site</span>
                      )}
                    </td>
                    <td className="hidden break-words px-2 py-1.5 align-middle lg:table-cell">
                      {address.path}
                    </td>
                    <td className="px-2 py-1.5 text-center align-middle text-[var(--text-primary)]">
                      {network.site_count}
                    </td>
                    <td className="hidden px-2 py-1.5 text-center align-middle sm:table-cell">
                      {network.active_user_count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {networks.data && (
        <ListPagination
          label="Networks"
          limit={networks.data.page.limit}
          offset={networks.data.page.offset}
          total={networks.data.page.total}
          onOffsetChange={(value) => {
            setOffset(value);
            setSelectedNetworkIds([]);
          }}
        />
      )}
    </Workspace>
  );
}

function PrimarySiteDialog({
  network,
  triggerRef,
  onClose,
  onSaved,
}: {
  network: PlatformNetwork;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [siteId, setSiteId] = useState(network.primary_site_id ?? '');
  const [selectedSiteName, setSelectedSiteName] = useState(
    network.primary_site_name ?? '',
  );
  const sites = usePlatformSites({
    limit: 50,
    offset: 0,
    search,
    networkId: network.id,
  });
  const setPrimarySite = useSetNetworkPrimarySite();

  const activeSites = sites.data?.items.filter(
    (site) => site.status === 'active' || site.id === network.primary_site_id,
  );
  const selectedSiteIsMissing =
    siteId !== '' && !activeSites?.some((site) => site.id === siteId);
  const dirty = siteId !== (network.primary_site_id ?? '');

  return (
    <Dialog open onOpenChange={(open) => !open && !setPrimarySite.isPending && onClose()}>
      <DialogContent
        closeDisabled={setPrimarySite.isPending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <form
          aria-busy={setPrimarySite.isPending}
          className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (!dirty || sites.isLoading || sites.error || setPrimarySite.isPending) {
              return;
            }
            setPrimarySite.mutate(
              { networkId: network.id, siteId: siteId || null },
              { onSuccess: () => onSaved(`Primary Site updated for ${network.name}.`) },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Change primary Site</DialogTitle>
            <DialogDescription>
              Choose the active member Site used for {network.name}.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <div
              className="flex gap-2"
              role="search"
            >
              <label className="sr-only" htmlFor="primary-site-search">
                Search Sites
              </label>
              <Input
                id="primary-site-search"
                autoFocus
                className="h-11 sm:h-10"
                disabled={setPrimarySite.isPending}
                maxLength={100}
                placeholder="Search Sites"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    setSearch(searchInput.trim());
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={setPrimarySite.isPending}
                onClick={() => setSearch(searchInput.trim())}
              >
                Search
              </Button>
            </div>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              Primary Site
              <select
                className="h-11 w-full rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
                disabled={sites.isLoading || setPrimarySite.isPending}
                value={siteId}
                onChange={(event) => {
                  const selected = activeSites?.find(
                    (site) => site.id === event.target.value,
                  );
                  setSiteId(event.target.value);
                  setSelectedSiteName(selected?.name ?? '');
                  setPrimarySite.reset();
                }}
              >
                <option value="">None</option>
                {selectedSiteIsMissing && (
                  <option value={siteId}>{selectedSiteName || 'Selected Site'}</option>
                )}
                {activeSites?.map((site) => (
                  <option key={site.id} value={site.id} disabled={site.status !== 'active'}>
                    {site.name}{site.status === 'active' ? '' : ` (${site.status})`}
                  </option>
                ))}
              </select>
            </label>
            {sites.isLoading && (
              <p className="text-sm text-[var(--text-secondary)]" role="status">
                Loading Sites…
              </p>
            )}
            {sites.error && (
              <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                We could not load the available Sites. Please try again.
              </p>
            )}
            {!sites.isLoading &&
              !sites.error &&
              search &&
              activeSites?.length === 0 &&
              sites.data &&
              sites.data.page.total <= sites.data.page.limit && (
              <p className="text-sm text-[var(--text-secondary)]">No active Sites match this search.</p>
            )}
            {sites.data && sites.data.page.total > sites.data.page.limit && (
              <p className="text-xs text-[var(--text-secondary)]">
                Showing the first {sites.data.page.limit} matches. Refine the search to find another Site.
              </p>
            )}
            {setPrimarySite.error && (
              <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                We could not update the primary Site. Please try again.
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={setPrimarySite.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                !dirty ||
                sites.isLoading ||
                Boolean(sites.error) ||
                setPrimarySite.isPending
              }
            >
              {setPrimarySite.isPending ? 'Saving…' : 'Save primary Site'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PlatformSitesWorkspace() {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const sites = usePlatformSites({ limit: pageSize, offset, search });
  const createSite = useCreatePlatformSite();
  const updateSite = useUpdatePlatformSite();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [siteInput, setSiteInput] = useState(initialSiteInput);
  const [editingSite, setEditingSite] = useState<PlatformSite>();
  const [editInput, setEditInput] = useState<UpdateSiteInput>();
  const [notice, setNotice] = useState('');
  const dialogTriggerRef = useRef<HTMLButtonElement>(null);

  const closeCreateDialog = () => {
    if (createSite.isPending) return;
    setIsCreateOpen(false);
    setSiteInput(initialSiteInput);
    createSite.reset();
  };

  const closeEditDialog = () => {
    if (updateSite.isPending) return;
    setEditingSite(undefined);
    setEditInput(undefined);
    updateSite.reset();
  };

  const openEditDialog = (site: PlatformSite, trigger: HTMLButtonElement) => {
    dialogTriggerRef.current = trigger;
    setIsCreateOpen(false);
    createSite.reset();
    updateSite.reset();
    startEditingSite(site, setEditingSite, setEditInput);
  };

  if (sites.error) {
    return (
      <Workspace
        title="Sites"
        description="Manage Site URLs and Network ownership."
        action={null}
      >
        <ErrorState
          title="Sites unavailable"
          onRetry={() => sites.refetch()}
        />
      </Workspace>
    );
  }

  return (
    <Workspace
      title="Sites"
      description="Manage Site URLs and Network ownership."
      help="A Site uses one canonical URL. Primary Sites represent the member surface for their Network."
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
      searchControls={
        <ListSearchControls
          label="Sites"
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
          }}
        />
      }
      listControls={<ListTableToolbar label="Sites" total={sites.data?.page.total} />}
      action={
        <Button
          onClick={(event) => {
            dialogTriggerRef.current = event.currentTarget;
            setEditingSite(undefined);
            setEditInput(undefined);
            updateSite.reset();
            createSite.reset();
            setSiteInput(initialSiteInput);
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
              createSite.mutate(siteInput, {
                onSuccess: () => {
                  setNotice(`Site “${siteInput.name}” created.`);
                  setIsCreateOpen(false);
                  setSiteInput(initialSiteInput);
                },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Create site</DialogTitle>
              <DialogDescription>
                Add a Site URL and assign it to a Network.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-3.5 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                Site name
                <Input
                  autoFocus
                  className="h-11 sm:h-10"
                  disabled={createSite.isPending}
                  maxLength={160}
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
                Site URL
                <Input
                  aria-describedby="create-site-url-help"
                  autoComplete="url"
                  className="h-11 sm:h-10"
                  disabled={createSite.isPending}
                  placeholder="https://alumni.example.org/community"
                  inputMode="url"
                  maxLength={2300}
                  required
                  value={siteInput.url}
                  onChange={(event) =>
                    setSiteInput((current) => ({ ...current, url: event.target.value }))
                  }
                />
                <span
                  id="create-site-url-help"
                  className="text-xs font-normal leading-5 text-[var(--text-secondary)]"
                >
                  Examples: https://alumni.example.org/community, http://localhost:30,
                  http://192.168.1.10:8080, or http://[fd00::1]:8080/community. A Site
                  path is optional.
                </span>
              </label>
              <NetworkPicker
                disabled={createSite.isPending}
                value={siteInput.network_id}
                onChange={(networkId) =>
                  setSiteInput((current) => ({ ...current, network_id: networkId }))
                }
              />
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
                  We could not create this Site. Check the details and try again.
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
                    input: editInput,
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
                  Update {editingSite.name}&apos;s Site URL or status.
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="grid gap-3.5 sm:grid-cols-2">
                <EditField
                  autoFocus
                  disabled={updateSite.isPending}
                  fullWidth
                  label="Site name"
                  maxLength={160}
                  value={editInput.name}
                  onChange={(name) => setEditInput({ ...editInput, name })}
                />
                <EditField
                  disabled={updateSite.isPending}
                  fullWidth
                  help="Examples: https://alumni.example.org/community, http://localhost:30, http://192.168.1.10:8080, or http://[fd00::1]:8080/community. A Site path is optional."
                  label="Site URL"
                  maxLength={2300}
                  placeholder="https://alumni.example.org/community"
                  url
                  value={editInput.url}
                  onChange={(url) => setEditInput({ ...editInput, url })}
                />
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
                    We could not update this Site. Check the details and try again.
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

      {sites.isLoading ? (
        <LoadingState message="Loading sites…" />
      ) : sites.data?.items.length === 0 ? (
        <EmptyState
          title={search ? 'No matching Sites' : 'No Sites'}
          description={
            search
              ? 'Try a different search or clear the current search.'
              : 'Create the first Site to get started.'
          }
          action={
            search
              ? {
                  label: 'Clear search',
                  onClick: () => {
                    setSearchInput('');
                    setSearch('');
                    setOffset(0);
                  },
                }
              : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {sites.data?.items.map((site) => (
              <article key={site.id} className="border border-[var(--border-strong)] bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">{site.name}</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{site.network_name}</p>
                <p className="mt-3 break-all font-mono text-xs text-[var(--text-primary)]">
                  {site.url}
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
                  <a href={site.url} className="text-[var(--teal-700)] hover:underline">
                    Visit Site
                  </a>
                </div>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm md:block">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Sites, Network ownership, URLs, and status</caption>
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
                      <a href={site.url} className="text-[var(--teal-700)] hover:underline">
                        Visit
                      </a>
                    </div>
                  </td>
                  <td className="px-4 py-3">{site.network_name}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {site.url}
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

function NetworkPicker({
  disabled,
  value,
  onChange,
}: {
  disabled: boolean;
  value: string;
  onChange: (networkId: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedName, setSelectedName] = useState('');
  const networks = usePlatformNetworks({ limit: 50, offset: 0, search });
  const selectedIsMissing =
    value !== '' && !networks.data?.items.some((network) => network.id === value);

  return (
    <div className="grid gap-2 text-sm font-semibold text-slate-700 sm:col-span-2">
      <span>Network</span>
      <div className="flex gap-2" role="search">
        <label className="sr-only" htmlFor="site-network-search">
          Search Networks
        </label>
        <Input
          id="site-network-search"
          className="h-11 sm:h-10"
          disabled={disabled}
          maxLength={100}
          placeholder="Search Networks"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              setSearch(searchInput.trim());
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => setSearch(searchInput.trim())}
        >
          Search
        </Button>
      </div>
      <select
        aria-label="Network"
        className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
        disabled={disabled || networks.isLoading || Boolean(networks.error)}
        required
        value={value}
        onChange={(event) => {
          const selected = networks.data?.items.find(
            (network) => network.id === event.target.value,
          );
          setSelectedName(selected?.name ?? '');
          onChange(event.target.value);
        }}
      >
        <option value="">Select Network</option>
        {selectedIsMissing && (
          <option value={value}>{selectedName || 'Selected Network'}</option>
        )}
        {networks.data?.items.map((network) => (
          <option key={network.id} value={network.id}>
            {network.name}
          </option>
        ))}
      </select>
      {networks.isLoading && (
        <span className="text-xs font-normal text-[var(--text-secondary)]" role="status">
          Loading Networks…
        </span>
      )}
      {networks.error && (
        <span className="text-xs font-normal text-red-700" role="alert">
          Networks unavailable.{' '}
          <button type="button" className="underline" onClick={() => networks.refetch()}>
            Try again
          </button>
        </span>
      )}
      {!networks.isLoading && !networks.error && search && networks.data?.items.length === 0 && (
        <span className="text-xs font-normal text-[var(--text-secondary)]">
          No Networks match this search.
        </span>
      )}
      {networks.data && networks.data.page.total > networks.data.page.limit && (
        <span className="text-xs font-normal text-[var(--text-secondary)]">
          Showing the first {networks.data.page.limit} matches. Refine the search to find another Network.
        </span>
      )}
    </div>
  );
}

function Workspace({
  title,
  description,
  help,
  screenOptions,
  searchControls,
  listControls,
  action,
  children,
}: {
  title: string;
  description: string;
  help?: React.ReactNode;
  screenOptions?: React.ReactNode;
  searchControls?: React.ReactNode;
  listControls?: React.ReactNode;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main id="admin-main" className="p-5 sm:p-6">
      <AdminScreenMeta help={help ?? description} options={screenOptions} />
      <AdminPageHeader
        title={title}
        description={description}
        action={action}
        controls={searchControls}
      />
      {listControls}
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
    <p
      className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500"
      role="status"
      aria-live="polite"
    >
      {message}
    </p>
  );
}

function AdminNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      className="mb-4 flex items-center justify-between gap-3 border border-[var(--border-strong)] border-l-4 border-l-emerald-600 bg-white px-3 py-2 text-sm text-[var(--text-primary)] shadow-sm"
      role="status"
      aria-live="polite"
    >
      <p>{message}</p>
      <button
        type="button"
        aria-label="Dismiss notice"
        className="min-h-11 px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:min-h-9"
        onClick={onDismiss}
      >
        Dismiss
      </button>
    </div>
  );
}

function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      {action && (
        <Button className="mt-4" type="button" variant="outline" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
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
    <nav className="mt-1.5 flex items-center justify-end gap-2 text-xs text-[var(--text-secondary)]" aria-label={`${label} pagination`}>
      <span>
        {first}–{last} of {total}
      </span>
      <button
        type="button"
        className="min-h-11 border border-[var(--border-strong)] bg-white px-3 hover:border-[var(--teal-600)] hover:text-[var(--teal-700)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
        disabled={offset === 0}
        onClick={() => onOffsetChange(Math.max(0, offset - limit))}
      >
        Previous
      </button>
      <button
        type="button"
        className="min-h-11 border border-[var(--border-strong)] bg-white px-3 hover:border-[var(--teal-600)] hover:text-[var(--teal-700)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
        disabled={offset + limit >= total}
        onClick={() => onOffsetChange(offset + limit)}
      >
        Next
      </button>
    </nav>
  );
}

function NetworkBulkActions({
  action,
  selectedCount,
  onActionChange,
  onApply,
}: {
  action: string;
  selectedCount: number;
  onActionChange: (value: string) => void;
  onApply: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <label className="sr-only" htmlFor="network-bulk-action">
        Bulk action
      </label>
      <select
        id="network-bulk-action"
        className="h-11 min-w-0 border border-[var(--border-strong)] bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:h-9 sm:w-44"
        value={action}
        onChange={(event) => onActionChange(event.target.value)}
      >
        <option value="">Bulk actions</option>
        <option value="export">Export selected</option>
      </select>
      <Button
        className="h-11 rounded-none px-3 sm:h-9"
        disabled={action !== 'export' || selectedCount === 0}
        type="button"
        variant="outline"
        onClick={onApply}
      >
        Apply
      </Button>
      {selectedCount > 0 && (
        <span className="hidden whitespace-nowrap text-xs text-[var(--text-secondary)] lg:inline">
          {selectedCount} selected
        </span>
      )}
    </div>
  );
}

function ListSearchControls({
  label,
  searchInput,
  onSearchInputChange,
  onSearch,
}: {
  label: string;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onSearch: () => void;
}) {
  return (
    <form
      className="flex items-center gap-2 lg:justify-end"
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
        className="h-11 min-w-0 flex-1 rounded-none sm:h-9 sm:w-56 sm:flex-none"
        maxLength={100}
        placeholder={`Search ${label}`}
        value={searchInput}
        onChange={(event) => onSearchInputChange(event.target.value)}
      />
      <Button className="h-11 rounded-none px-3 sm:h-9" type="submit" variant="outline">
        Search {label}
      </Button>
    </form>
  );
}

function ListTableToolbar({
  bulkActions,
  label,
  total,
}: {
  bulkActions?: React.ReactNode;
  label: string;
  total?: number;
}) {
  return (
    <div className="mb-1.5 flex min-h-9 items-center justify-between gap-2">
      {bulkActions ?? <span />}
      <p
        className="shrink-0 text-right text-xs text-[var(--text-secondary)]"
        aria-live="polite"
      >
        {total === undefined
          ? `Loading ${label.toLowerCase()}…`
          : `${total} ${total === 1 ? 'item' : 'items'}`}
      </p>
    </div>
  );
}

function EditField({
  autoFocus = false,
  disabled = false,
  fullWidth = false,
  help,
  label,
  maxLength,
  placeholder,
  url = false,
  value,
  onChange,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  help?: string;
  label: string;
  maxLength?: number;
  placeholder?: string;
  url?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const helpId = useId();
  return (
    <label
      className={`grid gap-1.5 text-sm font-semibold text-slate-700${fullWidth ? ' sm:col-span-2' : ''}`}
    >
      {label}
      <Input
        aria-describedby={help ? helpId : undefined}
        autoFocus={autoFocus}
        autoComplete={url ? 'url' : undefined}
        className="h-11 sm:h-10"
        disabled={disabled}
        inputMode={url ? 'url' : undefined}
        maxLength={maxLength}
        placeholder={placeholder}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {help && (
        <span
          id={helpId}
          className="text-xs font-normal leading-5 text-[var(--text-secondary)]"
        >
          {help}
        </span>
      )}
    </label>
  );
}

function startEditingSite(
  site: PlatformSite,
  setSite: React.Dispatch<React.SetStateAction<PlatformSite | undefined>>,
  setInput: React.Dispatch<React.SetStateAction<UpdateSiteInput | undefined>>,
) {
  setSite(site);
  setInput({
    name: site.name,
    url: site.url,
    status: site.status,
    default_locale: site.default_locale,
  });
}
