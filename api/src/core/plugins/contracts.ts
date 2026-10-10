import {
  validateExtensionDependencyGraph,
  type ExtensionIdentity,
} from '@platform/extensions';

const CONTRACT_ID = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9.-]{0,63}$/u;
const OWNER_KEY = /^[a-z][a-z0-9-]{0,63}$/u;
const MAX_CONTRACTS = 256;
const DEFAULT_TIMEOUT_MS = 5_000;

export type PluginContractContext = Readonly<{
  pluginKey: string;
  signal: AbortSignal;
  networkId?: string;
  siteId?: string;
}>;

export type PluginContractCallContext = Readonly<{
  networkId?: string;
  siteId?: string;
  signal?: AbortSignal;
}>;

export type PluginContractHandler = (
  input: unknown,
  context: PluginContractContext,
) => unknown | Promise<unknown>;

export type PluginContractDefinition = Readonly<{
  id: string;
  version: number;
  owner: string;
  handle: PluginContractHandler;
}>;

export type PluginContractRegistrationScope = Readonly<{
  register(definition: Readonly<{ id: string; version: number; handle: PluginContractHandler }>): void;
}>;

export type PluginContractRegistration = Readonly<{
  owner: string;
  register: (scope: PluginContractRegistrationScope) => void;
}>;

/**
 * Core-owned provider/consumer boundary for trusted compiled Plugins.
 * Providers publish a versioned owner-prefixed contract. Consumers may call
 * only contracts supplied by themselves or an exact manifest dependency.
 */
export class PluginContractRegistry {
  readonly #definitions: ReadonlyMap<string, PluginContractDefinition>;
  readonly #manifests: ReadonlyMap<string, ExtensionIdentity>;
  readonly #timeoutMs: number;

  constructor(
    manifests: readonly ExtensionIdentity[],
    registrations: readonly PluginContractRegistration[] = [],
    timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
      throw new RangeError('Plugin contract timeout must be a safe integer between 1 and 60000.');
    }
    validateExtensionDependencyGraph(manifests, 'Plugin');
    this.#timeoutMs = timeoutMs;
    this.#manifests = new Map(manifests.map((manifest) => [manifest.key, manifest]));
    const definitions = new Map<string, PluginContractDefinition>();
    for (const registration of registrations) {
      assertOwner(registration.owner);
      if (typeof registration.register !== 'function') {
        throw new TypeError(`Plugin ${registration.owner} contract registrar is invalid.`);
      }
      const scope: PluginContractRegistrationScope = Object.freeze({
        register: (definition) => {
          if (definitions.size >= MAX_CONTRACTS) throw new RangeError('The Plugin contract registry is full.');
          const id = definition?.id;
          if (typeof id !== 'string' || !CONTRACT_ID.test(id) || !id.startsWith(`${registration.owner}.`)) {
            throw new TypeError(`Plugin contract ${String(id)} is outside its owner namespace.`);
          }
          if (!Number.isSafeInteger(definition.version) || definition.version < 1) {
            throw new TypeError(`Plugin contract ${id} has an invalid version.`);
          }
          if (typeof definition.handle !== 'function') throw new TypeError(`Plugin contract ${id} handler is invalid.`);
          if (definitions.has(id)) throw new Error(`Plugin contract ${id} is registered more than once.`);
          definitions.set(id, Object.freeze({
            id,
            version: definition.version,
            owner: registration.owner,
            handle: definition.handle,
          }));
        },
      });
      registration.register(scope);
    }
    this.#definitions = new Map(definitions);
  }

  definitions(): readonly PluginContractDefinition[] {
    return Object.freeze([...this.#definitions.values()]);
  }

  has(id: string, version: number): boolean {
    const definition = this.#definitions.get(id);
    return definition?.version === version;
  }

  async invoke(
    consumerKey: string,
    id: string,
    version: number,
    input: unknown,
    context: PluginContractCallContext = {},
  ): Promise<unknown> {
    assertOwner(consumerKey);
    if (!CONTRACT_ID.test(id) || !Number.isSafeInteger(version) || version < 1) {
      throw new TypeError('Plugin contract reference is invalid.');
    }
    const definition = this.#definitions.get(id);
    if (!definition || definition.version !== version) throw new Error(`Plugin contract ${id}@${version} is unavailable.`);
    if (definition.owner !== consumerKey && !dependsOn(this.#manifests.get(consumerKey), definition.owner)) {
      throw new Error(`Plugin ${consumerKey} must declare an exact dependency on ${definition.owner}.`);
    }
    const controller = new AbortController();
    const signal = contextSignal(context, controller);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;
    try {
      signal.throwIfAborted();
      const cancelled = new Promise<never>((_, reject) => {
        onAbort = () => reject(signal.reason);
        signal.addEventListener('abort', onAbort, { once: true });
      });
      timer = setTimeout(() => controller.abort(new Error(`Plugin contract ${id} exceeded its execution time limit.`)), this.#timeoutMs);
      const operation = Promise.resolve().then(() => {
        signal.throwIfAborted();
        return definition.handle(input, Object.freeze({ ...context, pluginKey: consumerKey, signal }));
      });
      return await Promise.race([operation, cancelled]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (onAbort) signal.removeEventListener('abort', onAbort);
      // Native composition avoids a retained forwarding listener on the caller.
      // Trusted handlers must cooperate; the isolated RPC owner fences its effects.
      controller.abort(new DOMException('The Plugin contract call finished.', 'AbortError'));
    }
  }
}

function assertOwner(value: string): void {
  if (!OWNER_KEY.test(value)) throw new TypeError(`Plugin owner ${JSON.stringify(value)} is invalid.`);
}

function dependsOn(manifest: ExtensionIdentity | undefined, owner: string): boolean {
  return Boolean(manifest?.dependencies.some((dependency) => dependency.key === owner));
}

function contextSignal(
  context: PluginContractCallContext,
  controller: AbortController,
): AbortSignal {
  const external = context.signal;
  return external instanceof AbortSignal ? AbortSignal.any([external, controller.signal]) : controller.signal;
}
