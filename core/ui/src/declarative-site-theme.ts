import { DECLARATIVE_THEME_SLOTS, parseDeclarativeThemeRuntimeSnapshot, type DeclarativeThemeRuntimeSnapshot } from '@platform/extensions/declarative-theme';
import { validExtensionKey, validExtensionVersion } from '@platform/extensions';
import { createElement, Fragment, type CSSProperties, type ReactNode } from 'react';
import { composeSiteTheme, SITE_THEME_SLOT_API_VERSION, type SiteThemeDefinition } from './site-theme.ts';
import type { BlockRenderer, BlockRendererProps } from './block-theme.ts';
import type { FormThemeAdapter } from './form-theme.ts';
import { createTemplateRegistry, type TemplateData, type TemplateSlots } from './theme-template.ts';
import { THEME_PART_SLOTS, themePartChoices, type ThemeLayout, type ThemePartSlot } from '@platform/extensions/theme-layout';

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
  layout?: ThemeLayout,
): SiteThemeDefinition {
  const snapshot = parseDeclarativeThemeRuntimeSnapshot(value);
  if (expectedKey && snapshot.key !== expectedKey) {
    throw new Error('The active Theme asset key does not match the resolved Site Theme.');
  }
  return composeDeclarativeSiteTheme(snapshot, base, layout);
}

function composeDeclarativeSiteTheme(
  snapshot: DeclarativeThemeRuntimeSnapshot,
  base: SiteThemeDefinition,
  layout?: ThemeLayout,
): SiteThemeDefinition {
  if (snapshot.slotApiVersion !== base.slotApiVersion) {
    throw new Error('The active Theme slot API is unsupported.');
  }
  const configuration = resolveDeclarativeSiteThemeConfiguration(snapshot.configuration);
  const templates = createTemplateRegistry({
    templates: snapshot.templates,
    slots: Object.fromEntries(DECLARATIVE_THEME_SLOTS.map((name) => [name, name === 'content' ? 'required' : 'optional'])),
  });
  for (const name of REQUIRED_THEME_TEMPLATES) {
    if (!templates.names().includes(name)) throw new Error(`The active Theme does not provide required template ${name}.`);
  }
  // Explicit style.css semantic properties override theme.json defaults.
  const style = Object.freeze({
    ...configuration.customProperties,
    ...snapshot.customProperties,
  }) as CSSProperties;
  const responsiveStyle = Object.fromEntries(Object.entries(style).map(([key, value]) => {
    // Site values are inherited separately so Theme defaults cannot shadow them.
    const configured = `var(--platform${key.slice(1)}, ${value})`;
    return [key, ['--site-page-gutter', '--site-header-height', '--site-content-width', '--site-navigation-width'].includes(key)
      ? `var(--site-responsive-${key.slice(7)}, ${configured})` : configured];
  })) as CSSProperties;
  const Root: SiteThemeDefinition['Root'] = ({ children, surface }) => createElement('div', {
    className: 'flex min-h-screen flex-col bg-[var(--site-background)] text-[var(--site-text)]',
    'data-site-surface': surface,
    'data-site-theme': snapshot.key,
    ...(configuration.appearanceTools === undefined
      ? {}
      : { 'data-theme-appearance-tools': configuration.appearanceTools ? 'true' : 'false' }),
    style: responsiveStyle,
  }, render('root', children, { surface }));
  const names = new Set(templates.names());
  const selectedPart = (slot: ThemePartSlot) => {
    const selected = layout?.theme_key === snapshot.key && layout.theme_version === snapshot.version
      ? layout.parts.find((part) => part.slot === slot)?.template_key : undefined;
    return selected && names.has(selected) ? selected : slot;
  };
  const render = (name: string, content: ReactNode, data: TemplateData = {}, slots: TemplateSlots = {}) => names.has(name)
    ? templates.render(name, { data, slots: { content, ...slots } })
    : content;
  const Home: SiteThemeDefinition['Home'] = (props) => render('index', createElement(base.Home, props), {
    site: props.site, surface: props.surface, viewerName: props.viewerDisplayName, publicContent: props.publicContent,
  }, { body: createElement(base.Home, props), areas: createElement(Fragment, null, ...Object.entries(props.areas ?? {}).filter(([key]) => key.startsWith('sidebar.')).map(([, area]) => area)),
    posts: createElement(Collection, { children: props.posts.map((post) => createElement(Card, { key: post.id,
      title: createElement(props.Link, { href: post.permalinkPath, children: post.title }), description: post.body, metadata: post.publishedLabel,
    })) }), 'posts-state': props.postsState, 'right-rail': props.rightRail });
  const Page: SiteThemeDefinition['Page'] = ({ template = 'page', ...props }) => render(template, createElement(base.Page, props), {
    title: props.title, description: props.description,
  }, { body: props.children, title: props.title, description: props.description, action: props.action });
  const Header: SiteThemeDefinition['Header'] = (props) => {
    const __ = props.translate ?? ((message: string) => message);
    const navigation = render(selectedPart('navigation'), createElement('ul', { className: 'flex flex-wrap items-center gap-3' }, ...props.navigation.map((item) => navigationItem(item, props))), { surface: props.surface }, { children: props.navigation.map((item) => navigationItem(item, props)) });
    const brand = createElement(props.Link, { href: '/', className: 'inline-flex min-h-11 min-w-11 items-center gap-2 font-semibold',
      children: createElement(Fragment, null, props.site.iconUrl ? createElement('img', { 'data-site-brand': 'logo', src: props.site.iconUrl, alt: '', width: 40, height: 40, className: 'size-10 object-contain' }) : null,
        createElement('span', { 'data-site-brand': 'details', className: 'min-w-0' }, createElement('span', { className: 'block' }, props.site.siteName),
          props.site.tagline ? createElement('span', { className: 'block text-xs font-normal text-[var(--site-muted-text)]' }, props.site.tagline) : null)) });
    const sites = props.sites.length > 1 ? createElement('label', { className: 'grid gap-1 text-sm' }, __('Sites'), createElement('select', {
      'aria-label': __('Sites'), value: props.sites.find((site) => site.active)?.id ?? '',
      className: 'min-h-11 min-w-11 rounded-[var(--site-control-radius)] border border-[var(--site-border)] bg-[var(--site-background)] px-3',
      onChange: (event: { currentTarget: { value: string } }) => {
        const site = props.sites.find((candidate) => candidate.id === event.currentTarget.value);
        if (site && typeof window !== 'undefined') window.location.assign(site.href);
      },
    }, ...props.sites.map((site) => createElement('option', { key: site.id, value: site.id }, site.name)))) : null;
    const account = props.userDisplayName
      ? createElement('div', { className: 'flex flex-wrap items-center gap-2 text-sm' }, props.userDisplayName,
        createElement('button', { type: 'button', onClick: props.onLogout, disabled: props.logoutPending,
          className: 'min-h-11 min-w-11 rounded-[var(--site-control-radius)] border border-[var(--site-border)] px-3' }, __('Sign out')))
      : createElement(props.Link, { href: '/login', className: 'inline-flex min-h-11 min-w-11 items-center font-semibold', children: __('Sign in') });
    return render(selectedPart('header'), createElement(base.Header, props), { site: props.site, surface: props.surface, viewerName: props.userDisplayName }, {
      brand, navigation, sites, account, notification: props.notification, search: props.search,
      areas: createElement(Fragment, null, ...Object.entries(props.areas ?? {}).filter(([key]) => key.startsWith('header.')).map(([, area]) => area)),
    });
  };
  const Footer: SiteThemeDefinition['Footer'] = (props) => render(selectedPart('footer'), createElement(base.Footer, props), {
    site: props.site, surface: props.surface,
  }, { widgets: props.widgets, privacy: props.privacyLink, areas: createElement(Fragment, null, ...Object.entries(props.areas ?? {}).filter(([key]) => key.startsWith('footer.')).map(([, area]) => area)) });
  const Collection: SiteThemeDefinition['Collection'] = (props) => render('collection', createElement(base.Collection, props), {}, { body: props.children });
  const Card: SiteThemeDefinition['Card'] = (props) => render('card', createElement(base.Card, props), {}, {
    title: props.title, description: props.description, eyebrow: props.eyebrow, metadata: props.metadata,
  });
  const Pagination: SiteThemeDefinition['Pagination'] = (props) => render('pagination', createElement(base.Pagination, props), { label: props.label }, { previous: props.previous, next: props.next });
  const Auth: SiteThemeDefinition['Auth'] = (props) => render('auth', createElement(base.Auth, props), { siteName: props.siteName }, { body: props.children });
  const formAdapter: FormThemeAdapter = Object.freeze<FormThemeAdapter>({
    ...base.formAdapter,
    Root: (props) => createElement(base.formAdapter.Root, { ...props, children: render('form.root', props.children, { mode: props.mode, placement: props.placement, pending: props.pending }) }),
    Step: (props) => createElement(base.formAdapter.Step, { ...props, children: render('form.step', props.children, { label: props.group.label }) }),
    Group: (props) => createElement(base.formAdapter.Group, { ...props, children: render('form.group', props.children, { label: props.group.label, depth: props.depth }) }),
    Field: (props) => createElement(base.formAdapter.Field, { ...props, children: render('form.field', props.children, { label: props.field.general.label, type: props.field.field_type }) }),
    Label: (props) => createElement(base.formAdapter.Label, { ...props, children: render('form.label', props.children, { required: props.required, hidden: props.hidden }) }),
    Description: (props) => createElement(base.formAdapter.Description, { ...props, children: render('form.description', props.children) }),
    Error: (props) => createElement(base.formAdapter.Error, { ...props, children: render('form.error', props.children) }),
    ReadValue: (props) => createElement(base.formAdapter.ReadValue, { ...props, children: render('form.read-value', props.children, { redacted: props.redacted }) }),
    Unsupported: (props) => render('form.unsupported', createElement(base.formAdapter.Unsupported, props), { label: props.fieldLabel, type: props.renderType }),
    Actions: (props) => createElement(base.formAdapter.Actions, { ...props, children: render('form.actions', props.children) }),
  });
  const wrapBlockRenderer = (blockType: string, Renderer: BlockRenderer): BlockRenderer => (props: BlockRendererProps) => render(names.has(`block.${blockType}`) ? `block.${blockType}` : 'block', createElement(Renderer, props), {
    type: blockType, mode: props.context.mode, viewport: props.context.viewport,
  }, { children: props.children });
  const blockTheme = ![...names].some((name) => name === 'block' || name.startsWith('block.')) ? base.blockTheme : Object.freeze({
    ...base.blockTheme, key: snapshot.key,
    decorateRenderer: (blockType: string, Renderer: BlockRenderer) => wrapBlockRenderer(blockType, base.blockTheme.decorateRenderer?.(blockType, Renderer) ?? Renderer),
    renderers: Object.freeze(base.blockTheme.renderers.map((contribution) => Object.freeze({
      ...contribution, key: `${snapshot.key}.${contribution.block_type.replaceAll('.', '-')}`,
      render: wrapBlockRenderer(contribution.block_type, contribution.render),
    }))),
  });
  return composeSiteTheme(base, {
    key: snapshot.key, slotApiVersion: snapshot.slotApiVersion, Root, Home, Page,
    Header, Footer, Collection, Card, Pagination, Auth, formAdapter, blockTheme,
    templateParts: THEME_PART_SLOTS.flatMap((slot) => themePartChoices([...names], slot).map((templateKey) => ({ slot, templateKey }))),
    assetVersion: snapshot.version,
  });
}

/** Compiled React Page slots use the Theme's canonical HTML template sources. */
export function applyCompiledThemePageTemplates(base: SiteThemeDefinition, version: string, value: unknown): SiteThemeDefinition {
  const snapshot = parseDeclarativeThemeRuntimeSnapshot(value);
  if (snapshot.key !== base.key || snapshot.version !== version || snapshot.slotApiVersion !== base.slotApiVersion) {
    throw new TypeError('The compiled Theme assets do not match its release.');
  }
  const templates = createTemplateRegistry({ templates: snapshot.templates,
    slots: Object.fromEntries(DECLARATIVE_THEME_SLOTS.map((name) => [name, name === 'content' ? 'required' : 'optional'])),
  });
  const names = new Set(templates.names());
  const Page: SiteThemeDefinition['Page'] = ({ template = 'page', ...props }) => {
    const content = createElement(base.Page, props);
    return names.has(template) ? templates.render(template, { data: { title: props.title, description: props.description },
      slots: { content, body: props.children, title: props.title, description: props.description, action: props.action },
    }) : content;
  };
  return composeSiteTheme(base, { key: base.key, assetVersion: version, Page });
}

/** Trusted compiled Themes use the same validated part slots as installed assets. */
export function applyCompiledThemeTemplateParts(base: SiteThemeDefinition, version: string, value: unknown, layout?: ThemeLayout): SiteThemeDefinition {
  if (!validExtensionKey(base.key) || !validExtensionVersion(version)) throw new TypeError('The compiled Theme identity is invalid.');
  if (base.slotApiVersion !== SITE_THEME_SLOT_API_VERSION) throw new TypeError('The compiled Theme slot API is unsupported.');
  const snapshot = parseDeclarativeThemeRuntimeSnapshot(value);
  if (snapshot.key !== base.key || snapshot.version !== version || snapshot.slotApiVersion !== base.slotApiVersion) {
    throw new TypeError('The compiled Theme assets do not match its release.');
  }
  const parts = snapshot.templates;
  const adapted = composeDeclarativeSiteTheme(snapshot, base, layout);
  const selected = layout?.theme_key === base.key && layout.theme_version === version ? layout.parts : [];
  const navigation = selected.find(({ slot, template_key }) => slot === 'navigation' && Object.hasOwn(parts, template_key));
  const navigationTemplates = navigation ? createTemplateRegistry({ templates: parts, slots: Object.fromEntries(DECLARATIVE_THEME_SLOTS.map((slot) => [slot, 'optional'])) }) : undefined;
  const Header: SiteThemeDefinition['Header'] = (props) => createElement(base.Header, { ...props,
    renderNavigation: (items) => navigationTemplates!.render(navigation!.template_key, { data: { surface: props.surface }, slots: {
      children: items.map((item) => navigationItem(item, props)),
      content: createElement('ul', { className: 'flex flex-wrap items-center gap-3' }, ...items.map((item) => navigationItem(item, props))),
    } }),
  });
  return composeSiteTheme(base, { key: base.key, assetVersion: version, templateParts: adapted.templateParts,
    ...(selected.some(({ slot, template_key }) => slot === 'header' && Object.hasOwn(parts, template_key)) ? { Header: adapted.Header } : navigation ? { Header } : {}),
    ...(selected.some(({ slot, template_key }) => slot === 'footer' && Object.hasOwn(parts, template_key)) ? { Footer: adapted.Footer } : {}),
  });
}

function navigationItem(item: import('./site-theme.ts').ThemeNavigationItem, props: import('react').ComponentProps<SiteThemeDefinition['Header']>): ReactNode {
  const activePath = props.siteHref?.(item.href) ?? item.href;
  return createElement('li', { key: item.key, 'data-site-navigation': item.slot, className: 'min-w-0' },
    createElement(props.Link, { href: item.href, 'aria-current': props.activePath === activePath ? 'page' : undefined,
      className: 'inline-flex min-h-11 min-w-11 items-center font-medium', children: item.label }),
    item.children?.length ? createElement('ul', { className: 'grid gap-1' }, ...item.children.map((child) => navigationItem(child, props))) : null);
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
