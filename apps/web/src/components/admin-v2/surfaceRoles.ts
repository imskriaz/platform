export type SurfaceRole = 'platform_admin' | 'network_admin' | 'admin' | 'user' | 'guest';
export type RoleSurface = 'platform' | 'network' | 'site' | 'user';

export const surfaceRoleDefinitions: ReadonlyArray<{
  role: SurfaceRole;
  scope: string;
  principal: string;
}> = [
  { role: 'platform_admin', scope: 'Platform administration', principal: 'Global user with Platform Admin authority' },
  { role: 'network_admin', scope: 'Network administration', principal: 'User authorized as Network Admin for the current Network' },
  { role: 'admin', scope: 'Site administration', principal: 'Administrator projected into the current Site' },
  { role: 'user', scope: 'Signed-in experience', principal: 'Global user with applicable access' },
  { role: 'guest', scope: 'Granted Site resources only', principal: 'Temporary Site principal without a user record' },
] as const;

export function projectSurfaceRole(role: SurfaceRole, surface: RoleSurface): SurfaceRole {
  if (role === 'guest') return role;
  if (surface === 'user') return 'user';
  if (surface === 'site' && (role === 'platform_admin' || role === 'network_admin')) return 'admin';
  if (surface === 'network' && role === 'platform_admin') return 'network_admin';
  return role;
}
