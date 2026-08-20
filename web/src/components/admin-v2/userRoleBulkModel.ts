import type { AdminRoleSummary, ApiError, RoleKey } from '@alumnicommons/api-client';

export type AssignableRole = { key: RoleKey; name: string };

export function assignableRoles(
  items: AdminRoleSummary[] | undefined,
  scope: 'platform' | 'network' | 'site' = 'network',
): AssignableRole[] {
  return (items ?? [])
    .filter((role) => role.key !== 'guest' && (!role.reserved || (scope === 'site' && role.key === 'admin')))
    .map((role) => ({ key: role.key, name: role.name }));
}

export function selectedRole(action: string, roles: AssignableRole[]): AssignableRole | undefined {
  if (!action.startsWith('role:')) return undefined;
  const roleKey = action.slice(5);
  return roles.find((role) => role.key === roleKey);
}

export function roleAssignmentNotice(count: number, roleName: string) {
  return `${roleName} assigned to ${count} ${count === 1 ? 'User' : 'Users'}.`;
}

export function roleAssignmentError(error: unknown) {
  const apiError = error as ApiError;
  if (apiError?.code === 'role_not_assignable' || apiError?.code === 'role_not_found') {
    return 'That role is no longer available. Reload the page and try again.';
  }
  if (apiError?.code === 'invalid_role_request') {
    return 'No roles were changed. Select up to 100 current Network users and try again.';
  }
  return 'No roles were changed. Try again.';
}
