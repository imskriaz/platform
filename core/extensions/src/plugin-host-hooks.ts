export const PLUGIN_HOST_HOOKS = Object.freeze({
  'core.posts.public.order.v1': 'filter',
  'core.posts.changed.v1': 'action',
} as const);
export const PLUGIN_HOST_HOOK_MAX_IDS = 100;
export type PluginHostHookEvent = keyof typeof PLUGIN_HOST_HOOKS;
export type PluginHostHook = Readonly<{ key: string; event: PluginHostHookEvent; kind: 'action' | 'filter'; priority: number }>;
export type PluginPostOrder = Readonly<{ ids: readonly string[] }>;
export type PluginPostChange = Readonly<{ change: 'created' | 'updated'; post_id: string; post_type: string; revision: string }>
  | Readonly<{ change: 'deleted'; post_id: string }>;
export type PluginHostHookContext = Readonly<{ signal: AbortSignal }>;
export type PluginHostHookHandler = (projection: PluginPostOrder | PluginPostChange, context: PluginHostHookContext) => unknown | Promise<unknown>;

function invalid(): never { throw new TypeError('The Plugin hook projection is invalid.'); }
function id(value: unknown): value is string { return typeof value === 'string' && /^[1-9][0-9]{0,18}$/u.test(value); }
export function validatePluginPostOrder(value: unknown, authorizedIds?: readonly string[]): PluginPostOrder {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1 || !Object.hasOwn(value, 'ids')) invalid();
  const ids = (value as { ids: unknown }).ids;
  if (!Array.isArray(ids) || ids.length > PLUGIN_HOST_HOOK_MAX_IDS || ids.some((value) => !id(value)) || new Set(ids).size !== ids.length) invalid();
  if (authorizedIds && (ids.length !== authorizedIds.length || ids.some((value) => !authorizedIds.includes(value)))) invalid();
  return Object.freeze({ ids: Object.freeze([...ids]) });
}
export function validatePluginPostChange(value: unknown): PluginPostChange {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const source = value as Record<string, unknown>;
  if (!id(source.post_id) || !['created', 'updated', 'deleted'].includes(String(source.change))) invalid();
  if (source.change === 'deleted') {
    if (Object.keys(source).some((key) => !['post_id', 'change'].includes(key))) invalid();
    return Object.freeze({ change: 'deleted', post_id: source.post_id });
  }
  if (Object.keys(source).some((key) => !['post_id', 'change', 'post_type', 'revision'].includes(key))
    || typeof source.post_type !== 'string' || !source.post_type || source.post_type.length > 128
    || typeof source.revision !== 'string' || !source.revision || source.revision.length > 128
    || /[\u0000-\u001f\u007f]/u.test(`${source.post_type}${source.revision}`)) invalid();
  return Object.freeze({ change: source.change as 'created' | 'updated', post_id: source.post_id, post_type: source.post_type, revision: source.revision });
}
