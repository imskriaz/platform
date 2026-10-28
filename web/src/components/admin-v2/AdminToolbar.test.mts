import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { selectedAdminLanguage } from './adminLanguageContext.ts';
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
  assert.match(source, /primaryLocale: primaryAdminLocale/u);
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

test('prefetched Site identity supplies the primary Admin Language before settings arrive', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const file = ts.createSourceFile('AdminShell.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const expressions = new Map<string, ts.Expression>();
  let selection: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      expressions.set(node.name.getText(file), node.initializer);
      if (ts.isCallExpression(node.initializer) && node.initializer.expression.getText(file) === 'useAdminLanguageSelection') selection = node.initializer.arguments[0];
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  const primary = expressions.get('primaryAdminLocale');
  const locale = expressions.get('adminLocale');
  assert.ok(primary && locale && selection, 'The fixture executes actual AdminShell locale initialization and hook arguments.');
  type Query = { data?: { primary_locale?: string } };
  const languages = [
    { language_key: 'language-bangla', name: 'Bangla', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bn' },
    { language_key: 'language-english', name: 'English', locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en' },
  ];
  const initialize = new Function('siteSettings', 'siteInfo', 'toolbarLanguages', 'environment', 'useAdminLanguageSelection',
    `const primaryAdminLocale = ${primary.getText(file)}; const { language: activeLanguage } = useAdminLanguageSelection(${selection.getText(file)}); return ${locale.getText(file)};`) as
    (settings: Query, info: Query, availableLanguages: typeof languages, environment: { site_id: string }, select: (options: { languages: typeof languages; primaryLocale: string | null }) => { language: ReturnType<typeof selectedAdminLanguage> }) => string;
  const evaluate = (settings: Query, info: Query, remembered: string | null = null) => initialize(settings, info, languages, { site_id: '4' }, options => ({ language: selectedAdminLanguage(options.languages, remembered, options.primaryLocale) }));
  assert.equal(evaluate({}, { data: { primary_locale: 'en' } }), 'en', 'Alphabetically earlier Bangla cannot displace the prefetched primary Language.');
  assert.equal(evaluate({ data: { primary_locale: 'bn' } }, { data: { primary_locale: 'en' } }), 'bn', 'Loaded settings retain primary-Language authority.');
  assert.equal(evaluate({}, { data: { primary_locale: 'en' } }, 'bn'), 'bn', 'An explicit remembered Language retains precedence.');
  assert.equal(evaluate({ data: { primary_locale: 'bn' } }, { data: { primary_locale: 'en' } }, 'en'), 'en');
});

test('opens toolbar menus for mouse and keyboard users with touch click fallback', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /onMouseEnter:/);
  assert.match(source, /onFocusCapture:/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('networks'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('new'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('search'\)\}/);
  assert.match(source, /onClick=\{\(\) => toggleToolbarMenu\('account'\)\}/);
  assert.match(source, /setToolbarMenu\(\(current\) => current === menu && !openedAutomatically \? null : menu\)/);
  assert.match(source, /onClick=\{\(\) => setActiveNetworkID\(active \? null : network\.id\)\}/);
  assert.match(source, /event\.key !== 'Escape'/);
  assert.match(source, /aria-haspopup="menu"/);
  assert.match(source, /aria-haspopup="dialog"/);
  assert.match(source, /role="dialog" aria-label=\{__\('Search administration'\)\}/);
});

test('hover and keyboard focus followed by activation keep menus open while repeated activation closes them', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const file = ts.createSourceFile('AdminShell.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = ['cancelToolbarClose', 'openToolbarMenu', 'toggleToolbarMenu', 'closeToolbarMenu', 'scheduleToolbarClose', 'toolbarMenuEvents'];
  const declarations = new Map<string, string>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && names.includes(node.name.getText(file))) declarations.set(node.name.getText(file), `const ${node.getText(file)};`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.equal(declarations.size, names.length);
  const compiled = ts.transpileModule(names.map(name => declarations.get(name)).join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const create = new Function(`
    let toolbarMenu = null;
    const toolbarCloseTimerRef = { current: null }, toolbarAutoOpenRef = { current: null };
    const timers = new Map(); let nextTimer = 0;
    const setTimeout = callback => { timers.set(++nextTimer, callback); return nextTimer; };
    const clearTimeout = id => timers.delete(id);
    const setToolbarMenu = update => { toolbarMenu = typeof update === 'function' ? update(toolbarMenu) : update; };
    const setNetworksMenuOpened = () => {}, setActiveNetworkID = () => {};
    ${compiled}
    return { events: toolbarMenuEvents, click: toggleToolbarMenu, close: closeToolbarMenu,
      state: () => toolbarMenu, automatic: () => toolbarAutoOpenRef.current,
      flush: () => { for (const callback of [...timers.values()]) callback(); } };
  `);
  for (const menu of ['networks', 'new', 'search', 'languages', 'account']) {
    for (const activation of ['hover', 'keyboard', 'touch']) {
      const harness = create();
      if (activation === 'hover') harness.events(menu).onMouseEnter();
      if (activation === 'keyboard') harness.events(menu).onFocusCapture({ target: { matches: () => true } });
      harness.click(menu);
      assert.equal(harness.state(), menu, `${menu}: first ${activation} activation opens the menu.`);
      assert.equal(harness.automatic(), null);
      harness.click(menu);
      assert.equal(harness.state(), null, `${menu}: repeated activation closes the menu.`);
      harness.events(menu).onMouseEnter();
      harness.events(menu).onMouseLeave();
      harness.flush();
      assert.equal(harness.state(), null);
      assert.equal(harness.automatic(), null, 'Delayed close clears the automatic opening before another activation.');
    }
  }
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
  const newMenu = source.slice(newMenuStart, source.indexOf("{...toolbarMenuEvents('search')}", newMenuStart));
  assert.match(newMenu, /<Link[\s\S]*?role="menuitem"[\s\S]*?className="flex min-h-11 items-center/u);
  assert.match(newMenu, /className="mt-1 min-h-11 min-w-11[^"\n]+"\s+onClick=\{\(\) => postTypes\.refetch\(\)\}/u);
  assert.match(source, /definition\.text_domain \? ownerTranslators\.get\(definition\.text_domain\)\?\.\(definition\.labels\.singular_name\) \?\? definition\.labels\.singular_name/u);
  assert.match(source, /definition\.owner === 'site' \? definition\.labels\.singular_name : __\(definition\.labels\.singular_name\)/u);
  assert.match(source, /if \(postType === 'page'\) return '\/admin\/pages\/new'/u);
  assert.match(source, /if \(postType === 'post'\) return '\/admin\/posts\/new'/u);
  assert.match(source, /`\/admin\/posts\/new\?post_type=\$\{encodeURIComponent\(postType\)\}`/u);
  assert.doesNotMatch(source, /<Link\s+href="\/admin\/posts\/new"/u);
});

test('the complete toolbar and its opened menus keep 44px controls and aligned dropdown anchors', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const toolbar = source.slice(source.indexOf('<header ref={toolbarRef}'), source.indexOf('</header>')) + '</header>';
  const file = ts.createSourceFile('toolbar.tsx', toolbar, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let targets = 0;
  let menus = 0;
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attributes = new Map(node.attributes.properties.flatMap(attribute => ts.isJsxAttribute(attribute)
        ? [[attribute.name.getText(file), attribute.initializer && ts.isStringLiteral(attribute.initializer) ? attribute.initializer.text : undefined] as const] : []));
      const classes = attributes.get('className') ?? '';
      const tag = node.tagName.getText(file);
      if (['a', 'button', 'input', 'Link'].includes(tag)) {
        targets++;
        assert.match(classes, /(?:^|\s)(?:min-)?h-11(?:\s|$)/u, `Toolbar ${tag} target needs 44px: ${classes}`);
        if (attributes.has('aria-haspopup') && !classes.split(/\s+/u).includes('w-full')) assert.match(classes, /(?:^|\s)(?:min-)?w-11(?:\s|$)/u, `Icon trigger needs a 44px minimum width: ${classes}`);
      }
      if (['menu', 'dialog'].includes(attributes.get('role') ?? '') && (classes.includes('fixed ') || classes.includes('absolute right-0 '))) {
        menus++;
        assert.match(classes, classes.includes('fixed ') ? /\bsm:top-full\b/u : /\btop-full\b/u);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(targets >= 15, 'The fixture must cover all native toolbar and menu controls.');
  assert.equal(menus, 5, 'All five anchored toolbar dropdowns must share the full-height boundary.');
  assert.doesNotMatch(toolbar, /\b(?:sm:)?(?:h|w|top|min-w)-8\b/u);
  const appearance = await readFile(new URL('../AppearanceMode.tsx', import.meta.url), 'utf8');
  const appearanceControl = appearance.slice(appearance.indexOf('export function AppearanceModeControl'));
  assert.match(appearanceControl, /className="[^"\n]*\bh-11 w-11\b/u);
  assert.doesNotMatch(appearanceControl, /\bsm:(?:h|w)-8\b/u);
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
