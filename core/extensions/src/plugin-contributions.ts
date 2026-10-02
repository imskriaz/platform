export const PLUGIN_CONTRIBUTION_LIMITS = Object.freeze({ postTypes: 16, roles: 16, messages: 128, keyBytes: 60, labelBytes: 120, descriptionBytes: 1024 });
export type PluginPostType = Readonly<{
  key: string; capabilityKey: string; labels: Readonly<Record<'name' | 'singular_name' | 'add_new_item' | 'edit_item' | 'view_item' | 'search_items' | 'not_found', string>>;
  description: string; public: boolean; hierarchical: boolean; showUi: boolean; showInNavigation: boolean;
  rewriteBase: string; hasArchive: boolean; supports: readonly string[]; taxonomies: readonly string[];
}>;
export type PluginRoleDefinition = Readonly<{ key: string; name: string; description: string; scopes: readonly ('network' | 'site')[] }>;
export type PluginContributions = Readonly<{ sdkVersion: 1; messages: Readonly<Record<string, string>>; postTypes: readonly PluginPostType[]; roles: readonly PluginRoleDefinition[] }>;
const LOCAL = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const LABELS = ['name', 'singular_name', 'add_new_item', 'edit_item', 'view_item', 'search_items', 'not_found'] as const;
const SUPPORTS = new Set(['title', 'editor', 'excerpt', 'thumbnail', 'author', 'comments', 'revisions', 'custom-fields', 'page-attributes']);
function invalid(): never { throw new TypeError('The Plugin contribution declaration is invalid.'); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some((key) => !keys.includes(key))) invalid();
  return value as Record<string, unknown>;
}
function list(value: unknown, maximum: number): unknown[] { if (!Array.isArray(value) || value.length > maximum) invalid(); return value; }
function text(value: unknown, maximum: number, empty = false): string {
  if (typeof value !== 'string' || value.trim() !== value || !empty && !value.trim() || new TextEncoder().encode(value).length > maximum || /[\u0000-\u001f\u007f]/u.test(value)) invalid();
  return value;
}
function bool(value: unknown): boolean { if (typeof value !== 'boolean') invalid(); return value; }
export function parsePluginContributions(value: unknown, owner: string): PluginContributions {
  if (!LOCAL.test(owner) || owner === 'custom' || owner === 'core') invalid();
  const input = object(value, ['sdkVersion', 'messages', 'postTypes', 'roles']);
  if (input.sdkVersion !== 1) invalid();
  if (!input.messages || typeof input.messages !== 'object' || Array.isArray(input.messages) || Object.keys(input.messages).length > PLUGIN_CONTRIBUTION_LIMITS.messages) invalid();
  const messages: Record<string, string> = Object.create(null);
  for (const [key, message] of Object.entries(input.messages)) {
    if (!LOCAL.test(key)) invalid(); messages[key] = text(message, PLUGIN_CONTRIBUTION_LIMITS.descriptionBytes);
  }
  const usedMessages = new Set<string>();
  function message(value: unknown, maximum: number, empty = false): string {
    if (empty && value === '') return '';
    if (typeof value !== 'string' || !Object.hasOwn(messages, value)) invalid();
    usedMessages.add(value); text(messages[value], maximum); return value;
  }
  const names = new Set<string>();
  function owned(value: unknown): string {
    const key = text(value, PLUGIN_CONTRIBUTION_LIMITS.keyBytes);
    if (!key.startsWith(`${owner}.`) || !LOCAL.test(key.slice(owner.length + 1)) || names.has(key)) invalid();
    names.add(key); return key;
  }
  const postTypes = list(input.postTypes, PLUGIN_CONTRIBUTION_LIMITS.postTypes).map((value): PluginPostType => {
    const row = object(value, ['key', 'capabilityKey', 'labels', 'description', 'public', 'hierarchical', 'showUi', 'showInNavigation', 'rewriteBase', 'hasArchive', 'supports', 'taxonomies']);
    const key = owned(row.key); const capabilityKey = text(row.capabilityKey, 128);
    if (!capabilityKey.startsWith(`${owner}.`) || !LOCAL.test(capabilityKey.slice(owner.length + 1))) invalid();
    const rawLabels = object(row.labels, LABELS);
    const labels = Object.freeze(Object.fromEntries(LABELS.map((label) => [label, message(rawLabels[label], PLUGIN_CONTRIBUTION_LIMITS.labelBytes)]))) as PluginPostType['labels'];
    const rewriteBase = text(row.rewriteBase, 60, true);
    if (rewriteBase && !LOCAL.test(rewriteBase) || bool(row.public) && !rewriteBase || bool(row.hasArchive) && !bool(row.public)) invalid();
    const supports = list(row.supports, SUPPORTS.size).map((item) => { if (typeof item !== 'string' || !SUPPORTS.has(item)) invalid(); return item; });
    const taxonomies = list(row.taxonomies, 2).map((item) => { if (item !== 'category' && item !== 'tag') invalid(); return item; });
    if (new Set(supports).size !== supports.length || new Set(taxonomies).size !== taxonomies.length) invalid();
    return Object.freeze({ key, capabilityKey, labels, description: message(row.description, PLUGIN_CONTRIBUTION_LIMITS.descriptionBytes, true), public: bool(row.public), hierarchical: bool(row.hierarchical), showUi: bool(row.showUi), showInNavigation: bool(row.showInNavigation), rewriteBase, hasArchive: bool(row.hasArchive), supports: Object.freeze(supports), taxonomies: Object.freeze(taxonomies) });
  });
  const roles = list(input.roles, PLUGIN_CONTRIBUTION_LIMITS.roles).map((value): PluginRoleDefinition => {
    const row = object(value, ['key', 'name', 'description', 'scopes']);
    const scopes = list(row.scopes, 2).map((scope) => { if (scope !== 'network' && scope !== 'site') invalid(); return scope; });
    if (!scopes.length || new Set(scopes).size !== scopes.length) invalid();
    return Object.freeze({ key: owned(row.key), name: message(row.name, PLUGIN_CONTRIBUTION_LIMITS.labelBytes), description: message(row.description, 500, true), scopes: Object.freeze(scopes) });
  });
  if (!postTypes.length && !roles.length || usedMessages.size !== Object.keys(messages).length) invalid();
  return Object.freeze({ sdkVersion: 1, messages: Object.freeze(messages), postTypes: Object.freeze(postTypes), roles: Object.freeze(roles) });
}
