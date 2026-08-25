'use client';

import {
  ApiError,
  type AdminPackage,
  type AdminPackageListQuery,
  type AdminPackageScopeQuery,
  type MarketplacePackage,
  useAdminPackage,
  useAdminPackages,
  useAdminEnvironment,
  useInstallPackageMarketplaceRelease,
  usePackageMarketplace,
  useUpdateAdminPackageState,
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
  LoadingState,
} from '@alumnicommons/ui';
import { AlertTriangle, Download, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdminListBottomControls,
  type AdminListColumn,
  AdminListEmpty,
  AdminListFilters,
  AdminListPagination,
  AdminListPrimaryAction,
  AdminListRowActions,
  AdminListSearch,
  AdminListTable,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import {
  dependenciesNeedingActivation,
  moduleLifecycleAction,
  packageDependencyState,
  type PackageDependencyState,
} from './moduleLifecycleUI';

const PAGE_SIZE = 50;
const MARKETPLACE_PAGE_SIZE = 20;

type PackageType = AdminPackage['type'];
type PackageFilter = 'all' | 'enabled' | 'disabled' | 'unavailable';
type DesiredState = 'inherit' | 'enabled' | 'disabled';

const packageTypes: Array<{ type: PackageType; label: string }> = [
  { type: 'module', label: 'Modules' },
  { type: 'theme', label: 'Themes' },
  { type: 'language', label: 'Languages' },
];

type PackageScopeType = 'site' | 'network' | 'platform';
export function PackagesWorkspace({ scopeType }: { scopeType: PackageScopeType }) {
  const environment = useAdminEnvironment();
  const [packageType, setPackageType] = useState<PackageType>('module');
  const [filter, setFilter] = useState<PackageFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<DesiredState | ''>('');
  const [bulkReview, setBulkReview] = useState<DesiredState | null>(null);
  const [pendingChange, setPendingChange] = useState<{
    item: AdminPackage;
    desiredState: DesiredState;
  } | null>(null);
  const [detailsKey, setDetailsKey] = useState('');
  const [notice, setNotice] = useState('');
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);

  const [changeError, setChangeError] = useState('');
  const visiblePackageTypes = packageTypes;
  const scopeQuery = useMemo<AdminPackageScopeQuery>(() => ({ scope_type: scopeType }), [scopeType]);
  const query = useMemo<AdminPackageListQuery>(
    () => ({
      ...scopeQuery,
      type: packageType,
      state: filter === 'enabled' || filter === 'disabled' ? filter : undefined,
      availability: filter === 'unavailable' ? 'unavailable' : undefined,
      search: search || undefined,
      limit: PAGE_SIZE,
      offset,
    }),
    [filter, offset, packageType, scopeQuery, search],
  );
  const packages = useAdminPackages(query);
  const packageDetails = useAdminPackage(detailsKey, scopeQuery, {
    enabled: detailsKey !== '',
  });
  const updateState = useUpdateAdminPackageState({
    onSuccess: async (item) => {
      await packages.refetch();
      setNotice(`${item.name} is now ${effectiveStateLabel(item).toLowerCase()} for this ${scopeType}.`);
      setPendingChange(null);
      setChangeError('');
    },
  });

  const scopeLabel = scopeType === 'platform'
    ? environment.data?.site_name || 'Platform'
    : scopeType === 'network'
      ? environment.data?.network_name || 'Current Network'
      : environment.data?.site_name || 'Current Site';
  const help = scopeType === 'platform'
    ? 'Platform settings provide the default package state. A narrower scope may override only when the package contract allows it.'
    : scopeType === 'network'
      ? 'Network package state applies across this Network when the compiled package supports Network scope.'
      : 'Site package state applies only to this Site. Network-managed packages remain controlled in Network Admin.';
  const total = packages.data?.page.total ?? 0;
  const selectedItems = packages.data?.items.filter((item) => selected.includes(item.key)) ?? [];
  const bulkItems = bulkReview
    ? selectedItems.filter((item) => packageSupportsBulkState(item, scopeType, bulkReview))
    : [];

  function changeType(nextType: PackageType) {
    setPackageType(nextType);
    setFilter('all');
    setOffset(0);
    setSelected([]);
    setBulkAction('');
    setNotice('');
  }

  async function applyBulkChange() {
    if (!bulkReview || bulkItems.length === 0) return;
    let completed = 0;
    try {
      for (const item of bulkItems) {
        await updateState.mutateAsync({
          packageKey: item.key,
          input: {
            scope: { scope_type: scopeType },
            desired_state: bulkReview,
            revision: item.revision,
          },
        });
        completed += 1;
      }
      setNotice(`${completed} ${completed === 1 ? 'package' : 'packages'} updated.`);
      setSelected([]);
      setBulkAction('');
      setBulkReview(null);
      setChangeError('');
      await packages.refetch();
    } catch (error) {
      await packages.refetch();
      setSelected(bulkItems.slice(completed).map((item) => item.key));
      setBulkReview(null);
      setNotice(completed > 0
        ? `${completed} ${completed === 1 ? 'package was' : 'packages were'} updated. The remaining selection was kept.`
        : 'No packages were changed.');
      setChangeError(stateChangeError(error instanceof Error ? error : new Error('unknown')));
    }
  }

  const bulkControls = (controlID: string) => (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={controlID}>Bulk actions</label>
      <select
        id={controlID}
        className="h-11 min-w-40 border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9"
        value={bulkAction}
        disabled={updateState.isPending}
        onChange={(event) => setBulkAction(event.target.value as DesiredState | '')}
      >
        <option value="">Bulk actions</option>
        <option value="enabled">Activate</option>
        <option value="disabled">Deactivate</option>
        <option value="inherit">Use inherited setting</option>
      </select>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="rounded-none"
        disabled={!bulkAction || !selectedItems.some((item) => bulkAction && packageSupportsBulkState(item, scopeType, bulkAction)) || updateState.isPending}
        onClick={() => {
          if (!bulkAction) return;
          setChangeError('');
          setBulkReview(bulkAction);
        }}
      >
        Apply
      </Button>
    </div>
  );

  async function applyChange() {
    if (!pendingChange) return;
    setChangeError('');
    try {
      await updateState.mutateAsync({
        packageKey: pendingChange.item.key,
        input: {
          scope: { scope_type: scopeType },
          desired_state: pendingChange.desiredState,
          revision: pendingChange.item.revision,
        },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'package_revision_conflict') {
        const refreshed = await packages.refetch();
        const freshItem = refreshed.data?.items.find((item) => item.key === pendingChange.item.key);
        if (freshItem) {
          setPendingChange({ item: freshItem, desiredState: pendingChange.desiredState });
        } else {
          setPendingChange(null);
          setNotice('The package state changed and no longer matches this view. The latest list is loaded.');
        }
        updateState.reset();
        if (freshItem) {
          setChangeError('The state changed while you were reviewing it. The latest state is loaded; review it and try again.');
        }
        return;
      }
      setChangeError(stateChangeError(error instanceof Error ? error : new Error('unknown')));
    }
  }

  const columns: Array<AdminListColumn<AdminPackage>> = [
    {
      key: 'package',
      header: 'Package',
      primary: true,
      headerClassName: 'w-[38%] px-4 py-2',
      className: 'px-4 py-3',
      render: (item) => (
        <>
          <AdminListPrimaryAction>
            <button type="button" onClick={() => setDetailsKey(item.key)}>{item.name}</button>
          </AdminListPrimaryAction>
          <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
            {effectiveStateLabel(item)} · {sourceLabel(item, scopeType)}
          </p>
          <PackageRequirementNotice item={item} />
          <AdminListRowActions>
            <button type="button" onClick={() => setDetailsKey(item.key)}>View details</button>
            <PackageActions
              item={item}
              scopeType={scopeType}
              onChange={(desiredState) => setPendingChange({ item, desiredState })}
            />
          </AdminListRowActions>
        </>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      headerClassName: 'w-[62%] px-3 py-2',
      className: 'px-3 py-3',
      render: (item) => (
        <div className="space-y-1.5">
          <p className="text-[13px] leading-5 text-[var(--text-primary)]">{item.summary}</p>
          <p className="text-xs text-[var(--text-secondary)]">
            Version {item.version || 'unavailable'} · Package key <code>{item.key}</code>
          </p>
          {item.dependencies.length > 0 && (
            <div className="flex flex-wrap items-start gap-x-1.5 text-xs">
              <span className="font-semibold">Requires:</span>
              <PackageDependencyList item={item} compact />
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <AdminWorkspace
      title={`${scopeType === 'platform' ? 'Platform' : scopeType === 'network' ? 'Network' : 'Site'} Packages`}
      description={`Manage packages available to ${scopeLabel}.`}
      help={`${help} Technical package details are available from each row.`}
      action={scopeType === 'platform' && packageType !== 'language' ? (
        <Button type="button" size="sm" onClick={() => setMarketplaceOpen(true)}>
          <Download size={15} aria-hidden="true" /> Add package
        </Button>
      ) : undefined}
      searchControls={
        <AdminListSearch
          label={packageTypeLabel(packageType)}
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
          }}
        />
      }
      filterControls={
        <>
          {visiblePackageTypes.length > 1 && (
            <nav
              className="mb-1.5 flex flex-wrap gap-1 border-b border-[var(--border-strong)]"
              aria-label="Package type"
            >
              {visiblePackageTypes.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  aria-pressed={packageType === item.type}
                  className={`min-h-11 border border-b-0 px-4 text-sm font-medium sm:min-h-9 ${
                    packageType === item.type
                      ? 'border-[var(--border-strong)] bg-white text-[var(--teal-700)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-white hover:text-[var(--teal-700)]'
                  }`}
                  onClick={() => changeType(item.type)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}
          <AdminListFilters label="Package status">
            {(['all', 'enabled', 'disabled', 'unavailable'] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={filter === item}
                className={filter === item
                  ? 'font-semibold text-[var(--text-primary)]'
                  : 'text-[var(--teal-700)] hover:underline'}
                onClick={() => {
                  setFilter(item);
                  setOffset(0);
                }}
              >
                {filterLabel(item)}
              </button>
            ))}
          </AdminListFilters>
        </>
      }
      listControls={
        <AdminListToolbar
          actions={bulkControls(`${scopeType}-packages-bulk-action-top`)}
          label={packageTypeLabel(packageType)}
          total={packages.data?.page.total}
        />
      }
    >

      {notice && (
        <p className="mb-2 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" aria-live="polite">
          {notice}
        </p>
      )}
      {changeError && !pendingChange && (
        <p className="mb-2 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{changeError}</p>
      )}

      {packages.isLoading ? (
        <LoadingState message={`Loading ${packageTypeLabel(packageType).toLowerCase()}…`} />
      ) : packages.error ? (
        <ErrorState title="Packages unavailable" onRetry={() => packages.refetch()} />
      ) : packages.data?.items.length === 0 ? (
        <AdminListEmpty
          title={emptyTitle(packageType, filter, search)}
          description="Availability comes from built-in code and exact releases installed from the central Marketplace."
        />
      ) : (
          <AdminListTable
            listId={`${scopeType}-${packageType}-packages`}
            caption={`${packageTypeLabel(packageType)}, descriptions, dependencies, and activation state for ${scopeLabel}`}
            items={packages.data?.items ?? []}
            getRowKey={(item) => item.key}
            columns={columns}
            selection={{
              selectedKeys: selected,
              onSelectionChange: (keys) => setSelected(keys.map(String)),
              getLabel: (item) => item.name,
              isDisabled: (item) => !packageHasBulkAction(item, scopeType),
            }}
            rowClassName={(item) => item.effective_state === 'enabled' ? 'package-row--active' : undefined}
            className="min-w-[760px]"
          />
      )}

      {packages.data && total > 0 && (
        <AdminListBottomControls actions={bulkControls(`${scopeType}-packages-bulk-action-bottom`)}>
          <AdminListPagination
            embedded
            label={packageTypeLabel(packageType)}
            limit={PAGE_SIZE}
            offset={offset}
            total={total}
            onOffsetChange={setOffset}
          />
        </AdminListBottomControls>
      )}

      <ChangeStateDialog
        change={pendingChange}
        scopeLabel={scopeLabel}
        pending={updateState.isPending}
        error={updateState.error}
        message={changeError}
        onCancel={() => {
          setPendingChange(null);
          updateState.reset();
          setChangeError('');
        }}
        onConfirm={applyChange}
      />
      <BulkStateDialog
        action={bulkReview}
        selectedCount={selectedItems.length}
        items={bulkItems}
        scopeLabel={scopeLabel}
        pending={updateState.isPending}
        onCancel={() => setBulkReview(null)}
        onConfirm={applyBulkChange}
      />

      <Dialog open={detailsKey !== ''} onOpenChange={(open) => !open && setDetailsKey('')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Package details</DialogTitle>
            <DialogDescription>Implementation and dependency information for administrators.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {packageDetails.isLoading ? (
              <LoadingState message="Loading details…" />
            ) : packageDetails.error || !packageDetails.data ? (
              <ErrorState title="Details unavailable" onRetry={() => packageDetails.refetch()} />
            ) : (
              <PackageDetails item={packageDetails.data} />
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDetailsKey('')}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PackageMarketplaceDialog
        key={packageType === 'theme' ? 'theme' : 'module'}
        open={marketplaceOpen}
        initialType={packageType === 'theme' ? 'theme' : 'module'}
        onClose={() => setMarketplaceOpen(false)}
        onInstalled={(item) => {
          setNotice(`${item.name} ${item.latest_version ?? ''} is staged. Restart the platform before activating it.`);
          setMarketplaceOpen(false);
        }}
      />
    </AdminWorkspace>
  );
}

function PackageMarketplaceDialog({
  open,
  initialType,
  onClose,
  onInstalled,
}: {
  open: boolean;
  initialType: 'module' | 'theme';
  onClose: () => void;
  onInstalled: (item: MarketplacePackage) => void;
}) {
  const [type, setType] = useState<'module' | 'theme'>(initialType);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [dialogState, setDialogState] = useState<
    { step: 'browse' } | { step: 'confirm'; item: MarketplacePackage }
  >({ step: 'browse' });
  const [installMessage, setInstallMessage] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const marketplace = usePackageMarketplace(
    { type, search: search || undefined, limit: MARKETPLACE_PAGE_SIZE, offset },
    open,
  );
  const install = useInstallPackageMarketplaceRelease();
  const installing = dialogState.step === 'confirm' ? dialogState.item : null;
  const total = marketplace.data?.page.total ?? 0;

  useEffect(() => {
    if (!open) return;
    if (dialogState.step === 'confirm') {
      confirmButtonRef.current?.focus();
      return;
    }
    searchInputRef.current?.focus();
  }, [dialogState.step, open]);

  function showConfirmation(item: MarketplacePackage) {
    install.reset();
    setInstallMessage('');
    setDialogState({ step: 'confirm', item });
  }

  function returnToBrowse() {
    install.reset();
    setInstallMessage('');
    setDialogState({ step: 'browse' });
  }

  function closeDialog() {
    if (install.isPending) return;
    setDialogState({ step: 'browse' });
    setInstallMessage('');
    install.reset();
    onClose();
  }

  async function installRelease() {
    if (!installing?.latest_release_id) return;
    setInstallMessage('');
    try {
      await install.mutateAsync({ slug: installing.slug, releaseId: installing.latest_release_id });
      const installed = installing;
      setDialogState({ step: 'browse' });
      onInstalled(installed);
    } catch {
      setInstallMessage('The release could not be installed. Check your connection and try again.');
    }
  }

  return (
      <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
        <DialogContent className="sm:max-w-3xl" closeDisabled={install.isPending}>
          <DialogHeader>
            <DialogTitle>{installing ? `Install ${installing.name}` : 'Add from Marketplace'}</DialogTitle>
            <DialogDescription>
              {installing
                ? 'The reviewed community ZIP will be verified and staged locally. A controlled restart is required before activation.'
                : 'Search reviewed releases hosted by market.alumnicommons.com.'}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {installing ? (
              <>
                <div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm leading-6 text-amber-950">
                  Community packages run code as part of the Platform. Modules can access the server runtime and its data. Install only releases from a publisher you trust.
                </div>
                {installMessage && (
                  <p className="mt-3 border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-900" role="alert">
                    {installMessage}
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="mb-3 flex gap-2 border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950">
                  <AlertTriangle className="mt-0.5 shrink-0" size={17} aria-hidden="true" />
                  <p>
                    Community packages are independently published. Review the publisher and package details before installing;
                    Marketplace review does not mean AlumniCommons or an external service endorses the package.
                  </p>
                </div>
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                  <label className="flex-1 text-xs font-medium text-[var(--text-secondary)]">
                    Search packages
                    <input
                      ref={searchInputRef}
                      className="mt-1 min-h-10 w-full rounded-md border border-[var(--border-strong)] bg-white px-3 text-sm text-[var(--text-primary)]"
                      value={searchInput}
                      onChange={(event) => setSearchInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          setSearch(searchInput.trim());
                          setOffset(0);
                        }
                      }}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <div className="inline-flex rounded-[2px] border border-[var(--border-strong)] bg-white p-0.5" role="group" aria-label="Marketplace package type">
                      {(['module', 'theme'] as const).map((item) => (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={type === item}
                          className={`min-h-9 rounded-[2px] px-3 text-sm font-medium ${type === item ? 'bg-[var(--teal-700)] text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'}`}
                          onClick={() => {
                            setType(item);
                            setOffset(0);
                          }}
                        >
                          {item === 'module' ? 'Modules' : 'Themes'}
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      onClick={() => {
                        setSearch(searchInput.trim());
                        setOffset(0);
                      }}
                    >
                      Search
                    </Button>
                  </div>
                </div>
                {marketplace.isLoading ? (
                  <LoadingState message="Searching Marketplace…" />
                ) : marketplace.error ? (
                  <ErrorState title="Marketplace unavailable" onRetry={() => marketplace.refetch()} />
                ) : marketplace.data?.items.length === 0 ? (
                  <p className="rounded-md border border-dashed border-[var(--border-strong)] p-6 text-center text-sm text-[var(--text-secondary)]">
                    No approved {type === 'module' ? 'modules' : 'themes'} match this search.
                  </p>
                ) : (
                  <>
                    <ul className="max-h-[50vh] divide-y divide-[var(--border-subtle)] overflow-y-auto border-y border-[var(--border-subtle)]">
                      {marketplace.data?.items.map((item) => (
                        <li key={item.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[var(--text-primary)]">{item.name}</p>
                            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{item.summary}</p>
                            <p className="mt-1 text-xs text-[var(--text-secondary)]">
                              {item.latest_version ? `Version ${item.latest_version}` : 'No approved release'} · by {item.owner_name}
                            </p>
                          </div>
                          <Button type="button" size="sm" disabled={!item.latest_release_id} onClick={() => showConfirmation(item)}>
                            Install
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <AdminListPagination
                      embedded
                      label="Marketplace packages"
                      limit={MARKETPLACE_PAGE_SIZE}
                      offset={offset}
                      total={total}
                      onOffsetChange={setOffset}
                    />
                  </>
                )}
              </>
            )}
          </DialogBody>
          <DialogFooter>
            {installing ? (
              <>
                <Button type="button" variant="outline" disabled={install.isPending} onClick={returnToBrowse}>Back</Button>
                <Button ref={confirmButtonRef} type="button" disabled={install.isPending} onClick={installRelease}>
                  {install.isPending ? 'Installing…' : 'Install release'}
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" onClick={closeDialog}>Close</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
  );
}

function PackageActions({ item, scopeType, onChange }: { item: AdminPackage; scopeType: PackageScopeType; onChange: (state: DesiredState) => void }) {
  const action = moduleLifecycleAction(item, scopeType);
  if (action.statusLabel) {
    return <span className={`text-xs ${action.statusLabel === 'Active across Network' ? 'font-medium text-emerald-800' : 'text-[var(--text-secondary)]'}`}>{action.statusLabel}</span>;
  }
  const desiredState = action.desiredState as 'enabled' | 'disabled';
  return (
    <>
      <button
        type="button"
        className={desiredState === 'disabled' ? 'text-red-700' : undefined}
        disabled={action.disabled}
        title={action.disabled ? packageActionBlockedReason(item) : undefined}
        onClick={() => onChange(desiredState)}
      >
        {desiredState === 'disabled' ? 'Deactivate' : 'Activate'}
      </button>
      {action.inheritAllowed && (
        <button type="button" onClick={() => onChange('inherit')}>
          Use inherited
        </button>
      )}
    </>
  );
}

function PackageDependencyList({ item, compact = false }: { item: AdminPackage; compact?: boolean }) {
  if (item.dependencies.length === 0) {
    return <span className="text-xs text-[var(--text-secondary)]">None</span>;
  }
  return (
    <ul className={compact ? 'space-y-1 text-xs' : 'mt-1 space-y-1.5 text-sm'} aria-label={`${item.name} dependencies`}>
      {item.dependencies.map((dependency) => {
        const state = packageDependencyState(item, dependency.key);
        return (
          <li key={dependency.key} className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <code className="break-all text-[var(--text-primary)]">{dependency.key}</code>
            <span className="text-[var(--text-secondary)]">{dependency.version}</span>
            <DependencyStateLabel state={state} />
          </li>
        );
      })}
    </ul>
  );
}

function BulkStateDialog({
  action,
  selectedCount,
  items,
  scopeLabel,
  pending,
  onCancel,
  onConfirm,
}: {
  action: DesiredState | null;
  selectedCount: number;
  items: AdminPackage[];
  scopeLabel: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const skipped = selectedCount - items.length;
  const label = action ? desiredStateLabel(action) : '';
  return (
    <Dialog open={action !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{label} selected packages?</DialogTitle>
          <DialogDescription>
            {action ? changeDescription(action, scopeLabel) : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="text-sm">
            {items.length} {items.length === 1 ? 'package is' : 'packages are'} ready for this action.
          </p>
          {skipped > 0 && (
            <p className="mt-2 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              {skipped} selected {skipped === 1 ? 'package already has' : 'packages already have'} this state or cannot use this action.
            </p>
          )}
          {items.some((item) => action === 'enabled' && dependenciesNeedingActivation(item).length > 0) && (
            <p className="mt-2 border-l-4 border-sky-500 bg-sky-50 px-3 py-2 text-sm text-sky-950">
              Required inactive dependencies will be activated with their selected packages.
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button>
          <Button
            type="button"
            variant={action === 'disabled' ? 'destructive' : 'default'}
            disabled={pending || items.length === 0}
            onClick={onConfirm}
          >
            {pending ? 'Saving…' : `${label} ${items.length} ${items.length === 1 ? 'package' : 'packages'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DependencyStateLabel({ state }: { state: PackageDependencyState }) {
  const label = state === 'active' ? 'Active' : state === 'needs_activation' ? 'Needs activation' : 'Unavailable';
  const className = state === 'active'
    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
    : state === 'needs_activation'
      ? 'border-amber-300 bg-amber-50 text-amber-950'
      : 'border-red-300 bg-red-50 text-red-900';
  return <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[11px] font-semibold ${className}`}>{label}</span>;
}

function PackageRequirementNotice({ item }: { item: AdminPackage }) {
  const missing = blockerPackageKeys(item, 'dependency_unavailable');
  const dependents = blockerPackageKeys(item, 'active_dependent');
  if (missing.length > 0) {
    return <p className="mt-1.5 text-xs font-medium text-amber-900">Install {formatPackageKeys(missing)} before activating this package.</p>;
  }
  if (dependents.length > 0 && item.effective_state === 'enabled') {
    return <p className="mt-1.5 text-xs font-medium text-amber-900">Deactivate {formatPackageKeys(dependents)} before deactivating this package.</p>;
  }
  return null;
}

function ChangeStateDialog({
  change,
  scopeLabel,
  pending,
  error,
  message,
  onCancel,
  onConfirm,
}: {
  change: { item: AdminPackage; desiredState: DesiredState } | null;
  scopeLabel: string;
  pending: boolean;
  error: Error | null;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const action = change ? desiredStateLabel(change.desiredState) : '';
  const coActivatedDependencies = change?.desiredState === 'enabled'
    ? dependenciesNeedingActivation(change.item)
    : [];
  return (
    <Dialog open={change !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{action} {change?.item.name}</DialogTitle>
          <DialogDescription>{change ? changeDescription(change.desiredState, scopeLabel) : ''}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {coActivatedDependencies.length > 0 ? (
            <div className="flex gap-2 border-l-4 border-sky-500 bg-sky-50 p-3 text-sm text-sky-950">
              <Info className="mt-0.5 shrink-0" size={17} aria-hidden="true" />
              <p>Activating {change?.item.name} will also activate {formatPackageKeys(coActivatedDependencies.map((dependency) => dependency.key))}.</p>
            </div>
          ) : null}
          {change?.item.dependencies.length ? <PackageDependencyList item={change.item} /> : null}
          {(message || error) && (
            <p className="mt-3 border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-900" role="alert">
              {message || (error ? stateChangeError(error) : '')}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button>
          <Button
            type="button"
            variant={change?.desiredState === 'disabled' ? 'destructive' : 'default'}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? 'Saving…' : coActivatedDependencies.length > 0 ? 'Activate package and dependencies' : action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PackageDetails({ item }: { item: AdminPackage }) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <h3 className="font-semibold text-[var(--text-primary)]">{item.name}</h3>
        <p className="mt-1 text-[var(--text-secondary)]">{item.summary}</p>
      </div>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-xs">
        <dt className="text-[var(--text-secondary)]">Package key</dt><dd className="break-all font-mono">{item.key}</dd>
        <dt className="text-[var(--text-secondary)]">Version</dt><dd>{item.version || 'Unavailable'}</dd>
        <dt className="text-[var(--text-secondary)]">Host contract</dt><dd>{item.host_api || 'Unavailable'}</dd>
        <dt className="text-[var(--text-secondary)]">Allowed scopes</dt><dd>{item.allowed_scopes.join(', ') || 'Unavailable'}</dd>
        <dt className="text-[var(--text-secondary)]">Selected setting</dt><dd>{desiredStateLabel(item.exact_state)}</dd>
      </dl>
      <section>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Dependencies</h4>
        {item.dependencies.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">No package dependencies.</p>
        ) : (
          <PackageDependencyList item={item} />
        )}
      </section>
      {item.blockers.length > 0 && (
        <section className="border-l-4 border-amber-500 bg-amber-50 p-3 text-amber-950">
          <h4 className="font-semibold">Lifecycle notes</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {item.blockers.map((blocker) => <li key={`${blocker.code}:${blocker.package_key || ''}`}>{blocker.message}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

function sourceLabel(item: AdminPackage, scopeType: PackageScopeType): string {
  if (!item.effective_source_scope) return 'Default inactive';
  if (item.effective_source_scope.scope_type === scopeType) {
    if (scopeType === 'platform') return 'This Platform';
    return scopeType === 'site' ? 'This Site' : 'This Network';
  }
  if (item.effective_source_scope.scope_type === 'platform') return 'Platform';
  if (item.effective_source_scope.scope_type === 'network') return 'Network';
  return 'Site';
}

function effectiveStateLabel(item: AdminPackage): string {
  if (!item.available || item.blockers.some((blocker) => ['lifecycle_type_mismatch', 'dependency_inactive', 'dependency_unavailable'].includes(blocker.code))) return 'Needs attention';
  return item.effective_state === 'enabled' ? 'Active' : 'Inactive';
}

function packageActionBlockedReason(item: AdminPackage): string {
  const missing = blockerPackageKeys(item, 'dependency_unavailable');
  if (missing.length > 0) return `Install ${formatPackageKeys(missing)} before activating this package.`;
  const dependents = blockerPackageKeys(item, 'active_dependent');
  if (dependents.length > 0) return `Deactivate ${formatPackageKeys(dependents)} first.`;
  return 'View details to resolve this package first.';
}

function packageHasBulkAction(item: AdminPackage, scopeType: PackageScopeType): boolean {
  const action = moduleLifecycleAction(item, scopeType);
  return (!action.statusLabel && !action.disabled && action.desiredState !== null) || action.inheritAllowed;
}

function packageSupportsBulkState(
  item: AdminPackage,
  scopeType: PackageScopeType,
  desiredState: DesiredState,
): boolean {
  const action = moduleLifecycleAction(item, scopeType);
  if (desiredState === 'inherit') return action.inheritAllowed;
  return !action.statusLabel && !action.disabled && action.desiredState === desiredState;
}

function blockerPackageKeys(item: AdminPackage, code: string): string[] {
  return item.blockers
    .filter((blocker) => blocker.code === code && blocker.package_key)
    .map((blocker) => blocker.package_key!);
}

function formatPackageKeys(keys: readonly string[]): string {
  if (keys.length === 1) return keys[0]!;
  if (keys.length === 2) return `${keys[0]} and ${keys[1]}`;
  return `${keys.slice(0, -1).join(', ')}, and ${keys.at(-1)}`;
}

function desiredStateLabel(state: DesiredState): string {
  if (state === 'enabled') return 'Activate';
  if (state === 'disabled') return 'Deactivate';
  return 'Use inherited setting';
}

function changeDescription(state: DesiredState, scopeLabel: string): string {
  if (state === 'enabled') return `Make this capability available for ${scopeLabel}.`;
  if (state === 'disabled') return `Turn off this capability for ${scopeLabel}. People may lose access to its features.`;
  return `Remove the local override for ${scopeLabel}. The nearest parent setting will apply.`;
}

function packageTypeLabel(type: PackageType): string {
  return packageTypes.find((item) => item.type === type)?.label || 'Packages';
}

function filterLabel(filter: PackageFilter): string {
  return { all: 'All', enabled: 'Active', disabled: 'Inactive', unavailable: 'Unavailable' }[filter];
}

function emptyTitle(type: PackageType, filter: PackageFilter, search: string): string {
  const label = packageTypeLabel(type).toLowerCase();
  if (search) return `No ${label} match your search`;
  if (filter !== 'all') return `No ${filterLabel(filter).toLowerCase()} ${label}`;
  return `No ${label} are built in yet`;
}

function stateChangeError(error: Error): string {
  if (error instanceof ApiError && error.status === 409) {
    return 'This setting changed or is blocked by another package. Reload the list and review the latest state.';
  }
  if (error instanceof ApiError && error.status === 403) {
    return 'Your administration access changed before this setting could be saved.';
  }
  return 'The setting could not be saved. Check the package details and try again.';
}
