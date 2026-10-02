import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createDeclarativeSiteTheme,
  resolveDeclarativeSiteThemeConfiguration,
} from './declarative-site-theme.ts';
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

test('adapts a validated declarative Theme over typed Core rendering slots', () => {
  const theme = createDeclarativeSiteTheme(snapshot, base, 'external');
  const root = renderToStaticMarkup(createElement(theme.Root, { surface: 'public', children: 'Content' }));
  const page = renderToStaticMarkup(createElement(theme.Page, { title: 'Page', children: 'Body' }));
  const archive = renderToStaticMarkup(createElement(theme.Page, { title: 'Posts', template: 'archive', children: 'List' }));
  assert.match(root, /data-site-theme="external"/u);
  assert.match(root, /data-theme-appearance-tools="true"/u);
  assert.match(root, /--site-content-width:72rem/u);
  assert.match(root, /--site-wide-width:90rem/u);
  assert.match(root, /--site-component-gap:1.5rem/u);
  assert.match(root, /--site-font-body:Inter, sans-serif/u);
  assert.match(root, /--site-primary:#123456/u);
  assert.match(page, /data-theme-template="page"/u);
  assert.match(page, /Body/u);
  assert.match(archive, /data-theme-template="archive"/u);
});

test('fails closed for a mismatched Theme identity or slot API', () => {
  assert.throws(() => createDeclarativeSiteTheme(snapshot, base, 'other'), /does not match/u);
  assert.throws(() => createDeclarativeSiteTheme({ ...snapshot, slot_api_version: 5 }, base, 'external'), /unsupported/u);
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
  const content = renderToStaticMarkup(createElement(Fragment, null, registry.render({ post_id: '1', revision: 'revision', blocks: [{ client_id: 'heading', block_type: 'core.heading', parent_client_id: null, sort_order: 0, content: { text: '<script>Content</script>' } }] }, { mode: 'public', viewport: 'mobile', path: '/', site: { siteName: 'Site', networkName: 'Network' } })));
  assert.match(content, /data-theme-surface="block"/u);
  assert.match(content, /<h2>&lt;script&gt;Content&lt;\/script&gt;<\/h2>/u);
  assert.equal(registry.renderer('unregistered.block'), undefined);
});
