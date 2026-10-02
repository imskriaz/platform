import { validatePluginPostOrder, validatePluginPostChange, type PluginHostHook, type PluginPostChange } from '@platform/extensions';
import type { PublishedPostPage } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { CoreHookRegistration } from '../extensions/core-hooks.ts';
import type { HookCallbackContext } from '../extensions/hooks.ts';
import type { PluginActivationRepository } from './activation.ts';
import type { MarketplacePluginRegistration } from './registry.ts';
import { PluginApplicationBroker, PluginTaskRetiredError } from './application-broker.ts';
import { IsolatedPluginError } from './supervisor.ts';
import type { PluginTransactionRunner } from './types.ts';
import { withTransaction } from '../../database/pool.ts';

export function pluginHostHookConfiguration(environment: NodeJS.ProcessEnv = process.env) {
  const deadlineMs = Number(environment.PLUGIN_HOOK_DEADLINE_MS ?? 250);
  const maximumActive = Number(environment.PLUGIN_HOOK_MAX_ACTIVE ?? 16);
  if (!Number.isSafeInteger(deadlineMs) || deadlineMs < 50 || deadlineMs > 1_000
    || !Number.isSafeInteger(maximumActive) || maximumActive < 1 || maximumActive > 64) throw new TypeError('The Plugin hook resource configuration is invalid.');
  return Object.freeze({ deadlineMs, maximumActive });
}
type Diagnostic = { owner: string; hook: string; failures: number; skipped: number; last_error_code: string | null };

/** Read-only safe projections. Actions run after their owning repository
 * commits and are explicitly best-effort; they never turn a committed mutation
 * into an apparent failure. This is not a durable transaction/outbox contract. */
export class InstalledPluginHostHooks {
  readonly #registrations: readonly MarketplacePluginRegistration[];
  readonly #broker: PluginApplicationBroker;
  readonly #active = new Set<Promise<unknown>>();
  readonly #diagnostics = new Map<string, Diagnostic>();
  readonly #runTransaction: PluginTransactionRunner;
  readonly configuration: ReturnType<typeof pluginHostHookConfiguration>;
  constructor(registrations: readonly MarketplacePluginRegistration[], activation: PluginActivationRepository,
    runTransaction: PluginTransactionRunner = withTransaction, environment: NodeJS.ProcessEnv = process.env) {
    this.#registrations = registrations; this.#runTransaction = runTransaction;
    this.#broker = new PluginApplicationBroker(activation, runTransaction, environment);
    this.configuration = pluginHostHookConfiguration(environment);
  }
  diagnostics() {
    return Object.freeze({ active: this.#active.size, items: Object.freeze([...this.#diagnostics.values()].map((value) => Object.freeze({ ...value }))) });
  }
  registrations(): readonly CoreHookRegistration[] {
    return this.#registrations.filter(({ manifest }) => manifest.runtime!.hooks.length).map((registration) => ({
      owner: registration.manifest.key, register: (scope) => {
        for (const hook of registration.manifest.runtime!.hooks) {
          if (hook.event === 'core.posts.public.order.v1') {
            scope.addFilter('core.posts.public.list', (page, tenant, _input, context) => this.#order(registration, hook, page, tenant, context), hook.priority);
          } else {
            scope.addAction('core.posts.created', (tenant, _actor, post, context) => this.#changed(registration, hook,
              { change: 'created', post_id: post.id, post_type: post.post_type, revision: post.revision }, tenant, context), hook.priority);
            scope.addAction('core.posts.updated', (tenant, _actor, post, context) => this.#changed(registration, hook,
              { change: 'updated', post_id: post.id, post_type: post.post_type, revision: post.revision }, tenant, context), hook.priority);
            scope.addAction('core.posts.deleted', (tenant, _actor, postId, context) => this.#changed(registration, hook,
              { change: 'deleted', post_id: postId }, tenant, context), hook.priority);
          }
        }
      },
    }));
  }
  async #order(registration: MarketplacePluginRegistration, hook: PluginHostHook, page: PublishedPostPage,
    tenant: TenantContext, context: HookCallbackContext): Promise<PublishedPostPage> {
    try {
      const source = validatePluginPostOrder({ ids: page.items.map(({ id }) => id) });
      const output = await this.#invoke(registration, hook, source, tenant, context);
      if (output === undefined) return page;
      const validated = validatePluginPostOrder(output, source.ids);
      const items = new Map(page.items.map((post) => [post.id, post]));
      return { ...page, items: validated.ids.map((id) => items.get(id)!) };
    } catch { this.#record(registration, hook, 'projection_invalid', false); return page; }
  }
  async #changed(registration: MarketplacePluginRegistration, hook: PluginHostHook, change: PluginPostChange,
    tenant: TenantContext, context: HookCallbackContext): Promise<void> {
    try { await this.#invoke(registration, hook, validatePluginPostChange(change), tenant, context); }
    catch { this.#record(registration, hook, 'projection_invalid', false); }
  }
  async #invoke(registration: MarketplacePluginRegistration, hook: PluginHostHook, projection: unknown,
    tenant: TenantContext, context: HookCallbackContext): Promise<unknown> {
    if (!context.invocation.consume()) { this.#record(registration, hook, 'invocation_budget_exhausted', true); return undefined; }
    if (this.#active.size >= this.configuration.maximumActive) { this.#record(registration, hook, 'hook_overloaded', true); return undefined; }
    if (!tenant.network_id || !tenant.site_id) return undefined;
    const deadlineAt = Math.min(context.invocation.deadlineAt, Date.now() + this.configuration.deadlineMs);
    const controller = new AbortController();
    const signal = AbortSignal.any([context.signal, controller.signal]);
    const requestContext: AdminRequestContext = { tenant, actor: { userId: '' }, transactionContext: { networkId: tenant.network_id, siteId: tenant.site_id } };
    const work = (async () => {
      signal.throwIfAborted();
      await this.#runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, siteAdmin: true },
        (client) => this.#broker.fence(client, registration.manifest, requestContext));
      signal.throwIfAborted();
      // No hostCall callback: pure hook workers cannot enqueue tasks, read
      // private settings, use SQL, resolve credentials or change Core data.
      const output = await registration.process.invoke({ target: 'pluginHook', method: 'invoke', key: hook.key,
        args: [projection, { version: registration.manifest.version }], deadlineAt, signal });
      signal.throwIfAborted();
      return output;
    })();
    this.#active.add(work);
    void work.then(() => this.#active.delete(work), () => this.#active.delete(work));
    let timer: NodeJS.Timeout | undefined;
    let abortListener: (() => void) | undefined;
    const expiry = new Promise<never>((_resolve, reject) => {
      const timeout = () => { const error = new Error('Plugin hook deadline exceeded.'); controller.abort(error); reject(error); };
      timer = setTimeout(timeout, Math.max(1, deadlineAt - Date.now()));
      abortListener = () => reject(signal.reason);
      signal.addEventListener('abort', abortListener, { once: true });
      if (signal.aborted) abortListener();
    });
    try { return await Promise.race([work, expiry]); }
    catch (error) {
      if (error instanceof PluginTaskRetiredError) this.#record(registration, hook, 'plugin_inactive', true);
      else this.#record(registration, hook, error instanceof IsolatedPluginError ? error.diagnosticCode : signal.aborted ? 'hook_cancelled' : 'hook_failed', false);
      return undefined;
    } finally {
      if (timer) clearTimeout(timer);
      if (abortListener) signal.removeEventListener('abort', abortListener);
    }
  }
  #record(registration: MarketplacePluginRegistration, hook: PluginHostHook, code: string, skipped: boolean) {
    const identity = `${registration.manifest.key}:${hook.key}`;
    const diagnostic = this.#diagnostics.get(identity) ?? { owner: registration.manifest.key, hook: hook.key, failures: 0, skipped: 0, last_error_code: null };
    if (skipped) diagnostic.skipped = Math.min(Number.MAX_SAFE_INTEGER, diagnostic.skipped + 1);
    else diagnostic.failures = Math.min(Number.MAX_SAFE_INTEGER, diagnostic.failures + 1);
    diagnostic.last_error_code = /^[a-z][a-z0-9_.-]{0,99}$/u.test(code) ? code : 'hook_failed';
    this.#diagnostics.set(identity, diagnostic);
  }
}
