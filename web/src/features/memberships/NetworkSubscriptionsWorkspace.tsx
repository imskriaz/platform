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
} from '@platform/ui';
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
import { formatMediumDate } from '@platform/ui/date-format';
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
import { useAdminLocale, useAdminTranslations } from '@/components/admin-v2/adminLocalization';

type SubscriptionFilter = 'all' | NetworkSubscriptionStatus;

export function PlatformNetworkSubscriptionsWorkspace({
  access,
  service,
}: {
  access: AdminWorkspaceAccess;
  service: NetworkSubscriptionAdminService;
}) {
  const __ = useAdminTranslations();
  const locale = useAdminLocale();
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
    (signal) => access.canView ? service.list({
      search,
      status: filter === 'all' ? undefined : filter,
      offset,
      limit: MEMBERSHIP_PAGE_SIZE,
    }, signal) : Promise.resolve({ items: [], total: 0 }),
    [service, access.canView, search, filter, offset],
  );
  const plans = useAdminResource((signal) => access.canView ? service.listPlans(signal) : Promise.resolve([]), [service, access.canView]);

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
      setNotice(__('{network} subscription updated.', { network: saved.networkName }));
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error(__('The subscription could not be updated.')));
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
      header: __('Network'),
      primary: true,
      headerClassName: 'w-[36%] px-4 py-2',
      className: 'px-4 py-2',
      render: (item) => (
        <>
          {access.canManage
            ? <AdminListPrimaryButton onClick={() => edit(item)}>{item.networkName}</AdminListPrimaryButton>
            : <strong>{item.networkName}</strong>}
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{renewalLabel(item, __, locale)}</p>
          {access.canManage && (
            <AdminListRowActions>
              <button type="button" className="text-[var(--link)]" onClick={() => edit(item)}>{__('Manage')}</button>
            </AdminListRowActions>
          )}
        </>
      ),
    },
    {
      key: 'plan',
      header: __('Plan'),
      headerClassName: 'w-[20%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => item.planName,
    },
    {
      key: 'status',
      header: __('Status'),
      headerClassName: 'w-[16%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => <SubscriptionStatus status={item.status} translate={__} />,
    },
    {
      key: 'usage',
      header: __('Usage'),
      headerClassName: 'w-[28%] px-3 py-2',
      className: 'px-3 py-2 text-xs text-[var(--text-secondary)]',
      render: (item) => (
        <>
          <span className="block">{item.siteUsage} {__(item.siteUsage === 1 ? 'Site' : 'Sites')}</span>
          <span className="mt-0.5 block">{item.userUsage} {__(item.userUsage === 1 ? 'User' : 'Users')}</span>
        </>
      ),
    },
  ];

  return (
    <AdminWorkspace
      title="Subscription"
      description="Manage the Platform plan each organization uses to operate its Network."
      help={__('A subscription belongs to the organization running a Network. It is separate from memberships that a Network offers to its users.')}
      searchControls={access.canView ? (
        <AdminListSearch label={__('Subscription')} value={searchInput} onChange={setSearchInput} onSearch={() => {
          setSearch(searchInput.trim());
          setOffset(0);
        }} />
      ) : undefined}
      filterControls={access.canView ? (
        <AdminListFilters label={__('Subscription status')}>
          {(['all', 'trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired'] as const).map((next) => (
            <button
              key={next}
              type="button"
              aria-pressed={filter === next}
              className={filter === next ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--link)] hover:underline'}
              onClick={() => {
                setFilter(next);
                setOffset(0);
              }}
            >
              {__(next === 'all' ? 'All' : statusLabel(next))}
            </button>
          ))}
        </AdminListFilters>
      ) : undefined}
      listControls={access.canView ? <AdminListToolbar label={__('Subscription')} total={list.data?.total} /> : undefined}
    >
      {!access.canView ? (
        <MembershipPermissionState scope="Platform" />
      ) : (
        <>
          <MembershipMutationNotice error={mutationError} success={notice} />
          {list.loading ? (
            <MembershipLoadingState label={__('Subscription')} />
          ) : list.error ? (
            <MembershipErrorState error={list.error} title={__('Subscription unavailable')} onRetry={list.reload} />
          ) : list.data?.items.length === 0 ? (
            <AdminListEmpty
              title={__(search || filter !== 'all' ? 'No subscriptions match this view' : 'No subscriptions yet')}
              description={__('Subscriptions appear after an organization obtains a Network.')}
            />
          ) : list.data ? (
            <>
              <AdminListTable
                listId="platform-network-subscriptions"
                caption={__('Organization subscriptions for Networks on this Platform')}
                items={list.data.items}
                getRowKey={(item) => item.networkId}
                columns={columns}
                className="min-w-[820px]"
                rowClassName="align-top"
              />
              <AdminListBottomControls>
                <AdminListPagination embedded label={__('Subscription')} limit={MEMBERSHIP_PAGE_SIZE} offset={offset} total={list.data.total} onOffsetChange={setOffset} />
              </AdminListBottomControls>
            </>
          ) : null}
        </>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && !saving && setEditing(null)}>
        <DialogContent closeDisabled={saving}>
          <DialogHeader>
            <DialogTitle>{__('Manage {network}', { network: editing?.networkName ?? '' })}</DialogTitle>
            <DialogDescription>{__('Review the plan and access state before applying this Platform-level change.')}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <MembershipMutationNotice error={editing ? mutationError : null} success="" />
            {plans.loading ? (
              <MembershipLoadingState label={__('Subscription plans')} />
            ) : plans.error ? (
              <MembershipErrorState error={plans.error} title={__('Subscription plans unavailable')} onRetry={plans.reload} />
            ) : (
              <div className="space-y-4">
                <label className="grid gap-1 text-[13px] font-semibold" htmlFor="network-subscription-plan">
                  {__('Plan')}
                  <select
                    id="network-subscription-plan"
                    className="h-11 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9"
                    disabled={statusChanged || Boolean(editing && editing.status !== 'active')}
                    value={planKey}
                    onChange={(event) => {
                      setPlanKey(event.target.value);
                      setCommandKey(crypto.randomUUID());
                    }}
                  >
                    <option value="">{__('Select a plan')}</option>
                    {plans.data?.map((plan) => <option key={plan.key} value={plan.key}>{plan.name}</option>)}
                  </select>
                  <span className="text-xs font-normal text-[var(--text-secondary)]">{plans.data?.find((plan) => plan.key === planKey)?.summary}</span>
                  {editing && editing.status !== 'active' && (
                    <span className="text-xs font-normal text-[var(--text-secondary)]">{__('Set this subscription to Active and save before changing its plan.')}</span>
                  )}
                </label>
                <label className="grid gap-1 text-[13px] font-semibold" htmlFor="network-subscription-status">
                  {__('Access state')}
                  <select
                    id="network-subscription-status"
                    className="h-11 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9"
                    disabled={planChanged}
                    value={status}
                    onChange={(event) => {
                      setStatus(event.target.value as NetworkSubscriptionStatus);
                      setCommandKey(crypto.randomUUID());
                    }}
                  >
                    {editing?.status === 'trialing' && <option value="trialing">{__('Trial')}</option>}
                    <option value="active">{__('Active')}</option>
                    <option value="past_due">{__('Payment due')}</option>
                    <option value="suspended">{__('Suspended')}</option>
                    <option value="cancelled">{__('Cancelled')}</option>
                    <option value="expired">{__('Expired')}</option>
                  </select>
                  {(status === 'suspended' || status === 'cancelled') && (
                    <span className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs font-normal text-[var(--warning)]">{__('People may lose access to Network features when this change takes effect.')}</span>
                  )}
                </label>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setEditing(null)}>{__('Cancel')}</Button>
            <Button disabled={saving || plans.loading || Boolean(plans.error) || !planKey || !changed || !commandKey} onClick={save}>{__(saving ? 'Saving…' : 'Save Subscription')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function SubscriptionStatus({ status, translate }: { status: NetworkSubscriptionStatus; translate: ReturnType<typeof useAdminTranslations> }) {
  const tone = status === 'active' ? 'positive' : ['trialing', 'past_due', 'suspended'].includes(status) ? 'warning' : 'neutral';
  return <StatusPill label={translate(statusLabel(status))} tone={tone} />;
}

function renewalLabel(item: NetworkSubscription, translate: ReturnType<typeof useAdminTranslations>, locale: string): string {
  if (!item.renewalAt) return translate('No renewal scheduled');
  return translate('Renews {date}', { date: formatMediumDate(item.renewalAt, '', locale) });
}
