export type ActionDefinitions = Record<string, readonly unknown[]>;

export type FilterDefinition = {
  value: unknown;
  args: readonly unknown[];
};

export type FilterDefinitions = Record<string, FilterDefinition>;

export type ActionCallback<Arguments extends readonly unknown[]> = (
  ...args: Arguments
) => void | Promise<void>;

export type FilterCallback<Definition extends FilterDefinition> = (
  value: Definition['value'],
  ...args: Definition['args']
) => Definition['value'] | Promise<Definition['value']>;

export type HooksOptions = {
  maxCallbacks?: number;
  callbackTimeoutMs?: number;
};

export type HookOwner = 'core' | `module:${string}`;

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
};

const DEFAULT_PRIORITY = 10;
const DEFAULT_MAX_CALLBACKS = 1_000;
const DEFAULT_CALLBACK_TIMEOUT_MS = 5_000;
const hookScopeToken = Symbol('hook-scope');

export class Hooks<
  Actions extends { [Name in keyof Actions]: readonly unknown[] } = ActionDefinitions,
  Filters extends { [Name in keyof Filters]: FilterDefinition } = FilterDefinitions,
> {
  readonly #actions = new Map<string, Registration[]>();
  readonly #filters = new Map<string, Registration[]>();
  readonly #maxCallbacks: number;
  readonly #callbackTimeoutMs: number;
  #callbackCount = 0;
  #nextOrder = 0;
  #frozen = false;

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
  }

  get callbackCount(): number {
    return this.#callbackCount;
  }

  get isFrozen(): boolean {
    return this.#frozen;
  }

  addAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#add(this.#actions, name, callback, priority, 'core');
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
  ): boolean {
    return this.#add(this.#filters, name, callback, priority, 'core');
  }

  removeFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#remove(this.#filters, name, callback, priority, 'core');
  }

  scope(options: HookScopeOptions): HookScope<Actions, Filters> {
    if (options.owner !== 'core' && !/^module:[a-z][a-z0-9-]{0,63}$/u.test(options.owner)) {
      throw new TypeError('Hook owner must be core or a valid module owner');
    }
    if (!/^([a-z][a-z0-9-]{0,63}\.)+$/u.test(options.prefix)) {
      throw new TypeError('Hook prefix must contain lowercase namespace segments');
    }
    return new HookScope(this, options.owner, options.prefix, options.names);
  }

  freeze(): void {
    this.#frozen = true;
  }

  async doAction<Name extends keyof Actions & string>(
    name: Name,
    ...args: Actions[Name]
  ): Promise<void> {
    this.#requireFrozen();
    const callbacks = this.#ordered(this.#actions.get(name));
    for (const registration of callbacks) {
      const callback = registration.callback as ActionCallback<Actions[Name]>;
      await this.#withTimeout(Promise.resolve(callback(...args)));
    }
  }

  async applyFilters<Name extends keyof Filters & string>(
    name: Name,
    value: Filters[Name]['value'],
    ...args: Filters[Name]['args']
  ): Promise<Filters[Name]['value']> {
    this.#requireFrozen();
    let filteredValue = value;
    const callbacks = this.#ordered(this.#filters.get(name));
    for (const registration of callbacks) {
      const callback = registration.callback as FilterCallback<Filters[Name]>;
      filteredValue = await this.#withTimeout(Promise.resolve(callback(filteredValue, ...args)));
    }
    return filteredValue;
  }

  #add(
    registry: Map<string, Registration[]>,
    name: string,
    callback: StoredCallback,
    priority: number,
    owner: HookOwner,
  ): boolean {
    this.#requireMutable();
    this.#validateName(name);
    this.#validatePriority(priority);

    const registrations = registry.get(name) ?? [];
    if (registrations.some((entry) => entry.callback === callback && entry.priority === priority && entry.owner === owner)) {
      return false;
    }
    if (this.#callbackCount >= this.#maxCallbacks) {
      throw new RangeError(`Hook registry cannot exceed ${this.#maxCallbacks} callbacks`);
    }

    registrations.push({ callback, priority, order: this.#nextOrder, owner });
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

  #requireMutable(): void {
    if (this.#frozen) throw new Error('Hook registry is frozen');
  }

  #requireFrozen(): void {
    if (!this.#frozen) throw new Error('Hook registry must be frozen before execution');
  }

  #validateName(name: string): void {
    if (name.length === 0 || name.length > 160) {
      throw new TypeError('Hook name must contain between 1 and 160 characters');
    }
  }

  #validatePriority(priority: number): void {
    if (!Number.isSafeInteger(priority)) throw new TypeError('Hook priority must be a safe integer');
  }

  async #withTimeout<T>(operation: Promise<T>): Promise<T> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const expiry = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Hook callback exceeded its execution time limit')), this.#callbackTimeoutMs);
    });
    try {
      return await Promise.race([operation, expiry]);
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  addActionFor<Name extends keyof Actions & string>(
    token: typeof hookScopeToken,
    owner: HookOwner,
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    return this.#add(this.#actions, name, callback, priority, owner);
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
  ): boolean {
    if (token !== hookScopeToken) throw new Error('Hook scope token is invalid');
    return this.#add(this.#filters, name, callback, priority, owner);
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

  addAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    this.#assertName(name);
    return this.registry.addActionFor(hookScopeToken, this.owner, name, callback, priority);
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
  ): boolean {
    this.#assertName(name);
    return this.registry.addFilterFor(hookScopeToken, this.owner, name, callback, priority);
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

  #assertName(name: string): void {
    if (!name.startsWith(this.prefix)) {
      throw new TypeError(`Hook ${name} is outside the ${this.prefix} namespace`);
    }
    if (this.names && !this.names.has(name)) {
      throw new TypeError(`Hook ${name} is not declared by this package`);
    }
  }
}
