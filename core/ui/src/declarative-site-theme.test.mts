import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createDeclarativeSiteTheme,
  resolveDeclarativeSiteThemeConfiguration,
} from './declarative-site-theme.ts';
import type { SiteThemeDefinition } from './site-theme.ts';

const passthrough = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children);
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
