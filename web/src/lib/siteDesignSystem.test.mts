import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DECLARATIVE_THEME_SLOTS, validateDeclarativeThemeAssets } from '@platform/extensions/declarative-theme';
import { parseThemeManifest } from '@platform/extensions';
import { createDeclarativeSiteTheme, resolveDeclarativeSiteThemeConfiguration } from '../../../core/ui/src/declarative-site-theme.ts';
import type { SiteThemeDefinition } from '../../../core/ui/src/site-theme.ts';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';
import { siteDesignSystemStyle } from './siteDesignSystem.ts';

test('resolved Site styles publish separate inherited aliases for every semantic token', () => {
  assert.equal(siteDesignSystemStyle(undefined), undefined);
  const style = siteDesignSystemStyle(testSiteDesignSystem)!;
  const tokens = Object.entries(style).filter(([key]) => key.startsWith('--site-'));
  assert.ok(tokens.length > 40);
  for (const [key, value] of tokens) assert.equal(style[`--platform${key.slice(1)}`], value, key);
  assert.equal(style['--platform-site-font-body'], 'system-ui, sans-serif');
  assert.equal(style['--platform-site-focus-width'], '2px');
  assert.equal(style['--link'], 'var(--site-link)');
});

// Resolve the emitted fallback chain; browser acceptance checks computed CSS.
function resolveToken(value: string | number, inherited: Readonly<Record<`--${string}`, string | number>>): string {
  const expression = /^var\((--[a-z0-9-]+), (.*)\)$/u.exec(String(value));
  return expression ? resolveToken(inherited[expression[1]! as `--${string}`] ?? expression[2]!, inherited) : String(value);
}

test('both built-in Theme roots retain Site font/focus/geometry choices with Theme fallback and responsive priority', async () => {
  const pass = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children);
  const base = { slotApiVersion: 4, formAdapter: {}, blockTheme: {}, menuLocations: [], widgetAreas: [],
    Root: pass, Header: pass, Footer: pass, Home: pass, Page: pass, Collection: pass, Card: pass, Pagination: pass, Auth: pass,
  } as unknown as SiteThemeDefinition;
  const configured = siteDesignSystemStyle({ ...testSiteDesignSystem, body_font: 'serif', heading_font: 'serif',
    heading_weight: 800, focus_ring_width: 4, content_width: 1000, component_gap: 20 })!;
  for (const key of ['twentytwentyfive', 'community']) {
    const directory = new URL(`../../../themes/${key}/`, import.meta.url);
    const manifest = parseThemeManifest(JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8')));
    const names = await readdir(new URL('templates/', directory));
    const templates = Object.fromEntries(await Promise.all(names.map(async (name) => [name.replace(/\.html$/u, ''), await readFile(new URL(`templates/${name}`, directory), 'utf8')])));
    const assets = validateDeclarativeThemeAssets({ manifest, templates, slots: DECLARATIVE_THEME_SLOTS,
      themeConfig: await readFile(new URL('theme.json', directory), 'utf8'), stylesheet: await readFile(new URL('style.css', directory), 'utf8') });
    const theme = createDeclarativeSiteTheme({ theme_key: key, version: manifest.version, slot_api_version: 4,
      configuration: assets.config, custom_properties: assets.customProperties, templates: assets.templates }, { ...base, key }, key);
    const html = renderToStaticMarkup(createElement(theme.Root, { surface: 'public', children: 'Preview' }));
    const rendered = Object.fromEntries(/style="([^"]+)"/u.exec(html)![1]!.split(';').filter(Boolean).map((entry) => {
      const colon = entry.indexOf(':');
      return [entry.slice(0, colon), entry.slice(colon + 1)];
    }));
    const defaults = { ...resolveDeclarativeSiteThemeConfiguration(assets.config).customProperties, ...assets.customProperties };
    for (const [token, value] of Object.entries(defaults)) {
      assert.equal(resolveToken(rendered[token]!, {}), value, `${key}: Theme fallback ${token}`);
      const alias = `--platform${token.slice(1)}` as const;
      if (Object.hasOwn(configured, alias)) assert.equal(resolveToken(rendered[token]!, configured), resolveToken(configured[alias]!, configured), `${key}: Site precedence ${token}`);
    }
    for (const [token, expected] of Object.entries({ '--site-font-body': 'Georgia, Times New Roman, serif',
      '--site-font-heading': 'Georgia, Times New Roman, serif', '--site-heading-weight': '800', '--site-focus-width': '4px' })) {
      assert.equal(resolveToken(rendered[token]!, configured), expected, `${key}: configured ${token}`);
    }
    for (const token of ['--site-page-gutter', '--site-header-height', '--site-content-width', '--site-navigation-width']) {
      if (rendered[token] !== undefined) assert.equal(resolveToken(rendered[token], { ...configured, [`--site-responsive-${token.slice(7)}`]: '321px' }), '321px', `${key}: responsive ${token}`);
    }
  }
});
