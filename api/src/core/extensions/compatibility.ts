import type {
  ActionCallback,
  FilterCallback,
  FilterDefinition,
  HookScope,
} from './hooks.ts';

/**
 * The public compatibility API for a typed hook scope.
 * The scope is supplied once during Plugin registration; calls stay typed and
 * dispatch through the same frozen Core registry as the camelCase API.
 */
export type CompatibilityHookApi<
  Actions extends { [Name in keyof Actions]: readonly unknown[] },
  Filters extends { [Name in keyof Filters]: FilterDefinition },
> = Readonly<{
  add_action<Name extends keyof Actions & string>(name: Name, callback: ActionCallback<Actions[Name]>, priority?: number, acceptedArgs?: number): boolean;
  remove_action<Name extends keyof Actions & string>(name: Name, callback: ActionCallback<Actions[Name]>, priority?: number): boolean;
  do_action<Name extends keyof Actions & string>(name: Name, ...args: Actions[Name]): Promise<void>;
  has_action<Name extends keyof Actions & string>(name: Name, callback?: ActionCallback<Actions[Name]>): number | false;
  did_action<Name extends keyof Actions & string>(name: Name): number;
  doing_action(name?: string): boolean | string;
  current_action(): string | undefined;
  remove_all_actions<Name extends keyof Actions & string>(name?: Name): void;
  add_filter<Name extends keyof Filters & string>(name: Name, callback: FilterCallback<Filters[Name]>, priority?: number, acceptedArgs?: number): boolean;
  remove_filter<Name extends keyof Filters & string>(name: Name, callback: FilterCallback<Filters[Name]>, priority?: number): boolean;
  apply_filters<Name extends keyof Filters & string>(name: Name, value: Filters[Name]['value'], ...args: Filters[Name]['args']): Promise<Filters[Name]['value']>;
  has_filter<Name extends keyof Filters & string>(name: Name, callback?: FilterCallback<Filters[Name]>): number | false;
  apply_filters_ref_array<Name extends keyof Filters & string>(name: Name, args: readonly [Filters[Name]['value'], ...Filters[Name]['args']]): Promise<Filters[Name]['value']>;
  doing_filter(name?: string): boolean | string;
  current_filter(): string | undefined;
  remove_all_filters<Name extends keyof Filters & string>(name?: Name): void;
}>;

export function createCompatibilityHookApi<
  Actions extends { [Name in keyof Actions]: readonly unknown[] },
  Filters extends { [Name in keyof Filters]: FilterDefinition },
>(hooks: HookScope<Actions, Filters>): CompatibilityHookApi<Actions, Filters> {
  return Object.freeze({
    add_action: hooks.add_action.bind(hooks),
    remove_action: hooks.remove_action.bind(hooks),
    do_action: hooks.do_action.bind(hooks),
    has_action: hooks.has_action.bind(hooks),
    did_action: hooks.did_action.bind(hooks),
    doing_action: hooks.doing_action.bind(hooks),
    current_action: hooks.current_action.bind(hooks),
    remove_all_actions: hooks.remove_all_actions.bind(hooks),
    add_filter: hooks.add_filter.bind(hooks),
    remove_filter: hooks.remove_filter.bind(hooks),
    apply_filters: hooks.apply_filters.bind(hooks),
    has_filter: hooks.has_filter.bind(hooks),
    doing_filter: hooks.doing_filter.bind(hooks),
    current_filter: hooks.current_filter.bind(hooks),
    remove_all_filters: hooks.remove_all_filters.bind(hooks),
    apply_filters_ref_array: hooks.apply_filters_ref_array.bind(hooks),
  });
}
