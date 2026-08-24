'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  ApiError,
  type CreateNetworkInput,
  type CreateSiteInput,
  type PlatformNetwork,
  type PlatformSite,
  type UpdateNetworkInput,
  type UpdateSiteInput,
  useCreatePlatformNetwork,
  useCreatePlatformSite,
  useDeletePlatformSite,
  usePlatformNetworks,
  usePlatformSites,
  useUpdatePlatformNetwork,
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
import {
  initialSiteConfiguration,
  SiteConfigurationFields,
} from './SiteConfigurationFields';

const initialNetworkInput: CreateNetworkInput = {
  name: '',
  phone: '',
  default_locale: 'en',
  default_timezone: 'UTC',
  parent_network_id: null,
  root_site: initialSiteConfiguration,
};

const initialSiteInput: CreateSiteInput = {
  ...initialSiteConfiguration,
  network_id: '',
  status: 'active',
};

function updateInputFor(network: PlatformNetwork): UpdateNetworkInput {
  return {
    revision: network.revision,
    name: network.name,
    phone: network.phone,
    status: network.status as UpdateNetworkInput['status'],
    default_locale: network.default_locale,
    default_timezone: network.default_timezone,
    parent_network_id: network.parent_network_id,
  };
}

function networkUpdateErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'revision_conflict') {
    return 'This Network changed in another session. Close this dialog, review the latest values, and apply your changes again.';
  }
  if (error instanceof ApiError && error.code === 'network_reparent_blocked') {
    return 'This parent cannot be changed while records depend on the current hierarchy. Move those dependent records first, then try again.';
  }
  if (error instanceof ApiError && error.code === 'network_hierarchy_conflict') {
    return 'Choose an active Network outside this Network’s descendant branch.';
  }
  return 'We could not update this Network. Check the details and try again.';
}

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
  const updateNetwork = useUpdatePlatformNetwork();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingNetwork, setEditingNetwork] = useState<PlatformNetwork>();
  const [editInput, setEditInput] = useState<UpdateNetworkInput>();
  const [editParentName, setEditParentName] = useState('');
  const [bulkAction, setBulkAction] = useState('');
  const [selectedNetworkIds, setSelectedNetworkIds] = useState<string[]>([]);
  const [networkInput, setNetworkInput] = useState(initialNetworkInput);
  const [notice, setNotice] = useState('');
  const dialogTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('action') !== 'add') return;
    setEditingNetwork(undefined);
    setEditInput(undefined);
    setNetworkInput(initialNetworkInput);
    createNetwork.reset();
    updateNetwork.reset();
    setIsCreateOpen(true);
    url.searchParams.delete('action');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, [createNetwork, updateNetwork]);

  const pageNetworkIds = networks.data?.items.map((network) => network.id) ?? [];
  const selectedOnPage = pageNetworkIds.filter((id) => selectedNetworkIds.includes(id));
  const allOnPageSelected =
    pageNetworkIds.length > 0 && selectedOnPage.length === pageNetworkIds.length;
  const someOnPageSelected = selectedOnPage.length > 0 && !allOnPageSelected;
  const selectedNetworks =
    networks.data?.items.filter((network) => selectedNetworkIds.includes(network.id)) ?? [];

  const applyBulkAction = () => {
    downloadNetworkCSV(selectedNetworks);
    setNotice(
      `${selectedNetworks.length} ${selectedNetworks.length === 1 ? 'Network' : 'Networks'} exported.`,
    );
    setBulkAction('');
    setSelectedNetworkIds([]);
  };

  const closeCreateDialog = () => {
    if (createNetwork.isPending) return;
    if (JSON.stringify(networkInput) !== JSON.stringify(initialNetworkInput)
      && !window.confirm('Discard this new Network and its root Site settings?')) return;
    setIsCreateOpen(false);
    setNetworkInput(initialNetworkInput);
    createNetwork.reset();
  };

  const closeEditDialog = () => {
    if (updateNetwork.isPending) return;
    if (editingNetwork && editInput
      && JSON.stringify(editInput) !== JSON.stringify(updateInputFor(editingNetwork))
      && !window.confirm('Discard your unsaved Network changes?')) return;
    setEditingNetwork(undefined);
    setEditInput(undefined);
    updateNetwork.reset();
  };

  const openEditDialog = (network: PlatformNetwork, trigger: HTMLButtonElement) => {
    dialogTriggerRef.current = trigger;
    setIsCreateOpen(false);
    createNetwork.reset();
    updateNetwork.reset();
    setEditingNetwork(network);
    setEditInput(updateInputFor(network));
    setEditParentName(network.parent_network_name ?? '');
  };

  if (networks.error) {
    return (
      <AdminWorkspace
        title="Networks"
        description="Manage network records and their primary sites."
        action={null}
      >
        <ErrorState
          title="Networks unavailable"
          onRetry={() => networks.refetch()}
        />
      </AdminWorkspace>
    );
  }

  return (
    <AdminWorkspace
      title="Networks"
      description="Manage network records and their primary sites."
      help="Networks isolate users, Sites, content, and configuration. Each Network is created with one permanent primary root Site used by the toolbar Network switcher."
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
        <AdminListSearch
          label="Networks"
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
            setSelectedNetworkIds([]);
          }}
        />
      }
      listControls={
        <AdminListToolbar
          actions={
            <NetworkBulkActions
              action={bulkAction}
              selectedCount={selectedOnPage.length}
              onActionChange={setBulkAction}
              onApply={applyBulkAction}
            />
          }
          label="Networks"
          total={networks.data?.page.total}
        />
      }
      action={
        <Button
          ref={dialogTriggerRef}
          className="h-11 rounded-none border-[var(--teal-600)] text-[var(--teal-700)] hover:bg-[var(--accent-subtle)] hover:text-[var(--teal-700)] sm:h-8"
          size="sm"
          variant="outline"
          onClick={() => {
            setEditingNetwork(undefined);
            setEditInput(undefined);
            setNetworkInput(initialNetworkInput);
            createNetwork.reset();
            updateNetwork.reset();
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
          className="max-w-3xl"
          closeDisabled={createNetwork.isPending}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            dialogTriggerRef.current?.focus();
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
                Configure the Network and its required root Site. Both are created together.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-4 sm:grid-cols-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] sm:col-span-2">
                Network configuration
              </h3>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Network name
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
                Network phone number
                <Input
                  autoComplete="tel"
                  className="h-11 sm:h-10"
                  disabled={createNetwork.isPending}
                  inputMode="tel"
                  maxLength={16}
                  placeholder="+8801234567890"
                  type="tel"
                  value={networkInput.phone}
                  onChange={(event) =>
                    setNetworkInput((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Network language
                <Input
                  className="h-11 sm:h-10"
                  disabled={createNetwork.isPending}
                  maxLength={20}
                  required
                  value={networkInput.default_locale}
                  onChange={(event) =>
                    setNetworkInput((current) => ({
                      ...current,
                      default_locale: event.target.value,
                      root_site: { ...current.root_site, locale: event.target.value },
                    }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                Network timezone
                <Input
                  className="h-11 sm:h-10"
                  disabled={createNetwork.isPending}
                  maxLength={64}
                  required
                  value={networkInput.default_timezone}
                  onChange={(event) =>
                    setNetworkInput((current) => ({
                      ...current,
                      default_timezone: event.target.value,
                      root_site: { ...current.root_site, timezone: event.target.value },
                    }))
                  }
                />
              </label>
              <ParentNetworkPicker
                disabled={createNetwork.isPending}
                value={networkInput.parent_network_id}
                onChange={(parent_network_id) =>
                  setNetworkInput((current) => ({ ...current, parent_network_id }))
                }
              />
              <div className="border-t border-[var(--border)] pt-4 sm:col-span-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">Root Site</h3>
                <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                  This active Site is the Network’s permanent root. It cannot be deleted. Its
                  Site Icon represents the Network and is also the Site favicon.
                </p>
              </div>
              <SiteConfigurationFields
                disabled={createNetwork.isPending}
                value={networkInput.root_site}
                onChange={(root_site) => setNetworkInput((current) => ({ ...current, root_site }))}
              />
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
                type="submit"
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

      <Dialog
        open={Boolean(editingNetwork && editInput)}
        onOpenChange={(open) => {
          if (!open) closeEditDialog();
        }}
      >
        {editingNetwork && editInput && (
          <DialogContent
            className="max-w-xl"
            closeDisabled={updateNetwork.isPending}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              dialogTriggerRef.current?.focus();
            }}
          >
            <form
              aria-busy={updateNetwork.isPending}
              className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                updateNetwork.mutate(
                  { networkId: editingNetwork.id, input: editInput },
                  {
                    onSuccess: () => {
                      setNotice(`Network “${editInput.name}” updated.`);
                      setEditingNetwork(undefined);
                      setEditInput(undefined);
                    },
                  },
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>Edit network</DialogTitle>
                <DialogDescription>
                  Update this Network’s details and its place in the Network hierarchy.
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                  Network name
                  <Input
                    autoFocus
                    className="h-11 sm:h-10"
                    disabled={updateNetwork.isPending}
                    maxLength={160}
                    required
                    value={editInput.name}
                    onChange={(event) => setEditInput({ ...editInput, name: event.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                  Network phone number
                  <Input
                    autoComplete="tel"
                    className="h-11 sm:h-10"
                    disabled={updateNetwork.isPending}
                    inputMode="tel"
                    maxLength={16}
                    placeholder="+8801234567890"
                    type="tel"
                    value={editInput.phone}
                    onChange={(event) => setEditInput({ ...editInput, phone: event.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                  Network language
                  <Input
                    className="h-11 sm:h-10"
                    disabled={updateNetwork.isPending}
                    maxLength={20}
                    required
                    value={editInput.default_locale}
                    onChange={(event) =>
                      setEditInput({ ...editInput, default_locale: event.target.value })
                    }
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                  Network timezone
                  <Input
                    className="h-11 sm:h-10"
                    disabled={updateNetwork.isPending}
                    maxLength={64}
                    required
                    value={editInput.default_timezone}
                    onChange={(event) =>
                      setEditInput({ ...editInput, default_timezone: event.target.value })
                    }
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                  Status
                  <select
                    className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
                    disabled={updateNetwork.isPending}
                    value={editInput.status}
                    onChange={(event) =>
                      setEditInput({
                        ...editInput,
                        status: event.target.value as UpdateNetworkInput['status'],
                      })
                    }
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
                <ParentNetworkPicker
                  disabled={updateNetwork.isPending}
                  excludeNetworkId={editingNetwork.id}
                  selectedName={editingNetwork.parent_network_name}
                  value={editInput.parent_network_id}
                  onChange={(parent_network_id, parentName) => {
                    setEditParentName(parentName);
                    setEditInput({ ...editInput, parent_network_id });
                  }}
                />
                {editInput.parent_network_id !== editingNetwork.parent_network_id && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 sm:col-span-2">
                    <p className="font-semibold">Hierarchy change</p>
                    <p className="mt-1">
                      {editingNetwork.parent_network_name ?? 'Top-level'} → {editParentName || 'Top-level'}
                    </p>
                    <p className="mt-1 text-xs leading-5">
                      Inherited roles, Profile fields, Member Types, packages, settings, and content will resolve from the new parent. The change is blocked when existing records depend on the current ancestry.
                    </p>
                  </div>
                )}
                {updateNetwork.error && (
                  <p
                    className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2"
                    role="alert"
                  >
                    {networkUpdateErrorMessage(updateNetwork.error)}
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button
                  className="h-11 sm:h-10"
                  disabled={updateNetwork.isPending}
                  type="button"
                  variant="outline"
                  onClick={closeEditDialog}
                >
                  Cancel
                </Button>
                <Button
                  className="h-11 sm:h-10"
                  disabled={updateNetwork.isPending}
                  type="submit"
                >
                  {updateNetwork.isPending ? 'Saving…' : 'Update network'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      {networks.isLoading ? (
        <LoadingState message="Loading networks…" />
      ) : networks.data?.items.length === 0 ? (
        <AdminListEmpty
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
        <AdminListTable className="min-w-[360px] md:min-w-[760px]">
            <caption className="sr-only">Networks and their primary Sites</caption>
            <AdminListTableHead>
              <NetworkTableColumns
                allSelected={allOnPageSelected}
                partiallySelected={someOnPageSelected}
                onSelectAll={(selected) => setSelectedNetworkIds(selected ? pageNetworkIds : [])}
              />
            </AdminListTableHead>
            <tbody>
              {networks.data?.items.map((network) => {
                const address = primarySiteAddress(network.primary_url);
                return (
                  <AdminListTableRow
                    key={network.id}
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
                    <td className="px-2 py-2 align-middle">
                      <span className="block break-words font-semibold text-[var(--text-primary)]">
                        {network.name}
                      </span>
                      <div className="flex min-h-5 flex-wrap items-center gap-x-1 text-xs">
                        <span className="text-[var(--text-secondary)]">
                          {network.parent_network_name
                            ? `Parent: ${network.parent_network_name}`
                            : 'Top-level Network'}
                        </span>
                        <span className="flex items-center gap-x-1 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <span aria-hidden="true">|</span>
                          <button
                            type="button"
                            className="text-[var(--teal-700)] hover:underline"
                            onClick={(event) => openEditDialog(network, event.currentTarget)}
                          >
                            Edit
                          </button>
                          {network.primary_url ? (
                            <>
                              <span aria-hidden="true">|</span>
                              <a
                                href={network.primary_url}
                                aria-label={`Visit ${network.name}`}
                                className="text-[var(--teal-700)] hover:underline"
                              >
                                Visit
                              </a>
                            </>
                          ) : null}
                        </span>
                      </div>
                    </td>
                    <td className="hidden break-words px-2 py-2 align-middle md:table-cell">
                      {network.primary_url ? (
                        <a
                          href={network.primary_url}
                          className="text-[var(--teal-700)] hover:underline"
                        >
                          {address.domain}
                        </a>
                      ) : (
                        <span className="text-red-700">Root Site unavailable</span>
                      )}
                    </td>
                    <td className="hidden break-words px-2 py-2 align-middle lg:table-cell">
                      {address.path}
                    </td>
                    <td className="px-2 py-2 text-center align-middle text-[var(--text-primary)]">
                      {network.site_count}
                    </td>
                    <td className="hidden px-2 py-2 text-center align-middle sm:table-cell">
                      {network.active_user_count}
                    </td>
                  </AdminListTableRow>
                );
              })}
            </tbody>
            <AdminListTableFoot>
              <NetworkTableColumns
                allSelected={allOnPageSelected}
                partiallySelected={someOnPageSelected}
                onSelectAll={(selected) => setSelectedNetworkIds(selected ? pageNetworkIds : [])}
              />
            </AdminListTableFoot>
        </AdminListTable>
      )}
      {networks.data && (
        <AdminListBottomControls
          actions={
            networks.data.items.length > 0 ? (
              <NetworkBulkActions
                action={bulkAction}
                selectedCount={selectedOnPage.length}
                onActionChange={setBulkAction}
                onApply={applyBulkAction}
              />
            ) : undefined
          }
        >
          <AdminListPagination
            label="Networks"
            embedded
            limit={networks.data.page.limit}
            offset={networks.data.page.offset}
            total={networks.data.page.total}
            onOffsetChange={(value) => {
              setOffset(value);
              setSelectedNetworkIds([]);
            }}
          />
        </AdminListBottomControls>
      )}
    </AdminWorkspace>
  );
}

function NetworkTableColumns({
  allSelected = false,
  partiallySelected = false,
  onSelectAll,
}: {
  allSelected?: boolean;
  partiallySelected?: boolean;
  onSelectAll?: (selected: boolean) => void;
}) {
  const selectable = Boolean(onSelectAll);
  return (
    <tr>
                <th className="w-10 px-1" scope="col">
                  <label className="grid min-h-11 place-items-center sm:min-h-9">
                    <span className="sr-only">Select all Networks on this page</span>
                    <input
                      ref={(input) => {
                        if (input) input.indeterminate = partiallySelected;
                      }}
                      aria-label="Select all Networks on this page"
                      checked={allSelected}
                      className="size-4 accent-[var(--teal-600)]"
                      disabled={!selectable}
                      type="checkbox"
                      onChange={(event) => onSelectAll?.(event.target.checked)}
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
  const deleteSite = useDeletePlatformSite();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [siteInput, setSiteInput] = useState(initialSiteInput);
  const [editingSite, setEditingSite] = useState<PlatformSite>();
  const [editInput, setEditInput] = useState<UpdateSiteInput>();
  const [deletingSite, setDeletingSite] = useState<PlatformSite>();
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

  const closeDeleteDialog = () => {
    if (deleteSite.isPending) return;
    setDeletingSite(undefined);
    deleteSite.reset();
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
      <AdminWorkspace
        title="Sites"
        description="Manage Site URLs and Network ownership."
        action={null}
      >
        <ErrorState
          title="Sites unavailable"
          onRetry={() => sites.refetch()}
        />
      </AdminWorkspace>
    );
  }

  return (
    <AdminWorkspace
      title="Sites"
      description="Manage Site URLs and Network ownership."
      help="A Site uses one canonical URL. Each Network keeps one permanent primary root Site; its experience and access remain configurable Site settings."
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
          className="max-w-3xl"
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
                Configure the Site and assign it to a Network.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-3.5 sm:grid-cols-2">
              <NetworkPicker
                disabled={createSite.isPending}
                value={siteInput.network_id}
                onChange={(network) =>
                  setSiteInput((current) => ({
                    ...current,
                    network_id: network?.id ?? '',
                    locale: network?.default_locale ?? initialSiteConfiguration.locale,
                    timezone: network?.default_timezone ?? initialSiteConfiguration.timezone,
                  }))
                }
              />
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">
                Status
                <select
                  className="h-11 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
                  disabled={createSite.isPending}
                  value={siteInput.status}
                  onChange={(event) => setSiteInput((current) => ({
                    ...current,
                    status: event.target.value as CreateSiteInput['status'],
                  }))}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
              <SiteConfigurationFields
                autoFocus
                disabled={createSite.isPending}
                value={siteInput}
                onChange={(configuration) => setSiteInput((current) => ({ ...current, ...configuration }))}
              />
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
            className="max-w-3xl"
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
                  Update {editingSite.name}&apos;s Site details and URL aliases.
                </DialogDescription>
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
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                  Status
                  <select
                    className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
                    disabled={updateSite.isPending || editingSite.primary}
                    value={editInput.status}
                    onChange={(event) =>
                      setEditInput({
                        ...editInput,
                        status: event.target.value as UpdateSiteInput['status'],
                      })
                    }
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
                        closeEditDialog();
                        setDeletingSite(editingSite);
                      }}
                    >
                      Delete Site…
                    </Button>
                  )}
                </div>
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

      <Dialog open={Boolean(deletingSite)} onOpenChange={(open) => !open && closeDeleteDialog()}>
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
              <Button disabled={deleteSite.isPending} type="button" variant="outline" onClick={closeDeleteDialog}>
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
        <LoadingState message="Loading sites…" />
      ) : sites.data?.items.length === 0 ? (
        <AdminListEmpty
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
          <AdminListTable className="min-w-[760px]">
            <caption className="sr-only">Sites, Network ownership, URLs, and status</caption>
            <AdminListTableHead>
              <tr>
                <th className="px-3 py-2" scope="col">Site</th>
                <th className="px-3 py-2" scope="col">Network</th>
                <th className="px-3 py-2" scope="col">Address</th>
                <th className="px-3 py-2" scope="col">Surface</th>
                <th className="px-3 py-2" scope="col">Status</th>
              </tr>
            </AdminListTableHead>
            <tbody>
              {sites.data?.items.map((site) => (
                <AdminListTableRow key={site.id}>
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
                  <td className="px-4 py-3">{site.primary ? 'Root Site · protected' : 'Website'}</td>
                  <td className="px-4 py-3 capitalize">{site.status}</td>
                </AdminListTableRow>
              ))}
            </tbody>
          </AdminListTable>
      )}
      {sites.data && (
        <AdminListPagination
          label="Sites"
          limit={sites.data.page.limit}
          offset={sites.data.page.offset}
          total={sites.data.page.total}
          onOffsetChange={setOffset}
        />
      )}
    </AdminWorkspace>
  );
}

function ParentNetworkPicker({
  disabled,
  excludeNetworkId,
  selectedName,
  value,
  onChange,
}: {
  disabled: boolean;
  excludeNetworkId?: string;
  selectedName?: string | null;
  value: string | null;
  onChange: (networkId: string | null, networkName: string) => void;
}) {
  const searchId = useId();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedNetworkName, setSelectedNetworkName] = useState(selectedName ?? '');
  const networks = usePlatformNetworks({ limit: 50, offset: 0, search, eligibleParentFor: excludeNetworkId });
  const choices = networks.data?.items ?? [];
  const selectedIsMissing = value !== null && !choices.some((network) => network.id === value);

  return (
    <div className="grid gap-2 text-sm font-semibold text-slate-700 sm:col-span-2">
      <span>Parent Network</span>
      <div className="flex gap-2" role="search">
        <label className="sr-only" htmlFor={searchId}>
          Search for a parent Network
        </label>
        <Input
          id={searchId}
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
        aria-label="Parent Network"
        className="h-11 w-full min-w-0 rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 sm:h-10"
        disabled={disabled || networks.isLoading || Boolean(networks.error)}
        value={value ?? ''}
        onChange={(event) => {
          const nextValue = event.target.value;
          setSelectedNetworkName(
            choices.find((network) => network.id === nextValue)?.name ?? '',
          );
          onChange(nextValue || null, choices.find((network) => network.id === nextValue)?.name ?? '');
        }}
      >
        <option value="">No parent (top-level)</option>
        {selectedIsMissing && (
          <option value={value ?? ''}>
            {selectedNetworkName || 'Selected parent Network'}
          </option>
        )}
        {choices.map((network) => (
          <option key={network.id} value={network.id}>
            {network.name}
          </option>
        ))}
      </select>
      <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">
        This places the Network in the hierarchy. Leave blank for a top-level Network.
      </span>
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
      {!networks.isLoading && !networks.error && search && choices.length === 0 && (
        <span className="text-xs font-normal text-[var(--text-secondary)]">
          No Networks match this search.
        </span>
      )}
      {networks.data && networks.data.page.total > networks.data.page.limit && (
        <span className="text-xs font-normal text-[var(--text-secondary)]">
          Showing the first {networks.data.page.limit} matches. Refine the search to find another
          Network.
        </span>
      )}
    </div>
  );
}

function NetworkPicker({
  disabled,
  value,
  onChange,
}: {
  disabled: boolean;
  value: string;
  onChange: (network: PlatformNetwork | undefined) => void;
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
          onChange(selected);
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
  const selectId = useId();
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <label className="sr-only" htmlFor={selectId}>
        Bulk action
      </label>
      <select
        id={selectId}
        className="h-11 min-w-0 border border-[var(--border-strong)] bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:h-8 sm:w-32"
        value={action}
        onChange={(event) => onActionChange(event.target.value)}
      >
        <option value="">Bulk actions</option>
        <option value="export">Export selected</option>
      </select>
      <Button
        className="h-11 rounded-none px-3 sm:h-8"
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

function startEditingSite(
  site: PlatformSite,
  setSite: React.Dispatch<React.SetStateAction<PlatformSite | undefined>>,
  setInput: React.Dispatch<React.SetStateAction<UpdateSiteInput | undefined>>,
) {
  setSite(site);
  setInput({
    name: site.name,
    url: site.url,
    url_aliases: site.url_aliases,
    status: site.status,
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
}
