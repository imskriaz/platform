import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import communityThemeManifest from '@platform/theme-community/manifest' with { type: 'json' };
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys } from '@platform/api-client';
import { useSiteThemeState } from './useSiteTheme.ts';
import { resolveSiteTheme, resolveSiteThemeFallback } from './registry.ts';
import { emptyThemeLayout } from '@platform/extensions/theme-layout';

function readThemeState(client: QueryClient) {
  let state: ReturnType<typeof useSiteThemeState> | undefined;
  function Probe() { state = useSiteThemeState(); return null; }
  renderToStaticMarkup(React.createElement(QueryClientProvider, { client, children: React.createElement(Probe) }));
  assert.ok(state);
  return state;
}

const assets = {
  theme_key: 'community', version: communityThemeManifest.version, slot_api_version: communityThemeManifest.slotApiVersion,
  configuration: { version: 3 }, custom_properties: { '--site-primary': '#123456' },
  templates: Object.fromEntries(['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found']
    .map((key) => [key, `<section data-theme-template="${key}">@slot('content')</section>`])),
};

test('compiled Theme resolution uses canonical assets for Page and selected parts, including the implicit default', async () => {
  for (const key of ['community', 'twentytwentyfive']) {
    const packageRoot = new URL(`../../../themes/${key}/`, import.meta.url);
    const parts = Object.fromEntries(await Promise.all(['header.compact', 'footer.stacked', 'navigation.stacked'].map(async (name) =>
      [name, await readFile(new URL(`templates/${name}.html`, packageRoot), 'utf8')])));
    const source = { ...assets, theme_key: key, templates: { ...assets.templates, ...parts } };
    const layout = { ...emptyThemeLayout(), theme_key: key, theme_version: source.version,
      parts: [{ slot: 'header' as const, template_key: 'header.compact' }, { slot: 'footer' as const, template_key: 'footer.stacked' }, { slot: 'navigation' as const, template_key: 'navigation.stacked' }] };
    const prior = JSON.stringify({ source, layout });
    const theme = resolveSiteTheme(key, source, layout);
    const Link: import('@platform/ui/site-theme').ThemeLink = ({ href, children }) => React.createElement('a', { href }, children);
    const site = { siteName: 'Canonical Site', networkName: 'Network' };
    const header = renderToStaticMarkup(React.createElement(theme.Header, { site, sites: [], surface: 'public', activePath: '/', navigation: [{ key: 'home', href: '/', label: 'Home', slot: 'primary', surfaces: ['public'] }], Link, logoutPending: false, onLogout() {} }));
    assert.match(header, /data-theme-part="header.compact"/u);
    assert.match(header, /data-theme-part="navigation.stacked"/u);
    assert.match(header, /Canonical Site/u);
    assert.match(renderToStaticMarkup(React.createElement(theme.Footer, { site, surface: 'public', widgets: 'Footer widgets' })), /data-theme-part="footer.stacked"/u);
    assert.match(renderToStaticMarkup(React.createElement(theme.Page, { title: 'Page', children: 'Body' })), /data-theme-template="page"/u);
    const retired = resolveSiteTheme(key, source, { ...layout, theme_version: '2.0.0' });
    assert.equal(retired.Header, resolveSiteThemeFallback(key).Header);
    const missing = resolveSiteTheme(key, { ...source, templates: assets.templates }, layout);
    assert.equal(missing.Header, resolveSiteThemeFallback(key).Header);
    assert.equal(JSON.stringify({ source, layout }), prior);
    for (const change of [{ theme_key: 'foreign' }, { version: '2.0.0' }, { slot_api_version: 3 }, { templates: parts }]) {
      assert.throws(() => resolveSiteTheme(key, { ...source, ...change }, layout));
    }
    if (key === 'twentytwentyfive') assert.deepEqual(resolveSiteTheme(undefined, source, layout).templateParts, theme.templateParts);
  }
  assert.equal(resolveSiteTheme(undefined), resolveSiteThemeFallback());
  assert.throws(() => resolveSiteTheme('community'), /unavailable/u);
});

test('private sign-in retains trusted branding while protected assets cannot enter Page rendering', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  try {
    client.setQueryData(queryKeys.info, { site_id: '1', status: 'private', theme_key: 'community' });
    client.setQueryData(queryKeys.session, { authenticated: false });
    client.setQueryData(queryKeys.activeThemeAssets, assets);
    const state = readThemeState(client);
    assert.equal(state.theme.key, 'community');
    assert.equal(state.available, false);
    assert.equal(state.loading, false);
    assert.equal(state.error, null);
    client.setQueryData(queryKeys.session, { authenticated: true });
    assert.equal(readThemeState(client).available, true);
  } finally { client.clear(); }
});

test('missing info/assets and stale or foreign Theme snapshots fail closed and recover with valid assets', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  try {
    assert.equal(readThemeState(client).available, false);
    assert.equal(readThemeState(client).loading, true);
    client.setQueryData(queryKeys.info, { site_id: '1', status: 'public', theme_key: 'community' });
    assert.equal(readThemeState(client).available, false);
    assert.equal(readThemeState(client).loading, true);
    for (const change of [{ theme_key: 'foreign' }, { version: '99.0.0' }]) {
      client.setQueryData(queryKeys.activeThemeAssets, { ...assets, ...change });
      const state = readThemeState(client);
      assert.equal(state.available, false);
      assert.ok(state.error);
    }
    client.setQueryData(queryKeys.activeThemeAssets, assets);
    assert.equal(readThemeState(client).available, true);
  } finally { client.clear(); }
});

test('private session failures are visible and retry reads protected assets only after authentication', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } } });
  const previousFetch = globalThis.fetch;
  const paths: string[] = [];
  let authenticated = false;
  globalThis.fetch = async (url) => {
    const path = String(url); paths.push(path);
    if (path === '/api/v1/info') return Response.json({ site_id: '1', status: 'private', theme_key: 'community' });
    if (path === '/api/v1/auth/session') return Response.json({ authenticated, ...(authenticated ? {
      user: { id: '1', email: 'member@example.test', display_name: 'Member', platform_admin: false, network_member: true },
    } : {}) });
    assert.equal(path, '/api/v1/theme-assets');
    assert.equal(authenticated, true);
    return Response.json(assets);
  };
  try {
    client.setQueryData(queryKeys.info, { site_id: '1', status: 'private', theme_key: 'community' });
    client.setQueryData(queryKeys.session, { authenticated: false });
    const failure = new Error('Session read failed');
    client.getQueryCache().find({ queryKey: queryKeys.session })!.setState({ data: undefined, error: failure, status: 'error' });
    assert.equal(readThemeState(client).error, failure);
    await readThemeState(client).retry();
    assert.deepEqual(paths, ['/api/v1/info', '/api/v1/auth/session']);
    assert.equal(readThemeState(client).available, false);
    authenticated = true;
    await readThemeState(client).retry();
    assert.deepEqual(paths.slice(2), ['/api/v1/info', '/api/v1/auth/session', '/api/v1/theme-assets']);
    assert.equal(readThemeState(client).available, true);
  } finally { client.clear(); globalThis.fetch = previousFetch; }
});

test('the frontend registry includes and safely falls back to the compiled default theme', () => {
  return Promise.all([
    readFile(new URL('./registry.ts', import.meta.url), 'utf8'),
    readFile(new URL('./useSiteTheme.ts', import.meta.url), 'utf8'),
  ]).then(([source, hook]) => {
    assert.match(source, /communityTheme/u);
    assert.match(source, /createSiteThemeRegistry/u);
    assert.match(source, /compiledThemes\.resolve\(key\)/u);
    assert.match(source, /createDeclarativeSiteTheme/u);
    assert.match(hook, /useActiveThemeAssets/u);
    assert.match(hook, /enabled: needsAssets/u);
    assert.equal(communityThemeManifest.key, 'community');
  });
});
