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
};

type StoredCallback = (...args: never[]) => unknown;

type Registration = {
  callback: StoredCallback;
  order: number;
  priority: number;
};

const DEFAULT_PRIORITY = 10;
const DEFAULT_MAX_CALLBACKS = 1_000;

export class Hooks<
  Actions extends { [Name in keyof Actions]: readonly unknown[] } = ActionDefinitions,
  Filters extends { [Name in keyof Filters]: FilterDefinition } = FilterDefinitions,
> {
  readonly #actions = new Map<string, Registration[]>();
  readonly #filters = new Map<string, Registration[]>();
  readonly #maxCallbacks: number;
  #callbackCount = 0;
  #nextOrder = 0;
  #frozen = false;

  constructor(options: HooksOptions = {}) {
    const maxCallbacks = options.maxCallbacks ?? DEFAULT_MAX_CALLBACKS;
    if (!Number.isSafeInteger(maxCallbacks) || maxCallbacks < 1) {
      throw new RangeError('maxCallbacks must be a positive safe integer');
    }
    this.#maxCallbacks = maxCallbacks;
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
    return this.#add(this.#actions, name, callback, priority);
  }

  removeAction<Name extends keyof Actions & string>(
    name: Name,
    callback: ActionCallback<Actions[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#remove(this.#actions, name, callback, priority);
  }

  addFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#add(this.#filters, name, callback, priority);
  }

  removeFilter<Name extends keyof Filters & string>(
    name: Name,
    callback: FilterCallback<Filters[Name]>,
    priority = DEFAULT_PRIORITY,
  ): boolean {
    return this.#remove(this.#filters, name, callback, priority);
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
      await callback(...args);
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
      filteredValue = await callback(filteredValue, ...args);
    }
    return filteredValue;
  }

  #add(
    registry: Map<string, Registration[]>,
    name: string,
    callback: StoredCallback,
    priority: number,
  ): boolean {
    this.#requireMutable();
    this.#validateName(name);
    this.#validatePriority(priority);

    const registrations = registry.get(name) ?? [];
    if (registrations.some((entry) => entry.callback === callback && entry.priority === priority)) {
      return false;
    }
    if (this.#callbackCount >= this.#maxCallbacks) {
      throw new RangeError(`Hook registry cannot exceed ${this.#maxCallbacks} callbacks`);
    }

    registrations.push({ callback, priority, order: this.#nextOrder });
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
  ): boolean {
    this.#requireMutable();
    this.#validateName(name);
    this.#validatePriority(priority);

    const registrations = registry.get(name);
    if (!registrations) return false;
    const index = registrations.findIndex(
      (entry) => entry.callback === callback && entry.priority === priority,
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
}
