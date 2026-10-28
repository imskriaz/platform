'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from '@platform/ui';
import { useEffect, useState } from 'react';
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
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import type { AdminWorkspaceAccess } from '@/components/admin-v2/adminWorkspaceTypes';
import { formatMediumDate } from '@platform/ui/date-format';
import { MEMBERSHIP_PAGE_SIZE, statusLabel } from './model';
import {
  MembershipErrorState,
  MembershipLoadingState,
  MembershipMutationNotice,
  MembershipPermissionState,
  StatusPill,
} from './MembershipWorkspaceStates';
import type {
  UserMembership,
  UserMembershipAdminService,
  UserMembershipChange,
  UserMembershipStatus,
} from './types';
import { useAdminResource } from '@/components/admin-v2/useAdminResource';

type MembershipFilter = 'all' | UserMembershipStatus;

export function NetworkUserMembershipsWorkspace({ access, service }: {
  access: AdminWorkspaceAccess;
  service: UserMembershipAdminService;
}) {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MembershipFilter>('all');
  const [draft, setDraft] = useState<UserMembershipChange | null>(null);
  const [source, setSource] = useState<UserMembershipChange | null>(null);
  const [selectedUserLabel, setSelectedUserLabel] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [planSearch, setPlanSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');

  const list = useAdminResource(
    (signal) => access.canView ? service.listMemberships({
      search,
      status: filter === 'all' ? undefined : filter,
      offset,
      limit: MEMBERSHIP_PAGE_SIZE,
    }, signal) : Promise.resolve({ items: [], total: 0 }),
    [service, access.canView, search, filter, offset],
  );
  const plans = useAdminResource(
    (signal) => access.canView ? service.listPlans({ search: planSearch, status: 'active', offset: 0, limit: 100 }, signal) : Promise.resolve({ items: [], total: 0 }),
    [service, access.canView, planSearch],
  );
  const userResults = useAdminResource(
    (signal) => access.canManage && draft && !draft.membershipId && userQuery.length >= 2
      ? service.searchUsers(userQuery, signal)
      : Promise.resolve([]),
    [service, access.canManage, Boolean(draft && !draft.membershipId), userQuery],
  );

  useEffect(() => {
    const next = userSearch.trim();
    if (next.length < 2) {
      setUserQuery('');
      return;
    }
    const timer = window.setTimeout(() => setUserQuery(next), 300);
    return () => window.clearTimeout(timer);
  }, [userSearch]);

  const dirty = Boolean(draft && (!source || !sameMembershipChange(draft, source)));

  function beginAssignment() {
    setMutationError(null);
    setSelectedUserLabel('');
    setUserSearch('');
    setUserQuery('');
    setPlanSearch('');
    const next: UserMembershipChange = {
      userId: '',
      planKey: plans.data?.items[0]?.key ?? '',
      status: 'active',
      commandKey: crypto.randomUUID(),
    };
    setSource(null);
    setDraft(next);
  }

  function editMembership(item: UserMembership) {
    setMutationError(null);
    setSelectedUserLabel(`${item.userName} · ${item.email}`);
    setUserSearch('');
    setUserQuery('');
    setPlanSearch('');
    const next: UserMembershipChange = {
      membershipId: item.id,
      userId: item.userId,
      planKey: item.planKey,
      status: item.status,
      commandKey: crypto.randomUUID(),
    };
    setSource(next);
    setDraft({ ...next });
  }

  function changeDraft(change: Partial<Pick<UserMembershipChange, 'userId' | 'planKey' | 'status'>>) {
    if (!draft) return;
    setMutationError(null);
    setDraft({ ...draft, ...change, commandKey: crypto.randomUUID() });
  }

  function closeDraft() {
    if (saving) return;
    if (dirty && !window.confirm('Discard your unsaved User Membership changes?')) return;
    setDraft(null);
    setSource(null);
  }

  async function saveMembership() {
    if (!draft || !draft.userId || !draft.planKey) return;
    setSaving(true);
    setMutationError(null);
    try {
      const saved = await service.saveMembership(draft);
      setDraft(null);
      setSource(null);
      setNotice(`${saved.userName}'s membership saved.`);
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The membership could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  const columns: AdminListColumn<UserMembership>[] = [
    {
      key: 'user',
      header: 'User',
      primary: true,
      headerClassName: 'w-[34%] px-4 py-2',
      className: 'px-4 py-2',
      render: (item) => (
        <>
          {access.canManage
            ? <AdminListPrimaryButton onClick={() => editMembership(item)}>{item.userName}</AdminListPrimaryButton>
            : <strong>{item.userName}</strong>}
          <span className="mt-0.5 block break-all text-xs text-[var(--text-secondary)]">{item.email}</span>
          {access.canManage && (
            <AdminListRowActions>
              <button type="button" className="text-[var(--link)]" onClick={() => editMembership(item)}>Manage</button>
            </AdminListRowActions>
          )}
        </>
      ),
    },
    {
      key: 'membership',
      header: 'Membership',
      headerClassName: 'w-[21%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => item.planName,
    },
    {
      key: 'status',
      header: 'Status',
      headerClassName: 'w-[15%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => <MembershipStatus status={item.status} />,
    },
    {
      key: 'role',
      header: 'Controlled role',
      headerClassName: 'w-[18%] px-3 py-2',
      className: 'px-3 py-2',
      render: (item) => <>{item.roleName}<span className="mt-0.5 block text-xs text-[var(--text-secondary)]">Set by membership</span></>,
    },
    {
      key: 'ends',
      header: 'Ends',
      headerClassName: 'w-[12%] px-3 py-2',
      className: 'px-3 py-2 text-xs text-[var(--text-secondary)]',
      render: (item) => dateLabel(item.expiresAt),
    },
  ];

  return (
    <AdminWorkspace
      title="User Memberships"
      description="Manage the memberships this Network provides to its users."
      help="A User Membership is separate from belonging to the Network. The selected membership controls its declared Network role and feature access while active."
      action={access.canManage ? <Button className="h-11 rounded-none sm:h-9" size="sm" disabled={plans.loading || Boolean(plans.error) || plans.data?.items.length === 0} onClick={beginAssignment}>Assign Membership</Button> : null}
      searchControls={access.canView ? <AdminListSearch label="User Memberships" value={searchInput} onChange={setSearchInput} onSearch={() => {
        setSearch(searchInput.trim());
        setOffset(0);
      }} /> : undefined}
      filterControls={access.canView ? (
        <AdminListFilters label="User Membership status">
          {(['all', 'pending', 'active', 'expired', 'cancelled'] as const).map((next) => (
            <button key={next} type="button" aria-pressed={filter === next} className={filter === next ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--link)] hover:underline'} onClick={() => {
              setFilter(next);
              setOffset(0);
            }}>{next === 'all' ? 'All' : statusLabel(next)}</button>
          ))}
        </AdminListFilters>
      ) : undefined}
      listControls={access.canView ? <AdminListToolbar label="User Memberships" total={list.data?.total} /> : undefined}
    >
      {!access.canView ? (
        <MembershipPermissionState scope="Network" />
      ) : (
        <>
          <MembershipMutationNotice error={mutationError} success={notice} />
          {list.loading ? (
            <MembershipLoadingState label="User Memberships" />
          ) : list.error ? (
            <MembershipErrorState error={list.error} title="User Memberships unavailable" onRetry={list.reload} />
          ) : plans.error ? (
            <MembershipErrorState error={plans.error} title="Membership plans unavailable" onRetry={plans.reload} />
          ) : list.data?.items.length === 0 ? (
            <AdminListEmpty
              title={search || filter !== 'all' ? 'No User Memberships match this view' : 'No User Memberships yet'}
              description={access.canManage
                ? plans.data?.items.length ? 'Assign an active plan to an eligible Network user.' : 'Create and activate a User Membership Plan first.'
                : 'No User Memberships are available for this Network.'}
              action={!search && filter === 'all' && access.canManage && Boolean(plans.data?.items.length)
                ? { label: 'Assign Membership', onClick: beginAssignment }
                : undefined}
            />
          ) : list.data ? (
            <>
              <AdminListTable
                listId="network-user-memberships"
                caption="User Memberships managed by this Network"
                items={list.data.items}
                getRowKey={(item) => item.id}
                columns={columns}
                className="min-w-[820px]"
                rowClassName="align-top"
              />
              <AdminListBottomControls>
                <AdminListPagination embedded label="User Memberships" limit={MEMBERSHIP_PAGE_SIZE} offset={offset} total={list.data.total} onOffsetChange={setOffset} />
              </AdminListBottomControls>
            </>
          ) : null}
        </>
      )}

      <Dialog open={draft !== null} onOpenChange={(open) => !open && closeDraft()}>
        <DialogContent closeDisabled={saving}>
          <DialogHeader>
            <DialogTitle>{draft?.membershipId ? 'Manage User Membership' : 'Assign Membership'}</DialogTitle>
            <DialogDescription>Eligibility is verified when this change is saved. The active plan then controls the user's declared role and entitlements.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <MembershipMutationNotice error={draft ? mutationError : null} success="" />
            {draft && (
              <div className="space-y-4">
                {draft.membershipId ? (
                  <div className="border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"><span className="block text-xs font-semibold text-[var(--text-secondary)]">Network user</span>{selectedUserLabel}</div>
                ) : (
                  <div>
                    <label className="grid gap-1 text-[13px] font-semibold" htmlFor="membership-user-search">
                      Find a Network user
                      <Input id="membership-user-search" className="h-11 rounded-none font-normal sm:h-9" autoComplete="off" placeholder="Search by name or email" value={userSearch} onChange={(event) => {
                        setUserSearch(event.target.value);
                        changeDraft({ userId: '' });
                        setSelectedUserLabel('');
                      }} />
                    </label>
                    {userSearch.trim().length > 0 && userSearch.trim().length < 2 && <p className="mt-1 text-xs text-[var(--text-secondary)]">Enter at least two characters.</p>}
                    {userResults.loading && userQuery.length >= 2 && <p className="mt-2 text-xs text-[var(--text-secondary)]" aria-live="polite">Searching Network users…</p>}
                    {userResults.error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">Users could not be loaded. Try the search again.</p>}
                    {userResults.data && userQuery.length >= 2 && (
                      <div className="mt-2 max-h-48 overflow-y-auto border border-[var(--border-strong)] bg-[var(--surface)]" role="listbox" aria-label="Network users">
                        {userResults.data.length === 0 ? <p className="p-3 text-xs text-[var(--text-secondary)]">No Network users match this search.</p> : userResults.data.map((user) => (
                          <button key={user.id} type="button" role="option" aria-selected={draft.userId === user.id} className={`block min-h-11 w-full border-t border-[var(--border)] px-3 py-2 text-left first:border-t-0 ${draft.userId === user.id ? 'bg-[var(--accent-subtle)]' : 'hover:bg-[var(--surface-2)]'}`} onClick={() => {
                            changeDraft({ userId: user.id });
                            setSelectedUserLabel(`${user.name} · ${user.email}`);
                          }}><strong className="block text-sm">{user.name}</strong><span className="block text-xs text-[var(--text-secondary)]">{user.email}</span></button>
                        ))}
                      </div>
                    )}
                    {selectedUserLabel && <p className="mt-2 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-xs" role="status">Selected {selectedUserLabel}</p>}
                  </div>
                )}
                <label className="grid gap-1 text-[13px] font-semibold" htmlFor="user-membership-plan">
                  Membership plan
                  {!draft.membershipId && (
                    <Input
                      aria-label="Search active membership plans"
                      className="h-11 rounded-none font-normal sm:h-9"
                      placeholder="Search plans"
                      value={planSearch}
                      onChange={(event) => setPlanSearch(event.target.value.trimStart())}
                    />
                  )}
                  <select
                    id="user-membership-plan"
                    className="h-11 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9"
                    disabled={Boolean(draft.membershipId && (draft.status !== 'active' || source?.status !== 'active'))}
                    value={draft.planKey}
                    onChange={(event) => changeDraft({ planKey: event.target.value })}
                  >
                    <option value="">Select a plan</option>
                    {draft.planKey && !plans.data?.items.some((plan) => plan.key === draft.planKey) && <option value={draft.planKey}>Current membership plan</option>}
                    {plans.data?.items.map((plan) => <option key={plan.key} value={plan.key}>{plan.name} · {plan.roleName}</option>)}
                  </select>
                  <span className="text-xs font-normal text-[var(--text-secondary)]">The selected plan controls the role and declared entitlements while active.</span>
                </label>
                <label className="grid gap-1 text-[13px] font-semibold" htmlFor="user-membership-status">
                  Status
                  <select
                    id="user-membership-status"
                    className="h-11 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9"
                    disabled={source?.status === 'pending' || Boolean(source && draft.planKey !== source.planKey)}
                    value={draft.status}
                    onChange={(event) => changeDraft({ status: event.target.value as UserMembershipStatus })}
                  >
                    {draft.membershipId && draft.status === 'pending' && <option value="pending">Pending</option>}
                    <option value="active">Active</option>
                    {draft.membershipId && <option value="expired">Expired</option>}
                    {draft.membershipId && <option value="cancelled">Cancelled</option>}
                  </select>
                  {source?.status === 'pending' && <span className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs font-normal text-[var(--warning)]">This pending record belongs to its issuing workflow and cannot be changed here.</span>}
                  {(draft.status === 'expired' || draft.status === 'cancelled') && <span className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs font-normal text-[var(--warning)]">Ending this membership removes its entitlements and applies the plan's declared exit role.</span>}
                </label>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={closeDraft}>Cancel</Button>
            <Button disabled={saving || !dirty || !draft?.userId || !draft.planKey || source?.status === 'pending'} onClick={saveMembership}>{saving ? 'Saving…' : 'Save Membership'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function sameMembershipChange(left: UserMembershipChange, right: UserMembershipChange): boolean {
  return left.membershipId === right.membershipId
    && left.userId === right.userId
    && left.planKey === right.planKey
    && left.status === right.status;
}

function MembershipStatus({ status }: { status: UserMembershipStatus }) {
  return <StatusPill label={statusLabel(status)} tone={status === 'active' ? 'positive' : status === 'pending' ? 'warning' : 'neutral'} />;
}

function dateLabel(value: string | null): string {
  return value ? formatMediumDate(value) : 'No scheduled end';
}
