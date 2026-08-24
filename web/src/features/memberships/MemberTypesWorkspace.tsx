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
  Input,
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
import {
  automaticPlural,
  emptyMemberType,
  memberTypeDraft,
  memberTypeIsValid,
  MEMBERSHIP_PAGE_SIZE,
  normalizedKey,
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
  MemberType,
  MemberTypeAdminService,
  MemberTypeDraft,
  MemberTypeScope,
  MemberTypeStatus,
} from './types';
import { useMembershipResource } from './useMembershipResource';

type MemberTypeFilter = 'all' | MemberTypeStatus;

export function PlatformMemberTypesWorkspace(props: Omit<MemberTypesWorkspaceProps, 'scope'>) {
  return <MemberTypesWorkspace {...props} scope="platform" />;
}

export function NetworkMemberTypesWorkspace(props: Omit<MemberTypesWorkspaceProps, 'scope'>) {
  return <MemberTypesWorkspace {...props} scope="network" />;
}

type MemberTypesWorkspaceProps = {
  scope: MemberTypeScope;
  access: AdminAccess;
  service: MemberTypeAdminService;
};

export function MemberTypesWorkspace({ scope, access, service }: MemberTypesWorkspaceProps) {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MemberTypeFilter>('all');
  const [draft, setDraft] = useState<MemberTypeDraft | null>(null);
  const [removing, setRemoving] = useState<MemberType | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');
  const list = useMembershipResource(
    () => access.canView ? service.list(scope, {
      search,
      status: filter === 'all' ? undefined : filter,
      offset,
      limit: MEMBERSHIP_PAGE_SIZE,
    }) : Promise.resolve({ items: [], total: 0 }),
    [service, scope, access.canView, search, filter, offset],
  );

  const scopeLabel = scope === 'platform' ? 'Platform' : 'Network';

  async function save() {
    if (!draft || !memberTypeIsValid(draft)) return;
    setSaving(true);
    setMutationError(null);
    try {
      const saved = await service.save(scope, {
        ...draft,
        key: normalizedKey(draft.key),
        name: draft.name.trim(),
        pluralName: draft.pluralName.trim(),
        description: draft.description.trim(),
      });
      setDraft(null);
      setNotice(`${saved.name} saved.`);
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The member type could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setSaving(true);
    setMutationError(null);
    try {
      await service.remove(scope, removing.key, removing.revision);
      setNotice(`${removing.name} removed.`);
      setRemoving(null);
      list.reload();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error('The member type could not be removed.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminWorkspace
      title={`${scopeLabel} Member Types`}
      description={scope === 'platform'
        ? 'Define the member classifications Networks can use.'
        : 'Choose how this Network classifies its members.'}
      help={scope === 'platform'
        ? 'Member Types classify people. They do not grant permissions or features.'
        : 'Platform types are inherited. Network overrides change presentation and availability only for this Network.'}
      action={access.canManage ? (
        <Button className="h-11 rounded-none sm:h-9" size="sm" onClick={() => {
          setMutationError(null);
          setDraft(emptyMemberType());
        }}>
          Add Member Type
        </Button>
      ) : null}
      searchControls={access.canView ? (
        <AdminListSearch
          label="Member Types"
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
          }}
        />
      ) : undefined}
      filterControls={access.canView ? (
        <AdminListFilters label="Member Type status">
          {(['all', 'active', 'inactive'] as const).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={filter === status}
              className={filter === status ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--teal-700)] hover:underline'}
              onClick={() => {
                setFilter(status);
                setOffset(0);
              }}
            >
              {status === 'all' ? 'All' : status === 'active' ? 'Active' : 'Inactive'}
            </button>
          ))}
        </AdminListFilters>
      ) : undefined}
      listControls={access.canView ? <AdminListToolbar label="Member Types" total={list.data?.total} /> : undefined}
    >
      {!access.canView ? (
        <MembershipPermissionState scope={scopeLabel} />
      ) : (
        <>
          <MembershipMutationNotice error={mutationError} success={notice} />
          {list.loading ? (
            <MembershipLoadingState label="Member Types" />
          ) : list.error ? (
            <MembershipErrorState error={list.error} title="Member Types unavailable" onRetry={list.reload} />
          ) : list.data?.items.length === 0 ? (
            <AdminListEmpty
              title={search || filter !== 'all' ? 'No Member Types match this view' : 'No Member Types yet'}
              description={access.canManage
                ? 'Add the first classification or change the current filters.'
                : 'No classifications are available for this scope.'}
              action={!search && filter === 'all' && access.canManage
                ? { label: 'Add Member Type', onClick: () => setDraft(emptyMemberType()) }
                : undefined}
            />
          ) : list.data ? (
            <>
                <AdminListTable className="min-w-[820px]">
                <caption className="sr-only">Member Types available at {scopeLabel} scope</caption>
                <AdminListTableHead>
                  <tr>
                    <th className="w-[30%] px-4 py-2" scope="col">Member Type</th>
                    <th className="w-[13%] px-3 py-2" scope="col">Status</th>
                    <th className="w-[16%] px-3 py-2" scope="col">Applied from</th>
                    <th className="w-[15%] px-3 py-2" scope="col">Directory</th>
                    <th className="w-[10%] px-3 py-2 text-right" scope="col">Members</th>
                    <th className="w-[16%] px-3 py-2 text-right" scope="col">Action</th>
                  </tr>
                </AdminListTableHead>
                <tbody>
                  {list.data.items.map((item) => (
                    <AdminListTableRow key={`${item.source}:${item.key}`} className="border-t border-[var(--border)] align-top">
                      <td className="px-4 py-2">
                        <strong className="text-[var(--text-primary)]">{item.name}</strong>
                        <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">{item.description || item.pluralName}</p>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs">
                          {item.isDefault && <span className="font-medium text-[var(--text-primary)]">Default</span>}
                          {item.selfSelectable && <span className="text-[var(--text-secondary)]">Available at registration</span>}
                        </div>
                      </td>
                      <td className="px-3 py-2"><StatusPill label={item.status === 'active' ? 'Active' : 'Inactive'} tone={item.status === 'active' ? 'positive' : 'neutral'} /></td>
                      <td className="px-3 py-2 text-[var(--text-secondary)]">{item.source === 'platform' ? 'Platform' : 'This Network'}</td>
                      <td className="px-3 py-2 text-xs text-[var(--text-secondary)]">
                        {item.directoryVisibility === 'hidden'
                          ? 'Hidden'
                          : item.directoryFilterable ? 'Visible and filterable' : 'Visible'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{item.assignedUsers}</td>
                      <td className="px-3 py-2 text-right">
                        {access.canManage ? (
                          <div className="inline-flex min-h-11 items-center gap-3 sm:min-h-8">
                            <button type="button" className="text-[var(--teal-700)] hover:underline" onClick={() => {
                              setMutationError(null);
                              setDraft(memberTypeDraft(item));
                            }}>{scope === 'network' && item.source === 'platform' ? 'Override' : 'Edit'}</button>
                            {item.source === scope && !item.isDefault && (
                              <button type="button" className="text-red-700 hover:underline" onClick={() => {
                                setMutationError(null);
                                setRemoving(item);
                              }}>Remove</button>
                            )}
                          </div>
                        ) : <span className="text-xs text-[var(--text-secondary)]">View only</span>}
                      </td>
                    </AdminListTableRow>
                  ))}
                </tbody>
              </AdminListTable>
              <AdminListPagination
                label="Member Types"
                limit={MEMBERSHIP_PAGE_SIZE}
                offset={offset}
                total={list.data.total}
                onOffsetChange={setOffset}
              />
            </>
          ) : null}
        </>
      )}

      <MemberTypeDialog
        draft={draft}
        scope={scope}
        pending={saving}
        error={draft ? mutationError : null}
        onChange={setDraft}
        onCancel={() => setDraft(null)}
        onSave={save}
      />
      <Dialog open={removing !== null} onOpenChange={(open) => !open && !saving && setRemoving(null)}>
        <DialogContent closeDisabled={saving}>
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}</DialogTitle>
            <DialogDescription>
              The type can be removed only when it is not the default and no members still use it.
            </DialogDescription>
          </DialogHeader>
          <DialogBody><MembershipMutationNotice error={removing ? mutationError : null} success="" /></DialogBody>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="destructive" disabled={saving} onClick={remove}>{saving ? 'Removing…' : 'Remove Member Type'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function MemberTypeDialog({ draft, scope, pending, error, onChange, onCancel, onSave }: {
  draft: MemberTypeDraft | null;
  scope: MemberTypeScope;
  pending: boolean;
  error: Error | null;
  onChange: (draft: MemberTypeDraft) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const editing = Boolean(draft?.existing);
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Member Type' : 'Add Member Type'}</DialogTitle>
          <DialogDescription>
            {scope === 'platform' ? 'Define a classification Networks can use.' : 'Configure this classification for the current Network.'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {draft && (
            <div className="space-y-4">
              <MembershipMutationNotice error={error} success="" />
              <label className="grid gap-1 text-[13px] font-semibold" htmlFor="member-type-name">
                Name
                <Input id="member-type-name" className="h-11 rounded-none font-normal sm:h-9" maxLength={100} value={draft.name} onChange={(event) => {
                  const name = event.target.value;
                  const pluralWasAutomatic = !draft.pluralName || draft.pluralName === automaticPlural(draft.name);
                  onChange({
                    ...draft,
                    name,
                    key: draft.existing ? draft.key : normalizedKey(name),
                    pluralName: !draft.existing && pluralWasAutomatic ? automaticPlural(name) : draft.pluralName,
                  });
                }} />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold" htmlFor="member-type-plural">
                Plural name
                <Input id="member-type-plural" className="h-11 rounded-none font-normal sm:h-9" maxLength={100} value={draft.pluralName} onChange={(event) => onChange({ ...draft, pluralName: event.target.value })} />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold" htmlFor="member-type-key">
                Key
                <Input id="member-type-key" className="h-11 rounded-none font-mono font-normal sm:h-9" disabled={editing} maxLength={80} value={draft.key} onChange={(event) => onChange({ ...draft, key: normalizedKey(event.target.value) })} />
                <span className="text-xs font-normal text-[var(--text-secondary)]">The key becomes permanent after this type is created.</span>
              </label>
              <label className="grid gap-1 text-[13px] font-semibold" htmlFor="member-type-description">
                Description
                <textarea id="member-type-description" className="min-h-24 rounded-none border border-[var(--border-strong)] bg-white p-2 font-normal outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={500} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold" htmlFor="member-type-status">
                Status
                <select id="member-type-status" className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 font-normal sm:h-9" value={draft.status} onChange={(event) => {
                  const status = event.target.value as MemberTypeStatus;
                  onChange({
                    ...draft,
                    status,
                    isDefault: status === 'active' && draft.isDefault,
                    selfSelectable: status === 'active' && draft.selfSelectable,
                  });
                }}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-[13px]">
                <input type="checkbox" disabled={draft.status === 'inactive'} checked={draft.isDefault} onChange={(event) => onChange({ ...draft, isDefault: event.target.checked })} />
                Use for new Network members by default
              </label>
              <label className="flex min-h-11 items-center gap-2 text-[13px]">
                <input type="checkbox" disabled={draft.status === 'inactive'} checked={draft.selfSelectable} onChange={(event) => onChange({ ...draft, selfSelectable: event.target.checked })} />
                Let people select this type during registration
              </label>
              <label className="flex min-h-11 items-center gap-2 text-[13px]">
                <input type="checkbox" checked={draft.directoryVisibility === 'visible'} onChange={(event) => onChange({
                  ...draft,
                  directoryVisibility: event.target.checked ? 'visible' : 'hidden',
                  directoryFilterable: event.target.checked && draft.directoryFilterable,
                })} />
                Show this type in the member directory
              </label>
              <label className="flex min-h-11 items-center gap-2 text-[13px]">
                <input type="checkbox" disabled={draft.directoryVisibility === 'hidden'} checked={draft.directoryFilterable} onChange={(event) => onChange({ ...draft, directoryFilterable: event.target.checked })} />
                Let people filter the directory by this type
              </label>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button>
          <Button disabled={pending || !draft || !memberTypeIsValid(draft)} onClick={onSave}>{pending ? 'Saving…' : 'Save Member Type'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
