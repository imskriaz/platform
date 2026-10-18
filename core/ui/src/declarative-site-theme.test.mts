import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createDeclarativeSiteTheme,
  resolveDeclarativeSiteThemeConfiguration,
  applyCompiledThemeTemplateParts,
  applyCompiledThemePageTemplates,
} from './declarative-site-theme.ts';
import { emptyThemeLayout, type ThemeLayout } from '@platform/extensions/theme-layout';
import type { SiteThemeDefinition } from './site-theme.ts';
import { readdir, readFile } from 'node:fs/promises';
import type { FormThemeAdapter } from './form-theme.ts';
import { createBlockTheme, createBlockThemeRegistry } from './block-theme.ts';
import { DECLARATIVE_THEME_CLASSES, validateDeclarativeThemeAssets } from '@platform/extensions/declarative-theme';
import { parseThemeManifest } from '@platform/extensions';

const passthrough = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children);
const formAdapter = Object.freeze<FormThemeAdapter>({
  Root: ({ children, pending, onSubmit }) => createElement('form', { 'aria-busy': pending, onSubmit }, children),
  Label: ({ children, controlId, id }) => createElement('label', { htmlFor: controlId, id }, children),
  Error: ({ children, id }) => createElement('p', { id, role: 'alert' }, children),
  Step: passthrough, Group: passthrough, Field: passthrough, Description: passthrough,
  ReadValue: passthrough, Unsupported: ({ fieldLabel }) => createElement('p', null, fieldLabel), Actions: passthrough,
  controlClassName: 'control', choiceGroupClassName: 'group', choiceClassName: 'choice',
});
const base = {
  key: 'twentytwentyfive', slotApiVersion: 4, blockTheme: {}, formAdapter: {},
  menuLocations: [], widgetAreas: [], Root: passthrough, Header: passthrough, Footer: passthrough,
  Home: () => createElement('main', null, 'Home'), Page: passthrough, Collection: passthrough,
  Card: passthrough, Pagination: passthrough, Auth: passthrough,
} as unknown as SiteThemeDefinition;

const snapshot = {
  theme_key: 'external', version: '1.0.0', slot_api_version: 4,
  configuration: {
    version: 3,
    settings: { appearanceTools: true, layout: { contentSize: '72rem', wideSize: '90rem' } },
    styles: { spacing: { blockGap: '1.5rem' }, typography: { fontFamily: 'Inter, sans-serif' } },
  },
  custom_properties: { '--site-primary': '#123456' },
  templates: {
    index: '<section data-theme-template="index">@slot(\'content\')</section>',
    page: '<article data-theme-template="page">@slot(\'content\')</article>',
    archive: '<section data-theme-template="archive">@slot(\'content\')</section>',
    single: '@slot(\'content\')',
    category: '@slot(\'content\')',
    tag: '@slot(\'content\')',
    author: '@slot(\'content\')',
    search: '@slot(\'content\')',
    singular: '@slot(\'content\')',
    'not-found': '@slot(\'content\')',
  },
};

test('compiled React Pages use canonical template assets without replacing trusted composition', () => {
  const assets = { ...snapshot, theme_key: base.key, templates: { ...snapshot.templates,
    landing: '<section data-theme-template="landing">@slot(\'content\')</section>',
  } };
  const compiled = { ...base, Page: ({ children }: { children: ReactNode }) => createElement('main', { 'data-compiled-page': true }, children) };
  const theme = applyCompiledThemePageTemplates(compiled, '1.0.0', assets);
  for (const template of ['page', 'landing']) {
    const html = renderToStaticMarkup(createElement(theme.Page, { title: 'Saved Page', template, children: 'Canonical content' }));
    assert.match(html, new RegExp(`data-theme-template="${template}"`, 'u'));
    assert.match(html, /<main data-compiled-page="true">Canonical content<\/main>/u);
  }
  const fallback = renderToStaticMarkup(createElement(theme.Page, { title: 'Saved Page', template: 'retired', children: 'Canonical content' }));
  assert.equal(fallback, '<main data-compiled-page="true">Canonical content</main>');
  for (const change of [{theme_key:'foreign'}, {version:'2.0.0'}, {slot_api_version:99}]) {
    assert.throws(() => applyCompiledThemePageTemplates(compiled, '1.0.0', {...assets,...change}));
  }
  assert.throws(() => applyCompiledThemePageTemplates(compiled, '1.0.0', {...assets,templates:{...assets.templates,landing:'<script>bad()</script>'}}));
});

test('Page template selection renders registered custom names and safely falls back for missing or unsafe names', () => {
  const theme = createDeclarativeSiteTheme({ ...snapshot, templates: { ...snapshot.templates,
    landing: '<section data-theme-template="landing">@slot(\'content\')</section>',
  } }, base, 'external');
  const selected = renderToStaticMarkup(createElement(theme.Page, { title: 'Saved Page', template: 'landing', children: 'Canonical content' }));
  assert.match(selected, /data-theme-template="landing"/u);
  assert.match(selected, /Canonical content/u);
  const standard = renderToStaticMarkup(createElement(theme.Page, { title: 'Saved Page', template: 'page', children: 'Canonical content' }));
  assert.match(standard, /data-theme-template="page"/u);
  for (const template of ['retired-template', '<script>bad()</script>', '../landing']) {
    const fallback = renderToStaticMarkup(createElement(theme.Page, { title: 'Saved Page', template, children: 'Canonical content' }));
    assert.equal(fallback, 'Canonical content');
  }
});

test('compiled Theme parts share validated discovery, selected rendering and release/missing recovery', async () => {
  const parts = Object.fromEntries(await Promise.all(['header.compact', 'footer.stacked', 'navigation.stacked'].map(async (name) =>
    [name, await readFile(new URL(`../../../themes/twentytwentyfive/templates/${name}.html`, import.meta.url), 'utf8')])));
  const compiled = { ...base, Header: () => createElement('header', null, 'Default header'), Footer: () => createElement('footer', null, 'Default footer') };
  const assets = { ...snapshot, theme_key: compiled.key, templates: { ...snapshot.templates, ...parts } };
  const originalAssets = JSON.stringify(assets);
  const layout: ThemeLayout = { ...emptyThemeLayout(), theme_key: compiled.key, theme_version: '1.0.0', parts: [{ slot: 'header', template_key: 'header.compact' }, { slot: 'footer', template_key: 'footer.stacked' }] };
  const defaultTheme = applyCompiledThemeTemplateParts(compiled, '1.0.0', assets);
  assert.equal(defaultTheme.Header, compiled.Header);
  assert.deepEqual(defaultTheme.templateParts?.map(({ templateKey }) => templateKey).sort(), ['footer.stacked', 'header.compact', 'navigation.stacked']);
  const selected = applyCompiledThemeTemplateParts(compiled, '1.0.0', assets, layout);
  const Link: import('./site-theme.ts').ThemeLink = ({ href, children }) => createElement('a', { href }, children);
  const header = renderToStaticMarkup(createElement(selected.Header, { site: { siteName: '<script>Site</script>', networkName: 'Network' }, sites: [], surface: 'public', activePath: '/', navigation: [{ key: 'core.home', href: '/', label: 'Home', slot: 'primary', surfaces: ['public'] }], logoutPending: false, onLogout() {}, Link, areas: { 'header.primary': 'Header widget', 'footer.column.1': 'Footer widget', 'member.right': 'Rail widget' } }));
  assert.match(header, /data-theme-part="header.compact"/u);
  assert.match(header, /Header widget/u);
  assert.doesNotMatch(header, /Footer widget|Rail widget|<script>/u);
  assert.match(header, /&lt;script&gt;Site&lt;\/script&gt;/u);
  const footer = renderToStaticMarkup(createElement(selected.Footer, { site: { siteName: 'Site', networkName: 'Network' }, surface: 'public', areas: { 'header.primary': 'Header widget', 'footer.column.1': 'Footer widget' } }));
  assert.match(footer, /data-theme-part="footer.stacked"/u);
  assert.match(footer, /Footer widget/u);
  assert.doesNotMatch(footer, /Header widget/u);
  assert.equal(applyCompiledThemeTemplateParts(compiled, '2.0.0', { ...assets, version: '2.0.0' }, layout).Header, compiled.Header);
  assert.equal(applyCompiledThemeTemplateParts(compiled, '1.0.0', { ...assets, templates: snapshot.templates }, layout).Header, compiled.Header);
  for (const change of [{ theme_key: 'foreign' }, { version: '2.0.0' }, { slot_api_version: 3 }, { templates: parts }, { configuration: { version: 3, unsafe: true } }]) {
    assert.throws(() => applyCompiledThemeTemplateParts(compiled, '1.0.0', { ...assets, ...change }, layout));
  }
  for (const value of [undefined, {}, parts, { ...assets, templates: { ...assets.templates, 'header.unsafe': '<script>bad()</script>' } }]) {
    assert.throws(() => applyCompiledThemeTemplateParts(compiled, '1.0.0', value, layout));
  }
  assert.throws(() => applyCompiledThemeTemplateParts(compiled, 'invalid', assets, layout), /identity is invalid/u);
  assert.equal(JSON.stringify(assets), originalAssets);
  assert.equal(selected.Page, compiled.Page);
  assert.equal(selected.Root, compiled.Root);
  const withNavigation = { ...compiled, Header: (props: import('react').ComponentProps<SiteThemeDefinition['Header']>) => createElement('header', null, 'Compiled brand', props.renderNavigation?.(props.navigation)) };
  const navigationOnly = applyCompiledThemeTemplateParts(withNavigation, '1.0.0', assets, { ...layout, parts: [{ slot: 'navigation', template_key: 'navigation.stacked' }] });
  const navigationHTML = renderToStaticMarkup(createElement(navigationOnly.Header, { site: { siteName: 'Site', networkName: 'Network' }, sites: [], surface: 'public', activePath: '/', navigation: [{ key: 'core.home', href: '/', label: 'Home', slot: 'primary', surfaces: ['public'] }], logoutPending: false, onLogout() {}, Link }));
  assert.match(navigationHTML, /Compiled brand/u);
  assert.match(navigationHTML, /data-theme-part="navigation.stacked"/u);
  assert.match(navigationHTML, /<li[^>]*><a href="\/"[^>]*>Home<\/a>/u);
});

test('adapts a validated declarative Theme over typed Core rendering slots', () => {
  const theme = createDeclarativeSiteTheme(snapshot, base, 'external');
  const root = renderToStaticMarkup(createElement(theme.Root, { surface: 'public', children: 'Content' }));
  const page = renderToStaticMarkup(createElement(theme.Page, { title: 'Page', children: 'Body' }));
  const archive = renderToStaticMarkup(createElement(theme.Page, { title: 'Posts', template: 'archive', children: 'List' }));
  assert.match(root, /data-site-theme="external"/u);
  assert.match(root, /data-theme-appearance-tools="true"/u);
  assert.match(root, /--site-content-width:var\(--site-responsive-content-width, var\(--platform-site-content-width, 72rem\)\)/u);
  assert.match(root, /--site-wide-width:var\(--platform-site-wide-width, 90rem\)/u);
  assert.match(root, /--site-component-gap:var\(--platform-site-component-gap, 1.5rem\)/u);
  assert.match(root, /--site-font-body:var\(--platform-site-font-body, Inter, sans-serif\)/u);
  assert.match(root, /--site-primary:var\(--platform-site-primary, #123456\)/u);
  assert.match(page, /data-theme-template="page"/u);
  assert.match(page, /Body/u);
  assert.match(archive, /data-theme-template="archive"/u);
});

test('Theme stylesheet defaults retain precedence over theme.json behind Site and responsive aliases', () => {
  const theme = createDeclarativeSiteTheme({ ...snapshot, custom_properties: {
    ...snapshot.custom_properties, '--site-font-body': 'Georgia, serif', '--site-content-width': '80rem',
    '--site-font-heading': 'Georgia, serif', '--site-heading-weight': '600', '--site-focus-width': '2px',
    '--site-page-gutter': '20px', '--site-header-height': '60px', '--site-navigation-width': '240px',
  } }, base, 'external');
  const root = renderToStaticMarkup(createElement(theme.Root, { surface: 'public', children: 'Content' }));
  assert.match(root, /--site-font-body:var\(--platform-site-font-body, Georgia, serif\)/u);
  assert.match(root, /--site-content-width:var\(--site-responsive-content-width, var\(--platform-site-content-width, 80rem\)\)/u);
  assert.match(root, /--site-font-heading:var\(--platform-site-font-heading, Georgia, serif\)/u);
  assert.match(root, /--site-heading-weight:var\(--platform-site-heading-weight, 600\)/u);
  assert.match(root, /--site-focus-width:var\(--platform-site-focus-width, 2px\)/u);
  for (const [token, fallback] of Object.entries({ 'page-gutter': '20px', 'header-height': '60px', 'navigation-width': '240px' })) {
    assert.ok(root.includes(`--site-${token}:var(--site-responsive-${token}, var(--platform-site-${token}, ${fallback}))`));
  }
  assert.doesNotMatch(root, /Inter, sans-serif/u);
});

test('fails closed for a mismatched Theme identity or slot API', () => {
  assert.throws(() => createDeclarativeSiteTheme(snapshot, base, 'other'), /does not match/u);
  assert.throws(() => createDeclarativeSiteTheme({ ...snapshot, slot_api_version: 5 }, base, 'external'), /unsupported/u);
  assert.throws(() => createDeclarativeSiteTheme({ ...snapshot, custom_properties: {} }, base, 'external'), /must define 1 to 256/u);
});

test('accepts only the published theme.json behavior schema', () => {
  assert.deepEqual(resolveDeclarativeSiteThemeConfiguration({ version: 3 }), {
    version: 3,
    customProperties: {},
  });
  assert.throws(
    () => resolveDeclarativeSiteThemeConfiguration({ version: 3, privateSetting: true }),
    /privateSetting is unsupported/u,
  );
  assert.throws(
    () => resolveDeclarativeSiteThemeConfiguration({ version: 3, settings: { layout: { contentSize: 'calc(100% - 1px)' } } }),
    /contentSize is invalid/u,
  );
  assert.throws(
    () => resolveDeclarativeSiteThemeConfiguration({ version: 3, styles: { typography: { fontFamily: 'serif; color: red' } } }),
    /fontFamily is invalid/u,
  );
});

async function installedReference() {
  const root = new URL('../../../themes/folio/', import.meta.url);
  const manifest = parseThemeManifest(JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')));
  const names = await readdir(new URL('templates/', root));
  const templates = Object.fromEntries(await Promise.all(names.map(async (name) => [name.replace(/\.html$/u, ''), await readFile(new URL(`templates/${name}`, root), 'utf8')])));
  const assets = validateDeclarativeThemeAssets({ manifest, themeConfig: await readFile(new URL('theme.json', root), 'utf8'), stylesheet: await readFile(new URL('style.css', root), 'utf8'), templates, slots: (await import('@platform/extensions/declarative-theme')).DECLARATIVE_THEME_SLOTS });
  const blockTheme = createBlockTheme('base', ({ register_block_renderer }) => {
    register_block_renderer('core.heading', ({ block }) => createElement('h2', null, String(block.content.text)));
  });
  const theme = createDeclarativeSiteTheme({ theme_key: manifest.key, version: manifest.version, slot_api_version: manifest.slotApiVersion, configuration: assets.config, custom_properties: assets.customProperties, templates: assets.templates }, { ...base, blockTheme, formAdapter }, 'folio');
  return { root, theme };
}

test('independently packaged Theme renders every public presentation surface with escaped data and Core-owned links', async () => {
  const { root, theme } = await installedReference();
  const Link: import('./site-theme.ts').ThemeLink = ({ href, children, ...props }) => createElement('a', { ...props, href: `/association${href}` }, children);
  const site = { siteName: '<script>Site</script>', networkName: 'Network' };
  const node = createElement;
  const outputs = [
    node(theme.Root, { surface: 'public', children: 'Root' }),
    node(theme.Header, { site, sites: [], surface: 'public', activePath: '/association/story', navigation: [{ key: 'story', href: '/story', label: 'Story', slot: 'primary', surfaces: ['public'] }], Link, logoutPending: false, onLogout() {}, siteHref: (href: string) => `/association${href}` }),
    node(theme.Footer, { site, surface: 'public', widgets: 'Widgets', privacyLink: 'Privacy' }),
    node(theme.Page, { title: '<img onerror=run()>', description: 'Description', action: 'Action', children: 'Page body' }),
    node(theme.Collection, { children: node(theme.Card, { title: 'Card', metadata: 'Date', description: 'Text' }) }),
    node(theme.Pagination, { label: 'Pages', previous: 'Previous', next: 'Next' }),
    node(theme.Auth, { siteName: 'Site', children: 'Sign in form' }),
    node(theme.Home, { site, surface: 'public', Link, navigation: [], posts: [{ id: '1', title: 'Post', body: 'Body', slug: 'ignored-slug', permalinkPath: '/year/story', type: 'post', status: 'published', publishedLabel: 'Date' }], postsState: 'State', publicContent: { eyebrow: 'News', title: 'Home', description: 'Welcome', primaryAction: { href: '/', label: 'Go' }, secondaryAction: { href: '/', label: 'More' }, featureEyebrow: 'Feature', featureTitle: 'Feature', featureDescription: 'Feature description', updatesEyebrow: 'Updates', updatesTitle: 'Latest', updatesAction: { href: '/', label: 'Updates' } } }),
  ].map((element) => renderToStaticMarkup(element));
  for (const [index, surface] of ['root', 'header', 'footer', 'page', 'collection', 'pagination', 'auth', 'index'].entries()) assert.match(outputs[index]!, new RegExp(`data-theme-(?:surface|template)="${surface}"`, 'u'));
  assert.match(outputs[1]!, /aria-current="page"/u);
  assert.match(outputs[1]!, /&lt;script&gt;Site&lt;\/script&gt;/u);
  assert.match(outputs[3]!, /&lt;img onerror=run\(\)&gt;/u);
  assert.match(outputs[7]!, /href="\/association\/year\/story"/u);
  assert.match(outputs[7]!, /data-theme-surface="card"/u);
  const files = await readdir(root, { recursive: true });
  assert.ok(files.every((name) => !/\.[cm]?[jt]sx?$/u.test(name)), 'Installed Theme contains only declarative data');
  const css = await readFile(new URL('./theme-surfaces.css', import.meta.url), 'utf8');
  for (const className of DECLARATIVE_THEME_CLASSES) if (className !== 'contents') assert.ok(css.includes(`.${className}`), className);
});

test('Theme form and block presentation preserves Core submission, labeling, errors and renderer authority', async () => {
  const { theme } = await installedReference();
  const form = renderToStaticMarkup(createElement(theme.formAdapter.Root, { mode: 'edit', placement: 'page', pending: true, onSubmit() {}, children: [
    createElement(theme.formAdapter.Label, { key: 'label', controlId: 'field', id: 'field-label', required: true, hidden: false, children: 'Name' }),
    createElement('input', { key: 'input', id: 'field', 'aria-describedby': 'field-error' }),
    createElement(theme.formAdapter.Error, { key: 'error', id: 'field-error', children: 'Required' }),
    createElement(theme.formAdapter.Actions, { key: 'action', children: createElement('button', { type: 'submit' }, 'Save') }),
  ] }));
  assert.match(form, /<form[^>]*aria-busy="true"/u);
  assert.equal((form.match(/<form/gu) ?? []).length, 1);
  assert.match(form, /for="field" id="field-label"/u);
  assert.match(form, /id="field-error" role="alert"/u);
  assert.match(form, /data-theme-surface="form.actions"/u);
  assert.match(form, /<button type="submit">Save<\/button>/u);
  const registry = createBlockThemeRegistry(theme.blockTheme);
  assert.equal(registry.key, 'folio');
  const content = renderToStaticMarkup(createElement(Fragment, null, registry.render({ post_id: '1', revision: 'revision', blocks: [{ metadata: {}, client_id: 'heading', block_type: 'core.heading', parent_client_id: null, sort_order: 0, content: { text: '<script>Content</script>' } }] }, { mode: 'public', viewport: 'mobile', path: '/', site: { siteName: 'Site', networkName: 'Network' } })));
  assert.match(content, /data-theme-surface="block"/u);
  assert.match(content, /<h2>&lt;script&gt;Content&lt;\/script&gt;<\/h2>/u);
  assert.equal(registry.renderer('unregistered.block'), undefined);
});
