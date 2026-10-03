import { validExtensionKey } from './manifest.ts';
import { parsePluginFields, validatePluginValues, type PluginField, type PluginScalar } from './plugin-application.ts';
import { PLUGIN_HOST_HOOKS, type PluginHostHook, type PluginHostHookHandler } from './plugin-host-hooks.ts';

/** Database-owned positive BIGINT activation identity, transported without loss. */
export function validPluginActivationGeneration(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/u.exec(value)?.[0] === value && BigInt(value) <= 9_223_372_036_854_775_807n;
}

export const PLUGIN_HOST_SERVICES = ['core.clock.read', 'plugin.settings.read', 'plugin.tasks.enqueue',
  'plugin.records.list', 'plugin.records.get', 'plugin.records.create', 'plugin.records.replace',
  'plugin.records.delete', 'plugin.records.translate', 'plugin.records.reset',
  'plugin.cache.get', 'plugin.cache.set', 'plugin.cache.delete', 'plugin.media.list', 'plugin.media.get', 'plugin.notifications.enqueue'] as const;
export const PLUGIN_BOUNDED_HOST_SERVICES = ['plugin.cache.get','plugin.cache.set','plugin.cache.delete','plugin.media.list','plugin.media.get','plugin.notifications.enqueue'] as const;
export type PluginBoundedHostService = typeof PLUGIN_BOUNDED_HOST_SERVICES[number];
export type PluginHostService = (typeof PLUGIN_HOST_SERVICES)[number];
export type PluginRuntime = Readonly<{
  sdkVersion: 1;
  messages: readonly string[];
  capabilities: readonly Readonly<{ key: string; label: string; actions: readonly Readonly<{ key: string; label: string }>[] }>[];
  operationPermissions: readonly Readonly<{ operationKey: string; capabilityKey: string; action: string }>[];
  tasks: readonly Readonly<{ key: string; input: readonly PluginField[]; output: readonly PluginField[]; maxAttempts: number; origins: readonly ('requester' | 'scheduled')[]; capabilityKey: string; action: string;
    schedule?: Readonly<{ intervalMs: number; payload: Readonly<Record<string, PluginScalar>> }> }>[];
  services: readonly PluginHostService[];
  hostPermissions?: readonly Readonly<{service:PluginBoundedHostService;capabilityKey:string;action:string}>[];
  cache?: Readonly<{maxTtlMs:number;maxEntryBytes:number;maxEntries:number;maxBytes:number}>;
  notifications?: readonly Readonly<{key:string;subjectMessage:string;bodyMessage:string}>[];
  hooks: readonly PluginHostHook[];
}>;
export type PluginHostInputs = {
  'core.clock.read': Readonly<Record<string, never>>;
  'plugin.settings.read': Readonly<Record<string, never>>;
  'plugin.tasks.enqueue': Readonly<{ key: string; payload: Readonly<Record<string, PluginScalar>>; deduplicationKey: string; delayMs?: number }>;
  'plugin.records.list': Readonly<{ tableKey: string; locale?: string; fields?: readonly string[]; afterId?: string; limit?: number }>;
  'plugin.records.get': Readonly<{ tableKey: string; id: string; locale?: string }>;
  'plugin.records.create': Readonly<{ tableKey: string; values: Readonly<Record<string, PluginScalar>> }>;
  'plugin.records.replace': Readonly<{ tableKey: string; id: string; revision: string; values: Readonly<Record<string, PluginScalar>> }>;
  'plugin.records.delete': Readonly<{ tableKey: string; id: string; revision: string }>;
  'plugin.records.translate': Readonly<{ tableKey: string; id: string; revision: string; locale: string; fieldKey: string; value: string }>;
  'plugin.records.reset': Readonly<{ tableKey: string; id: string; revision: string; locale: string; fieldKey: string }>;
  'plugin.cache.get': Readonly<{key:string}>;
  'plugin.cache.set': Readonly<{key:string;value:Readonly<Record<string,PluginScalar>>;ttlMs:number}>;
  'plugin.cache.delete': Readonly<{key:string}>;
  'plugin.media.list': Readonly<{kind?:'all'|'image'|'video'|'file';limit?:number;offset?:number}>;
  'plugin.media.get': Readonly<{id:string}>;
  'plugin.notifications.enqueue': Readonly<{key:string;deduplicationKey:string}>;
};
export type PluginMediaReference = Readonly<{id:string;file_name:string;mime_type:string;kind:'image'|'video'|'file';size_bytes:number;alt_text:string;content_url:string;revision:string}>;
export type PluginRecordSnapshot = Readonly<{ id: string; revision: string; primary_locale: string; locale: string;
  values: Readonly<Record<string, PluginScalar>>; translation_state: Readonly<Record<string, 'primary' | 'saved' | 'missing'>> }>;
export type PluginHostOutputs = {
  'core.clock.read': Readonly<{ now: string }>;
  'plugin.settings.read': Readonly<{ revision: string; values: Readonly<Record<string, PluginScalar>> }>;
  'plugin.tasks.enqueue': Readonly<{ accepted: boolean }>;
  'plugin.records.list': Readonly<{ items: readonly PluginRecordSnapshot[]; next_after_id: string | null }>;
  'plugin.records.get': PluginRecordSnapshot;
  'plugin.records.create': PluginRecordSnapshot;
  'plugin.records.replace': PluginRecordSnapshot;
  'plugin.records.delete': Readonly<{ deleted: true }>;
  'plugin.records.translate': PluginRecordSnapshot;
  'plugin.records.reset': PluginRecordSnapshot;
  'plugin.cache.get': Readonly<{hit:boolean;value:Readonly<Record<string,PluginScalar>>|null}>;
  'plugin.cache.set': Readonly<{stored:boolean}>;
  'plugin.cache.delete': Readonly<{deleted:boolean}>;
  'plugin.media.list': Readonly<{items:readonly PluginMediaReference[];next_offset:number|null}>;
  'plugin.media.get': Readonly<{item:PluginMediaReference|null}>;
  'plugin.notifications.enqueue': Readonly<{notification_id:string;deduplicated:boolean}>;
};
export type PluginHost = Readonly<{ call<Service extends PluginHostService>(service: Service, input: PluginHostInputs[Service]): Promise<PluginHostOutputs[Service]> }>;
export type PluginTaskContext = Readonly<{ signal: AbortSignal; idempotencyKey: string; host: PluginHost }>;
export type PluginRuntimeHandlers = Readonly<{
  tasks: Readonly<Record<string, (input: Readonly<Record<string, PluginScalar>>, context: PluginTaskContext) => Readonly<Record<string, PluginScalar>> | Promise<Readonly<Record<string, PluginScalar>>>>>;
  hooks: Readonly<Record<string, PluginHostHookHandler>>;
}>;
export type PluginRuntimeRegistrationScope = Readonly<{ register(descriptor: PluginRuntime, handlers: PluginRuntimeHandlers): void }>;

function invalid(): never { throw new TypeError('The Plugin runtime descriptor is invalid.'); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !keys.includes(key))) invalid();
  return value as Record<string, unknown>;
}
function list(value: unknown, maximum: number): unknown[] { if (!Array.isArray(value) || value.length > maximum) invalid(); return value; }
function label(value: unknown): string { if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 120 || /[\u0000-\u001f\u007f]/u.test(value)) invalid(); return value; }
function owned(value: unknown, owner: string): string { if (typeof value !== 'string' || !value.startsWith(`${owner}.`) || value.slice(owner.length + 1).length > 64 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value.slice(owner.length + 1))) invalid(); return value; }
function integer(value: unknown, min: number, max: number): number { if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) invalid(); return value as number; }
function unique<T>(items: readonly T[], key: (value: T) => string): readonly T[] { if (new Set(items.map(key)).size !== items.length) invalid(); return Object.freeze(items); }

export function parsePluginRuntime(value: unknown, owner: string): PluginRuntime {
  if (!validExtensionKey(owner)) invalid();
  const input = object(value, ['sdkVersion', 'messages', 'capabilities', 'operationPermissions', 'tasks', 'services', 'hooks','hostPermissions','cache','notifications']);
  if (input.sdkVersion !== 1) invalid();
  const labels = new Set<string>();
  const capabilities = unique(list(input.capabilities, 16).map((value) => {
    const definition = object(value, ['key', 'label', 'actions']);
    const name = label(definition.label); labels.add(name);
    const actions = unique(list(definition.actions, 16).map((value) => {
      const action = object(value, ['key', 'label']);
      if (typeof action.key !== 'string' || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(action.key) || action.key.length > 48) invalid();
      const name = label(action.label); labels.add(name);
      return Object.freeze({ key: action.key, label: name });
    }), ({ key }) => key);
    if (!actions.length) invalid();
    return Object.freeze({ key: owned(definition.key, owner), label: name, actions });
  }), ({ key }) => key);
  const operationPermissions = unique(list(input.operationPermissions, 16).map((value) => {
    const permission = object(value, ['operationKey', 'capabilityKey', 'action']);
    const capabilityKey = owned(permission.capabilityKey, owner);
    if (typeof permission.action !== 'string' || !capabilities.some((capability) => capability.key === capabilityKey && capability.actions.some(({ key }) => key === permission.action))) invalid();
    return Object.freeze({ operationKey: owned(permission.operationKey, owner), capabilityKey, action: permission.action });
  }), ({ operationKey }) => operationKey);
  const tasks = unique(list(input.tasks, 16).map((value) => {
    const task = object(value, ['key', 'input', 'output', 'maxAttempts', 'schedule', 'origins', 'capabilityKey', 'action']);
    const inputFields = parsePluginFields(task.input); const output = parsePluginFields(task.output);
    if (!Array.isArray(task.origins) || task.origins.length < 1 || task.origins.some((origin) => origin !== 'requester' && origin !== 'scheduled')
      || new Set(task.origins).size !== task.origins.length || typeof task.capabilityKey !== 'string' || typeof task.action !== 'string') invalid();
    const capabilityKey = owned(task.capabilityKey, owner);
    if (!capabilities.some((capability) => capability.key === capabilityKey && capability.actions.some(({ key }) => key === task.action))) invalid();
    for (const field of [...inputFields, ...output]) labels.add(field.label);
    let schedule: PluginRuntime['tasks'][number]['schedule'];
    if (task.schedule !== undefined) {
      if (!task.origins.includes('scheduled')) invalid();
      const source = object(task.schedule, ['intervalMs', 'payload']);
      schedule = Object.freeze({ intervalMs: integer(source.intervalMs, 60_000, 86_400_000), payload: validatePluginValues(inputFields, source.payload) });
      if (new TextEncoder().encode(JSON.stringify(schedule.payload)).byteLength > 32 * 1024) invalid();
    }
    if (!output.length) invalid();
    return Object.freeze({ key: owned(task.key, owner), input: inputFields, output, maxAttempts: integer(task.maxAttempts, 1, 20), origins: Object.freeze([...task.origins] as ('requester' | 'scheduled')[]), capabilityKey, action: task.action as string, ...(schedule ? { schedule } : {}) });
  }), ({ key }) => key);
  const services = unique(list(input.services, PLUGIN_HOST_SERVICES.length).map((value) => {
    if (!PLUGIN_HOST_SERVICES.includes(value as PluginHostService)) invalid(); return value as PluginHostService;
  }), (value) => value);
  if (tasks.some(({schedule})=>schedule) && !services.includes('plugin.tasks.enqueue')) invalid();
  const boundedServices=services.filter((service)=>PLUGIN_BOUNDED_HOST_SERVICES.includes(service as PluginBoundedHostService));
  const hostPermissions=input.hostPermissions===undefined?undefined:unique(list(input.hostPermissions,PLUGIN_BOUNDED_HOST_SERVICES.length).map(value=>{
    const permission=object(value,['service','capabilityKey','action']);
    if(!boundedServices.includes(permission.service as PluginHostService))invalid();
    const capabilityKey=owned(permission.capabilityKey,owner);
    if(typeof permission.action!=='string'||!capabilities.some(capability=>capability.key===capabilityKey&&capability.actions.some(({key})=>key===permission.action)))invalid();
    return Object.freeze({service:permission.service as PluginBoundedHostService,capabilityKey,action:permission.action});
  }),({service})=>service);
  if(boundedServices.length!==(hostPermissions?.length??0))invalid();
  let cache:PluginRuntime['cache'];
  if(input.cache!==undefined){const declaration=object(input.cache,['maxTtlMs','maxEntryBytes','maxEntries','maxBytes']);
    cache=Object.freeze({maxTtlMs:integer(declaration.maxTtlMs,1,3_600_000),maxEntryBytes:integer(declaration.maxEntryBytes,1,32_768),maxEntries:integer(declaration.maxEntries,1,256),maxBytes:integer(declaration.maxBytes,1,1_048_576)});
    if(cache.maxEntryBytes>cache.maxBytes||!boundedServices.some(service=>service.startsWith('plugin.cache.')))invalid();
  }
  if(boundedServices.some(service=>service.startsWith('plugin.cache.'))&&!cache)invalid();
  const notifications=input.notifications===undefined?undefined:unique(list(input.notifications,16).map(value=>{
    const declaration=object(value,['key','subjectMessage','bodyMessage']);
    const subjectMessage=label(declaration.subjectMessage),bodyMessage=label(declaration.bodyMessage);
    labels.add(subjectMessage);labels.add(bodyMessage);
    const key=owned(declaration.key,owner);
    if(key.length>80||!/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/u.test(key))invalid();
    return Object.freeze({key,subjectMessage,bodyMessage});
  }),({key})=>key);
  if(services.includes('plugin.notifications.enqueue')!==Boolean(notifications?.length))invalid();
  const hooks = unique(list(input.hooks, 8).map((value) => {
    const hook = object(value, ['key', 'event', 'kind', 'priority']);
    if (typeof hook.event !== 'string' || !Object.hasOwn(PLUGIN_HOST_HOOKS, hook.event)
      || hook.kind !== PLUGIN_HOST_HOOKS[hook.event as keyof typeof PLUGIN_HOST_HOOKS]) invalid();
    return Object.freeze({ key: owned(hook.key, owner), event: hook.event as keyof typeof PLUGIN_HOST_HOOKS,
      kind: hook.kind as 'action' | 'filter', priority: integer(hook.priority, -1000, 1000) });
  }), ({ key }) => key);
  const messages = list(input.messages, 128).map(label);
  if (messages.length !== labels.size || new Set(messages).size !== messages.length || messages.some((value) => !labels.has(value))) invalid();
  return Object.freeze({ sdkVersion: 1, messages: Object.freeze(messages), capabilities, operationPermissions, tasks, services, hooks,
    ...(hostPermissions?{hostPermissions}:{}),...(cache?{cache}:{}),...(notifications?{notifications}:{}) });
}
