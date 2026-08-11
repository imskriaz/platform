export type ModuleLifecycleView = {
  available: boolean;
  exact_state: 'inherit' | 'enabled' | 'disabled';
  effective_state: 'enabled' | 'disabled';
  blockers: Array<{ code: string }>;
};

export type ModuleLifecycleAction = {
  desiredState: 'enabled' | 'disabled' | null;
  disabled: boolean;
  statusLabel: string | null;
  inheritAllowed: boolean;
};

export function moduleLifecycleAction(
  item: ModuleLifecycleView,
  scopeType: 'site' | 'network' | 'platform',
): ModuleLifecycleAction {
  const blockers = new Set(item.blockers.map((blocker) => blocker.code));
  if (blockers.has('scope_not_supported')) {
    return {
      desiredState: null,
      disabled: true,
      statusLabel: scopeType === 'site' ? 'Network only' : 'Not available here',
      inheritAllowed: false,
    };
  }
  if (blockers.has('network_activated')) {
    return {
      desiredState: null,
      disabled: true,
      statusLabel: 'Active across Network',
      inheritAllowed: false,
    };
  }

  const desiredState = item.effective_state === 'enabled' ? 'disabled' : 'enabled';
  const alwaysBlocked = !item.available || blockers.has('lifecycle_type_mismatch');
  return {
    desiredState,
    disabled: alwaysBlocked || (desiredState === 'enabled'
      ? blockers.has('dependency_inactive')
      : blockers.has('active_dependent')),
    statusLabel: null,
    inheritAllowed: item.exact_state !== 'inherit' && !alwaysBlocked,
  };
}
