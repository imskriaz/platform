import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import {
  adminSiteTarget,
  isPlatformNetwork,
  rootSiteForNetwork,
  siteIconTarget,
} from './adminToolbarModel.ts';

const sourceURL = new URL('./AdminShell.tsx', import.meta.url);

test('keeps the requested toolbar order without a separate My Sites item', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const toolbar = source.slice(source.indexOf('<header ref={toolbarRef}'), source.indexOf('</header>'));
  const identity = toolbar.indexOf('href={siteHref(surfaceHref)}');
  const networks = toolbar.indexOf("aria-label={__('My Networks')}");
  const create = toolbar.indexOf("aria-label={__('New content')}");
  const search = toolbar.indexOf("aria-label={__('Search administration')}");
  const languages = toolbar.indexOf("aria-label={__('Content language')}");
  const notifications = toolbar.indexOf('<NotificationCenter');
  const account = toolbar.indexOf("aria-label={__('Account')}");

  assert.ok(identity >= 0);
  assert.ok(identity < networks);
  assert.ok(networks < create);
  assert.ok(create < search);
  assert.ok(search < languages);
  assert.ok(languages < notifications);
  assert.ok(notifications < account);
  assert.doesNotMatch(toolbar, />My Sites</);
});

test('places the compact appearance toggle immediately after notifications', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const notifications = source.indexOf('<NotificationCenter');
  const appearance = source.indexOf('<AppearanceModeControl');
  const account = source.indexOf("aria-label={__('Account')}");
  assert.ok(notifications >= 0 && appearance > notifications && appearance < account);
});

test('shows the content language switcher only when multiple Languages are active', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useActiveLanguages\(\{ retry: false \}\)/u);
  assert.match(source, /useSiteSettings\(\{ retry: false \}\)/u);
  assert.match(source, /toolbarLanguages\.length > 1/u);
  assert.match(source, /role="menu" aria-label=\{__\('Content language'\)\}/u);
  assert.match(source, /useAdminLanguageSelection/u);
  assert.match(source, /primaryLocale: siteSettings\.data\?\.primary_locale \?\? null/u);
  assert.match(source, /selectLanguage\(language\.locale\)/u);
  assert.match(source, /<LanguageFlag emoji=\{activeLanguage\?\.flag_emoji\} \/>/u);
  assert.match(source, /<LanguageFlag emoji=\{language\.flag_emoji\} \/>/u);
  assert.match(source, /function languageFlagSource\(emoji: string\)/u);
  assert.match(source, /character\.codePointAt\(0\)!\.toString\(16\)/u);
  assert.match(source, /onError=\{\(event\) => event\.currentTarget\.classList\.add\('hidden'\)\}/u);
  assert.match(source, /type="button"[\s\S]*role="menuitem"[\s\S]*selectLanguage\(language\.locale\)/u);
  assert.doesNotMatch(source, /href="\/admin\/posts"/u);
  const languageSwitcher = source.slice(source.indexOf("toolbarLanguages.length > 1"), source.indexOf('<NotificationCenter'));
  assert.doesNotMatch(languageSwitcher, /\bhref\s*=/u);
});

test('opens toolbar menus for mouse and keyboard users with touch click fallback', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /onMouseEnter:/);
  assert.match(source, /onFocusCapture:/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('networks'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('new'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('search'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('account'\)\}/);
  assert.match(source, /setToolbarMenu\(\(current\) => current === menu \? null : menu\)/);
  assert.match(source, /onClick=\{\(\) => setActiveNetworkID\(active \? null : network\.id\)\}/);
  assert.match(source, /event\.key !== 'Escape'/);
  assert.match(source, /aria-haspopup="menu"/);
  assert.match(source, /aria-haspopup="dialog"/);
  assert.match(source, /role="dialog" aria-label=\{__\('Search administration'\)\}/);
});

test('Escape closes toolbar menus after synchronous focus restoration opens them', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const file = ts.createSourceFile('AdminShell.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let keydown: ts.ArrowFunction | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'toolbarMenuEvents') {
      const find = (child: ts.Node) => {
        if (ts.isPropertyAssignment(child) && child.name.getText(file) === 'onKeyDown' && ts.isArrowFunction(child.initializer)) keydown = child.initializer;
        ts.forEachChild(child, find);
      };
      ts.forEachChild(node, find);
    }
    ts.forEachChild(node, visit);
  };
  visit(file); assert.ok(keydown);
  const compiled = ts.transpileModule(`return ${keydown.getText(file)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const focusReopens of [true, false]) {
    let state: string | null = 'new'; let focused = false; let prevented = false;
    const handler = new Function('menu', 'toolbarMenu', 'closeToolbarMenu', compiled)('new', state, () => { state = null; });
    const event = { key: 'Escape', preventDefault() { prevented = true; }, currentTarget: {
      querySelector() { return { focus() { focused = true; if (focusReopens) state = 'new'; } }; },
    } };
    handler({ ...event, key: 'Enter' }); assert.equal(state, 'new'); assert.equal(focused, false);
    handler(event);
    assert.equal(state, null, 'Focus capture cannot reopen an Escape-closed menu');
    assert.equal(focused, true); assert.equal(prevented, true);
  }
});

test('offers every available admin-bar post type from the New menu', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useAdminPostTypes\(\{ retry: false \}\)/u);
  assert.match(source, /definition\.show_ui !== false && definition\.show_in_admin_bar !== false/u);
  assert.match(source, /role="menu" aria-label=\{__\('New content'\)\}/u);
  assert.match(source, /toolbarPostTypes\.map\(\(definition\) =>/u);
  assert.match(source, /href=\{newContentHref\(definition\.key\)\}/u);
  const newMenuStart = source.indexOf("{toolbarMenu === 'new' && (");
  const newMenu = source.slice(newMenuStart, source.indexOf("<div className=\"relative hidden h-11 sm:block sm:h-8\"", newMenuStart));
  assert.match(newMenu, /<Link[\s\S]*?role="menuitem"[\s\S]*?className="flex min-h-11 items-center/u);
  assert.match(newMenu, /className="mt-1 min-h-11 min-w-11[^"\n]+"\s+onClick=\{\(\) => postTypes\.refetch\(\)\}/u);
  assert.match(source, /definition\.text_domain \? ownerTranslators\.get\(definition\.text_domain\)\?\.\(definition\.labels\.singular_name\) \?\? definition\.labels\.singular_name/u);
  assert.match(source, /definition\.owner === 'site' \? definition\.labels\.singular_name : __\(definition\.labels\.singular_name\)/u);
  assert.match(source, /if \(postType === 'page'\) return '\/admin\/pages\/new'/u);
  assert.match(source, /if \(postType === 'post'\) return '\/admin\/posts\/new'/u);
  assert.match(source, /`\/admin\/posts\/new\?post_type=\$\{encodeURIComponent\(postType\)\}`/u);
  assert.doesNotMatch(source, /<Link\s+href="\/admin\/posts\/new"/u);
});

test('keeps the Network cascade scoped to Sites and authorized administration links', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /const sites = network\.sites/);
  assert.match(source, /adminSiteTarget\(site\.url, environment\.site_url, '\/admin'\)/);
  assert.match(source, /adminSiteTarget\(networkAdminSite, environment\.site_url, '\/admin\/network'\)/);
  assert.match(source, /\{__\('Network Admin'\)\}/);
  assert.match(source, /environment\.platform_admin[\s\S]*isPlatformNetwork\(sites, environment\.platform_url\)/);
  assert.match(source, /environment\.platform_url,[\s\S]*environment\.site_url,[\s\S]*'\/admin\/platform'/);
  assert.match(source, /\{__\('Platform Admin'\)\}/);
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
