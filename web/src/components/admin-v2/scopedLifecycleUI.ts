export type ScopedLifecycleResource = {
  available: boolean;
  exact_state: 'inherit' | 'enabled' | 'disabled';
  effective_state: 'enabled' | 'disabled';
  blockers: Array<{ code: string; resource_key?: string }>;
};

export type ScopedLifecycleAction = {
  desiredState: 'enabled' | 'disabled' | null;
  disabled: boolean;
  statusLabel: string | null;
  inheritAllowed: boolean;
};

export function scopedLifecycleAction(
  resource: ScopedLifecycleResource,
  scopeType: 'site' | 'network' | 'platform',
): ScopedLifecycleAction {
  const blockers = new Set(resource.blockers.map((blocker) => blocker.code));
  if (blockers.has('scope_not_supported')) {
    return { desiredState: null, disabled: true, statusLabel: scopeType === 'site' ? 'Network only' : 'Not available here', inheritAllowed: false };
  }
  const desiredState = resource.effective_state === 'enabled' ? 'disabled' : 'enabled';
  const unavailable = !resource.available || blockers.has('dependency_unavailable');
  return {
    desiredState,
    disabled: unavailable || (desiredState === 'disabled' && blockers.has('active_dependent')),
    statusLabel: null,
    inheritAllowed: resource.exact_state !== 'inherit' && !unavailable,
  };
}
