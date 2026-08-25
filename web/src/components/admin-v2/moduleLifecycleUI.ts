export type ModuleLifecycleView = {
  available: boolean;
  exact_state: 'inherit' | 'enabled' | 'disabled';
  effective_state: 'enabled' | 'disabled';
  blockers: Array<{ code: string; package_key?: string }>;
};

export type PackageDependencyView = {
  dependencies: Array<{ key: string; version: string }>;
  blockers: Array<{ code: string; package_key?: string }>;
};

export type PackageDependencyState = 'active' | 'needs_activation' | 'unavailable';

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
  const alwaysBlocked = !item.available
    || blockers.has('lifecycle_type_mismatch')
    || blockers.has('dependency_unavailable');
  return {
    desiredState,
    disabled: alwaysBlocked || (desiredState === 'disabled' && blockers.has('active_dependent')),
    statusLabel: null,
    inheritAllowed: item.exact_state !== 'inherit' && !alwaysBlocked,
  };
}

export function packageDependencyState(
  item: PackageDependencyView,
  dependencyKey: string,
): PackageDependencyState {
  const blocker = item.blockers.find((candidate) => candidate.package_key === dependencyKey);
  if (blocker?.code === 'dependency_inactive') return 'needs_activation';
  if (blocker?.code.startsWith('dependency_')) return 'unavailable';
  return 'active';
}

export function dependenciesNeedingActivation<T extends { key: string; version: string }>(
  item: { dependencies: T[]; blockers: PackageDependencyView['blockers'] },
): T[] {
  return item.dependencies.filter((dependency) => (
    packageDependencyState(item, dependency.key) === 'needs_activation'
  ));
}
