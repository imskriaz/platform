'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from '@alumnicommons/ui';
import { useState } from 'react';
import { AdminEditor, type AdminEditorPanelSpec } from '@/components/admin-v2/AdminEditor';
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
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { MembershipEligibilityEditor } from './MembershipEligibilityEditor';
import {
  emptyUserMembershipPlan,
  membershipPlanIsValid,
  MEMBERSHIP_PAGE_SIZE,
  normalizedKey,
  userMembershipPlanDraft,
} from './model';
import {
  MembershipErrorState,
  MembershipLoadingState,
  MembershipMutationNotice,
  MembershipPermissionState,
  StatusPill,
} from './MembershipWorkspaceStates';
import type {
  AdminAccess,
  EligibilityField,
  MembershipRoleOption,
  UserMembershipAdminService,
  UserMembershipPlan,
  UserMembershipPlanDraft,
  UserMembershipPlanStatus,
} from './types';
import { useMembershipResource } from './useMembershipResource';

type PlanFilter = 'all' | UserMembershipPlanStatus;

export function NetworkUserMembershipPlansWorkspace({ access, service }: {
  access: AdminAccess;
  service: UserMembershipAdminService;
}) {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PlanFilter>('all');
  const [draft, setDraft] = useState<UserMembershipPlanDraft | null>(null);
  const [source, setSource] = useState<UserMembershipPlanDraft | null>(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [removing, setRemoving] = useState<UserMembershipPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');

  const list = useMembershipResource(
    () => access.canView ? service.listPlans({
      search,
      status: filter === 'all' ? undefined : filter,
      offset,
      limit: MEMBERSHIP_PAGE_SIZE,
    }) : Promise.resolve({ items: [], total: 0 }),
    [service, access.canView, search, filter, offset],
  );
  const options = useMembershipResource(async () => {
    if (!access.canView) return { roles: [], fields: [] };
    return service.getPlanOptions();
  }, [service, access.canView]);

  const dirty = Boolean(draft && (!source || JSON.stringify(draft) !== JSON.stringify(source)));
  useUnsavedChanges(dirty && !saving, 'Discard your unsaved User Membership plan changes?');

  function createPlan() {
    const next = emptyUserMembershipPlan();
    const defaultRole = options.data?.roles[0]?.key ?? '';
    next.roleKey = defaultRole;
    next.expiryRoleKey = defaultRole;
    setMutationError(null);
    setSource(null);
    setDraft(next);
  }

  async function editPlan(item: UserMembershipPlan) {
    setMutationError(null);
    setEditorLoading(true);
    try {
      const latest = await service.getPlan(item.key);
      const next = userMembershipPlanDraft(latest);
      setSource(next);
      setDraft(structuredClone(next));
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The plan could not be loaded.'));
    } finally {
      setEditorLoading(false);
    }
  }

  async function savePlan() {
    if (!draft || !membershipPlanIsValid(draft)) return;
    setSaving(true);
    setMutationError(null);
    try {
      const saved = await service.savePlan({
        ...draft,
        key: normalizedKey(draft.key),
        name: draft.name.trim(),
        description: draft.description.trim(),
      });
      const next = userMembershipPlanDraft(saved);
      setSource(next);
      setDraft(structuredClone(next));
      setNotice(`${saved.name} saved.`);
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The plan could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  async function removePlan() {
    if (!removing) return;
    setSaving(true);
    setMutationError(null);
    try {
      await service.removePlan(removing.key, removing.revision);
      setNotice(`${removing.name} removed.`);
      setRemoving(null);
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The plan could not be removed.'));
    } finally {
      setSaving(false);
    }
  }

  function closePlan() {
    if (saving) return;
    if (dirty && !window.confirm('Discard your unsaved User Membership plan changes?')) return;
    setDraft(null);
    setSource(null);
  }

  if (draft) {
    return (
      <MembershipPlanEditor
        access={access}
        draft={draft}
        dirty={dirty}
        saving={saving}
        error={mutationError}
        options={options}
        onChange={(next) => {
          setMutationError(null);
          setDraft(next);
        }}
        onBack={closePlan}
        onSave={savePlan}
      />
    );
  }

  return (
    <AdminWorkspace
      title="User Membership Plans"
      description="Define the memberships this Network offers to its users."
      help="Eligibility is evaluated first. An active User Membership then controls the user's Network role assignment and declared entitlements."
      action={access.canManage ? <Button className="h-11 rounded-none sm:h-9" size="sm" disabled={options.loading || Boolean(options.error)} onClick={createPlan}>Add Membership Plan</Button> : null}
      searchControls={access.canView ? <AdminListSearch label="User Membership Plans" value={searchInput} onChange={setSearchInput} onSearch={() => {
        setSearch(searchInput.trim());
        setOffset(0);
      }} /> : undefined}
      filterControls={access.canView ? (
        <AdminListFilters label="User Membership Plan status">
          {(['all', 'draft', 'active', 'archived'] as const).map((next) => (
            <button key={next} type="button" aria-pressed={filter === next} className={filter === next ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--teal-700)] hover:underline'} onClick={() => {
              setFilter(next);
              setOffset(0);
            }}>{next === 'all' ? 'All' : planStatusLabel(next)}</button>
          ))}
        </AdminListFilters>
      ) : undefined}
      listControls={access.canView ? <AdminListToolbar label="User Membership Plans" total={list.data?.total} /> : undefined}
    >
      {!access.canView ? (
        <MembershipPermissionState scope="Network" />
      ) : (
        <>
          <MembershipMutationNotice error={mutationError} success={notice} />
          {editorLoading || list.loading ? (
            <MembershipLoadingState label="User Membership Plans" />
          ) : list.error ? (
            <MembershipErrorState error={list.error} title="User Membership Plans unavailable" onRetry={list.reload} />
          ) : options.error ? (
            <MembershipErrorState error={options.error} title="Membership settings unavailable" onRetry={options.reload} />
          ) : list.data?.items.length === 0 ? (
            <AdminListEmpty
              title={search || filter !== 'all' ? 'No plans match this view' : 'No User Membership Plans yet'}
              description={access.canManage ? 'Add a plan to define eligibility and its assigned role.' : 'No plans are available for this Network.'}
              action={!search && filter === 'all' && access.canManage ? { label: 'Add Membership Plan', onClick: createPlan } : undefined}
            />
          ) : list.data ? (
            <>
              <AdminListTable className="min-w-[840px]">
                <caption className="sr-only">User Membership Plans for this Network</caption>
                <AdminListTableHead>
                  <tr>
                    <th className="w-[29%] px-4 py-2" scope="col">Plan</th>
                    <th className="w-[13%] px-3 py-2" scope="col">Status</th>
                    <th className="w-[20%] px-3 py-2" scope="col">Membership role</th>
                    <th className="w-[18%] px-3 py-2" scope="col">Entitlements</th>
                    <th className="w-[10%] px-3 py-2 text-right" scope="col">Members</th>
                    <th className="w-[10%] px-3 py-2 text-right" scope="col">Action</th>
                  </tr>
                </AdminListTableHead>
                <tbody>
                  {list.data.items.map((item) => (
                    <AdminListTableRow key={item.key} className="border-t border-[var(--border)] align-top">
                      <td className="px-4 py-2">
                        <button type="button" className="font-semibold text-[var(--teal-700)] hover:underline" onClick={() => editPlan(item)}>{item.name}</button>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-[var(--text-secondary)]">{item.description || durationLabel(item.durationDays)}</p>
                      </td>
                      <td className="px-3 py-2"><StatusPill label={planStatusLabel(item.status)} tone={item.status === 'active' ? 'positive' : item.status === 'draft' ? 'warning' : 'neutral'} /></td>
                      <td className="px-3 py-2">
                        <span className="block">{item.roleName}</span>
                        <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">After end: {item.expiryRoleName}</span>
                      </td>
                      <td className="px-3 py-2 text-xs text-[var(--text-secondary)]">{item.entitlements.length
                        ? item.entitlements.map((entitlement) => entitlement.entitlement_key).join(', ')
                        : 'None'}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{item.activeMemberships}</td>
                      <td className="px-3 py-2 text-right">
                        {access.canManage ? (
                          <div className="inline-flex min-h-11 items-center gap-3 sm:min-h-8">
                            <button type="button" className="text-[var(--teal-700)] hover:underline" onClick={() => editPlan(item)}>Edit</button>
                            {item.activeMemberships === 0 && <button type="button" className="text-red-700 hover:underline" onClick={() => {
                              setMutationError(null);
                              setRemoving(item);
                            }}>Remove</button>}
                          </div>
                        ) : <span className="text-xs text-[var(--text-secondary)]">View only</span>}
                      </td>
                    </AdminListTableRow>
                  ))}
                </tbody>
              </AdminListTable>
              <AdminListPagination label="User Membership Plans" limit={MEMBERSHIP_PAGE_SIZE} offset={offset} total={list.data.total} onOffsetChange={setOffset} />
            </>
          ) : null}
        </>
      )}

      <Dialog open={removing !== null} onOpenChange={(open) => !open && !saving && setRemoving(null)}>
        <DialogContent closeDisabled={saving}>
          <DialogHeader><DialogTitle>Remove {removing?.name}</DialogTitle><DialogDescription>This removes the plan definition. Plans with current memberships must be kept or their memberships moved first.</DialogDescription></DialogHeader>
          <DialogBody><MembershipMutationNotice error={removing ? mutationError : null} success="" /></DialogBody>
          <DialogFooter><Button variant="outline" disabled={saving} onClick={() => setRemoving(null)}>Cancel</Button><Button variant="destructive" disabled={saving} onClick={removePlan}>{saving ? 'Removing…' : 'Remove Plan'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function MembershipPlanEditor({ access, draft, dirty, saving, error, options, onChange, onBack, onSave }: {
  access: AdminAccess;
  draft: UserMembershipPlanDraft;
  dirty: boolean;
  saving: boolean;
  error: Error | null;
  options: ReturnType<typeof useMembershipResource<{
    roles: MembershipRoleOption[];
    fields: EligibilityField[];
  }>>;
  onChange: (draft: UserMembershipPlanDraft) => void;
  onBack: () => void;
  onSave: () => void;
}) {
  const editing = Boolean(draft.revision);
  const panels: AdminEditorPanelSpec[] = [
    {
      id: 'membership-plan-details',
      title: 'Plan details',
      immovable: true,
      content: (
        <div className="space-y-4 p-3 sm:p-4">
          <label className="grid gap-1 text-[13px] font-semibold" htmlFor="user-membership-plan-name">
            Name
            <Input id="user-membership-plan-name" className="h-11 rounded-none font-normal sm:h-9" disabled={!access.canManage || saving} maxLength={120} value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value, key: editing ? draft.key : normalizedKey(event.target.value) })} />
          </label>
          <label className="grid gap-1 text-[13px] font-semibold" htmlFor="user-membership-plan-key">
            Key
            <Input id="user-membership-plan-key" className="h-11 rounded-none font-mono font-normal sm:h-9" disabled={editing || !access.canManage || saving} maxLength={80} value={draft.key} onChange={(event) => onChange({ ...draft, key: normalizedKey(event.target.value) })} />
            <span className="text-xs font-normal text-[var(--text-secondary)]">The key becomes permanent after this plan is created.</span>
          </label>
          <label className="grid gap-1 text-[13px] font-semibold" htmlFor="user-membership-plan-description">
            Description
            <textarea id="user-membership-plan-description" className="min-h-28 rounded-none border border-[var(--border-strong)] bg-white p-2 font-normal outline-none focus:ring-2 focus:ring-[var(--teal-600)]" disabled={!access.canManage || saving} maxLength={1000} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} />
          </label>
          <label className="grid gap-1 text-[13px] font-semibold" htmlFor="user-membership-plan-duration">
            Duration in days
            <Input id="user-membership-plan-duration" className="h-11 max-w-48 rounded-none font-normal sm:h-9" disabled={!access.canManage || saving} inputMode="numeric" min={1} type="number" value={draft.durationDays ?? ''} onChange={(event) => onChange({ ...draft, durationDays: event.target.value ? Number(event.target.value) : null })} />
            <span className="text-xs font-normal text-[var(--text-secondary)]">Leave empty for a membership with no scheduled expiry.</span>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-[13px]">
            <input type="checkbox" disabled={!access.canManage || saving} checked={draft.allowSelfEnrollment} onChange={(event) => onChange({ ...draft, allowSelfEnrollment: event.target.checked })} />
            Let eligible users enroll themselves
          </label>
        </div>
      ),
    },
    {
      id: 'membership-plan-eligibility',
      title: 'Eligibility',
      description: 'Profile facts and Member Type are checked before a user can take this membership. Membership-derived roles cannot be used here.',
      content: options.data
        ? <MembershipEligibilityEditor value={draft.eligibility} fields={options.data.fields} disabled={!access.canManage || saving} onChange={(eligibility) => onChange({ ...draft, eligibility })} />
        : <MembershipLoadingState label="Eligibility fields" />,
    },
    {
      id: 'membership-plan-effects',
      title: 'Role effect',
      region: 'sidebar',
      immovable: true,
      description: 'An active membership applies this role effect. It does not change the Role definition.',
      content: (
        <div className="space-y-4 p-3">
          <div className="border-l-4 border-[#72aee6] bg-[#f0f6fc] px-3 py-2 text-xs leading-5 text-slate-800">
            Eligible user → active membership → assigned role
          </div>
          <label className="grid gap-1 text-xs font-semibold" htmlFor="membership-role">
            Role while active
            <select id="membership-role" className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal sm:h-9" disabled={!access.canManage || saving} value={draft.roleKey} onChange={(event) => onChange({ ...draft, roleKey: event.target.value })}>
              <option value="">Select a role</option>
              {options.data?.roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold" htmlFor="membership-expiry-role">
            Role after membership ends
            <select id="membership-expiry-role" className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal sm:h-9" disabled={!access.canManage || saving} value={draft.expiryRoleKey} onChange={(event) => onChange({ ...draft, expiryRoleKey: event.target.value })}>
              <option value="">Select a role</option>
              {options.data?.roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
            </select>
          </label>
        </div>
      ),
    },
    {
      id: 'membership-plan-publishing',
      title: 'Publish',
      region: 'sidebar',
      immovable: true,
      content: (
        <div className="space-y-3 p-3">
          <label className="grid gap-1 text-xs font-semibold" htmlFor="membership-plan-status">
            Status
            <select id="membership-plan-status" className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal sm:h-9" disabled={!access.canManage || saving} value={draft.status} onChange={(event) => onChange({ ...draft, status: event.target.value as UserMembershipPlanStatus })}>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <p className="text-xs leading-5 text-[var(--text-secondary)]">Archived plans cannot receive new memberships. Existing membership lifecycle remains explicit.</p>
        </div>
      ),
    },
  ];

  return (
    <AdminWorkspace
      title={editing ? `Edit ${draft.name || 'Membership Plan'}` : 'Add Membership Plan'}
      description="Set eligibility first, then define the role the membership controls."
      help="Role assignment is membership-controlled while the membership is active. Ending the membership applies the declared exit role. Existing typed entitlements are preserved."
      action={(
        <div className="flex flex-wrap gap-2">
          <Button className="h-11 rounded-none sm:h-9" variant="outline" disabled={saving} onClick={onBack}>Back to Plans</Button>
          {access.canManage && <Button className="h-11 rounded-none sm:h-9" disabled={saving || !dirty || !membershipPlanIsValid(draft) || Boolean(options.error)} onClick={onSave}>{saving ? 'Saving…' : 'Save Plan'}</Button>}
        </div>
      )}
    >
      <MembershipMutationNotice error={error} success="" />
      {options.error ? <MembershipErrorState error={options.error} title="Membership settings unavailable" onRetry={options.reload} /> : <AdminEditor ariaLabel="User Membership Plan editor" panels={panels} />}
    </AdminWorkspace>
  );
}

function planStatusLabel(status: UserMembershipPlanStatus): string {
  return status === 'draft' ? 'Draft' : status === 'active' ? 'Active' : 'Archived';
}

function durationLabel(durationDays: number | null): string {
  return durationDays === null ? 'No scheduled expiry' : `${durationDays} day${durationDays === 1 ? '' : 's'}`;
}
