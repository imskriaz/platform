import { validExtensionKey } from './manifest.ts';
import { parsePluginFields, validatePluginValues, type PluginField, type PluginScalar } from './plugin-application.ts';
import { compileTemplateRegistrySources, type TemplateNode } from './theme-template-parser.ts';
import { DECLARATIVE_THEME_CLASSES } from './declarative-theme.ts';

export const PLUGIN_BLOCK_LIMITS = Object.freeze({ definitions: 16, templates: 8, templateBytes: 64 * 1024, messages: 128 });
export const PLUGIN_BLOCK_SUPPORTS = Object.freeze(['align', 'spacing', 'responsive', 'conditions'] as const);
export const BLOCK_CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/u;
export const BLOCK_TREE_LIMITS = Object.freeze({ blocks: 500, depth: 32, contentBytes: 100_000 });
export type PluginBlockWidget = Readonly<{ key: string; label: string; sidebarId: string }>;
export type PluginBlock = Readonly<{
  key: string; label: string; category: string; icon: string; supports: readonly string[];
  fields: readonly PluginField[]; defaults: Readonly<Record<string, PluginScalar>>;
  templates: Readonly<Record<string, string>>; entry: string;
  shortcode: boolean; widgets: readonly PluginBlockWidget[];
}>;
export type PluginBlocks = Readonly<{ sdkVersion: 1; messages: readonly string[]; definitions: readonly PluginBlock[] }>;

function invalid(): never { throw new TypeError('The Plugin block descriptor is invalid.'); }
function record(value: unknown, allowed?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || (allowed && Object.keys(value).some((key) => !allowed.includes(key)))) invalid();
  return value as Record<string, unknown>;
}
function label(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 160 || /[\u0000-\u001f\u007f]/u.test(value)) invalid();
  return value;
}
export function parsePluginBlocks(value: unknown, owner: string): PluginBlocks {
  if (!validExtensionKey(owner)) invalid();
  const input = record(value, ['sdkVersion', 'messages', 'definitions']);
  if (input.sdkVersion !== 1 || !Array.isArray(input.definitions) || !input.definitions.length || input.definitions.length > PLUGIN_BLOCK_LIMITS.definitions) invalid();
  const messages = new Set<string>();
  const definitions = input.definitions.map((value): PluginBlock => {
    const block = record(value, ['key', 'label', 'category', 'icon', 'supports', 'fields', 'defaults', 'templates', 'entry', 'shortcode', 'widgets']);
    if (typeof block.key !== 'string' || !block.key.startsWith(`${owner}.`) || block.key.slice(owner.length + 1).length > 64
      || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(block.key.slice(owner.length + 1))) invalid();
    const name = label(block.label); const category = label(block.category); messages.add(name); messages.add(category);
    if (block.shortcode !== undefined && typeof block.shortcode !== 'boolean') invalid();
    if (block.widgets !== undefined && (!Array.isArray(block.widgets) || block.widgets.length > PLUGIN_BLOCK_LIMITS.definitions)) invalid();
    const widgets = ((block.widgets ?? []) as unknown[]).map((value) => {
      const widget = record(value, ['key', 'label', 'sidebarId']);
      if (typeof widget.key !== 'string' || !widget.key.startsWith(`${owner}.`) || widget.key.slice(owner.length + 1).length > 64
        || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(widget.key.slice(owner.length + 1))
        || typeof widget.sidebarId !== 'string' || !/^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+$/u.test(widget.sidebarId) || widget.sidebarId.length > 100) invalid();
      const name = label(widget.label); messages.add(name);
      return Object.freeze({ key: widget.key, label: name, sidebarId: widget.sidebarId });
    });
    if (new Set(widgets.map(({ key }) => key)).size !== widgets.length) invalid();
    if (typeof block.icon !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/u.test(block.icon)
      || !Array.isArray(block.supports) || block.supports.some((key) => !PLUGIN_BLOCK_SUPPORTS.includes(key as typeof PLUGIN_BLOCK_SUPPORTS[number]))
      || new Set(block.supports).size !== block.supports.length) invalid();
    const fields = parsePluginFields(block.fields);
    if (!fields.length || fields.some(({ key }) => key === 'conditions')) invalid();
    for (const field of fields) messages.add(field.label);
    const defaults = validatePluginValues(fields, block.defaults);
    // Authored text is canonical Post/block content; packages never supply
    // another translated-content value through insertion defaults.
    if (fields.some(({ key, kind }) => kind === 'text' && defaults[key] !== '')) invalid();
    const templates = record(block.templates);
    if (!Object.keys(templates).length || Object.keys(templates).length > PLUGIN_BLOCK_LIMITS.templates
      || typeof block.entry !== 'string' || !Object.hasOwn(templates, block.entry)) invalid();
    let bytes = 0;
    for (const source of Object.values(templates)) {
      if (typeof source !== 'string') invalid(); bytes += new TextEncoder().encode(source).byteLength;
    }
    if (bytes > PLUGIN_BLOCK_LIMITS.templateBytes) invalid();
    const sources = Object.freeze({ ...templates }) as Readonly<Record<string, string>>;
    const compiled = compileTemplateRegistrySources({ templates: sources, slots: ['children'], helpers: [] });
    const fieldPaths = new Set(fields.map(({ key }) => `content.${key}`));
    const semanticClasses = new Set<string>(DECLARATIVE_THEME_CLASSES);
    const inspect = (nodes: readonly TemplateNode[]): void => {
      for (const node of nodes) {
        if (node.kind === 'text' && node.value.trim()) invalid();
        else if (node.kind === 'expression' || node.kind === 'condition') {
          if (node.expression.kind !== 'path' || !fieldPaths.has(node.expression.path)) invalid();
          if (node.kind === 'condition') inspect(node.children);
        } else if (node.kind === 'each') invalid(); // scalar content has no iterable data authority
        else if (node.kind === 'element') {
          if (Object.keys(node.attributes).some((key) => key !== 'class')) invalid();
          const classes = node.attributes.class;
          if (classes !== undefined && (typeof classes !== 'string' || classes.split(/\s+/u).filter(Boolean).some((key) => !semanticClasses.has(key)))) invalid();
          inspect(node.children);
        }
      }
    };
    for (const template of compiled.values()) { inspect(template.nodes); for (const nodes of Object.values(template.sections)) inspect(nodes); }
    return Object.freeze({ key: block.key, label: name, category, icon: block.icon, supports: Object.freeze([...block.supports]),
      fields, defaults, templates: sources, entry: block.entry, shortcode: block.shortcode === true, widgets: Object.freeze(widgets) });
  });
  if (new Set(definitions.map(({ key }) => key)).size !== definitions.length
    || new Set(definitions.flatMap(({ widgets }) => widgets.map(({ key }) => key))).size !== definitions.reduce((total, { widgets }) => total + widgets.length, 0)
    || !Array.isArray(input.messages)
    || input.messages.length > PLUGIN_BLOCK_LIMITS.messages || input.messages.length !== messages.size
    || new Set(input.messages).size !== input.messages.length || input.messages.some((value) => !messages.has(label(value)))) invalid();
  return Object.freeze({ sdkVersion: 1, messages: Object.freeze([...input.messages] as string[]), definitions: Object.freeze(definitions) });
}
