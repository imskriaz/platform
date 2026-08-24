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
  AdminListEmpty,
  AdminListFilters,
  AdminListPagination,
  AdminListSearch,
  AdminListTable,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { MEMBERSHIP_PAGE_SIZE, statusLabel } from './model';
import {
  MembershipErrorState,
  MembershipLoadingState,
  MembershipMutationNotice,
  MembershipPermissionState,
  StatusPill,
} from './MembershipWorkspaceStates';
import type {
  AdminAccess,
  NetworkSubscription,
  NetworkSubscriptionAdminService,
  NetworkSubscriptionStatus,
} from './types';
import { useMembershipResource } from './useMembershipResource';

type SubscriptionFilter = 'all' | NetworkSubscriptionStatus;

export function PlatformNetworkSubscriptionsWorkspace({
  access,
  service,
}: {
  access: AdminAccess;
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

  const list = useMembershipResource(
    () => access.canView ? service.list({
      search,
      status: filter === 'all' ? undefined : filter,
      offset,
      limit: MEMBERSHIP_PAGE_SIZE,
    }) : Promise.resolve({ items: [], total: 0 }),
    [service, access.canView, search, filter, offset],
  );
  const plans = useMembershipResource(() => access.canView ? service.listPlans() : Promise.resolve([]), [service, access.canView]);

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
              <AdminListTable className="min-w-[820px]">
                <caption className="sr-only">Organization subscriptions for Networks on this Platform</caption>
                <AdminListTableHead>
                  <tr>
                    <th className="w-[30%] px-4 py-2" scope="col">Network</th>
                    <th className="w-[17%] px-3 py-2" scope="col">Plan</th>
                    <th className="w-[14%] px-3 py-2" scope="col">Status</th>
                    <th className="w-[25%] px-3 py-2" scope="col">Usage</th>
                    <th className="w-[14%] px-3 py-2 text-right" scope="col">Action</th>
                  </tr>
                </AdminListTableHead>
                <tbody>
                  {list.data.items.map((item) => (
                    <AdminListTableRow key={item.networkId} className="border-t border-[var(--border)] align-top">
                      <td className="px-4 py-2">
                        <strong>{item.networkName}</strong>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{renewalLabel(item)}</p>
                      </td>
                      <td className="px-3 py-2">{item.planName}</td>
                      <td className="px-3 py-2"><SubscriptionStatus status={item.status} /></td>
                      <td className="px-3 py-2 text-xs text-[var(--text-secondary)]">
                        <span className="block">{item.siteUsage} {item.siteUsage === 1 ? 'Site' : 'Sites'}</span>
                        <span className="mt-0.5 block">{item.userUsage} {item.userUsage === 1 ? 'User' : 'Users'}</span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {access.canManage ? (
                          <Button className="h-11 rounded-none sm:h-8" size="sm" variant="outline" onClick={() => edit(item)}>Manage</Button>
                        ) : <span className="text-xs text-[var(--text-secondary)]">View only</span>}
                      </td>
                    </AdminListTableRow>
                  ))}
                </tbody>
              </AdminListTable>
              <AdminListPagination label="Network Subscriptions" limit={MEMBERSHIP_PAGE_SIZE} offset={offset} total={list.data.total} onOffsetChange={setOffset} />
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
  return `Renews ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(item.renewalAt))}`;
}
