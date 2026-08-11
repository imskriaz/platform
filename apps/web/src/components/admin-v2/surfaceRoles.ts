export type SurfaceRole = 'platform' | 'network' | 'admin' | 'user' | 'guest';
export type RoleSurface = 'platform' | 'network' | 'site' | 'user';

export const surfaceRoleDefinitions: ReadonlyArray<{
  role: SurfaceRole;
  scope: string;
  principal: string;
}> = [
  { role: 'platform', scope: 'Platform administration', principal: 'Global user with Platform authority' },
  { role: 'network', scope: 'Network administration', principal: 'User authorized for the current Network' },
  { role: 'admin', scope: 'Site administration', principal: 'Administrator projected into the current Site' },
  { role: 'user', scope: 'Signed-in experience', principal: 'Global user with applicable access' },
  { role: 'guest', scope: 'Granted Site resources only', principal: 'Temporary Site principal without a user record' },
] as const;

export function projectSurfaceRole(role: SurfaceRole, surface: RoleSurface): SurfaceRole {
  if (role === 'guest') return role;
  if (surface === 'user') return 'user';
  if (surface === 'site' && (role === 'platform' || role === 'network')) return 'admin';
  if (surface === 'network' && role === 'platform') return 'network';
  return role;
}
