'use client';

import {
  ApiError,
  type AdminRole,
  type AdminRoleScopeQuery,
  type CreateAdminRoleInput,
  type RoleCapabilityUpdate,
  type RoleKey,
  type RoleOverrideState,
  useAdminRole,
  useAdminRoles,
  useBulkDeleteAdminRoles,
  useCreateAdminRole,
  useDeleteAdminRole,
  useUpdateAdminRole,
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
import { ArrowLeft, CheckCircle2, LockKeyhole } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SiteLink, useSiteHref } from '@/components/SitePathProvider';
import { AdminEditor, type AdminEditorPanelSpec } from './AdminEditor';
import {
  AdminListBottomControls,
  AdminListTable,
  AdminListTableFoot,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { adminPath, type AdminArea } from './adminNavigation';
import { useUnsavedChanges } from './useUnsavedChanges';

type RoleWorkspaceArea = Extract<AdminArea, 'site' | 'network' | 'platform'>;
type ActionKey = string;
type Draft = Record<string, Record<ActionKey, RoleOverrideState>>;
type DraftChange = {
  key: string;
  label: string;
  previous: RoleOverrideState;
  next: RoleOverrideState;
  effective: boolean;
  source: string;
};
type RoleReviewChange = { key: string; label: string; detail: string };

const roleKeyPattern = /^(?:admin|user|guest|custom\.[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?)$/;

export function RolesWorkspace({
  area,
  roleKey,
}: {
  area: RoleWorkspaceArea;
  roleKey?: string;
}) {
  if (roleKey) {
    return roleKeyPattern.test(roleKey)
      ? <RoleDetailWorkspace area={area} roleKey={roleKey as RoleKey} />
      : <UnavailableRoleWorkspace area={area} />;
  }
  return <RoleListWorkspace area={area} />;
}

function RoleListWorkspace({ area }: { area: RoleWorkspaceArea }) {
  const scope = useMemo<AdminRoleScopeQuery>(() => ({ scope_type: area }), [area]);
  const roles = useAdminRoles(scope);
  const createRole = useCreateAdminRole();
  const deleteRole = useDeleteAdminRole();
  const bulkDelete = useBulkDeleteAdminRoles();
  const basePath = adminPath(area, 'roles');
  const [selected, setSelected] = useState<Set<RoleKey>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteKeys, setDeleteKeys] = useState<RoleKey[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseRoleKey, setBaseRoleKey] = useState<RoleKey>('user');
  const [createDefault, setCreateDefault] = useState(false);
  const [error, setError] = useState('');
  const items = roles.data?.items ?? [];
  const deletableItems = items.filter((role) => role.deletable);
  const allDeletableSelected = deletableItems.length > 0
    && deletableItems.every((role) => selected.has(role.key));
  const deleting = deleteRole.isPending || bulkDelete.isPending;

  function toggleRole(roleKey: RoleKey, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(roleKey);
      else next.delete(roleKey);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(checked ? new Set(deletableItems.map((role) => role.key)) : new Set());
  }

  async function create() {
    const roleName = name.trim();
    if (!roleName) {
      setError('Enter a role name.');
      return;
    }
    setError('');
    const input: CreateAdminRoleInput = {
      scope_type: area,
      key: customRoleKey(roleName),
      name: roleName,
      description: description.trim(),
      base_role_key: baseRoleKey,
      is_default: createDefault,
    };
    try {
      await createRole.mutateAsync(input);
      setCreateOpen(false);
      setName('');
      setDescription('');
      setBaseRoleKey('user');
      setCreateDefault(false);
    } catch (caught) {
      setError(roleMutationError(caught, 'created'));
    }
  }

  async function confirmDelete() {
    if (deleteKeys.length === 0) return;
    setError('');
    try {
      if (deleteKeys.length === 1) {
        await deleteRole.mutateAsync({ roleKey: deleteKeys[0], scope });
      } else {
        await bulkDelete.mutateAsync({ scope_type: area, role_keys: deleteKeys });
      }
      setSelected(new Set());
      setDeleteKeys([]);
    } catch (caught) {
      setError(roleMutationError(caught, 'deleted'));
    }
  }

  const bulkControls = (
    <div className="flex items-center gap-1.5">
      <label className="sr-only" htmlFor="role-bulk-action">Bulk actions</label>
      <select
        id="role-bulk-action"
        className="h-11 min-w-36 rounded-none border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-8"
        defaultValue="delete"
      >
        <option value="delete">Delete</option>
      </select>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-11 rounded-none sm:h-8"
        disabled={selected.size === 0 || deleting}
        onClick={() => {
          setError('');
          setDeleteKeys([...selected]);
        }}
      >
        Apply
      </Button>
    </div>
  );

  return (
    <AdminWorkspace
      title={`${scopeLabel(area)} Roles`}
      description={`Manage the role policy applied at the ${scopeLabel(area)} level.`}
      help={roleHelp(area)}
      action={(
        <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={() => { setError(''); setCreateOpen(true); }}>
          Add New
        </Button>
      )}
      listControls={<AdminListToolbar actions={bulkControls} label="Roles" total={roles.data?.items.length} />}
    >
      {roles.isLoading && <LoadingState message="Loading roles…" />}
      {roles.error && <ErrorState title="Roles unavailable" onRetry={() => roles.refetch()} />}
      {error && <div className="mb-2 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{error}</div>}
      {roles.data && (
        <>
        <AdminListTable className="min-w-[700px]">
            <caption className="sr-only">Roles available at the {scopeLabel(area)} level</caption>
            <AdminListTableHead>
              <tr>
                <th className="h-9 w-10 px-3" scope="col">
                  <input
                    type="checkbox"
                    className="size-4 rounded-none accent-[var(--teal-700)]"
                    aria-label="Select all deletable roles"
                    checked={allDeletableSelected}
                    disabled={deletableItems.length === 0}
                    onChange={(event) => toggleAll(event.target.checked)}
                  />
                </th>
                <RoleColumns />
              </tr>
            </AdminListTableHead>
            <tbody>
              {items.map((role) => (
                <AdminListTableRow key={role.key}>
                  <td className="px-3 py-2 align-top">
                    <input
                      type="checkbox"
                      className="size-4 rounded-none accent-[var(--teal-700)]"
                      aria-label={`Select ${role.name}`}
                      checked={selected.has(role.key)}
                      disabled={!role.deletable}
                      onChange={(event) => toggleRole(role.key, event.target.checked)}
                    />
                  </td>
                  <td className="px-3 py-2 align-top">
                    <SiteLink
                      href={`${basePath}/${role.key}`}
                      className="font-semibold text-[var(--teal-700)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
                    >
                      {role.name}
                    </SiteLink>
                    <p className="mt-0.5 text-xs leading-4 text-[var(--text-secondary)]">{role.description}</p>
                    <div className="min-h-4 text-xs leading-4 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <SiteLink href={`${basePath}/${role.key}`} className="text-[var(--teal-700)] hover:underline">
                        {role.editable ? 'Edit' : 'View'}
                      </SiteLink>
                      {role.deletable && (
                        <>
                          <span aria-hidden="true"> | </span>
                          <button type="button" className="text-red-700 hover:underline" onClick={() => { setError(''); setDeleteKeys([role.key]); }}>Delete</button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 align-top tabular-nums">{role.capability_count}</td>
                  <td className="px-3 py-2 align-top tabular-nums">{role.allowed_action_count}</td>
                  <td className="px-3 py-2 align-top">
                    <span className="inline-flex items-center gap-1.5">
                      {role.reserved && <LockKeyhole aria-hidden="true" className="size-3.5" />}
                      {roleSourceLabel(role.source)}
                    </span>
                  </td>
                </AdminListTableRow>
              ))}
            </tbody>
            <AdminListTableFoot>
              <tr>
                <th className="h-9 px-3" scope="row"><span className="sr-only">Select roles</span></th>
                <RoleColumns />
              </tr>
            </AdminListTableFoot>
        </AdminListTable>
        <AdminListBottomControls actions={bulkControls}><span /></AdminListBottomControls>
        </>
      )}
      <p className="mt-2 text-xs leading-4 text-[var(--text-secondary)]">
        Only roles configurable at this administration level are listed. Higher authority is not disclosed here.
      </p>

      <CreateRoleDialog
        area={area}
        open={createOpen}
        pending={createRole.isPending}
        name={name}
        description={description}
        baseRoleKey={baseRoleKey}
        makeDefault={createDefault}
        error={error}
        onOpenChange={setCreateOpen}
        onNameChange={setName}
        onDescriptionChange={setDescription}
        onBaseRoleChange={setBaseRoleKey}
        onDefaultChange={setCreateDefault}
        onSubmit={create}
      />
      <Dialog open={deleteKeys.length > 0} onOpenChange={(open) => !open && !deleting && setDeleteKeys([])}>
        <DialogContent closeDisabled={deleting}>
          <DialogHeader>
            <DialogTitle>Delete {deleteKeys.length === 1 ? 'role' : `${deleteKeys.length} roles`}?</DialogTitle>
            <DialogDescription>
              Deleted roles cannot be restored. Roles currently assigned or used as a default cannot be deleted.
            </DialogDescription>
          </DialogHeader>
          {error && <DialogBody><p className="text-sm text-red-700" role="alert">{error}</p></DialogBody>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={deleting} onClick={() => setDeleteKeys([])}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={deleting} onClick={confirmDelete}>
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function RoleColumns() {
  return (
    <>
      <th className="h-9 w-[34%] px-3" scope="col">Role</th>
      <th className="h-9 w-[18%] px-3" scope="col">Capabilities</th>
      <th className="h-9 w-[18%] px-3" scope="col">Allowed actions</th>
      <th className="h-9 w-[24%] px-3" scope="col">Policy source</th>
    </>
  );
}

function CreateRoleDialog({
  area,
  open,
  pending,
  name,
  description,
  baseRoleKey,
  makeDefault,
  error,
  onOpenChange,
  onNameChange,
  onDescriptionChange,
  onBaseRoleChange,
  onDefaultChange,
  onSubmit,
}: {
  area: RoleWorkspaceArea;
  open: boolean;
  pending: boolean;
  name: string;
  description: string;
  baseRoleKey: RoleKey;
  makeDefault: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onBaseRoleChange: (value: RoleKey) => void;
  onDefaultChange: (value: boolean) => void;
  onSubmit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>Add role</DialogTitle>
          <DialogDescription>
            Create a role for this {scopeLabel(area)} from an existing permission baseline.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <form id="create-role-form" className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="new-role-name">Name</label>
              <Input
                id="new-role-name"
                className="h-11 rounded-none"
                maxLength={80}
                autoFocus
                required
                value={name}
                onChange={(event) => onNameChange(event.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="new-role-description">Description</label>
              <textarea
                id="new-role-description"
                className="min-h-20 w-full rounded-none border border-[var(--border-strong)] bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
                maxLength={240}
                value={description}
                onChange={(event) => onDescriptionChange(event.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="new-role-base">Start with</label>
              <select
                id="new-role-base"
                className="h-11 w-full rounded-none border border-[var(--border-strong)] bg-white px-3 text-sm"
                value={baseRoleKey}
                onChange={(event) => onBaseRoleChange(event.target.value as RoleKey)}
              >
                <option value="user">User permissions</option>
                <option value="guest">Guest permissions</option>
              </select>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={makeDefault}
                aria-describedby="new-role-default-help"
                onChange={(event) => onDefaultChange(event.target.checked)}
              />
              Use as the default role for signed-in users
            </label>
            <p id="new-role-default-help" className="-mt-3 text-xs leading-4 text-[var(--text-secondary)]">
              Selecting this replaces the current signed-in default when the role is created.
            </p>
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          </form>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="create-role-form" disabled={pending}>{pending ? 'Adding…' : 'Add role'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RoleDetailWorkspace({ area, roleKey }: { area: RoleWorkspaceArea; roleKey: RoleKey }) {
  const scope = useMemo<AdminRoleScopeQuery>(() => ({ scope_type: area }), [area]);
  const role = useAdminRole(roleKey, scope);
  const updateRole = useUpdateAdminRole();
  const deleteRole = useDeleteAdminRole();
  const siteHref = useSiteHref();
  const [draft, setDraft] = useState<Draft>({});
  const [draftRevision, setDraftRevision] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftDefault, setDraftDefault] = useState(false);
  const currentDraft = useMemo(() => role.data ? roleDraft(role.data) : {}, [role.data]);
  const draftChanges = useMemo(
    () => role.data ? listDraftChanges(role.data, currentDraft, draft, area) : [],
    [area, currentDraft, draft, role.data],
  );
  const reviewChanges = useMemo(
    () => role.data
      ? listRoleReviewChanges(role.data, draftName, draftDescription, draftDefault, draftChanges)
      : [],
    [draftDefault, draftDescription, draftName, draftChanges, role.data],
  );
  const changedCount = reviewChanges.length;

  useUnsavedChanges(
    changedCount > 0 && !updateRole.isPending,
    'Discard your unsaved role changes?',
  );

  useEffect(() => {
    if (!role.data || draftRevision !== '') return;
    setDraft(roleDraft(role.data));
    setDraftRevision(role.data.revision);
    setDraftName(role.data.name);
    setDraftDescription(role.data.description);
    setDraftDefault(role.data.default);
  }, [draftRevision, role.data]);

  function changeState(capabilityKey: string, action: ActionKey, state: RoleOverrideState) {
    setDraft((current) => ({
      ...current,
      [capabilityKey]: { ...current[capabilityKey], [action]: state },
    }));
    setNotice('');
    setError('');
  }

  async function save() {
    if (!role.data || !role.data.editable || changedCount === 0) return;
    setError('');
    try {
      const updated = await updateRole.mutateAsync({
        roleKey,
        input: {
          scope_type: area,
          revision: draftRevision,
          name: draftName.trim(),
          description: draftDescription.trim(),
          base_role_key: role.data.base_role_key,
          is_default: draftDefault,
          capabilities: capabilityUpdates(role.data, draft),
        },
      });
      setDraft(roleDraft(updated));
      setDraftRevision(updated.revision);
      setDraftName(updated.name);
      setDraftDescription(updated.description);
      setDraftDefault(updated.default);
      setConfirmOpen(false);
      setNotice(`${updated.name} was updated for this ${scopeLabel(area)}.`);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'role_revision_conflict') {
        const fresh = await role.refetch();
        if (fresh.data) setDraftRevision(fresh.data.revision);
        setConfirmOpen(false);
        setError('This role changed while you were editing. Your choices are preserved against the latest policy; review them and save again.');
        return;
      }
      setError(roleChangeError(caught));
    }
  }

  async function removeRole() {
    if (!role.data?.deletable) return;
    setError('');
    try {
      await deleteRole.mutateAsync({ roleKey, scope });
      window.location.assign(siteHref(adminPath(area, 'roles')));
    } catch (caught) {
      setError(roleMutationError(caught, 'deleted'));
      setDeleteOpen(false);
    }
  }

  const backPath = adminPath(area, 'roles');

  return (
    <AdminWorkspace
      title={role.data?.name ?? 'Role'}
      description={role.data?.description ?? `Review ${scopeLabel(area)} role permissions.`}
      help={roleHelp(area)}
      action={
        <Button asChild variant="outline" size="sm" className="rounded-none">
          <SiteLink href={backPath}><ArrowLeft aria-hidden="true" className="mr-1.5 size-4" />Roles</SiteLink>
        </Button>
      }
    >
      {role.isLoading && <LoadingState message="Loading role permissions…" />}
      {role.error && <ErrorState title="Role unavailable" onRetry={() => role.refetch()} />}
      {role.data && (
        <>
          <section className="mb-3 flex flex-col gap-2 border border-[var(--border-strong)] bg-white px-3 py-2 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              <strong>{scopeLabel(area)} policy.</strong>{' '}
              {role.data.reserved
                ? 'This protected role always has full authority and cannot be changed.'
                : inheritanceDescription(area)}
            </p>
            {role.data.editable && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 rounded-none"
                disabled={updateRole.isPending}
                onClick={() => {
                  setDraft(allInheritedDraft(role.data));
                  setNotice('');
                  setError('');
                }}
              >
                Use inherited defaults
              </Button>
            )}
          </section>

          {notice && (
            <div className="mb-3 flex items-start gap-2 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <p>{notice}</p>
            </div>
          )}
          {error && (
            <div className="mb-3 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{error}</div>
          )}

          <AdminEditor
            ariaLabel={`${role.data.name} role editor`}
            panels={roleEditorPanels({
              area,
              role: role.data,
              draft,
              draftName,
              draftDescription,
              pending: updateRole.isPending,
              onChange: changeState,
              onNameChange: setDraftName,
              onDescriptionChange: setDraftDescription,
              draftDefault,
              onDefaultChange: setDraftDefault,
              onDelete: () => setDeleteOpen(true),
            })}
          />

          {role.data.editable && (
            <div className="sticky bottom-0 mt-3 flex items-center justify-end gap-3 border border-[var(--border-strong)] bg-white/95 px-3 py-2 shadow-[0_-2px_8px_rgb(15_23_42/0.08)] backdrop-blur">
              <p className="mr-auto text-xs text-[var(--text-secondary)]" aria-live="polite">
                {changedCount === 0 ? 'No unsaved changes.' : `${changedCount} unsaved ${changedCount === 1 ? 'change' : 'changes'}.`}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-none"
                disabled={changedCount === 0 || updateRole.isPending}
                onClick={() => {
                  setDraft(currentDraft);
                  if (role.data) {
                    setDraftName(role.data.name);
                    setDraftDescription(role.data.description);
                    setDraftDefault(role.data.default);
                  }
                }}
              >
                Discard
              </Button>
              <Button
                type="button"
                size="sm"
                className="rounded-none"
                disabled={changedCount === 0 || updateRole.isPending}
                onClick={() => setConfirmOpen(true)}
              >
                Review changes
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog open={confirmOpen} onOpenChange={(open) => !updateRole.isPending && setConfirmOpen(open)}>
        <DialogContent closeDisabled={updateRole.isPending}>
          <DialogHeader>
            <DialogTitle>Update {role.data?.name}?</DialogTitle>
            <DialogDescription>
              Review {changedCount} {changedCount === 1 ? 'change' : 'changes'} at the {scopeLabel(area)} level.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {draftChanges.length > 0 && (
              <p className="text-sm text-[var(--text-secondary)]">
                Permission changes take effect for this scope and are inherited by narrower scopes unless they have an explicit override.
              </p>
            )}
            <ul className="mt-3 max-h-64 divide-y divide-[var(--border)] overflow-y-auto border border-[var(--border-strong)]" aria-label="Role changes">
              {reviewChanges.map((change) => (
                <li key={change.key} className="px-3 py-2 text-sm">
                  <p className="font-medium">{change.label}</p>
                  <p className="mt-0.5 text-xs leading-4 text-[var(--text-secondary)]">{change.detail}</p>
                </li>
              ))}
            </ul>
            {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={updateRole.isPending} onClick={() => setConfirmOpen(false)}>Cancel</Button>
            <Button type="button" disabled={updateRole.isPending} onClick={save}>
              {updateRole.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={deleteOpen} onOpenChange={(open) => !deleteRole.isPending && setDeleteOpen(open)}>
        <DialogContent closeDisabled={deleteRole.isPending}>
          <DialogHeader>
            <DialogTitle>Delete {role.data?.name ?? 'role'}?</DialogTitle>
            <DialogDescription>
              This permanently removes the role. It can be deleted only when no one is assigned and it is not a default.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={deleteRole.isPending} onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={deleteRole.isPending} onClick={removeRole}>
              {deleteRole.isPending ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function UnavailableRoleWorkspace({ area }: { area: RoleWorkspaceArea }) {
  return (
    <AdminWorkspace title="Role unavailable" description="This role is not available for management." action={null}>
      <ErrorState title="Role unavailable" />
      <Button asChild variant="outline" size="sm"><SiteLink href={adminPath(area, 'roles')}>Return to Roles</SiteLink></Button>
    </AdminWorkspace>
  );
}

function roleEditorPanels({
  area,
  role,
  draft,
  draftName,
  draftDescription,
  draftDefault,
  pending,
  onChange,
  onNameChange,
  onDescriptionChange,
  onDefaultChange,
  onDelete,
}: {
  area: RoleWorkspaceArea;
  role: AdminRole;
  draft: Draft;
  draftName: string;
  draftDescription: string;
  draftDefault: boolean;
  pending: boolean;
  onChange: (capabilityKey: string, action: ActionKey, state: RoleOverrideState) => void;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onDefaultChange: (value: boolean) => void;
  onDelete: () => void;
}): AdminEditorPanelSpec[] {
  const capabilityPanels = role.groups.map((group): AdminEditorPanelSpec => ({
    id: `capabilities-${group.key}`,
    title: group.name,
    description: group.description,
    content: (
      <AdminListTable className="min-w-[520px] border-0">
        <caption className="sr-only">{group.name} capability policy</caption>
        <AdminListTableHead>
          <tr>
            <th className="h-9 w-[38%] px-3" scope="col">Capability</th>
            <th className="h-9 px-3" scope="col">Actions</th>
          </tr>
        </AdminListTableHead>
        <tbody>
          {group.capabilities.map((capability) => (
            <AdminListTableRow key={capability.key}>
              <th className="px-3 py-2 align-top font-medium" scope="row">
                {capability.name}
                <span className="mt-0.5 block text-xs font-normal leading-4 text-[var(--text-secondary)]">
                  {capability.description}
                </span>
              </th>
              <td className="px-3 py-1.5 align-middle">
                <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                  {capability.actions.map((action) => {
                    const selectedState = draft[capability.key]?.[action.key] ?? 'inherit';
                    return (
                    <RoleActionCheckbox
                      area={area}
                      capabilityName={capability.name}
                      action={{ key: action.key, label: action.name }}
                      state={selectedState}
                      inheritedSource={action.state.inherited_source}
                      editable={role.editable}
                      pending={pending}
                      onChange={(next) => onChange(capability.key, action.key, next)}
                    />
                    );
                  })}
                </div>
              </td>
            </AdminListTableRow>
          ))}
        </tbody>
      </AdminListTable>
    ),
  }));

  return [
    ...capabilityPanels,
    {
      id: 'role-summary',
      title: 'Role',
      region: 'sidebar',
      immovable: true,
      content: (
        <div>
          {role.editable && (
            <div className="space-y-3 border-b border-[var(--border)] p-3">
              <div>
                <label className="mb-1 block text-xs font-medium" htmlFor="role-name">Name</label>
                <Input
                  id="role-name"
                  className="h-10 rounded-none"
                  maxLength={80}
                  value={draftName}
                  disabled={pending}
                  onChange={(event) => onNameChange(event.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" htmlFor="role-description">Description</label>
                <textarea
                  id="role-description"
                  className="min-h-20 w-full rounded-none border border-[var(--border-strong)] bg-white px-2 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
                  maxLength={240}
                  value={draftDescription}
                  disabled={pending}
                  onChange={(event) => onDescriptionChange(event.target.value)}
                />
              </div>
              {role.key !== 'guest' && (
                <div>
                  <label className="flex min-h-10 items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={draftDefault}
                      disabled={pending || role.default}
                      aria-describedby="role-default-help"
                      onChange={(event) => onDefaultChange(event.target.checked)}
                    />
                    Default for signed-in users
                  </label>
                  <p id="role-default-help" className="text-[10px] leading-4 text-[var(--text-secondary)]">
                    {role.default
                      ? 'Choose another role as the default before this one can be replaced or deleted.'
                      : draftDefault
                        ? 'Saving will replace the current signed-in default role.'
                        : 'New signed-in assignments use the one default role.'}
                  </p>
                </div>
              )}
            </div>
          )}
          <dl className="divide-y divide-[var(--border)] text-xs">
            <RoleFact label="Policy" value={role.reserved ? 'Protected' : roleSourceLabel(role.source)} />
            {role.key === 'guest' && <RoleFact label="Signed-in default" value="Not available" />}
            <RoleFact label="Assigned users" value={String(role.assignment_count)} />
            <RoleFact label="Capabilities" value={String(role.capability_count)} />
            <RoleFact label="Allowed actions" value={String(role.allowed_action_count)} />
          </dl>
          {role.deletable && (
            <div className="border-t border-[var(--border)] p-3">
              <Button type="button" variant="link" size="sm" className="h-auto min-h-0 rounded-none p-0 text-red-700" onClick={onDelete}>
                Delete role
              </Button>
            </div>
          )}
        </div>
      ),
    },
  ];
}

function RoleActionCheckbox({
  area,
  capabilityName,
  action,
  state,
  inheritedSource,
  editable,
  pending,
  onChange,
}: {
  area: RoleWorkspaceArea;
  capabilityName: string;
  action: { key: ActionKey; label: string };
  state: RoleOverrideState;
  inheritedSource: string;
  editable: boolean;
  pending: boolean;
  onChange: (state: RoleOverrideState) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputID = `${capabilityName}-${action.key}`.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-');
  const sourceID = `${inputID}-source`;

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = state === 'inherit';
  }, [state]);

  return (
    <span className="inline-flex min-h-11 min-w-0 items-center gap-2 sm:min-h-8">
      <label className="inline-flex min-h-8 min-w-0 cursor-pointer items-center gap-2" htmlFor={inputID}>
        <input
          ref={inputRef}
          id={inputID}
          type="checkbox"
          className="size-4 rounded-none border-[var(--border-strong)] accent-[var(--teal-700)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] focus-visible:ring-offset-2"
          checked={state === 'allow'}
          disabled={!editable || pending}
          aria-describedby={sourceID}
          onChange={(event) => onChange(event.target.checked ? 'allow' : 'deny')}
        />
        <span className="text-xs font-medium">{action.label}</span>
        <span className="sr-only">for {capabilityName}</span>
      </label>
      {state === 'inherit' ? (
        <span id={sourceID} className="text-[10px] leading-3 text-[var(--text-secondary)]">
          {sourceLabel(inheritedSource)}
        </span>
      ) : editable ? (
        <button
          id={sourceID}
          type="button"
          className="text-[10px] leading-3 text-[var(--teal-700)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
          disabled={pending}
          onClick={() => onChange('inherit')}
        >
          Reset
        </button>
      ) : (
        <span id={sourceID} className="text-[10px] leading-3 text-[var(--text-secondary)]">
          {scopeLabel(area)}
        </span>
      )}
    </span>
  );
}

function RoleFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function roleDraft(role: AdminRole): Draft {
  const draft: Draft = {};
  for (const group of role.groups) {
    for (const capability of group.capabilities) {
      draft[capability.key] = Object.fromEntries(
        capability.actions.map((action) => [action.key, action.state.exact_state]),
      );
    }
  }
  return draft;
}

function allInheritedDraft(role: AdminRole): Draft {
  const draft: Draft = {};
  for (const group of role.groups) {
    for (const capability of group.capabilities) {
      draft[capability.key] = Object.fromEntries(
        capability.actions.map((action) => [action.key, 'inherit' as RoleOverrideState]),
      );
    }
  }
  return draft;
}

function capabilityUpdates(role: AdminRole, draft: Draft): RoleCapabilityUpdate[] {
  return role.groups.flatMap((group) => group.capabilities.map((capability) => ({
    key: capability.key,
    actions: capability.actions.map((action) => ({
      key: action.key,
      state: draft[capability.key]?.[action.key] ?? 'inherit',
    })),
  })));
}

function listDraftChanges(role: AdminRole, current: Draft, draft: Draft, area: RoleWorkspaceArea): DraftChange[] {
  const changes: DraftChange[] = [];
  for (const group of role.groups) {
    for (const capability of group.capabilities) {
      for (const action of capability.actions) {
        const previous = current[capability.key]?.[action.key] ?? 'inherit';
        const next = draft[capability.key]?.[action.key] ?? 'inherit';
        if (previous === next) continue;
        changes.push({
          key: `${capability.key}-${action.key}`,
          label: `${capability.name}: ${action.name}`,
          previous,
          next,
          effective: next === 'allow' || (next === 'inherit' && action.state.inherited_effective),
          source: next === 'inherit' ? action.state.inherited_source : area,
        });
      }
    }
  }
  return changes;
}

function listRoleReviewChanges(
  role: AdminRole,
  name: string,
  description: string,
  makeDefault: boolean,
  permissions: DraftChange[],
): RoleReviewChange[] {
  const changes: RoleReviewChange[] = permissions.map((change) => ({
    key: change.key,
    label: change.label,
    detail: `${overrideStateLabel(change.previous)} → ${overrideStateLabel(change.next)} · Effective: ${change.effective ? 'Allowed' : 'Denied'} · ${sourceLabel(change.source)}`,
  }));
  if (name !== role.name) {
    changes.unshift({ key: 'role-name', label: 'Role name', detail: `${role.name} → ${name || 'No name'}` });
  }
  if (description !== role.description) {
    changes.unshift({
      key: 'role-description',
      label: 'Description',
      detail: description ? 'The role description will be updated.' : 'The role description will be removed.',
    });
  }
  if (makeDefault !== role.default) {
    changes.unshift({
      key: 'role-default',
      label: 'Signed-in default role',
      detail: makeDefault
        ? 'This role will replace the current default for newly assigned signed-in users.'
        : 'This role will no longer be the signed-in default.',
    });
  }
  return changes;
}

function scopeLabel(area: RoleWorkspaceArea): string {
  return area === 'platform' ? 'Platform' : area === 'network' ? 'Network' : 'Site';
}

function roleHelp(area: RoleWorkspaceArea): string {
  return area === 'platform'
    ? 'Platform policy provides defaults. Network and Site policy can override individual capability actions.'
    : area === 'network'
      ? 'Network policy inherits Platform defaults and provides defaults to Sites in this Network.'
      : 'Site policy inherits Platform and Network values and changes only this Site.';
}

function inheritanceDescription(area: RoleWorkspaceArea): string {
  return area === 'platform'
    ? 'Core defaults are used unless an explicit Platform value is selected.'
    : `Upstream defaults are used unless an explicit ${scopeLabel(area)} value is selected.`;
}

function roleSourceLabel(source: string): string {
  if (source === 'reserved') return 'Protected';
  if (source === 'inherited') return 'Inherited';
  return `${sourceLabel(source)} override`;
}

function sourceLabel(source: string): string {
  return source.charAt(0).toUpperCase() + source.slice(1);
}

function overrideStateLabel(state: RoleOverrideState): string {
  return state.charAt(0).toUpperCase() + state.slice(1);
}

function roleChangeError(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) {
    return 'You no longer have permission to change this role.';
  }
  if (error instanceof ApiError && error.status === 400) {
    return 'The submitted permission policy is incomplete. Reload the role and try again.';
  }
  return 'The role could not be updated. Your choices are preserved; try again.';
}

function customRoleKey(name: string): RoleKey {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 56);
  return `custom.${slug || 'role'}`;
}

function roleMutationError(error: unknown, action: 'created' | 'deleted'): string {
  if (error instanceof ApiError && error.status === 409) {
    return action === 'created'
      ? 'A role with this name already exists. Choose a different name.'
      : 'This role is assigned or used as a default. Reassign it before deleting.';
  }
  if (error instanceof ApiError && error.status === 403) {
    return `You no longer have permission to ${action === 'created' ? 'add' : 'delete'} roles.`;
  }
  return `The role could not be ${action}. Try again.`;
}
