import {
  createTemplateRegistry,
  type TemplateHelper,
  type TemplateRegistry,
  type TemplateSlotMode,
} from './theme-template.ts';

const MAX_THEME_CONFIG_BYTES = 100_000;
const MAX_THEME_STYLESHEET_BYTES = 256 * 1024;
const MAX_THEME_TEMPLATES = 128;
const MAX_THEME_TEMPLATE_BYTES = 128 * 1024;
const TEMPLATE_NAME = /^[a-z][a-z0-9.-]{0,63}$/u;
const CUSTOM_PROPERTY = /^--site-[a-z][a-z0-9-]{0,63}$/u;
const DANGEROUS_STYLE = /@import|url\s*\(|expression\s*\(|javascript\s*:|behavior\s*:|binding\s*:|<\/?style|<\/?script/iu;

export class DeclarativeThemeAssetError extends Error {}

export type DeclarativeThemeManifest = Readonly<{ key: string; version: string }>;

export type DeclarativeThemeAssets = Readonly<{
  manifest: DeclarativeThemeManifest;
  config: Readonly<Record<string, unknown>>;
  stylesheet: string;
  templates: TemplateRegistry;
}>;

export function loadDeclarativeThemeAssets(input: Readonly<{
  manifest: DeclarativeThemeManifest;
  themeConfig: string;
  stylesheet: string;
  templates: Readonly<Record<string, string>>;
  helpers?: Readonly<Record<string, TemplateHelper>>;
  slots?: Readonly<Record<string, TemplateSlotMode>>;
}>): DeclarativeThemeAssets {
  const config = parseThemeConfig(input.themeConfig);
  const stylesheet = validateStylesheet(input.stylesheet);
  const entries = Object.entries(input.templates);
  if (entries.length === 0 || entries.length > MAX_THEME_TEMPLATES) {
    throw new DeclarativeThemeAssetError(`A Theme must contain 1 to ${MAX_THEME_TEMPLATES} templates.`);
  }
  const templates: Record<string, string> = {};
  for (const [name, source] of entries) {
    if (!TEMPLATE_NAME.test(name)) throw new DeclarativeThemeAssetError(`Theme template ${JSON.stringify(name)} is invalid.`);
    if (typeof source !== 'string' || source.length > MAX_THEME_TEMPLATE_BYTES) {
      throw new DeclarativeThemeAssetError(`Theme template ${JSON.stringify(name)} exceeds its size limit.`);
    }
    templates[name] = source;
  }
  let registry: TemplateRegistry;
  try {
    registry = createTemplateRegistry({ templates, helpers: input.helpers, slots: input.slots });
  } catch (error) {
    throw new DeclarativeThemeAssetError('Theme templates are invalid.', { cause: error });
  }
  return Object.freeze({
    manifest: input.manifest,
    config,
    stylesheet,
    templates: registry,
  });
}

function parseThemeConfig(source: string): Readonly<Record<string, unknown>> {
  if (typeof source !== 'string' || source.length === 0 || utf8Bytes(source) > MAX_THEME_CONFIG_BYTES) {
    throw new DeclarativeThemeAssetError('Theme configuration exceeds its size limit.');
  }
  let value: unknown;
  try { value = JSON.parse(source); } catch (error) { throw new DeclarativeThemeAssetError('Theme configuration is not valid JSON.', { cause: error }); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new DeclarativeThemeAssetError('Theme configuration must be an object.');
  const bounded = boundJSON(value, 0);
  return Object.freeze(bounded as Record<string, unknown>);
}

function boundJSON(value: unknown, depth: number): unknown {
  if (depth > 16) throw new DeclarativeThemeAssetError('Theme configuration is too deeply nested.');
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new DeclarativeThemeAssetError('Theme configuration contains an invalid number.');
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > 4_096 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)) throw new DeclarativeThemeAssetError('Theme configuration contains invalid text.');
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 256) throw new DeclarativeThemeAssetError('Theme configuration contains too many values.');
    return Object.freeze(value.map((item) => boundJSON(item, depth + 1)));
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length > 256) throw new DeclarativeThemeAssetError('Theme configuration contains too many properties.');
    const result: Record<string, unknown> = {};
    for (const [key, item] of entries) {
      if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,95}$/u.test(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new DeclarativeThemeAssetError('Theme configuration contains an invalid property.');
      result[key] = boundJSON(item, depth + 1);
    }
    return Object.freeze(result);
  }
  throw new DeclarativeThemeAssetError('Theme configuration contains an unsupported value.');
}

function validateStylesheet(source: string): string {
  if (typeof source !== 'string' || utf8Bytes(source) > MAX_THEME_STYLESHEET_BYTES) throw new DeclarativeThemeAssetError('Theme stylesheet exceeds its size limit.');
  if (DANGEROUS_STYLE.test(source)) throw new DeclarativeThemeAssetError('Theme stylesheet contains a forbidden construct.');
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//gu, '');
  const blocks = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/gu)];
  const remainder = withoutComments.replace(/[^{}]+\{[^{}]*\}/gu, '').trim();
  if (remainder) throw new DeclarativeThemeAssetError('Theme stylesheet contains malformed CSS.');
  for (const [, selector, declarations] of blocks) {
    if (selector.trim() !== ':root') throw new DeclarativeThemeAssetError('Theme stylesheet may only target :root.');
    for (const declaration of declarations.split(';')) {
      const trimmed = declaration.trim();
      if (!trimmed) continue;
      const separator = trimmed.indexOf(':');
      if (separator <= 0 || !CUSTOM_PROPERTY.test(trimmed.slice(0, separator).trim())) throw new DeclarativeThemeAssetError('Theme stylesheet may only define semantic custom properties.');
      const value = trimmed.slice(separator + 1).trim();
      if (!value || /[{}<>]/u.test(value) || value.length > 2_048) throw new DeclarativeThemeAssetError('Theme stylesheet contains an invalid custom property value.');
    }
  }
  return source;
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
