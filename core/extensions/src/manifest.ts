export type ExtensionScope = 'platform' | 'network' | 'site';
export const MAX_EXTENSION_KEY_LENGTH = 64;
export const MAX_EXTENSION_DEPENDENCIES = 50;
export const MAX_EXTENSION_RUNTIME_RELEASES = 100;
export const MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
export type ExtensionDependency = Readonly<{ key: string; version: string }>;
export type ExtensionIdentity = Readonly<{
  key: string;
  name: string;
  summary: string;
  /** Public publisher/author label, equivalent to WordPress's Author header. */
  author: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ExtensionScope[];
  dependencies: readonly ExtensionDependency[];
}>;

export type TranslationDeclaration = Readonly<{
  /** Stable gettext domain owned by this extension. */
  textDomain: string;
  /** Source roots scanned by the release coverage check. */
  sourceRoots: readonly string[];
}>;
import { parsePluginApplication, type PluginApplication } from './plugin-application.ts';
import { parsePluginRuntime, type PluginRuntime } from './plugin-runtime.ts';
import { parsePluginUi, type PluginUi } from './plugin-ui.ts';
import { parsePluginBlocks, type PluginBlocks } from './plugin-blocks.ts';
import { parsePluginContributions, type PluginContributions } from './plugin-contributions.ts';
export { parsePluginContributions, PLUGIN_CONTRIBUTION_LIMITS } from './plugin-contributions.ts';
export type { PluginContributions, PluginPostType, PluginRoleDefinition } from './plugin-contributions.ts';
export { parsePluginBlocks, PLUGIN_BLOCK_LIMITS, PLUGIN_BLOCK_SUPPORTS, BLOCK_CLIENT_ID_PATTERN, BLOCK_TREE_LIMITS } from './plugin-blocks.ts';
export type { PluginBlock, PluginBlocks, PluginBlockWidget } from './plugin-blocks.ts';
export { parseBlockMetadata, BLOCK_METADATA_LIMITS } from './block-metadata.ts';
export type { BlockMetadata } from './block-metadata.ts';
export { parseBlockStyle, validateBlockStyleSupports, BLOCK_STYLE_OPTIONS, BLOCK_STYLE_LIMITS } from './block-style.ts';
export type { BlockStyle, BlockStyleValues } from './block-style.ts';
export { MAX_SITE_WIDGET_PLACEMENTS, SITE_WIDGET_PLACEMENT_ID_PATTERN, CORE_WIDGET_DEFINITIONS } from './site-widgets.ts';
import { parsePluginPersistence, pluginPersistenceTables, type PluginPersistence } from './plugin-persistence.ts';
export { parsePluginPersistence, pluginPersistenceTables, validatePluginRecord, PLUGIN_PERSISTENCE_LIMITS } from './plugin-persistence.ts';
export type { PluginPersistence, PluginSchemaMigration, PluginTable, PluginColumn, PluginTablePermission } from './plugin-persistence.ts';
export { parsePluginUi, PLUGIN_UI_SDK_VERSION, PLUGIN_UI_SDK_IMPORT, PLUGIN_UI_ENTRY, PLUGIN_UI_MAX_BYTES, PLUGIN_UI_MAX_SCREENS, PLUGIN_UI_MAX_MESSAGES, PLUGIN_UI_MAX_GENERATIONS, PLUGIN_UI_TIMEOUT_MS, PLUGIN_UI_MAX_ATTEMPTS } from './plugin-ui.ts';
export type { PluginUi } from './plugin-ui.ts';
export { parsePluginRuntime, PLUGIN_HOST_SERVICES, PLUGIN_BOUNDED_HOST_SERVICES, validPluginActivationGeneration } from './plugin-runtime.ts';
export type { PluginRuntime, PluginHostService, PluginBoundedHostService, PluginMediaReference, PluginHostInputs, PluginHostOutputs, PluginHost, PluginTaskContext, PluginRuntimeRegistrationScope, PluginRuntimeHandlers, PluginRecordSnapshot } from './plugin-runtime.ts';
export { PLUGIN_HOST_HOOKS, PLUGIN_HOST_HOOK_MAX_IDS, validatePluginPostOrder, validatePluginPostChange } from './plugin-host-hooks.ts';
export type { PluginHostHook, PluginHostHookEvent, PluginHostHookContext, PluginHostHookHandler, PluginPostOrder, PluginPostChange } from './plugin-host-hooks.ts';
export { parsePluginApplication, validatePluginValues, validPluginText } from './plugin-application.ts';
export type { PluginApplication, PluginField, PluginSetting, PluginOperation, PluginScalar, PluginApplicationOperationContext, PluginApplicationHandlers, PluginApplicationRegistrationScope } from './plugin-application.ts';
export { validatePluginSettingValues, MAX_PLUGIN_SETTING_VALUE_BYTES } from './plugin-application.ts';
export { PLUGIN_COMMAND_ID_PATTERN, validPluginCommandIdentity } from './plugin-command-identity.mjs';
export type PluginManifest = ExtensionIdentity & Readonly<{ serverEntry: 'server.mjs'; translation?: TranslationDeclaration; application?: PluginApplication; runtime?: PluginRuntime; ui?: PluginUi; persistence?: PluginPersistence; blocks?: PluginBlocks; contributions?: PluginContributions }>;
export type ThemeManifest = ExtensionIdentity & Readonly<{
  slotApiVersion: number;
  styleEntry: 'style.css';
  themeConfigEntry: 'theme.json';
  templatesDirectory: 'templates';
  translation?: TranslationDeclaration;
}>;
export const DEFAULT_LANGUAGE_TEXT_DOMAIN = 'platform';
export const MAX_LANGUAGE_CATALOGS = 32;
export const MAX_LANGUAGE_CATALOG_CACHE_ENTRIES = 64;
export const MAX_LANGUAGE_CATALOG_CACHE_BYTES = 32 * 1024 * 1024;
export type LanguageCatalogEntries = Readonly<{
  textDomain: string;
  templateEntry: string;
  sourceEntry: string;
  translationEntry: string;
}>;
export type LanguageManifest = ExtensionIdentity & Readonly<{
  locale: string;
  flagEmoji: string;
  pathSegment: string;
  catalogs: readonly LanguageCatalogEntries[];
}>;

const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-(?:(?:0|[1-9][0-9]*)|(?:[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*))(?:\.(?:(?:0|[1-9][0-9]*)|(?:[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)))*)?$/u;
const LOCALE = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const PATH_SEGMENT = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/u;
const TEXT_DOMAIN = /^[a-z][a-z0-9-]{0,63}$/u;
export const SUPPORTED_THEME_SLOT_API_VERSION = 4;

export function validateExtensionIdentity<T extends ExtensionIdentity>(identity: T, family: string): T {
  validateIdentityValue(identity, family);
  return identity;
}

export function parsePluginManifest(value: unknown): PluginManifest {
  // Revalidation also consumes frozen compiled manifests. Normalized declarations
  // belong to the new result, never to the caller's signed source object.
  const input = { ...validateIdentityValue(value, 'Plugin') };
  assertKeys(input, ['key', 'name', 'summary', 'author', 'version', 'hostApi', 'allowedScopes', 'dependencies', 'serverEntry', 'translation', 'application', 'runtime', 'ui', 'persistence', 'blocks', 'contributions'], 'Plugin');
  if (input.serverEntry !== 'server.mjs') invalid('Plugin', input.key);
  validateTranslationDeclaration(input.translation, 'Plugin', input.key);
  if (input.blocks !== undefined) {
    if (input.translation === undefined) invalid('Plugin', input.key);
    input.blocks = parsePluginBlocks(input.blocks, input.key as string);
  }
  if (input.application !== undefined) input.application = parsePluginApplication(input.application, input.key as string);
  if (input.application !== undefined && input.translation === undefined) invalid('Plugin', input.key);
  if (input.persistence !== undefined) {
    input.persistence = parsePluginPersistence(input.persistence, input.key as string);
    const runtime = input.runtime === undefined ? undefined : parsePluginRuntime(input.runtime, input.key as string);
    if (!runtime) invalid('Plugin', input.key);
    for (const table of pluginPersistenceTables(input.persistence as PluginPersistence)) {
      for (const permission of [table.permissions.read, table.permissions.write]) {
        if (!runtime.capabilities.some((capability) => capability.key === permission.capabilityKey
          && capability.actions.some((action) => action.key === permission.action))) invalid('Plugin', input.key);
      }
    }
  }
  if (input.runtime !== undefined) {
    const runtime = parsePluginRuntime(input.runtime, input.key as string);
    if (runtime.services.some((service) => service.startsWith('plugin.records.')) && input.persistence === undefined) invalid('Plugin', input.key);
    const application = input.application as PluginApplication | undefined;
    if (runtime.operationPermissions.some(({ operationKey }) => !application?.operations.some(({ key }) => key === operationKey))) invalid('Plugin', input.key);
    input.runtime = runtime;
  }
  if (input.ui !== undefined) {
    if (input.translation === undefined) invalid('Plugin', input.key);
    input.ui = parsePluginUi(input.ui, input.key as string, (input.application as PluginApplication | undefined)?.screens.map(({ key }) => key) ?? []);
  }
  if (input.contributions !== undefined) {
    if (input.translation === undefined) invalid('Plugin', input.key);
    const contributions = parsePluginContributions(input.contributions, input.key as string);
    if (contributions.roles.some(({ scopes }) => scopes.some((scope) => !(input.allowedScopes as readonly string[]).includes(scope)))
      || contributions.postTypes.length > 0 && !(input.allowedScopes as readonly string[]).includes('site')) invalid('Plugin', input.key);
    const runtime = input.runtime as PluginRuntime | undefined;
    const publishingActions = ['read_own', 'read_others', 'read_private', 'create', 'edit_own', 'edit_others', 'delete_own', 'delete_others', 'publish'];
    for (const postType of contributions.postTypes) {
      const capability = runtime?.capabilities.find(({ key }) => key === postType.capabilityKey);
      if (!capability || publishingActions.some((action) => !capability.actions.some(({ key }) => key === action))) invalid('Plugin', input.key);
    }
    input.contributions = contributions;
  }
  return freezeManifest(input as unknown as PluginManifest);
}

export function parseThemeManifest(value: unknown): ThemeManifest {
  const input = validateIdentityValue(value, 'Theme');
  assertKeys(input, ['key', 'name', 'summary', 'author', 'version', 'hostApi', 'allowedScopes', 'dependencies', 'slotApiVersion', 'styleEntry', 'themeConfigEntry', 'templatesDirectory', 'translation'], 'Theme');
  if (input.slotApiVersion !== SUPPORTED_THEME_SLOT_API_VERSION
    || input.styleEntry !== 'style.css'
    || input.themeConfigEntry !== 'theme.json'
    || input.templatesDirectory !== 'templates') invalid('Theme', input.key);
  validateTranslationDeclaration(input.translation, 'Theme', input.key);
  return freezeManifest(input as unknown as ThemeManifest);
}

export function parseLanguageManifest(value: unknown): LanguageManifest {
  const input = validateIdentityValue(value, 'Language');
  assertKeys(input, ['key', 'name', 'summary', 'author', 'version', 'hostApi', 'allowedScopes', 'dependencies', 'locale', 'flagEmoji', 'pathSegment', 'catalogs'], 'Language');
  if (!validLanguageLocale(input.locale)
    || !validLanguageFlagEmoji(input.flagEmoji)
    || typeof input.pathSegment !== 'string' || !PATH_SEGMENT.test(input.pathSegment)
    || !Array.isArray(input.catalogs) || input.catalogs.length > MAX_LANGUAGE_CATALOGS) invalid('Language', input.key);
  const domains = new Set<string>();
  for (const value of input.catalogs) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Language', input.key);
    const catalog = value as Record<string, unknown>;
    assertKeys(catalog, ['textDomain', 'templateEntry', 'sourceEntry', 'translationEntry'], 'Language catalog');
    if (typeof catalog.textDomain !== 'string' || !TEXT_DOMAIN.test(catalog.textDomain) || domains.has(catalog.textDomain)
      || catalog.templateEntry !== `${catalog.textDomain}.pot`
      || typeof catalog.sourceEntry !== 'string' || !catalogName(catalog.sourceEntry, catalog.textDomain, input.locale, 'po')
      || typeof catalog.translationEntry !== 'string' || !catalogName(catalog.translationEntry, catalog.textDomain, input.locale, 'mo')) invalid('Language', input.key);
    domains.add(catalog.textDomain);
  }
  input.catalogs.forEach(Object.freeze);
  Object.freeze(input.catalogs);
  return freezeManifest(input as unknown as LanguageManifest);
}

export const validateThemeManifest = parseThemeManifest;

export function validLanguageLocale(value: unknown): value is string {
  return typeof value === 'string' && LOCALE.test(value);
}

export function validLanguageFlagEmoji(value: unknown): value is string {
  return typeof value === 'string' && /^\p{Regional_Indicator}{2}$/u.test(value);
}

export function hasLanguageCatalog(manifest: LanguageManifest): boolean {
  return manifest.catalogs.length > 0;
}

export function validateExtensionDependencyGraph<T extends ExtensionIdentity>(manifests: readonly T[], family: string): void {
  manifests.forEach((manifest) => validateExtensionIdentity(manifest, family));
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  if (byKey.size !== manifests.length) throw new Error(`${family} keys must be unique.`);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (manifest: T): void => {
    if (visiting.has(manifest.key)) throw new Error(`${family} dependency cycle includes ${manifest.key}.`);
    if (visited.has(manifest.key)) return;
    visiting.add(manifest.key);
    for (const dependency of manifest.dependencies) {
      const target = byKey.get(dependency.key);
      if (!target || target.version !== dependency.version) throw new Error(`${family} ${manifest.key} requires unavailable dependency ${dependency.key}.`);
      visit(target);
    }
    visiting.delete(manifest.key);
    visited.add(manifest.key);
  };
  manifests.forEach(visit);
}

export function validExtensionKey(value: unknown): value is string { return typeof value === 'string' && value.length <= MAX_EXTENSION_KEY_LENGTH && KEY.test(value); }
export function validExtensionVersion(value: unknown): value is string { return typeof value === 'string' && value.length <= 50 && VERSION.exec(value)?.[0] === value; }
export type ExtensionUpdateChannel = 'stable' | 'beta';
export function extensionVersionChannel(version: string): ExtensionUpdateChannel {
  if (!validExtensionVersion(version)) throw new Error(`Extension version ${JSON.stringify(version)} is invalid.`);
  return version.includes('-') ? 'beta' : 'stable';
}
export function compareExtensionVersions(left: string, right: string): number {
  if (!validExtensionVersion(left) || !validExtensionVersion(right)) throw new Error('Extension version is invalid.');
  const [leftCore, leftPrerelease] = left.split('-', 2) as [string, string?];
  const [rightCore, rightPrerelease] = right.split('-', 2) as [string, string?];
  const leftParts = leftCore.split('.').map(BigInt);
  const rightParts = rightCore.split('.').map(BigInt);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index]! !== rightParts[index]!) return leftParts[index]! < rightParts[index]! ? -1 : 1;
  }
  if (leftPrerelease === undefined || rightPrerelease === undefined) {
    return leftPrerelease === rightPrerelease ? 0 : leftPrerelease === undefined ? 1 : -1;
  }
  const leftIdentifiers = leftPrerelease.split('.');
  const rightIdentifiers = rightPrerelease.split('.');
  for (let index = 0; index < Math.max(leftIdentifiers.length, rightIdentifiers.length); index += 1) {
    const leftIdentifier = leftIdentifiers[index];
    const rightIdentifier = rightIdentifiers[index];
    if (leftIdentifier === undefined || rightIdentifier === undefined) return leftIdentifier === rightIdentifier ? 0 : leftIdentifier === undefined ? -1 : 1;
    if (leftIdentifier === rightIdentifier) continue;
    const leftNumeric = /^[0-9]+$/u.test(leftIdentifier);
    const rightNumeric = /^[0-9]+$/u.test(rightIdentifier);
    if (leftNumeric && rightNumeric) {
      const leftNumber = BigInt(leftIdentifier);
      const rightNumber = BigInt(rightIdentifier);
      if (leftNumber === rightNumber) continue;
      return leftNumber < rightNumber ? -1 : 1;
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftIdentifier < rightIdentifier ? -1 : 1;
  }
  return 0;
}

export function newestExtensionRelease<T extends Readonly<{ version: string }>>(
  candidates: readonly (T | undefined)[],
): T | undefined {
  return candidates.reduce<T | undefined>((latest, candidate) => {
    if (!candidate || !validExtensionVersion(candidate.version)) return latest;
    return !latest || compareExtensionVersions(candidate.version, latest.version) > 0 ? candidate : latest;
  }, undefined);
}

function validateIdentityValue(value: unknown, family: string): Record<string, unknown> {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  const key = input?.key;
  const dependencies = input?.dependencies;
  const allowedScopes = input?.allowedScopes;
  if (!validExtensionKey(key)
    || !safeText(input?.name, 160) || !safeText(input?.summary, 500) || !safeText(input?.author, 160)
    || !validExtensionVersion(input?.version)
    || input?.hostApi !== 1 || !Array.isArray(allowedScopes) || !validScopes(allowedScopes)
    || !Array.isArray(dependencies) || dependencies.length > MAX_EXTENSION_DEPENDENCIES
    || dependencies.some((dependency) => !dependency || typeof dependency !== 'object' || Array.isArray(dependency)
      || !validExtensionKey((dependency as Record<string, unknown>).key)
      || !validExtensionVersion((dependency as Record<string, unknown>).version))) {
    throw new Error(`${family} manifest ${JSON.stringify(key)} is invalid.`);
  }
  if (new Set((dependencies as readonly ExtensionDependency[]).map((dependency) => dependency.key)).size !== dependencies.length) {
    throw new Error(`${family} manifest ${JSON.stringify(key)} has duplicate dependencies.`);
  }
  return input!;
}

function assertKeys(input: Record<string, unknown>, allowed: readonly string[], family: string): void {
  if (Object.keys(input).some((key) => !allowed.includes(key))) invalid(family, input.key);
}

function validateTranslationDeclaration(value: unknown, family: string, key: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(family, key);
  const declaration = value as Record<string, unknown>;
  if (typeof declaration.textDomain !== 'string' || !TEXT_DOMAIN.test(declaration.textDomain)
    || !Array.isArray(declaration.sourceRoots) || declaration.sourceRoots.length < 1 || declaration.sourceRoots.length > 20
    || declaration.sourceRoots.some((root) => typeof root !== 'string' || !root.trim() || root.startsWith('/') || root.includes('..') || /[\u0000-\u001F\u007F]/u.test(root))) invalid(family, key);
  if (Object.keys(declaration).some((property) => !['textDomain', 'sourceRoots'].includes(property))) invalid(family, key);
}

function freezeManifest<T extends ExtensionIdentity>(manifest: T): T {
  manifest.dependencies.forEach(Object.freeze);
  Object.freeze(manifest.dependencies);
  Object.freeze(manifest.allowedScopes);
  const translation = (manifest as T & { translation?: TranslationDeclaration }).translation;
  if (translation) {
    Object.freeze(translation.sourceRoots);
    Object.freeze(translation);
  }
  return Object.freeze(manifest);
}

function catalogName(value: string, textDomain: string, locale: string, extension: 'po' | 'mo'): boolean {
  return value === `${textDomain}-${locale}.${extension}`;
}
function invalid(family: string, key: unknown): never { throw new Error(`${family} manifest ${JSON.stringify(key)} is invalid.`); }
function safeText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= maximum && value.trim() === value && !/[\u0000-\u001F\u007F]/u.test(value);
}
function validScopes(value: readonly unknown[]): boolean {
  return value.length >= 1 && value.length <= 3 && new Set(value).size === value.length
    && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site');
}
