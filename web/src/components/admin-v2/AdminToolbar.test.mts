import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  adminSiteTarget,
  isPlatformNetwork,
  rootSiteForNetwork,
  siteIconTarget,
} from './adminToolbarModel.ts';

const sourceURL = new URL('./AdminShell.tsx', import.meta.url);

test('keeps the requested WordPress toolbar order without a separate My Sites item', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const toolbar = source.slice(source.indexOf('<header ref={toolbarRef}'), source.indexOf('</header>'));
  const identity = toolbar.indexOf('href={siteHref(surfaceHref)}');
  const networks = toolbar.indexOf('aria-label="My Networks"');
  const create = toolbar.indexOf('href="/admin/posts/new"');
  const search = toolbar.indexOf('aria-label="Search administration"');
  const languages = toolbar.indexOf('aria-label="Content language"');
  const notifications = toolbar.indexOf('<NotificationCenter');
  const account = toolbar.indexOf('aria-label="Account"');

  assert.ok(identity >= 0);
  assert.ok(identity < networks);
  assert.ok(networks < create);
  assert.ok(create < search);
  assert.ok(search < languages);
  assert.ok(languages < notifications);
  assert.ok(notifications < account);
  assert.doesNotMatch(toolbar, />My Sites</);
});

test('shows the content language switcher only when multiple language packages are active', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useActiveLanguages\(\{ retry: false \}\)/u);
  assert.match(source, /toolbarLanguages\.length > 1/u);
  assert.match(source, /role="menu" aria-label="Content language"/u);
  assert.match(source, /adminLanguageHref\('\/admin\/posts', '', language\.locale\)/u);
});

test('opens toolbar menus for mouse and keyboard users with touch click fallback', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /onMouseEnter:/);
  assert.match(source, /onFocusCapture:/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('networks'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('search'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('account'\)\}/);
  assert.match(source, /setToolbarMenu\(\(current\) => current === menu \? null : menu\)/);
  assert.match(source, /onClick=\{\(\) => setActiveNetworkID\(active \? null : network\.id\)\}/);
  assert.match(source, /event\.key !== 'Escape'/);
  assert.match(source, /aria-haspopup="menu"/);
  assert.match(source, /aria-haspopup="dialog"/);
  assert.match(source, /role="dialog" aria-label="Search administration"/);
});

test('keeps the Network cascade scoped to Sites and authorized administration links', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /const sites = network\.sites/);
  assert.match(source, /adminSiteTarget\(site\.url, environment\.site_url, '\/admin'\)/);
  assert.match(source, /adminSiteTarget\(networkAdminSite, environment\.site_url, '\/admin\/network'\)/);
  assert.match(source, />\s*Network Admin\s*</);
  assert.match(source, /environment\.platform_admin[\s\S]*isPlatformNetwork\(sites, environment\.platform_url\)/);
  assert.match(source, /environment\.platform_url,[\s\S]*environment\.site_url,[\s\S]*'\/admin\/platform'/);
  assert.match(source, />\s*Platform Admin\s*</);
});

test('shows Platform Admin only in the Network that owns the canonical Platform Site', () => {
  const sites = [{ url: 'https://one.example' }, { url: 'https://platform.example' }];
  assert.equal(isPlatformNetwork(sites, 'https://platform.example'), true);
  assert.equal(isPlatformNetwork(sites, 'https://another.example'), false);
  assert.equal(isPlatformNetwork(sites, null), false);
});

test('uses direct Site routes on the current Site and secure handoff on another Site', () => {
  assert.equal(
    adminSiteTarget('https://one.example/base/', 'https://one.example/base/', '/admin'),
    'https://one.example/base/admin',
  );
  assert.equal(
    adminSiteTarget('https://two.example/', 'https://one.example/', '/admin/network'),
    'https://two.example/login?source_url=https%3A%2F%2Fone.example%2F&next=%2Fadmin%2Fnetwork',
  );
  assert.equal(
    adminSiteTarget('https://platform.example/', 'https://one.example/', '/admin/platform'),
    'https://platform.example/login?source_url=https%3A%2F%2Fone.example%2F&next=%2Fadmin%2Fplatform',
  );
});

test('resolves each icon against the Site that owns it', () => {
  assert.equal(
    siteIconTarget('https://two.example/community/', '/api/v1/assets/9/content'),
    'https://two.example/community/api/v1/assets/9/content',
  );
  assert.equal(siteIconTarget('https://two.example/', null), undefined);
});

test('derives the displayed Network icon only from its root Site', () => {
  const sites = [
    { url: 'https://secondary.example', icon_url: '/api/v1/assets/2/content' },
    { url: 'https://root.example', icon_url: '/api/v1/assets/1/content' },
  ];

  assert.equal(rootSiteForNetwork(sites, 'https://root.example'), sites[1]);
  assert.equal(rootSiteForNetwork(sites, 'https://missing.example'), undefined);
  assert.equal(rootSiteForNetwork(sites, undefined), undefined);
});

test('anchors the desktop collapse control outside the scrolling navigation', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const sidebarStart = source.indexOf('const sidebar');
  const sidebar = source.slice(sidebarStart, source.indexOf('\n\n  return (', sidebarStart));

  assert.match(sidebar, /<\/nav>\s*\{!mobile && \(\s*<button/);
  assert.match(sidebar, /w-full shrink-0/);
});

test('renders accessible expandable navigation groups on desktop and mobile', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /groupAdminNavigation\(navigation\)/);
  assert.match(source, /aria-expanded=\{groupOpen\}/);
  assert.match(source, /expandedSections\[group\.label\]/);
  assert.match(source, /groupActive/);
});
