import { createHash } from 'node:crypto';
import type { SiteArchiveBases, SiteBehaviorSettings, SitePermalinkSettings, SitePresentation, UpdateNetworkSettingsInput, UpdateSiteBehaviorSettings, UpdateSitePermalinkSettingsInput, UpdateSitePresentation, UpdateSiteSettingsInput } from '@platform/api-client';
import { normalizeDesignSystem } from './design-system.ts';
import { BLOCK_CLIENT_ID_PATTERN, MAX_SITE_WIDGET_PLACEMENTS, SITE_WIDGET_PLACEMENT_ID_PATTERN } from '@platform/extensions';
import { emptyThemeLayout, parseThemeLayout, THEME_WIDGET_AREA_ID_PATTERN } from '@platform/extensions/theme-layout';

const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const LANGUAGE_PATH_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const PHONE_PATTERN = /^\+[1-9][0-9]{1,14}$/u;
const TIMEZONE_PATTERN = /^[A-Za-z0-9_+./-]{1,64}$/u;
const DATE_FORMAT_MAX = 40;
const MAX_BIGINT_REVISION = BigInt('9223372036854775807');
const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]{0,18}$/u;
const REVISION_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const BASE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const TOKEN_PATTERN = /%[A-Za-z0-9_]+%/gu;
const LITERAL_PATTERN = /^[A-Za-z0-9._~/-]*$/u;
const TOKENS = new Set(['%year%', '%monthnum%', '%day%', '%hour%', '%minute%', '%second%', '%post_id%', '%postname%', '%category%', '%author%']);
const PRESENTATION_KEY_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/u;
const LOCATION_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/u;
const POST_FORMATS = new Set(['standard', 'aside', 'gallery', 'link', 'image', 'quote', 'status', 'video', 'audio', 'chat']);
const RESERVED_ARCHIVE_BASES = new Set(['author', 'search']);

export class InvalidSettingsError extends Error {}

export function normalizeNetworkSettings(
  input: UpdateNetworkSettingsInput,
): UpdateNetworkSettingsInput {
  const value = {
    network_name: requireText(input.network_name, 160),
    phone: requirePhone(input.phone),
    locale: requireLocale(input.locale, false),
    timezone: requireTimezone(input.timezone),
    revision: requirePositiveRevision(input.revision),
  };
  return value;
}

function requirePositiveRevision(value: string): string {
  if (typeof value !== 'string' || !POSITIVE_INTEGER_PATTERN.test(value) || BigInt(value) > MAX_BIGINT_REVISION) {
    throw new InvalidSettingsError('The settings revision is invalid.');
  }
  return value;
}

export function normalizeSiteSettings(
  input: UpdateSiteSettingsInput,
): UpdateSiteSettingsInput {
  if (input.icon_asset_id !== null && !/^[1-9][0-9]*$/u.test(input.icon_asset_id)) {
    throw new InvalidSettingsError('The icon asset is invalid.');
  }
  const primaryLocale = requireLocale(input.primary_locale, true);
  return {
    site_title: requireText(input.site_title, 160),
    tagline: requireText(input.tagline, 240, true),
    administration_email: requireEmail(input.administration_email),
    phone: requirePhone(input.phone),
    status: requireSiteVisibilityStatus(input.status),
    primary_locale: primaryLocale,
    language_paths: normalizeLanguagePaths(input.language_paths, primaryLocale),
    timezone: requireTimezone(input.timezone),
    date_format: requireText(input.date_format, DATE_FORMAT_MAX),
    icon_asset_id: input.icon_asset_id,
    browser_locale_fallback: input.browser_locale_fallback === true,
    ...(input.design_system ? { design_system: normalizeDesignSystem(input.design_system, false) } : {}),
    ...(input.presentation ? { presentation: normalizePresentation(input.presentation) } : {}),
    ...(input.behavior ? { behavior: normalizeBehavior(input.behavior) } : {}),
  };
}

export function normalizeBehavior(input: UpdateSiteBehaviorSettings): UpdateSiteBehaviorSettings {
  const categoryID = input.default_post_category_term_id;
  if (categoryID !== null && (typeof categoryID !== 'string' || !POSITIVE_INTEGER_PATTERN.test(categoryID))) throw new InvalidSettingsError('The default Post Category is invalid.');
  if (typeof input.default_post_format !== 'string' || !POST_FORMATS.has(input.default_post_format)) throw new InvalidSettingsError('The default Post Format is invalid.');
  if (!Number.isInteger(input.week_starts_on) || input.week_starts_on < 0 || input.week_starts_on > 6) throw new InvalidSettingsError('The first day of the week is invalid.');
  if (!Number.isInteger(input.posts_per_page) || input.posts_per_page < 1 || input.posts_per_page > 100) throw new InvalidSettingsError('Posts per page is invalid.');
  if (!Number.isInteger(input.comment_thread_depth) || input.comment_thread_depth < 1 || input.comment_thread_depth > 8) throw new InvalidSettingsError('The comment reply depth is invalid.');
  if (typeof input.search_engine_visibility !== 'boolean' || typeof input.comments_enabled !== 'boolean') throw new InvalidSettingsError('A Site behavior choice is invalid.');
  if (typeof input.revision !== 'string' || !REVISION_PATTERN.test(input.revision)) throw new InvalidSettingsError('The behavior revision is invalid.');
  return { time_format: requireText(input.time_format, 40), week_starts_on: input.week_starts_on, default_post_category_term_id: categoryID, default_post_format: input.default_post_format, posts_per_page: input.posts_per_page, search_engine_visibility: input.search_engine_visibility, comments_enabled: input.comments_enabled, comment_thread_depth: input.comment_thread_depth, revision: input.revision };
}

export function behaviorRevision(value: Omit<SiteBehaviorSettings, 'revision'>): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}

export function normalizePresentation(input: UpdateSitePresentation): UpdateSitePresentation {
  if (!input || (input.homepage_mode !== 'latest_posts' && input.homepage_mode !== 'page')) throw new InvalidSettingsError('The homepage choice is invalid.');
  const homepagePostID = nullablePositiveID(input.homepage_post_id, 'homepage');
  const coverAssetID = nullablePositiveID(input.cover_asset_id, 'cover image');
  const postsPostID = nullablePositiveID(input.posts_post_id, 'Posts Page');
  const privacyPolicyPostID = nullablePositiveID(input.privacy_policy_post_id, 'Privacy Policy Page');
  if ((homepagePostID !== null && (typeof homepagePostID !== 'string' || !POSITIVE_INTEGER_PATTERN.test(homepagePostID))) || (input.homepage_mode === 'page') !== (homepagePostID !== null)) {
    throw new InvalidSettingsError('The homepage choice is invalid.');
  }
  if (typeof input.revision !== 'string' || !REVISION_PATTERN.test(input.revision)) throw new InvalidSettingsError('The presentation revision is invalid.');
  if (homepagePostID !== null && homepagePostID === postsPostID) throw new InvalidSettingsError('The Home Page and Posts Page must be different.');
  return {
    homepage_mode: input.homepage_mode,
    homepage_post_id: homepagePostID,
    cover_asset_id: coverAssetID,
    posts_post_id: postsPostID,
    privacy_policy_post_id: privacyPolicyPostID,
    navigation_items: normalizePlacements(input.navigation_items, 'item_key', 200),
    widgets: normalizeWidgetPlacements(input.widgets),
    ...(input.theme_layout === undefined ? {} : { theme_layout: normalizeThemeLayout(input.theme_layout) }),
    revision: input.revision,
  };
}

function normalizeWidgetPlacements(items: UpdateSitePresentation['widgets']): UpdateSitePresentation['widgets'] {
  if (!Array.isArray(items) || items.length > MAX_SITE_WIDGET_PLACEMENTS) throw new InvalidSettingsError('The widgets are invalid.');
  const identities = new Set<string>();
  const positions = new Set<string>();
  return items.map((item) => {
    if (!item || typeof item.placement_id !== 'string' || !SITE_WIDGET_PLACEMENT_ID_PATTERN.test(item.placement_id)
      || identities.has(item.placement_id) || typeof item.widget_key !== 'string' || item.widget_key.length > 160 || !PRESENTATION_KEY_PATTERN.test(item.widget_key)
      || typeof item.sidebar_id !== 'string' || item.sidebar_id.length > 100 || !THEME_WIDGET_AREA_ID_PATTERN.test(item.sidebar_id)
      || !Number.isInteger(item.position) || item.position < 0 || item.position >= MAX_SITE_WIDGET_PLACEMENTS
      || typeof item.visible !== 'boolean' || positions.has(`${item.sidebar_id}\0${item.position}`)) throw new InvalidSettingsError('The widgets are invalid.');
    const sourcePostId = nullablePositiveID(item.source_post_id, 'widget source');
    if ((sourcePostId === null) !== (item.source_client_id === null)
      || (item.source_client_id !== null && (typeof item.source_client_id !== 'string' || !BLOCK_CLIENT_ID_PATTERN.test(item.source_client_id)))) throw new InvalidSettingsError('The widget source is invalid.');
    identities.add(item.placement_id); positions.add(`${item.sidebar_id}\0${item.position}`);
    return { placement_id: item.placement_id, widget_key: item.widget_key, sidebar_id: item.sidebar_id,
      position: item.position, visible: item.visible, source_post_id: sourcePostId, source_client_id: item.source_client_id };
  }).sort((left, right) => left.position - right.position || left.placement_id.localeCompare(right.placement_id));
}

function normalizePlacements<T extends { position: number; visible: boolean }>(items: readonly T[], keyField: 'item_key' | 'widget_key', maximum: number): T[] {
  if (!Array.isArray(items) || items.length > maximum) throw new InvalidSettingsError('The presentation items are invalid.');
  const keys = new Set<string>();
  const positions = new Set<string>();
  return items.map((item) => {
    const key = (item as T & Record<typeof keyField, unknown>)[keyField];
    const locationField = keyField === 'item_key' ? 'location_id' : 'sidebar_id';
    const location = (item as T & Record<typeof locationField, unknown>)[locationField];
    if (typeof key !== 'string' || key.length > 160 || !PRESENTATION_KEY_PATTERN.test(key) || typeof location !== 'string' || location.length > 100 || !LOCATION_ID_PATTERN.test(location) || !Number.isInteger(item.position) || item.position < 0 || item.position >= maximum || typeof item.visible !== 'boolean' || keys.has(key) || positions.has(`${location}\0${item.position}`)) {
      throw new InvalidSettingsError('The presentation items are invalid.');
    }
    keys.add(key);
    positions.add(`${location}\0${item.position}`);
    return { ...item, [keyField]: key, [locationField]: location };
  }).sort((left, right) => left.position - right.position || String((left as T & Record<typeof keyField, unknown>)[keyField]).localeCompare(String((right as T & Record<typeof keyField, unknown>)[keyField])));
}

function normalizeThemeLayout(value: unknown) {
  try { return parseThemeLayout(value); }
  catch (error) { throw new InvalidSettingsError('The Theme layout is invalid.', { cause: error }); }
}

export function presentationRevision(value: Pick<SitePresentation, 'homepage_mode' | 'homepage_post_id' | 'cover_asset_id' | 'posts_post_id' | 'privacy_policy_post_id' | 'archive_bases' | 'navigation_items' | 'widgets' | 'theme_layout'>): string {
  return createHash('sha256').update(JSON.stringify({
    homepage_mode: value.homepage_mode,
    homepage_post_id: value.homepage_post_id,
    cover_asset_id: value.cover_asset_id,
    posts_post_id: value.posts_post_id,
    privacy_policy_post_id: value.privacy_policy_post_id,
    archive_bases: value.archive_bases,
    navigation_items: value.navigation_items,
    widgets: value.widgets,
    theme_layout: value.theme_layout ?? emptyThemeLayout(),
  })).digest('base64url');
}

function nullablePositiveID(value: unknown, label: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !POSITIVE_INTEGER_PATTERN.test(value) || BigInt(value) > MAX_BIGINT_REVISION) throw new InvalidSettingsError(`The ${label} is invalid.`);
  return value;
}

function normalizeLanguagePaths(
  paths: UpdateSiteSettingsInput['language_paths'],
  primaryLocale: string,
): UpdateSiteSettingsInput['language_paths'] {
  if (!Array.isArray(paths) || paths.length > 100) {
    throw new InvalidSettingsError('The language paths are invalid.');
  }
  const locales = new Set<string>();
  const segments = new Set<string>();
  const normalized = paths.map((path) => {
    const locale = requireLocale(path.locale, true);
    const pathSegment = typeof path.path_segment === 'string'
      ? path.path_segment.trim().replace(/^\/+|\/+$/gu, '').toLowerCase()
      : '';
    if (
      locale === primaryLocale
      || pathSegment.length > 40
      || !LANGUAGE_PATH_PATTERN.test(pathSegment)
      || locales.has(locale)
      || segments.has(pathSegment)
    ) {
      throw new InvalidSettingsError('The language paths are invalid.');
    }
    locales.add(locale);
    segments.add(pathSegment);
    return { locale, path_segment: pathSegment };
  });
  return normalized.sort((left, right) => left.locale.localeCompare(right.locale));
}

export function normalizePermalinkSettings(input: UpdateSitePermalinkSettingsInput): UpdateSitePermalinkSettingsInput {
  const structure = normalizeStructure(input.structure);
  const categoryBase = normalizeBase(input.category_base);
  const tagBase = normalizeBase(input.tag_base);
  siteArchiveBases({ category_base: categoryBase, tag_base: tagBase });
  if (typeof input.revision !== 'string' || !REVISION_PATTERN.test(input.revision)) throw new InvalidSettingsError('The settings revision is invalid.');
  return { structure, category_base: categoryBase, tag_base: tagBase, revision: input.revision };
}

export function siteArchiveBases(
  value: Pick<SitePermalinkSettings, 'category_base' | 'tag_base'>,
): SiteArchiveBases {
  for (const base of [value.category_base, value.tag_base]) {
    if (typeof base !== 'string' || base.length > 80 || (base.length > 0 && !BASE_PATTERN.test(base))) {
      throw new InvalidSettingsError('A stored archive base is invalid.');
    }
  }
  const category = value.category_base || 'category';
  const tag = value.tag_base || 'tag';
  if (category === tag || RESERVED_ARCHIVE_BASES.has(category) || RESERVED_ARCHIVE_BASES.has(tag)) {
    throw new InvalidSettingsError('Archive bases must be distinct and cannot use reserved Core routes.');
  }
  return Object.freeze({ category, tag, author: 'author', search: 'search' });
}

export function permalinkRevision(value: Pick<SitePermalinkSettings, 'structure' | 'category_base' | 'tag_base'>): string {
  const hash = createHash('sha256').update('site-permalink-settings-v1\\0');
  for (const field of [value.structure, value.category_base, value.tag_base]) hash.update(`${Buffer.byteLength(field)}:${field}\\n`);
  return hash.digest('base64url');
}

export function samePermalinks(current: SitePermalinkSettings, input: UpdateSitePermalinkSettingsInput): boolean {
  return current.structure === input.structure && current.category_base === input.category_base && current.tag_base === input.tag_base;
}

function normalizeBase(value: string): string {
  if (typeof value !== 'string') throw new InvalidSettingsError('A permalink base is invalid.');
  const normalized = value.trim().replace(/^\/+|\/+$/gu, '').toLowerCase();
  if (normalized.length > 80 || (normalized.length > 0 && !BASE_PATTERN.test(normalized))) throw new InvalidSettingsError('A permalink base is invalid.');
  return normalized;
}

function normalizeStructure(value: string): string {
  if (typeof value !== 'string') throw new InvalidSettingsError('The permalink structure is invalid.');
  const normalized = value.trim();
  if (!normalized) return '';
  if (normalized.length > 240 || /[?#\\\\\0\r\n\t ]/u.test(normalized)) throw new InvalidSettingsError('The permalink structure is invalid.');
  const seen = new Set<string>();
  let hasIdentity = false;
  let end = 0;
  for (const match of normalized.matchAll(TOKEN_PATTERN)) {
    const literal = normalized.slice(end, match.index);
    if (!LITERAL_PATTERN.test(literal) || !TOKENS.has(match[0]) || seen.has(match[0])) throw new InvalidSettingsError('The permalink structure is invalid.');
    seen.add(match[0]);
    hasIdentity ||= match[0] === '%post_id%' || match[0] === '%postname%';
    end = (match.index ?? 0) + match[0].length;
  }
  const tail = normalized.slice(end);
  if (!LITERAL_PATTERN.test(tail) || normalized.includes('%') && !hasIdentity) throw new InvalidSettingsError('The permalink structure is invalid.');
  if (!hasIdentity) throw new InvalidSettingsError('The permalink structure must include a post identity token.');
  const result = `/${normalized.replace(/\/{2,}/gu, '/').replace(/^\/+|\/+$/gu, '')}/`;
  if (result.slice(1, -1).split('/').some((segment) => segment === '.' || segment === '..' || segment === '')) throw new InvalidSettingsError('The permalink structure is invalid.');
  return result;
}

function requireText(value: string, maximum: number, allowEmpty = false): string {
  if (typeof value !== 'string') throw new InvalidSettingsError('A setting value is invalid.');
  const normalized = value.trim();
  if ((!allowEmpty && normalized.length === 0) || normalized.length > maximum) {
    throw new InvalidSettingsError('A setting value is invalid.');
  }
  return normalized;
}

function requireLocale(value: string, strictPattern: boolean): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 20 || /\s/u.test(value)) {
    throw new InvalidSettingsError('The locale is invalid.');
  }
  if (strictPattern && !LOCALE_PATTERN.test(value)) {
    throw new InvalidSettingsError('The locale is invalid.');
  }
  return value;
}

function requireTimezone(value: string): string {
  if (typeof value !== 'string' || !TIMEZONE_PATTERN.test(value)) {
    throw new InvalidSettingsError('The timezone is invalid.');
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format();
  } catch {
    throw new InvalidSettingsError('The timezone is invalid.');
  }
  return value;
}

function requireEmail(value: string): string {
  const normalized = requireText(value, 320, true);
  if (normalized && !EMAIL_PATTERN.test(normalized)) {
    throw new InvalidSettingsError('The administration email is invalid.');
  }
  return normalized;
}

function requirePhone(value: string): string {
  const normalized = requireText(value, 16, true);
  if (normalized && !PHONE_PATTERN.test(normalized)) {
    throw new InvalidSettingsError('The phone number is invalid.');
  }
  return normalized;
}

function requireSiteVisibilityStatus(value: string): 'public' | 'private' {
  if (value !== 'public' && value !== 'private') {
    throw new InvalidSettingsError('The Site status is invalid.');
  }
  return value;
}
