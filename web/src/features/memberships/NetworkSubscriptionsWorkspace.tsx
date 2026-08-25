'use client';

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@alumnicommons/ui';
import { useState } from 'react';
import {
  AdminListBottomControls,
  AdminListEmpty,
  AdminListFilters,
  AdminListPagination,
  AdminListPrimaryButton,
  AdminListRowActions,
  AdminListSearch,
  AdminListTable,
  AdminListToolbar,
  type AdminListColumn,
} from '@/components/admin-v2/AdminList';
import { formatMediumDate } from '@/lib/dateFormat';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import type { AdminWorkspaceAccess } from '@/components/admin-v2/adminWorkspaceTypes';
import { MEMBERSHIP_PAGE_SIZE, statusLabel } from './model';
import {
  MembershipErrorState,
  MembershipLoadingState,
  MembershipMutationNotice,
  MembershipPermissionState,
  StatusPill,
} from './MembershipWorkspaceStates';
import type {
  NetworkSubscription,
  NetworkSubscriptionAdminService,
  NetworkSubscriptionStatus,
} from './types';
import { useAdminResource } from '@/components/admin-v2/useAdminResource';

type SubscriptionFilter = 'all' | NetworkSubscriptionStatus;

export function PlatformNetworkSubscriptionsWorkspace({
  access,
  service,
}: {
  access: AdminWorkspaceAccess;
  service: NetworkSubscriptionAdminService;
}) {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SubscriptionFilter>('all');
  const [editing, setEditing] = useState<NetworkSubscription | null>(null);
  const [planKey, setPlanKey] = useState('');
  const [status, setStatus] = useState<NetworkSubscriptionStatus>('active');
  const [commandKey, setCommandKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');

  const list = useAdminResource(
    () => access.canView ? service.list({
      search,
      status: filter === 'all' ? undefined : filter,
      offset,
      limit: MEMBERSHIP_PAGE_SIZE,
    }) : Promise.resolve({ items: [], total: 0 }),
    [service, access.canView, search, filter, offset],
  );
  const plans = useAdminResource(() => access.canView ? service.listPlans() : Promise.resolve([]), [service, access.canView]);

  function edit(item: NetworkSubscription) {
    setMutationError(null);
    setEditing(item);
    setPlanKey(item.planKey);
    setStatus(item.status);
    setCommandKey(crypto.randomUUID());
  }

  async function save() {
    if (!editing || !planKey) return;
    setSaving(true);
    setMutationError(null);
    try {
      const saved = await service.update({
        networkId: editing.networkId,
        planKey,
        status,
        commandKey,
        current: editing,
      });
      setEditing(null);
      setNotice(`${saved.networkName} subscription updated.`);
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The subscription could not be updated.'));
    } finally {
      setSaving(false);
    }
  }

  const planChanged = Boolean(editing && planKey !== editing.planKey);
  const statusChanged = Boolean(editing && status !== editing.status);
  const changed = planChanged || statusChanged;

  const columns: AdminListColumn<NetworkSubscription>[] = [
    {
      key: 'network',
      header: 'Network',
      primary: true,
      headerClassName: 'w-[36%] px-4 py-2',
      className: 'px-4 py-2',
      render: (item) => (
        <>
          {access.canManage
            ? <AdminListPrimaryButton onClick={() => edit(item)}>{item.networkName}</AdminListPrimaryButton>
            : <strong>{item.networkName}</strong>}
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{renewalLabel(item)}</p>
          {access.canManage && (
            <AdminListRowActions>
              <button type="button" className="text-[var(--teal-700)]" onClick={() => edit(item)}>Manage</button>
            </AdminListRowActions>
          )}
        </>
      ),
    },
    {
      key: 'plan',
      header: 'Plan',
      headerClassName: 'w-[20%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => item.planName,
    },
    {
      key: 'status',
      header: 'Status',
      headerClassName: 'w-[16%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => <SubscriptionStatus status={item.status} />,
    },
    {
      key: 'usage',
      header: 'Usage',
      headerClassName: 'w-[28%] px-3 py-2',
      className: 'px-3 py-2 text-xs text-[var(--text-secondary)]',
      render: (item) => (
        <>
          <span className="block">{item.siteUsage} {item.siteUsage === 1 ? 'Site' : 'Sites'}</span>
          <span className="mt-0.5 block">{item.userUsage} {item.userUsage === 1 ? 'User' : 'Users'}</span>
        </>
      ),
    },
  ];

  return (
    <AdminWorkspace
      title="Network Subscriptions"
      description="Manage the Platform plan each organization uses to operate its Network."
      help="A Network Subscription belongs to the organization running a Network. It is separate from memberships that a Network offers to its users."
      searchControls={access.canView ? (
        <AdminListSearch label="Network Subscriptions" value={searchInput} onChange={setSearchInput} onSearch={() => {
          setSearch(searchInput.trim());
          setOffset(0);
        }} />
      ) : undefined}
      filterControls={access.canView ? (
        <AdminListFilters label="Network Subscription status">
          {(['all', 'trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired'] as const).map((next) => (
            <button
              key={next}
              type="button"
              aria-pressed={filter === next}
              className={filter === next ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--teal-700)] hover:underline'}
              onClick={() => {
                setFilter(next);
                setOffset(0);
              }}
            >
              {next === 'all' ? 'All' : statusLabel(next)}
            </button>
          ))}
        </AdminListFilters>
      ) : undefined}
      listControls={access.canView ? <AdminListToolbar label="Network Subscriptions" total={list.data?.total} /> : undefined}
    >
      {!access.canView ? (
        <MembershipPermissionState scope="Platform" />
      ) : (
        <>
          <MembershipMutationNotice error={mutationError} success={notice} />
          {list.loading ? (
            <MembershipLoadingState label="Network Subscriptions" />
          ) : list.error ? (
            <MembershipErrorState error={list.error} title="Network Subscriptions unavailable" onRetry={list.reload} />
          ) : list.data?.items.length === 0 ? (
            <AdminListEmpty
              title={search || filter !== 'all' ? 'No Network Subscriptions match this view' : 'No Network Subscriptions yet'}
              description="Subscriptions appear after an organization obtains a Network."
            />
          ) : list.data ? (
            <>
              <AdminListTable
                listId="platform-network-subscriptions"
                caption="Organization subscriptions for Networks on this Platform"
                items={list.data.items}
                getRowKey={(item) => item.networkId}
                columns={columns}
                className="min-w-[820px]"
                rowClassName="align-top"
              />
              <AdminListBottomControls>
                <AdminListPagination embedded label="Network Subscriptions" limit={MEMBERSHIP_PAGE_SIZE} offset={offset} total={list.data.total} onOffsetChange={setOffset} />
              </AdminListBottomControls>
            </>
          ) : null}
        </>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && !saving && setEditing(null)}>
        <DialogContent closeDisabled={saving}>
          <DialogHeader>
            <DialogTitle>Manage {editing?.networkName}</DialogTitle>
            <DialogDescription>Review the plan and access state before applying this Platform-level change.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <MembershipMutationNotice error={editing ? mutationError : null} success="" />
            {plans.loading ? (
              <MembershipLoadingState label="Subscription plans" />
            ) : plans.error ? (
              <MembershipErrorState error={plans.error} title="Subscription plans unavailable" onRetry={plans.reload} />
            ) : (
              <div className="space-y-4">
                <label className="grid gap-1 text-[13px] font-semibold" htmlFor="network-subscription-plan">
                  Plan
                  <select
                    id="network-subscription-plan"
                    className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal sm:h-9"
                    disabled={statusChanged || Boolean(editing && editing.status !== 'active')}
                    value={planKey}
                    onChange={(event) => {
                      setPlanKey(event.target.value);
                      setCommandKey(crypto.randomUUID());
                    }}
                  >
                    <option value="">Select a plan</option>
                    {plans.data?.map((plan) => <option key={plan.key} value={plan.key}>{plan.name}</option>)}
                  </select>
                  <span className="text-xs font-normal text-[var(--text-secondary)]">{plans.data?.find((plan) => plan.key === planKey)?.summary}</span>
                  {editing && editing.status !== 'active' && (
                    <span className="text-xs font-normal text-[var(--text-secondary)]">Set this subscription to Active and save before changing its plan.</span>
                  )}
                </label>
                <label className="grid gap-1 text-[13px] font-semibold" htmlFor="network-subscription-status">
                  Access state
                  <select
                    id="network-subscription-status"
                    className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal sm:h-9"
                    disabled={planChanged}
                    value={status}
                    onChange={(event) => {
                      setStatus(event.target.value as NetworkSubscriptionStatus);
                      setCommandKey(crypto.randomUUID());
                    }}
                  >
                    {editing?.status === 'trialing' && <option value="trialing">Trial</option>}
                    <option value="active">Active</option>
                    <option value="past_due">Payment due</option>
                    <option value="suspended">Suspended</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="expired">Expired</option>
                  </select>
                  {(status === 'suspended' || status === 'cancelled') && (
                    <span className="border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-xs font-normal text-amber-950">People may lose access to Network features when this change takes effect.</span>
                  )}
                </label>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={saving || plans.loading || Boolean(plans.error) || !planKey || !changed || !commandKey} onClick={save}>{saving ? 'Saving…' : 'Save Subscription'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function SubscriptionStatus({ status }: { status: NetworkSubscriptionStatus }) {
  const tone = status === 'active' ? 'positive' : ['trialing', 'past_due', 'suspended'].includes(status) ? 'warning' : 'neutral';
  return <StatusPill label={statusLabel(status)} tone={tone} />;
}

function renewalLabel(item: NetworkSubscription): string {
  if (!item.renewalAt) return 'No renewal scheduled';
  return `Renews ${formatMediumDate(item.renewalAt)}`;
}
