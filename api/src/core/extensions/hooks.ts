import { AsyncLocalStorage } from 'node:async_hooks';

export type ActionDefinitions = Record<string, readonly unknown[]>;

export type FilterDefinition = {
  value: unknown;
  args: readonly unknown[];
};

export type FilterDefinitions = Record<string, FilterDefinition>;

export type HookCallbackContext = Readonly<{
  signal: AbortSignal;
  invocation: Readonly<{ deadlineAt: number; consume(): boolean }>;
}>;

export type ActionCallback<Arguments extends readonly unknown[]> = (
  ...args: [...Arguments, context: HookCallbackContext]
) => void | Promise<void>;

export type FilterCallback<Definition extends FilterDefinition> = (
  value: Definition['value'],
  ...args: [...Definition['args'], context: HookCallbackContext]
) => Definition['value'] | Promise<Definition['value']>;

export type HooksOptions = {
  maxCallbacks?: number;
  callbackTimeoutMs?: number;
  invocationTimeoutMs?: number;
  maxInvocations?: number;
};

export type HookOwnerMetrics = Readonly<{
  owner: HookOwner;
  callbackCount: number;
  actionCount: number;
  filterCount: number;
  failureCount: number;
  totalDurationMs: number;
}>;

export type HookOwner = 'core' | `plugin:${string}`;

export type HookScopeOptions = {
  owner: HookOwner;
  prefix: string;
  names?: readonly string[];
};

type StoredCallback = (...args: never[]) => unknown;

type Registration = {
  callback: StoredCallback;
  order: number;
  priority: number;
  owner: HookOwner;
  acceptedArgs?: number;
};

type HookInvocationContext = Readonly<{
  actionStack: readonly string[];
  filterStack: readonly string[];
  budget: HookCallbackContext['invocation'];
}>;

const DEFAULT_PRIORITY = 10;
const DEFAULT_MAX_CALLBACKS = 1_000;
const DEFAULT_CALLBACK_TIMEOUT_MS = 5_000;
const DEFAULT_INVOCATION_TIMEOUT_MS = 1_000;
const DEFAULT_MAX_INVOCATIONS = 1_000;
const hookScopeToken = Symbol('hook-scope');

export class Hooks<
  Actions extends { [Name in keyof Actions]: readonly unknown[] } = ActionDefinitions,
  Filters extends { [Name in keyof Filters]: FilterDefinition } = FilterDefinitions,
> {
  readonly #actions = new Map<string, Registration[]>();
  readonly #filters = new Map<string, Registration[]>();
  readonly #maxCallbacks: number;
  readonly #callbackTimeoutMs: number;
  readonly #invocationTimeoutMs: number;
  readonly #maxInvocations: number;
  readonly #actionCounts = new Map<string, number>();
  readonly #invocationContext = new AsyncLocalStorage<HookInvocationContext>();
  readonly #metrics = new Map<HookOwner, { callbackCount: number; actionCount: number; filterCount: number; failureCount: number; totalDurationMs: number }>();
  readonly #activeCallbacks = new Set<Promise<unknown>>();
  readonly #activeControllers = new Set<AbortController>();
  #callbackCount = 0;
  #nextOrder = 0;
  #frozen = false;
  #draining = false;

  constructor(options: HooksOptions = {}) {
    const maxCallbacks = options.maxCallbacks ?? DEFAULT_MAX_CALLBACKS;
    if (!Number.isSafeInteger(maxCallbacks) || maxCallbacks < 1) {
      throw new RangeError('maxCallbacks must be a positive safe integer');
    }
    this.#maxCallbacks = maxCallbacks;
    const callbackTimeoutMs = options.callbackTimeoutMs ?? DEFAULT_CALLBACK_TIMEOUT_MS;
    if (!Number.isSafeInteger(callbackTimeoutMs) || callbackTimeoutMs < 1 || callbackTimeoutMs > 60_000) {
      throw new RangeError('callbackTimeoutMs must be a safe integer between 1 and 60000');
    }
    this.#callbackTimeoutMs = callbackTimeoutMs;
    const invocationTimeoutMs = options.invocationTimeoutMs ?? DEFAULT_INVOCATION_TIMEOUT_MS;
    const maxInvocations = options.maxInvocations ?? DEFAULT_MAX_INVOCATIONS;
    if (!Number.isSafeInteger(invocationTimeoutMs) || invocationTimeoutMs < 1 || invocationTimeoutMs > 60_000) throw new RangeError('invocationTimeoutMs must be between 1 and 60000');
    if (!Number.isSafeInteger(maxInvocations) || maxInvocations < 1 || maxInvocations > 1_000) throw new RangeError('maxInvocations must be between 1 and 1000');
    this.#invocationTimeoutMs = invocationTimeoutMs; this.#maxInvocations = maxInvocations;
  }

  get callbackCount(): number {
    return this.#callbackCount;
  }

  get isFrozen(): boolean {
    return this.#frozen;
  }

  /** Returns bounded, argument-free diagnostics suitable for health metrics. */
  metrics(): readonly HookOwnerMetrics[] {
    return Object.freeze([...this.#metrics.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([owner, value]) => Object.freeze({
      owner,
      callbackCount: value.callbackCount,
      actionCount: value.actionCount,
      filterCount: value.filterCount,
      failureCount: value.failureCount,
      totalDurationMs: Number(value.totalDurationMs.toFixed(3)),
    })));
  }

  addAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
    acceptedArgs?: number,
  ): boolean {
    return this.#add(this.#actions, name, callback, priority, 'core', acceptedArgs);
  }

  removeAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#remove(this.#actions, name, callback, priority, 'core');
  }

  addFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
    acceptedArgs?: number,
  ): boolean {
    return this.#add(this.#filters, name, callback, priority, 'core', acceptedArgs);
  }

  removeFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#remove(this.#filters, name, callback, priority, 'core');
  }

  scope(options: HookScopeOptions): HookScope<Actions, Filters> {
    if (options.owner !== 'core' && !/^plugin:[a-z][a-z0-9-]{0,63}$/u.test(options.owner)) {
      throw new TypeError('Hook owner must be core or a valid Plugin owner');
    }
    if (!/^([a-z][a-z0-9-]{0,63}\.)+$/u.test(options.prefix)) {
      throw new TypeError('Hook prefix must contain lowercase namespace segments');
    }
    return new HookScope(this, options.owner, options.prefix, options.names);
  }

  freeze(): void {
    this.#frozen = true;
  }

  async drain(timeoutMs = this.#callbackTimeoutMs): Promise<void> {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
      throw new RangeError('Hook drain timeout must be a safe integer between 1 and 60000');
    }
    this.#draining = true;
    const reason = new Error('Hook registry is draining');
    for (const controller of this.#activeControllers) controller.abort(reason);
    const active = [...this.#activeCallbacks];
    if (active.length === 0) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled(active),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Hook callbacks did not stop before the drain deadline')), timeoutMs);
        }),
      ]);
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  async doAction<Name extends keyof Actions & string>(
    name: Name,
    ...args: Actions[Name]
  ): Promise<void> {
    this.#requireFrozen();
    const callbacks = this.#ordered(this.#actions.get(name));
    this.#actionCounts.set(name, (this.#actionCounts.get(name) ?? 0) + 1);
    const parent = this.#invocationContext.getStore();
    const context: HookInvocationContext = {
      actionStack: [...(parent?.actionStack ?? []), name],
      filterStack: parent?.filterStack ?? [],
      budget: parent?.budget ?? this.#invocationBudget(),
    };
    await this.#invocationContext.run(context, async () => {
      for (const registration of callbacks) {
        const callback = registration.callback as ActionCallback<Actions[Name]>;
        const started = performance.now();
        let failed = false;
        try {
          const callbackArguments = registration.acceptedArgs === undefined
            ? args
            : args.slice(0, registration.acceptedArgs) as unknown as Actions[Name];
          await this.#invokeCallback((context) => callback(...[
            ...callbackArguments,
            context,
          ] as [...Actions[Name], HookCallbackContext]));
        } catch (error) {
          failed = true;
          throw error;
        } finally {
          this.#recordMetric(registration, 'action', performance.now() - started, failed);
        }
      }
    });
  }

  async applyFilters<Name extends keyof Filters & string>(
    name: Name,
    value: Filters[Name]['value'],
    ...args: Filters[Name]['args']
  ): Promise<Filters[Name]['value']> {
    this.#requireFrozen();
    let filteredValue = value;
    const callbacks = this.#ordered(this.#filters.get(name));
    const parent = this.#invocationContext.getStore();
    const context: HookInvocationContext = {
      actionStack: parent?.actionStack ?? [],
      filterStack: [...(parent?.filterStack ?? []), name],
      budget: parent?.budget ?? this.#invocationBudget(),
    };
    await this.#invocationContext.run(context, async () => {
      for (const registration of callbacks) {
        const callback = registration.callback as FilterCallback<Filters[Name]>;
        const started = performance.now();
        let failed = false;
        try {
          const callbackArguments = registration.acceptedArgs === undefined
            ? args
            : args.slice(0, Math.max(0, registration.acceptedArgs - 1)) as unknown as Filters[Name]['args'];
          filteredValue = await this.#invokeCallback((context) => callback(filteredValue, ...[
            ...callbackArguments,
            context,
          ] as [...Filters[Name]['args'], HookCallbackContext]));
        } catch (error) {
          failed = true;
          throw error;
        } finally {
          this.#recordMetric(registration, 'filter', performance.now() - started, failed);
        }
      }
    });
    return filteredValue;
  }

  add_action<Name extends keyof Actions & string>(name: Name, callback: ActionCallback<Actions[Name]>, priority = DEFAULT_PRIORITY, acceptedArgs?: number): boolean {
    return this.addAction(name, callback, priority, acceptedArgs);
  }

  remove_action<Name extends keyof Actions & string>(name: Name, callback: ActionCallback<Actions[Name]>, priority = DEFAULT_PRIORITY): boolean {
    return this.removeAction(name, callback, priority);
  }

  do_action<Name extends keyof Actions & string>(name: Name, ...args: Actions[Name]): Promise<void> {
    return this.doAction(name, ...args);
  }

  add_filter<Name extends keyof Filters & string>(name: Name, callback: FilterCallback<Filters[Name]>, priority = DEFAULT_PRIORITY, acceptedArgs?: number): boolean {
    return this.addFilter(name, callback, priority, acceptedArgs);
  }

  remove_filter<Name extends keyof Filters & string>(name: Name, callback: FilterCallback<Filters[Name]>, priority = DEFAULT_PRIORITY): boolean {
    return this.removeFilter(name, callback, priority);
  }

  apply_filters<Name extends keyof Filters & string>(name: Name, value: Filters[Name]['value'], ...args: Filters[Name]['args']): Promise<Filters[Name]['value']> {
    return this.applyFilters(name, value, ...args);
  }

  has_action<Name extends keyof Actions & string>(name: Name, callback?: ActionCallback<Actions[Name]>): number | false {
    return this.hasAction(name, callback);
  }

  has_filter<Name extends keyof Filters & string>(name: Name, callback?: FilterCallback<Filters[Name]>): number | false {
    return this.hasFilter(name, callback);
  }

  did_action<Name extends keyof Actions & string>(name: Name): number {
    return this.didAction(name);
  }

  doing_action(name?: string): boolean | string {
    return this.doingAction(name);
  }

  doing_filter(name?: string): boolean | string {
    return this.doingFilter(name);
  }

  current_action(): string | undefined {
    return this.currentAction();
  }

  current_filter(): string | undefined {
    return this.currentFilter();
  }

  remove_all_actions<Name extends keyof Actions & string>(name?: Name): void {
    this.removeAllActions(name);
  }

  remove_all_filters<Name extends keyof Filters & string>(name?: Name): void {
    this.removeAllFilters(name);
  }

  apply_filters_ref_array<Name extends keyof Filters & string>(
    name: Name,
    args: readonly [Filters[Name]['value'], ...Filters[Name]['args']],
  ): Promise<Filters[Name]['value']> {
    return this.applyFiltersRefArray(name, args);
  }

  hasAction<Name extends keyof Actions & string>(name: Name, callback?: ActionCallback<Actions[Name]>): number | false {
    return this.#priority(this.#actions.get(name), callback as StoredCallback | undefined);
  }

  hasFilter<Name extends keyof Filters & string>(name: Name, callback?: FilterCallback<Filters[Name]>): number | false {
    return this.#priority(this.#filters.get(name), callback as StoredCallback | undefined);
  }

  didAction<Name extends keyof Actions & string>(name: Name): number {
    return this.#actionCounts.get(name) ?? 0;
  }

  doingAction(name?: string): boolean | string {
    const current = this.#invocationContext.getStore()?.actionStack.at(-1);
    return name === undefined ? current !== undefined : current === name;
  }

  doingFilter(name?: string): boolean | string {
    const current = this.#invocationContext.getStore()?.filterStack.at(-1);
    return name === undefined ? current !== undefined : current === name;
  }

  currentAction(): string | undefined {
    return this.#invocationContext.getStore()?.actionStack.at(-1);
  }

  currentFilter(): string | undefined {
    return this.#invocationContext.getStore()?.filterStack.at(-1);
  }

  removeAllActions<Name extends keyof Actions & string>(name?: Name): void {
    this.#removeAll(this.#actions, name);
  }

  removeAllFilters<Name extends keyof Filters & string>(name?: Name): void {
    this.#removeAll(this.#filters, name);
  }

  removeAllActionsFor<Name extends keyof Actions & string>(token: typeof hookScopeToken, owner: HookOwner, name?: Name): void {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    this.#removeAllOwned(this.#actions, owner, name);
  }

  removeAllFiltersFor<Name extends keyof Filters & string>(token: typeof hookScopeToken, owner: HookOwner, name?: Name): void {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    this.#removeAllOwned(this.#filters, owner, name);
  }

  async applyFiltersRefArray<Name extends keyof Filters & string>(
    name: Name,
    args: readonly [Filters[Name]['value'], ...Filters[Name]['args']],
  ): Promise<Filters[Name]['value']> {
    const [value, ...extra] = args;
    return this.applyFilters(name, value, ...extra as Filters[Name]['args']);
  }

  #add(
    registry: Map<string, Registration[]>,
    name: string,
    callback: StoredCallback,
    priority: number,
    owner: HookOwner,
    acceptedArgs?: number,
  ): boolean {
    this.#requireMutable();
    this.#validateName(name);
    this.#validatePriority(priority);
    this.#validateAcceptedArgs(acceptedArgs);

    const registrations = registry.get(name) ?? [];
    if (registrations.some((entry) => entry.callback === callback && entry.priority === priority && entry.owner === owner)) {
      return false;
    }
    if (this.#callbackCount >= this.#maxCallbacks) {
      throw new RangeError(`Hook registry cannot exceed ${this.#maxCallbacks} callbacks`);
    }

    registrations.push({ callback, priority, order: this.#nextOrder, owner, acceptedArgs });
    this.#nextOrder += 1;
    this.#callbackCount += 1;
    registry.set(name, registrations);
    return true;
  }

  #remove(
    registry: Map<string, Registration[]>,
    name: string,
    callback: StoredCallback,
    priority: number,
    owner: HookOwner,
  ): boolean {
    this.#requireMutable();
    this.#validateName(name);
    this.#validatePriority(priority);

    const registrations = registry.get(name);
    if (!registrations) return false;
    const index = registrations.findIndex(
      (entry) => entry.callback === callback && entry.priority === priority && entry.owner === owner,
    );
    if (index === -1) return false;

    registrations.splice(index, 1);
    this.#callbackCount -= 1;
    if (registrations.length === 0) registry.delete(name);
    return true;
  }

  #ordered(registrations: Registration[] | undefined): Registration[] {
    return [...(registrations ?? [])].sort(
      (left, right) => left.priority - right.priority || left.order - right.order,
    );
  }

  #priority(registrations: Registration[] | undefined, callback?: StoredCallback): number | false {
    if (!registrations || registrations.length === 0) return false;
    const matching = callback === undefined
      ? registrations
      : registrations.filter((registration) => registration.callback === callback);
    return matching.length === 0 ? false : Math.min(...matching.map((registration) => registration.priority));
  }

  #removeAll(registry: Map<string, Registration[]>, name?: string): void {
    this.#requireMutable();
    if (name !== undefined) {
      this.#callbackCount -= registry.get(name)?.length ?? 0;
      registry.delete(name);
      return;
    }
    this.#callbackCount -= [...registry.values()].reduce((total, callbacks) => total + callbacks.length, 0);
    registry.clear();
  }

  #removeAllOwned(registry: Map<string, Registration[]>, owner: HookOwner, name?: string): void {
    this.#requireMutable();
    const names = name === undefined ? [...registry.keys()] : [name];
    for (const hookName of names) {
      const registrations = registry.get(hookName);
      if (!registrations) continue;
      const remaining = registrations.filter((registration) => registration.owner !== owner);
      this.#callbackCount -= registrations.length - remaining.length;
      if (remaining.length === 0) registry.delete(hookName);
      else registry.set(hookName, remaining);
    }
  }

  #requireMutable(): void {
    if (this.#frozen) throw new Error('Hook registry is frozen');
  }

  #requireFrozen(): void {
    if (!this.#frozen) throw new Error('Hook registry must be frozen before execution');
    if (this.#draining) throw new Error('Hook registry is draining');
  }

  #validateName(name: string): void {
    if (name.length === 0 || name.length > 160) {
      throw new TypeError('Hook name must contain between 1 and 160 characters');
    }
  }

  #validatePriority(priority: number): void {
    if (!Number.isSafeInteger(priority)) throw new TypeError('Hook priority must be a safe integer');
  }

  #validateAcceptedArgs(acceptedArgs: number | undefined): void {
    if (acceptedArgs !== undefined && (!Number.isSafeInteger(acceptedArgs) || acceptedArgs < 0)) {
      throw new TypeError('accepted_args must be a non-negative safe integer');
    }
  }

  #recordMetric(registration: Registration, kind: 'action' | 'filter', durationMs: number, failed: boolean): void {
    const current = this.#metrics.get(registration.owner) ?? { callbackCount: 0, actionCount: 0, filterCount: 0, failureCount: 0, totalDurationMs: 0 };
    current.callbackCount += 1;
    if (kind === 'action') current.actionCount += 1;
    else current.filterCount += 1;
    if (failed) current.failureCount += 1;
    current.totalDurationMs += Math.max(0, durationMs);
    this.#metrics.set(registration.owner, current);
  }

  async #invokeCallback<T>(operation: (context: HookCallbackContext) => T | Promise<T>): Promise<T> {
    const controller = new AbortController();
    const context = Object.freeze({ signal: controller.signal, invocation: this.#invocationContext.getStore()?.budget ?? this.#invocationBudget() });
    this.#activeControllers.add(controller);
    let tracked: Promise<T>;
    try {
      tracked = Promise.resolve(operation(context));
    } catch (error) {
      this.#activeControllers.delete(controller);
      throw error;
    }
    const settled = tracked.finally(() => {
      this.#activeControllers.delete(controller);
      this.#activeCallbacks.delete(settled);
    });
    this.#activeCallbacks.add(settled);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const expiry = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        const error = new Error('Hook callback exceeded its execution time limit');
        controller.abort(error);
        reject(error);
      }, this.#callbackTimeoutMs);
    });
    try {
      return await Promise.race([settled, expiry]);
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  #invocationBudget(): HookCallbackContext['invocation'] {
    let remaining = this.#maxInvocations;
    const deadlineAt = Date.now() + this.#invocationTimeoutMs;
    return Object.freeze({ deadlineAt, consume: () => {
      if (Date.now() >= deadlineAt || remaining <= 0) return false;
      remaining -= 1; return true;
    } });
  }

  addActionFor<Name extends keyof Actions & string>(
    token: typeof hookScopeToken,
    owner: HookOwner,
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
    acceptedArgs?: number,
  ): boolean {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    return this.#add(this.#actions, name, callback, priority, owner, acceptedArgs);
  }

  removeActionFor<Name extends keyof Actions & string>(
    token: typeof hookScopeToken,
    owner: HookOwner,
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    return this.#remove(this.#actions, name, callback, priority, owner);
  }

  addFilterFor<Name extends keyof Filters & string>(
    token: typeof hookScopeToken,
    owner: HookOwner,
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
    acceptedArgs?: number,
  ): boolean {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    return this.#add(this.#filters, name, callback, priority, owner, acceptedArgs);
  }

  removeFilterFor<Name extends keyof Filters & string>(
    token: typeof hookScopeToken,
    owner: HookOwner,
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    return this.#remove(this.#filters, name, callback, priority, owner);
  }
}

export class HookScope<
  Actions extends { [Name in keyof Actions]: readonly unknown[] },
  Filters extends { [Name in keyof Filters]: FilterDefinition },
> {
  private readonly registry: Hooks<Actions, Filters>;
  private readonly owner: HookOwner;
  private readonly prefix: string;
  private readonly names: ReadonlySet<string> | undefined;

  constructor(
    registry: Hooks<Actions, Filters>,
    owner: HookOwner,
    prefix: string,
    names?: readonly string[],
  ) {
    this.registry = registry;
    this.owner = owner;
    this.prefix = prefix;
    this.names = names ? new Set(names) : undefined;
  }

  get callbackCount(): number {
    return this.registry.callbackCount;
  }

  get isFrozen(): boolean {
    return this.registry.isFrozen;
  }

  metrics(): readonly HookOwnerMetrics[] {
    return this.registry.metrics();
  }

  drain(timeoutMs?: number): Promise<void> {
    return this.registry.drain(timeoutMs);
  }

  addAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
    acceptedArgs?: number,
  ): boolean {
    this.#assertName(name);
    return this.registry.addActionFor(hookScopeToken, this.owner, name, callback, priority, acceptedArgs);
  }

  removeAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    this.#assertName(name);
    return this.registry.removeActionFor(hookScopeToken, this.owner, name, callback, priority);
  }

  addFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
    acceptedArgs?: number,
  ): boolean {
    this.#assertName(name);
    return this.registry.addFilterFor(hookScopeToken, this.owner, name, callback, priority, acceptedArgs);
  }

  removeFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    this.#assertName(name);
    return this.registry.removeFilterFor(hookScopeToken, this.owner, name, callback, priority);
  }

  async doAction<Name extends keyof Actions & string>(name: Name, ...args: Actions[Name]): Promise<void> {
    this.#assertName(name);
    return this.registry.doAction(name, ...args);
  }

  async applyFilters<Name extends keyof Filters & string>(
    name: Name,
    value: Filters[Name]['value'],
    ...args: Filters[Name]['args']
  ): Promise<Filters[Name]['value']> {
    this.#assertName(name);
    return this.registry.applyFilters(name, value, ...args);
  }

  async applyFiltersRefArray<Name extends keyof Filters & string>(
    name: Name,
    args: readonly [Filters[Name]['value'], ...Filters[Name]['args']],
  ): Promise<Filters[Name]['value']> {
    this.#assertName(name);
    return this.registry.applyFiltersRefArray(name, args);
  }

  add_action<Name extends keyof Actions & string>(name: Name, callback: ActionCallback<Actions[Name]>, priority = DEFAULT_PRIORITY, acceptedArgs?: number): boolean {
    return this.addAction(name, callback, priority, acceptedArgs);
  }

  remove_action<Name extends keyof Actions & string>(name: Name, callback: ActionCallback<Actions[Name]>, priority = DEFAULT_PRIORITY): boolean {
    return this.removeAction(name, callback, priority);
  }

  add_filter<Name extends keyof Filters & string>(name: Name, callback: FilterCallback<Filters[Name]>, priority = DEFAULT_PRIORITY, acceptedArgs?: number): boolean {
    return this.addFilter(name, callback, priority, acceptedArgs);
  }

  remove_filter<Name extends keyof Filters & string>(name: Name, callback: FilterCallback<Filters[Name]>, priority = DEFAULT_PRIORITY): boolean {
    return this.removeFilter(name, callback, priority);
  }

  do_action<Name extends keyof Actions & string>(name: Name, ...args: Actions[Name]): Promise<void> {
    return this.doAction(name, ...args);
  }

  apply_filters<Name extends keyof Filters & string>(name: Name, value: Filters[Name]['value'], ...args: Filters[Name]['args']): Promise<Filters[Name]['value']> {
    return this.applyFilters(name, value, ...args);
  }

  apply_filters_ref_array<Name extends keyof Filters & string>(name: Name, args: readonly [Filters[Name]['value'], ...Filters[Name]['args']]): Promise<Filters[Name]['value']> {
    return this.applyFiltersRefArray(name, args);
  }

  has_action<Name extends keyof Actions & string>(name: Name, callback?: ActionCallback<Actions[Name]>): number | false {
    return this.registry.hasAction(name, callback);
  }

  has_filter<Name extends keyof Filters & string>(name: Name, callback?: FilterCallback<Filters[Name]>): number | false {
    return this.registry.hasFilter(name, callback);
  }

  did_action<Name extends keyof Actions & string>(name: Name): number {
    return this.registry.didAction(name);
  }

  doing_action(name?: string): boolean | string {
    return this.registry.doingAction(name);
  }

  doing_filter(name?: string): boolean | string {
    return this.registry.doingFilter(name);
  }

  current_action(): string | undefined {
    return this.registry.currentAction();
  }

  current_filter(): string | undefined {
    return this.registry.currentFilter();
  }

  remove_all_actions<Name extends keyof Actions & string>(name?: Name): void {
    this.#assertOptionalName(name);
    this.registry.removeAllActionsFor(hookScopeToken, this.owner, name);
  }

  remove_all_filters<Name extends keyof Filters & string>(name?: Name): void {
    this.#assertOptionalName(name);
    this.registry.removeAllFiltersFor(hookScopeToken, this.owner, name);
  }

  #assertName(name: string): void {
    if (!name.startsWith(this.prefix)) {
      throw new TypeError(`Hook ${name} is outside the ${this.prefix} namespace`);
    }
    if (this.names && !this.names.has(name)) {
      throw new TypeError(`Hook ${name} is not declared by this Plugin`);
    }
  }

  #assertOptionalName(name: string | undefined): void {
    if (name !== undefined) this.#assertName(name);
  }
}
