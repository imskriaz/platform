'use client';

import {
  ApiError,
  type AdminRole,
  type AdminRoleScopeQuery,
  type RoleCapabilityUpdate,
  type RoleKey,
  type RoleOverrideState,
  useAdminRole,
  useAdminRoles,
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
  LoadingState,
} from '@alumnicommons/ui';
import { ArrowLeft, CheckCircle2, LockKeyhole } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SiteLink } from '@/components/SitePathProvider';
import { AdminWorkspace } from './AdminWorkspace';
import { adminPath, type AdminArea } from './adminNavigation';

type RoleWorkspaceArea = Extract<AdminArea, 'site' | 'network' | 'platform'>;
type ActionKey = keyof RoleCapabilityUpdate['actions'];
type Draft = Record<string, RoleCapabilityUpdate['actions']>;
type DraftChange = {
  key: string;
  label: string;
  previous: RoleOverrideState;
  next: RoleOverrideState;
  effective: boolean;
  source: string;
};

const actions: Array<{ key: ActionKey; label: string }> = [
  { key: 'read', label: 'Read' },
  { key: 'write', label: 'Write' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
];

const visibleRoleKeys: RoleKey[] = ['admin', 'user', 'guest'];

export function RolesWorkspace({
  area,
  roleKey,
}: {
  area: RoleWorkspaceArea;
  roleKey?: string;
}) {
  const validRoleKey = visibleRoleKeys.find((candidate) => candidate === roleKey);
  if (roleKey) {
    return validRoleKey
      ? <RoleDetailWorkspace area={area} roleKey={validRoleKey} />
      : <UnavailableRoleWorkspace area={area} />;
  }
  return <RoleListWorkspace area={area} />;
}

function RoleListWorkspace({ area }: { area: RoleWorkspaceArea }) {
  const scope = useMemo<AdminRoleScopeQuery>(() => ({ scope_type: area }), [area]);
  const roles = useAdminRoles(scope);
  const basePath = adminPath(area, 'roles');

  return (
    <AdminWorkspace
      title={`${scopeLabel(area)} Roles`}
      description={`Manage the role policy applied at the ${scopeLabel(area)} level.`}
      help={roleHelp(area)}
      action={null}
    >
      {roles.isLoading && <LoadingState message="Loading roles…" />}
      {roles.error && <ErrorState title="Roles unavailable" onRetry={() => roles.refetch()} />}
      {roles.data && (
        <div className="overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm">
          <table className="w-full min-w-[680px] table-fixed text-left text-sm">
            <caption className="sr-only">Roles available at the {scopeLabel(area)} level</caption>
            <thead className="border-b border-[var(--border-strong)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="h-9 w-[34%] px-3" scope="col">Role</th>
                <th className="h-9 w-[22%] px-3" scope="col">Capabilities</th>
                <th className="h-9 w-[22%] px-3" scope="col">Allowed actions</th>
                <th className="h-9 w-[22%] px-3" scope="col">Policy source</th>
              </tr>
            </thead>
            <tbody>
              {roles.data.items.map((role) => (
                <tr key={role.key} className="min-h-10 border-t border-[var(--border)] even:bg-slate-50/60">
                  <td className="px-3 py-2 align-top">
                    <SiteLink
                      href={`${basePath}/${role.key}`}
                      className="font-semibold text-[var(--teal-700)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
                    >
                      {role.name}
                    </SiteLink>
                    <p className="mt-0.5 text-xs leading-4 text-[var(--text-secondary)]">{role.description}</p>
                  </td>
                  <td className="px-3 py-2 align-top tabular-nums">{role.capability_count}</td>
                  <td className="px-3 py-2 align-top tabular-nums">{role.allowed_action_count}</td>
                  <td className="px-3 py-2 align-top">
                    <span className="inline-flex items-center gap-1.5">
                      {role.reserved && <LockKeyhole aria-hidden="true" className="size-3.5" />}
                      {roleSourceLabel(role.source)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs leading-4 text-[var(--text-secondary)]">
        Only roles configurable at this administration level are listed. Higher authority is not disclosed here.
      </p>
    </AdminWorkspace>
  );
}

function RoleDetailWorkspace({ area, roleKey }: { area: RoleWorkspaceArea; roleKey: RoleKey }) {
  const scope = useMemo<AdminRoleScopeQuery>(() => ({ scope_type: area }), [area]);
  const role = useAdminRole(roleKey, scope);
  const updateRole = useUpdateAdminRole();
  const [draft, setDraft] = useState<Draft>({});
  const [draftRevision, setDraftRevision] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const currentDraft = useMemo(() => role.data ? roleDraft(role.data) : {}, [role.data]);
  const draftChanges = useMemo(
    () => role.data ? listDraftChanges(role.data, currentDraft, draft, area) : [],
    [area, currentDraft, draft, role.data],
  );
  const changedCount = draftChanges.length;

  useEffect(() => {
    if (!role.data || draftRevision !== '') return;
    setDraft(roleDraft(role.data));
    setDraftRevision(role.data.revision);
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
          capabilities: capabilityUpdates(role.data, draft),
        },
      });
      setDraft(roleDraft(updated));
      setDraftRevision(updated.revision);
      setConfirmOpen(false);
      setNotice(`${updated.name} permissions were updated for this ${scopeLabel(area)}.`);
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

          <div className="space-y-3">
            {role.data.groups.map((group) => (
              <section key={group.key} aria-labelledby={`role-group-${group.key.replaceAll('.', '-')}`}>
                <div className="border border-b-0 border-[var(--border-strong)] bg-slate-50 px-3 py-2">
                  <h2 id={`role-group-${group.key.replaceAll('.', '-')}`} className="text-sm font-semibold">{group.name}</h2>
                  {group.description && <p className="text-xs leading-4 text-[var(--text-secondary)]">{group.description}</p>}
                </div>
                <div className="overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm">
                  <table className="w-full min-w-[780px] table-fixed text-left text-sm">
                    <caption className="sr-only">{group.name} capability policy</caption>
                    <thead className="border-b border-[var(--border-strong)] text-xs text-[var(--text-secondary)]">
                      <tr>
                        <th className="h-9 w-[36%] px-3" scope="col">Capability</th>
                        {actions.map((action) => <th key={action.key} className="h-9 w-[16%] px-2" scope="col">{action.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {group.capabilities.map((capability) => (
                        <tr key={capability.key} className="border-t border-[var(--border)] even:bg-slate-50/60">
                          <th className="px-3 py-2 align-top font-medium" scope="row">
                            {capability.name}
                            <span className="mt-0.5 block text-xs font-normal leading-4 text-[var(--text-secondary)]">{capability.description}</span>
                          </th>
                          {actions.map((action) => {
                            const state = capability.actions[action.key];
                            const selectedState = draft[capability.key]?.[action.key] ?? 'inherit';
                            const projectedEffective = selectedState === 'allow'
                              || (selectedState === 'inherit' && state.inherited_effective);
                            const projectedSource = selectedState === 'inherit' ? state.inherited_source : area;
                            return (
                              <td key={action.key} className="px-2 py-1.5 align-top">
                                {role.data.editable ? (
                                  <>
                                    <label className="sr-only" htmlFor={`${capability.key}-${action.key}`}>
                                      {capability.name}: {action.label}
                                    </label>
                                    <select
                                      id={`${capability.key}-${action.key}`}
                                      className="h-11 w-full min-w-28 rounded-none border border-[var(--border-strong)] bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:h-9"
                                      value={selectedState}
                                      disabled={updateRole.isPending}
                                      onChange={(event) => changeState(capability.key, action.key, event.target.value as RoleOverrideState)}
                                    >
                                      <option value="inherit">{inheritOptionLabel(area, state.inherited_effective)}</option>
                                      <option value="allow">Allow</option>
                                      <option value="deny">Deny</option>
                                    </select>
                                    <span className="mt-0.5 block text-[11px] leading-4 text-[var(--text-secondary)]">
                                      Effective: {projectedEffective ? 'Allowed' : 'Denied'} · {sourceLabel(projectedSource)}
                                    </span>
                                  </>
                                ) : (
                                  <span className="inline-flex h-9 items-center gap-1.5 font-medium text-emerald-700">
                                    <CheckCircle2 aria-hidden="true" className="size-3.5" />Allowed
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>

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
                onClick={() => setDraft(currentDraft)}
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
            <DialogTitle>Update {role.data?.name} permissions?</DialogTitle>
            <DialogDescription>
              This changes {changedCount} {changedCount === 1 ? 'permission' : 'permissions'} at the {scopeLabel(area)} level.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-[var(--text-secondary)]">
              The change takes effect for this scope and is inherited by narrower scopes unless they have an explicit override.
            </p>
            <ul className="mt-3 max-h-64 divide-y divide-[var(--border)] overflow-y-auto border border-[var(--border-strong)]" aria-label="Permission changes">
              {draftChanges.map((change) => (
                <li key={change.key} className="px-3 py-2 text-sm">
                  <p className="font-medium">{change.label}</p>
                  <p className="mt-0.5 text-xs leading-4 text-[var(--text-secondary)]">
                    {overrideStateLabel(change.previous)} → {overrideStateLabel(change.next)} · Effective: {change.effective ? 'Allowed' : 'Denied'} · {sourceLabel(change.source)}
                  </p>
                </li>
              ))}
            </ul>
            {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={updateRole.isPending} onClick={() => setConfirmOpen(false)}>Cancel</Button>
            <Button type="button" disabled={updateRole.isPending} onClick={save}>
              {updateRole.isPending ? 'Saving…' : 'Save permissions'}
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

function roleDraft(role: AdminRole): Draft {
  const draft: Draft = {};
  for (const group of role.groups) {
    for (const capability of group.capabilities) {
      draft[capability.key] = {
        read: capability.actions.read.exact_state,
        write: capability.actions.write.exact_state,
        edit: capability.actions.edit.exact_state,
        delete: capability.actions.delete.exact_state,
      };
    }
  }
  return draft;
}

function allInheritedDraft(role: AdminRole): Draft {
  const draft: Draft = {};
  for (const group of role.groups) {
    for (const capability of group.capabilities) {
      draft[capability.key] = { read: 'inherit', write: 'inherit', edit: 'inherit', delete: 'inherit' };
    }
  }
  return draft;
}

function capabilityUpdates(role: AdminRole, draft: Draft): RoleCapabilityUpdate[] {
  return role.groups.flatMap((group) => group.capabilities.map((capability) => ({
    key: capability.key,
    actions: draft[capability.key] ?? { read: 'inherit', write: 'inherit', edit: 'inherit', delete: 'inherit' },
  })));
}

function listDraftChanges(role: AdminRole, current: Draft, draft: Draft, area: RoleWorkspaceArea): DraftChange[] {
  const changes: DraftChange[] = [];
  for (const group of role.groups) {
    for (const capability of group.capabilities) {
      for (const action of actions) {
        const previous = current[capability.key]?.[action.key] ?? 'inherit';
        const next = draft[capability.key]?.[action.key] ?? 'inherit';
        if (previous === next) continue;
        const state = capability.actions[action.key];
        changes.push({
          key: `${capability.key}-${action.key}`,
          label: `${capability.name}: ${action.label}`,
          previous,
          next,
          effective: next === 'allow' || (next === 'inherit' && state.inherited_effective),
          source: next === 'inherit' ? state.inherited_source : area,
        });
      }
    }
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

function inheritOptionLabel(area: RoleWorkspaceArea, effective: boolean): string {
  return `${area === 'platform' ? 'Core default' : 'Inherit'} (${effective ? 'Allowed' : 'Denied'})`;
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
