import { parseDeclarativeThemeRuntimeSnapshot } from '@platform/extensions/declarative-theme';
import { createElement, type CSSProperties } from 'react';
import { composeSiteTheme, type SiteThemeDefinition } from './site-theme.ts';
import { createTemplateRegistry } from './theme-template.ts';

const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);

const CONFIGURATION_KEYS = Object.freeze(['version', 'settings', 'styles']);
const SETTINGS_KEYS = Object.freeze(['appearanceTools', 'layout']);
const LAYOUT_KEYS = Object.freeze(['contentSize', 'wideSize']);
const STYLES_KEYS = Object.freeze(['spacing', 'typography']);
const SPACING_KEYS = Object.freeze(['blockGap']);
const TYPOGRAPHY_KEYS = Object.freeze(['fontFamily']);
const CSS_LENGTH = /^(?:0|[1-9][0-9]{0,4})(?:\.[0-9]{1,3})?(?:px|rem|em|ch|vw)$/u;
const FONT_FAMILY = /^[a-zA-Z0-9 ,.'"_-]{1,256}$/u;

export type DeclarativeSiteThemeConfiguration = Readonly<{
  version: 3;
  appearanceTools?: boolean;
  customProperties: Readonly<Partial<Record<
    '--site-content-width' | '--site-wide-width' | '--site-component-gap' | '--site-font-body',
    string
  >>>;
}>;

/**
 * Resolve the published, typed subset of theme.json. Unknown settings fail
 * closed instead of becoming an unversioned presentation side channel.
 */
export function resolveDeclarativeSiteThemeConfiguration(
  value: Readonly<Record<string, unknown>>,
): DeclarativeSiteThemeConfiguration {
  assertObject(value, 'Theme configuration');
  assertKnownKeys(value, CONFIGURATION_KEYS, 'Theme configuration');
  if (value.version !== 3) throw new TypeError('Theme configuration version 3 is required.');

  const settings = optionalObject(value.settings, 'Theme configuration settings');
  const styles = optionalObject(value.styles, 'Theme configuration styles');
  assertKnownKeys(settings, SETTINGS_KEYS, 'Theme configuration settings');
  assertKnownKeys(styles, STYLES_KEYS, 'Theme configuration styles');

  const layout = optionalObject(settings.layout, 'Theme configuration layout');
  const spacing = optionalObject(styles.spacing, 'Theme configuration spacing');
  const typography = optionalObject(styles.typography, 'Theme configuration typography');
  assertKnownKeys(layout, LAYOUT_KEYS, 'Theme configuration layout');
  assertKnownKeys(spacing, SPACING_KEYS, 'Theme configuration spacing');
  assertKnownKeys(typography, TYPOGRAPHY_KEYS, 'Theme configuration typography');

  if (settings.appearanceTools !== undefined && typeof settings.appearanceTools !== 'boolean') {
    throw new TypeError('Theme configuration appearanceTools must be a boolean.');
  }
  const customProperties: Record<string, string> = {};
  addLength(customProperties, '--site-content-width', layout.contentSize, 'contentSize');
  addLength(customProperties, '--site-wide-width', layout.wideSize, 'wideSize');
  addLength(customProperties, '--site-component-gap', spacing.blockGap, 'blockGap');
  if (typography.fontFamily !== undefined) {
    if (typeof typography.fontFamily !== 'string' || !FONT_FAMILY.test(typography.fontFamily)) {
      throw new TypeError('Theme configuration fontFamily is invalid.');
    }
    customProperties['--site-font-body'] = typography.fontFamily;
  }
  return Object.freeze({
    version: 3,
    ...(settings.appearanceTools === undefined ? {} : { appearanceTools: settings.appearanceTools }),
    customProperties: Object.freeze(customProperties),
  });
}

export function createDeclarativeSiteTheme(
  value: unknown,
  base: SiteThemeDefinition,
  expectedKey?: string,
): SiteThemeDefinition {
  const snapshot = parseDeclarativeThemeRuntimeSnapshot(value);
  if (expectedKey && snapshot.key !== expectedKey) {
    throw new Error('The active Theme asset key does not match the resolved Site Theme.');
  }
  if (snapshot.slotApiVersion !== base.slotApiVersion) {
    throw new Error('The active Theme slot API is unsupported.');
  }
  const configuration = resolveDeclarativeSiteThemeConfiguration(snapshot.configuration);
  const templates = createTemplateRegistry({
    templates: snapshot.templates,
    slots: { content: 'required' },
  });
  for (const name of REQUIRED_THEME_TEMPLATES) {
    if (!templates.names().includes(name)) throw new Error(`The active Theme does not provide required template ${name}.`);
  }
  // Explicit style.css semantic properties override theme.json defaults.
  const style = Object.freeze({
    ...configuration.customProperties,
    ...snapshot.customProperties,
  }) as CSSProperties;
  const Root: SiteThemeDefinition['Root'] = ({ children, surface }) => createElement('div', {
    className: 'flex min-h-screen flex-col bg-[var(--site-background)] text-[var(--site-text)]',
    'data-site-surface': surface,
    'data-site-theme': snapshot.key,
    ...(configuration.appearanceTools === undefined
      ? {}
      : { 'data-theme-appearance-tools': configuration.appearanceTools ? 'true' : 'false' }),
    style,
  }, children);
  const Home: SiteThemeDefinition['Home'] = (props) => templates.render('index', {
    slots: { content: createElement(base.Home, props) },
  });
  const Page: SiteThemeDefinition['Page'] = ({ template = 'page', ...props }) => templates.render(template, {
    slots: { content: createElement(base.Page, props) },
  });
  return composeSiteTheme(base, {
    key: snapshot.key,
    slotApiVersion: snapshot.slotApiVersion,
    Root,
    Home,
    Page,
  });
}

function optionalObject(value: unknown, label: string): Readonly<Record<string, unknown>> {
  if (value === undefined) return Object.freeze({});
  assertObject(value, label);
  return value;
}

function assertObject(value: unknown, label: string): asserts value is Readonly<Record<string, unknown>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object.`);
  }
}

function assertKnownKeys(
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
  label: string,
): void {
  const unknown = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknown) throw new TypeError(`${label} property ${unknown} is unsupported.`);
}

function addLength(
  output: Record<string, string>,
  property: string,
  value: unknown,
  name: string,
): void {
  if (value === undefined) return;
  if (typeof value !== 'string' || !CSS_LENGTH.test(value)) {
    throw new TypeError(`Theme configuration ${name} is invalid.`);
  }
  output[property] = value;
}
