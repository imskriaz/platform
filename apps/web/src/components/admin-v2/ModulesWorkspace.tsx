'use client';

import {
  ApiError,
  type AdminPackage,
  type AdminPackageListQuery,
  type AdminPackageScopeQuery,
  useAdminPackage,
  useAdminPackages,
  useApiInfo,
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
  Input,
  LoadingState,
} from '@alumnicommons/ui';
import { AlertTriangle, CheckCircle2, CircleOff, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminListEmpty } from './AdminList';
import { AdminScreenMeta } from './AdminScreenMeta';
import { moduleLifecycleAction } from './moduleLifecycleUI';

const PAGE_SIZE = 50;

type PackageType = AdminPackage['type'];
type PackageFilter = 'all' | 'enabled' | 'disabled' | 'unavailable';
type DesiredState = 'inherit' | 'enabled' | 'disabled';

const packageTypes: Array<{ type: PackageType; label: string }> = [
  { type: 'module', label: 'Modules' },
  { type: 'theme', label: 'Themes' },
  { type: 'language', label: 'Languages' },
];

type PackageScopeType = 'site' | 'network' | 'platform';
type PackageWorkspaceKind = 'modules' | 'packages';

export function ModulesWorkspace({
  scopeType,
  workspaceKind = 'modules',
}: {
  scopeType: PackageScopeType;
  workspaceKind?: PackageWorkspaceKind;
}) {
  const info = useApiInfo();
  const [packageType, setPackageType] = useState<PackageType>('module');
  const [filter, setFilter] = useState<PackageFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [pendingChange, setPendingChange] = useState<{
    item: AdminPackage;
    desiredState: DesiredState;
  } | null>(null);
  const [detailsKey, setDetailsKey] = useState('');
  const [notice, setNotice] = useState('');

  const [changeError, setChangeError] = useState('');
  const visiblePackageTypes = workspaceKind === 'packages'
    ? packageTypes
    : packageTypes.filter((item) => item.type === 'module');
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
    onSuccess: (item) => {
      setNotice(`${item.name} is now ${effectiveStateLabel(item).toLowerCase()} for this ${scopeType}.`);
      setPendingChange(null);
      setChangeError('');
    },
  });

  const scopeLabel = scopeType === 'platform'
    ? 'AlumniCommons Platform'
    : scopeType === 'network'
      ? info.data?.network_name || 'Current Network'
      : info.data?.site_name || 'Current Site';
  const total = packages.data?.page.total ?? 0;
  const pageEnd = Math.min(offset + PAGE_SIZE, total);

  function changeType(nextType: PackageType) {
    setPackageType(nextType);
    setFilter('all');
    setOffset(0);
    setNotice('');
  }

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

  return (
    <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5">
      <AdminScreenMeta
        help={scopeType === 'platform'
          ? 'Platform settings provide the default package state. A narrower scope may override only when the package contract allows it.'
          : scopeType === 'network'
            ? 'Network activation makes a module active on every Site in this Network. Sites cannot override it.'
            : 'Site activation applies only to this Site. Network-activated and Network-only modules are managed in Network Admin.'}
        options={
          <p>
            Technical package details are available from each row. General member pages never show
            implementation keys, versions, or dependency diagnostics.
          </p>
        }
      />
      <AdminPageHeader
        title={workspaceKind === 'packages'
          ? 'Platform Packages'
          : scopeType === 'platform'
            ? 'Platform Modules'
            : scopeType === 'network'
              ? 'Network Modules'
              : 'Site Modules'}
        description={workspaceKind === 'packages'
          ? `Manage the compiled package registry and Platform defaults for ${scopeLabel}.`
          : `Manage built-in capabilities for ${scopeLabel}.`}
      />

      <section
        className="mb-4 border border-[var(--border-strong)] bg-white px-3 py-2 shadow-sm"
        aria-label="Current administration scope"
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Managing {scopeType === 'platform' ? 'Platform' : scopeType === 'network' ? 'Network' : 'Site'}:{' '}
          <strong className="text-[var(--text-primary)]">{scopeLabel}</strong>
        </p>
      </section>

      {visiblePackageTypes.length > 1 && (
        <nav
          className="mb-3 flex flex-wrap gap-1 border-b border-[var(--border-strong)]"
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

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label="Package status filters">
          {(['all', 'enabled', 'disabled', 'unavailable'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={filter === item}
              className={`min-h-11 hover:underline sm:min-h-8 ${
                filter === item ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--teal-700)]'
              }`}
              onClick={() => {
                setFilter(item);
                setOffset(0);
              }}
            >
              {filterLabel(item)}
            </button>
          ))}
        </div>
        <form
          className="flex min-w-0 items-center gap-2"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchInput.trim());
            setOffset(0);
          }}
        >
          <label htmlFor="package-search" className="sr-only">
            Search {packageTypeLabel(packageType).toLowerCase()}
          </label>
          <Input
            id="package-search"
            className="h-11 min-w-0 flex-1 rounded-none sm:h-9 sm:w-56"
            maxLength={100}
            placeholder={`Search ${packageTypeLabel(packageType).toLowerCase()}`}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <Button type="submit" size="sm" variant="outline" className="rounded-none">
            Search
          </Button>
        </form>
      </div>

      <div className="min-h-6" aria-live="polite">
        {notice && (
          <p className="mb-3 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            {notice}
          </p>
        )}
      </div>

      {packages.isLoading ? (
        <LoadingState message={`Loading ${packageTypeLabel(packageType).toLowerCase()}…`} />
      ) : packages.error ? (
        <ErrorState title="Modules unavailable" onRetry={() => packages.refetch()} />
      ) : packages.data?.items.length === 0 ? (
        <AdminListEmpty
          title={emptyTitle(packageType, filter, search)}
          description="Availability comes from the built-in code deployed with AlumniCommons. There is no upload or marketplace step."
        />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {packages.data?.items.map((item) => (
              <PackageCard
                key={item.key}
                item={item}
                scopeType={scopeType}
                onChange={(desiredState) => setPendingChange({ item, desiredState })}
                onDetails={() => setDetailsKey(item.key)}
              />
            ))}
          </div>
          <div className="hidden overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm md:block">
            <table className="w-full min-w-[760px] table-fixed text-left text-sm">
              <caption className="sr-only">
                {packageTypeLabel(packageType)} and activation state for {scopeLabel}
              </caption>
              <thead className="border-b border-[var(--border-strong)] text-xs font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="w-[42%] px-4 py-2" scope="col">Package</th>
                  <th className="w-[18%] px-3 py-2" scope="col">State</th>
                  <th className="w-[22%] px-3 py-2" scope="col">Applied from</th>
                  <th className="w-[18%] px-3 py-2 text-right" scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {packages.data?.items.map((item) => (
                  <PackageRow
                    key={item.key}
                    item={item}
                    scopeType={scopeType}
                    onChange={(desiredState) => setPendingChange({ item, desiredState })}
                    onDetails={() => setDetailsKey(item.key)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {packages.data && total > 0 && (
        <nav className="mt-3 flex items-center justify-between gap-3 text-xs" aria-label="Package pages">
          <p className="text-[var(--text-secondary)]">
            {offset + 1}–{pageEnd} of {total}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pageEnd >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Next
            </Button>
          </div>
        </nav>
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
    </main>
  );
}

function PackageRow({
  item,
  scopeType,
  onChange,
  onDetails,
}: {
  item: AdminPackage;
  scopeType: PackageScopeType;
  onChange: (state: DesiredState) => void;
  onDetails: () => void;
}) {
  return (
    <tr className="border-t border-[var(--border)] align-top even:bg-slate-50/60 hover:bg-[var(--accent-subtle)]">
      <td className="px-4 py-3">
        <strong className="text-[var(--text-primary)]">{item.name}</strong>
        <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-[var(--text-secondary)]">{item.summary}</p>
        <button type="button" className="mt-1 min-h-8 text-xs text-[var(--teal-700)] hover:underline" onClick={onDetails}>
          View details
        </button>
      </td>
      <td className="px-3 py-3"><StateBadge item={item} /></td>
      <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">{sourceLabel(item, scopeType)}</td>
      <td className="px-3 py-3 text-right"><PackageActions item={item} scopeType={scopeType} onChange={onChange} /></td>
    </tr>
  );
}

function PackageCard({
  item,
  scopeType,
  onChange,
  onDetails,
}: {
  item: AdminPackage;
  scopeType: PackageScopeType;
  onChange: (state: DesiredState) => void;
  onDetails: () => void;
}) {
  return (
    <article className="border border-[var(--border-strong)] bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{item.name}</h2>
          <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{item.summary}</p>
        </div>
        <StateBadge item={item} />
      </div>
      <p className="mt-3 text-xs text-[var(--text-secondary)]">Applied from: {sourceLabel(item, scopeType)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-3">
        <PackageActions item={item} scopeType={scopeType} onChange={onChange} />
        <button type="button" className="min-h-11 px-1 text-xs text-[var(--teal-700)] hover:underline" onClick={onDetails}>
          View details
        </button>
      </div>
    </article>
  );
}

function PackageActions({ item, scopeType, onChange }: { item: AdminPackage; scopeType: PackageScopeType; onChange: (state: DesiredState) => void }) {
  const action = moduleLifecycleAction(item, scopeType);
  if (action.statusLabel) {
    return <span className={`text-xs ${action.statusLabel === 'Active across Network' ? 'font-medium text-emerald-800' : 'text-[var(--text-secondary)]'}`}>{action.statusLabel}</span>;
  }
  const desiredState = action.desiredState as 'enabled' | 'disabled';
  return (
    <div className="inline-flex flex-wrap justify-end gap-2">
      <Button
        type="button"
        size="sm"
        variant={desiredState === 'disabled' ? 'outline' : 'default'}
        disabled={action.disabled}
        title={action.disabled ? 'View details to resolve this package first.' : undefined}
        onClick={() => onChange(desiredState)}
      >
        {desiredState === 'disabled' ? 'Deactivate' : 'Activate'}
      </Button>
      {action.inheritAllowed && (
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange('inherit')}>
          Use inherited
        </Button>
      )}
    </div>
  );
}

function StateBadge({ item }: { item: AdminPackage }) {
  if (!item.available || item.blockers.some((blocker) => ['lifecycle_type_mismatch', 'dependency_inactive'].includes(blocker.code))) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
        <AlertTriangle size={13} aria-hidden="true" /> Attention
      </span>
    );
  }
  if (item.effective_state === 'enabled') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900">
        <CheckCircle2 size={13} aria-hidden="true" /> Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700">
      <CircleOff size={13} aria-hidden="true" /> Inactive
    </span>
  );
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
  return (
    <Dialog open={change !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{action} {change?.item.name}</DialogTitle>
          <DialogDescription>{change ? changeDescription(change.desiredState, scopeLabel) : ''}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {change?.item.dependencies.length ? (
            <div className="flex gap-2 border-l-4 border-sky-500 bg-sky-50 p-3 text-sm text-sky-950">
              <Info className="mt-0.5 shrink-0" size={17} aria-hidden="true" />
              <p>This package depends on {change.item.dependencies.map((dependency) => dependency.key).join(', ')}.</p>
            </div>
          ) : null}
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
            {pending ? 'Saving…' : action}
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
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {item.dependencies.map((dependency) => (
              <li key={dependency.key}><code>{dependency.key}</code> {dependency.version}</li>
            ))}
          </ul>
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
  if (!item.available || item.blockers.some((blocker) => ['lifecycle_type_mismatch', 'dependency_inactive'].includes(blocker.code))) return 'Needs attention';
  return item.effective_state === 'enabled' ? 'Active' : 'Inactive';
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
