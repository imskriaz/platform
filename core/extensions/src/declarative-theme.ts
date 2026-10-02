import {
  parseThemeManifest,
  validExtensionKey,
  validExtensionVersion,
  type ThemeManifest,
} from './manifest.ts';
import { compileTemplateRegistrySources, type TemplateNode } from './theme-template-parser.ts';

export const MAX_THEME_CONFIG_BYTES = 100_000;
export const MAX_THEME_STYLESHEET_BYTES = 256 * 1024;
export const MAX_THEME_TEMPLATES = 128;
const TEMPLATE_NAME = /^[a-z][a-z0-9.-]{0,63}$/u;
const CUSTOM_PROPERTY = /^--site-[a-z][a-z0-9-]{0,63}$/u;
const DANGEROUS_STYLE = /@import|url\s*\(|expression\s*\(|javascript\s*:|behavior\s*:|binding\s*:|<\/?style|<\/?script/iu;

/** Published trusted React insertion points; template text cannot create behavior. */
export const DECLARATIVE_THEME_SLOTS = Object.freeze([
  'content', 'body', 'title', 'description', 'action', 'eyebrow', 'metadata',
  'previous', 'next', 'brand', 'navigation', 'sites', 'account', 'notification', 'search',
  'widgets', 'privacy', 'children', 'areas', 'posts', 'posts-state', 'right-rail',
] as const);
export const DECLARATIVE_THEME_CLASSES = Object.freeze([
  'contents', 'theme-root', 'theme-canvas', 'theme-flow', 'theme-row', 'theme-header', 'theme-footer',
  'theme-heading', 'theme-title', 'theme-muted', 'theme-card', 'theme-grid',
  'theme-auth', 'theme-content', 'theme-meta',
] as const);

export class DeclarativeThemeAssetError extends Error {}

export type DeclarativeThemeAssetSnapshot = Readonly<{
  manifest: ThemeManifest;
  config: Readonly<Record<string, unknown>>;
  stylesheet: string;
  customProperties: Readonly<Record<string, string>>;
  templates: Readonly<Record<string, string>>;
}>;

export type DeclarativeThemeRuntimeSnapshot = Readonly<{
  key: string;
  version: string;
  slotApiVersion: number;
  configuration: Readonly<Record<string, unknown>>;
  customProperties: Readonly<Record<string, string>>;
  templates: Readonly<Record<string, string>>;
}>;

export function parseDeclarativeThemeRuntimeSnapshot(
  value: unknown,
  slots: readonly string[] = DECLARATIVE_THEME_SLOTS,
): DeclarativeThemeRuntimeSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DeclarativeThemeAssetError('The declarative Theme snapshot is invalid.');
  }
  const input = value as Record<string, unknown>;
  if (!validExtensionKey(input.theme_key) || !validExtensionVersion(input.version)
    || !Number.isSafeInteger(input.slot_api_version) || (input.slot_api_version as number) < 1
    || Object.keys(input).some((key) => !['theme_key', 'version', 'slot_api_version', 'configuration', 'custom_properties', 'templates'].includes(key))) {
    throw new DeclarativeThemeAssetError('The declarative Theme snapshot identity is invalid.');
  }
  if (!input.configuration || typeof input.configuration !== 'object' || Array.isArray(input.configuration)) {
    throw new DeclarativeThemeAssetError('Theme configuration must be an object.');
  }
  let serializedConfiguration: string;
  try {
    serializedConfiguration = JSON.stringify(input.configuration);
  } catch (error) {
    throw new DeclarativeThemeAssetError('Theme configuration is not serializable.', { cause: error });
  }
  if (utf8Bytes(serializedConfiguration) > MAX_THEME_CONFIG_BYTES) {
    throw new DeclarativeThemeAssetError('Theme configuration exceeds its size limit.');
  }
  const configuration = Object.freeze(boundJSON(input.configuration, 0) as Record<string, unknown>);
  const customProperties = validateCustomProperties(input.custom_properties);
  if (!input.templates || typeof input.templates !== 'object' || Array.isArray(input.templates)) {
    throw new DeclarativeThemeAssetError('Theme templates are invalid.');
  }
  const templates = validateTemplates(input.templates as Record<string, string>, [], slots);
  return Object.freeze({
    key: input.theme_key,
    version: input.version,
    slotApiVersion: input.slot_api_version as number,
    configuration,
    customProperties,
    templates,
  });
}

export function validateDeclarativeThemeAssets(input: Readonly<{
  manifest: ThemeManifest;
  themeConfig: string;
  stylesheet: string;
  templates: Readonly<Record<string, string>>;
  helpers?: readonly string[];
  slots?: readonly string[];
}>): DeclarativeThemeAssetSnapshot {
  const manifest = parseThemeManifest(input.manifest);
  const config = parseThemeConfig(input.themeConfig);
  const stylesheet = validateStylesheet(input.stylesheet);
  const templates = validateTemplates(input.templates, input.helpers, input.slots);
  return Object.freeze({
    manifest,
    config,
    stylesheet: input.stylesheet,
    customProperties: stylesheet,
    templates,
  });
}

function validateTemplates(
  input: Readonly<Record<string, string>>,
  helpers: readonly string[] = [],
  slots: readonly string[] = [],
): Readonly<Record<string, string>> {
  const entries = Object.entries(input);
  if (entries.length === 0 || entries.length > MAX_THEME_TEMPLATES) {
    throw new DeclarativeThemeAssetError(`A Theme must contain 1 to ${MAX_THEME_TEMPLATES} templates.`);
  }
  const templates: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [name, source] of entries) {
    if (!TEMPLATE_NAME.test(name)) throw new DeclarativeThemeAssetError(`Theme template ${JSON.stringify(name)} is invalid.`);
    templates[name] = source;
  }
  try {
    const compiled = compileTemplateRegistrySources({ templates, helpers, slots });
    const allowedClasses = new Set<string>(DECLARATIVE_THEME_CLASSES);
    const inspect = (nodes: readonly TemplateNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'element') {
          const classes = node.attributes.class;
          if (classes !== undefined && (typeof classes !== 'string' || classes.split(/\s+/u).filter(Boolean).some((name) => !allowedClasses.has(name)))) {
            throw new TypeError('Theme classes must use the published semantic surface contract.');
          }
          inspect(node.children);
        } else if (node.kind === 'condition' || node.kind === 'each') inspect(node.children);
      }
    };
    for (const template of compiled.values()) { inspect(template.nodes); for (const section of Object.values(template.sections)) inspect(section); }
  } catch (error) {
    throw new DeclarativeThemeAssetError('Theme templates are invalid.', { cause: error });
  }
  return Object.freeze(templates);
}

function parseThemeConfig(source: string): Readonly<Record<string, unknown>> {
  if (typeof source !== 'string' || source.length === 0 || utf8Bytes(source) > MAX_THEME_CONFIG_BYTES) {
    throw new DeclarativeThemeAssetError('Theme configuration exceeds its size limit.');
  }
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (error) {
    throw new DeclarativeThemeAssetError('Theme configuration is not valid JSON.', { cause: error });
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DeclarativeThemeAssetError('Theme configuration must be an object.');
  }
  return Object.freeze(boundJSON(value, 0) as Record<string, unknown>);
}

function boundJSON(value: unknown, depth: number): unknown {
  if (depth > 16) throw new DeclarativeThemeAssetError('Theme configuration is too deeply nested.');
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new DeclarativeThemeAssetError('Theme configuration contains an invalid number.');
    }
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > 4_096 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)) {
      throw new DeclarativeThemeAssetError('Theme configuration contains invalid text.');
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 256) throw new DeclarativeThemeAssetError('Theme configuration contains too many values.');
    return Object.freeze(value.map((item) => boundJSON(item, depth + 1)));
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length > 256) throw new DeclarativeThemeAssetError('Theme configuration contains too many properties.');
    const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const [key, item] of entries) {
      if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,95}$/u.test(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) {
        throw new DeclarativeThemeAssetError('Theme configuration contains an invalid property.');
      }
      result[key] = boundJSON(item, depth + 1);
    }
    return Object.freeze(result);
  }
  throw new DeclarativeThemeAssetError('Theme configuration contains an unsupported value.');
}

function validateStylesheet(source: string): Readonly<Record<string, string>> {
  if (typeof source !== 'string' || utf8Bytes(source) > MAX_THEME_STYLESHEET_BYTES) {
    throw new DeclarativeThemeAssetError('Theme stylesheet exceeds its size limit.');
  }
  if (DANGEROUS_STYLE.test(source)) throw new DeclarativeThemeAssetError('Theme stylesheet contains a forbidden construct.');
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//gu, '');
  const blocks = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/gu)];
  const remainder = withoutComments.replace(/[^{}]+\{[^{}]*\}/gu, '').trim();
  if (remainder || blocks.length === 0) throw new DeclarativeThemeAssetError('Theme stylesheet contains malformed CSS.');
  const properties: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [, selector, declarations] of blocks) {
    if (selector.trim() !== ':root') throw new DeclarativeThemeAssetError('Theme stylesheet may only target :root.');
    for (const declaration of declarations.split(';')) {
      const trimmed = declaration.trim();
      if (!trimmed) continue;
      const separator = trimmed.indexOf(':');
      const property = trimmed.slice(0, separator).trim();
      if (separator <= 0 || !CUSTOM_PROPERTY.test(property)) {
        throw new DeclarativeThemeAssetError('Theme stylesheet may only define semantic custom properties.');
      }
      const value = trimmed.slice(separator + 1).trim();
      if (!value || /[{}<>]/u.test(value) || value.length > 2_048) {
        throw new DeclarativeThemeAssetError('Theme stylesheet contains an invalid custom property value.');
      }
      if (Object.hasOwn(properties, property)) {
        throw new DeclarativeThemeAssetError(`Theme stylesheet property ${property} is declared more than once.`);
      }
      properties[property] = value;
    }
  }
  return validateCustomProperties(properties);
}

function validateCustomProperties(value: unknown): Readonly<Record<string, string>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DeclarativeThemeAssetError('Theme custom properties are invalid.');
  }
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > 256) {
    throw new DeclarativeThemeAssetError('Theme stylesheet must define 1 to 256 semantic custom properties.');
  }
  const properties: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [property, value] of entries) {
    if (!CUSTOM_PROPERTY.test(property) || typeof value !== 'string' || !value
      || /[{}<>]/u.test(value) || value.length > 2_048 || DANGEROUS_STYLE.test(value)) {
      throw new DeclarativeThemeAssetError('Theme custom properties are invalid.');
    }
    properties[property] = value;
  }
  return Object.freeze(properties);
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
