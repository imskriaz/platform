import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const sourceURL = new URL('./CustomiserWorkspace.tsx', import.meta.url);

test('provides accessible desktop, tablet, and mobile preview controls', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /aria-label=\{__\('Preview size'\)\}/);
  assert.match(source, /label=\{__\('Desktop preview'\)\}/);
  assert.match(source, /label=\{__\('Tablet preview'\)\}/);
  assert.match(source, /label=\{__\('Mobile preview'\)\}/);
  assert.match(source, /aria-pressed=\{active\}/);
  assert.match(source, /max-w-\[768px\]/);
  assert.match(source, /max-w-\[390px\]/);
  assert.match(source, /lg:grid-cols-\[minmax\(280px,340px\)_minmax\(0,1fr\)\]/);
});

test('preserves settings that the Customiser does not edit', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /phone: settings\.phone/);
  assert.match(source, /status: settings\.status/);
  assert.doesNotMatch(source, /access_mode/);
});

test('uses a focused section, subsection, and settings stack', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useSearchParams/);
  assert.match(source, /customiserLocationFromSearch/);
  assert.match(source, /params\.set\('section'/);
  assert.match(source, /params\.set\('subsection'/);
  assert.match(source, /location\.section === null/);
  assert.match(source, /location\.subsection === null/);
  assert.match(source, /IDENTITY_SECTIONS/);
  assert.match(source, /STYLE_SECTIONS/);
  assert.match(source, /CUSTOMISER_SECTION_LABELS/);
  assert.match(source, /label=\{__\('Theme'\)\}/);
  assert.match(source, /label=\{__\('Navigation'\)\}/);
  assert.match(source, /label=\{__\('Widgets'\)\}/);
  assert.match(source, /label=\{__\('Site pages'\)\}/);
  assert.match(source, /CustomiserBack/);
  assert.doesNotMatch(source, /<Accordion/u);
});

test('keeps navigation and contextual editing compact in the live preview', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /aria-label=\{__\('Preview URL'\)\}/);
  assert.match(source, /next\.origin !== base\.origin/);
  assert.match(source, /__\('Open'\)/);
  assert.match(source, /__\('Hide controls'\)/);
  assert.match(source, /'Edit preview'/);
  assert.match(source, /document_\.addEventListener\('click', selectElement, true\)/);
  assert.match(source, /window\.addEventListener\('keydown', escape\)/);
  assert.match(source, /customiserPreviewSelection\(target, activeTheme\.menuLocations, activeTheme\.widgetAreas, environment\.data\?\.site_id\)/);
});

test('selection Escape works in the preview and parent controls, restores focus and releases both listeners', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const ast = ts.createSourceFile('CustomiserWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let effect: ts.Expression | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
      && node.arguments[0]?.getText(ast).includes('const selectionStyle')) effect = node.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(ast); assert.ok(effect);
  const code = ts.transpileModule(`const effect = ${effect.getText(ast)}; effect;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const parent = new EventTarget(); const preview = new EventTarget();
  // Node 24 requires an options object to remove a capture listener; browsers accept the boolean.
  const removePreviewListener = preview.removeEventListener.bind(preview);
  preview.removeEventListener = (type, listener, options) => removePreviewListener(type, listener, typeof options === 'boolean' ? { capture: options } : options);
  let visible = true, focused = 0, removed = 0;
  const editing: boolean[] = [], hidden: boolean[] = [];
  const run = vm.runInNewContext(code, {
    previewEditing: true, window: parent,
    previewFrameRef: { current: { contentDocument: Object.assign(preview, {
      createElement: () => ({ dataset: {}, remove: () => removed++ }), head: { append: () => {} },
    }) } },
    previewEditButtonRef: { current: { getClientRects: () => visible ? [{}] : [], focus: () => focused++ } },
    setPreviewEditing: (value: boolean) => editing.push(value), setPreviewSelection: () => {},
    setControlsHidden: (value: boolean) => hidden.push(value), requestAnimationFrame: (callback: () => void) => callback(),
  }) as () => () => void;
  const cleanup = run();
  const key = (value: string) => Object.assign(new Event('keydown', { cancelable: true }), { key: value });
  const other = key('Enter'); preview.dispatchEvent(other); assert.equal(other.defaultPrevented, false);
  const frameEscape = key('Escape'); preview.dispatchEvent(frameEscape);
  assert.equal(frameEscape.defaultPrevented, true); assert.deepEqual(editing, [false]); assert.equal(focused, 1);
  visible = false; const parentEscape = key('Escape'); parent.dispatchEvent(parentEscape);
  assert.equal(parentEscape.defaultPrevented, true); assert.deepEqual(hidden, [true]); assert.equal(focused, 2);
  parent.dispatchEvent(parentEscape); assert.equal(focused, 2, 'Handled Escape is not applied twice');
  const modalEscape = key('Escape'); modalEscape.preventDefault(); parent.dispatchEvent(modalEscape);
  assert.equal(focused, 2, 'An active dialog retains its consumed Escape');
  cleanup(); assert.equal(removed, 1);
  parent.dispatchEvent(key('Escape')); preview.dispatchEvent(key('Escape')); assert.equal(focused, 2);
});

test('preview content selection opens a compact canonical editor handoff under the existing unsaved guard', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /setSelectedContent\(next\.content \?\? null\)/u);
  assert.match(source, /location\.section === 'content'/u);
  assert.match(source, /selectedContent\.postId === location\.subsection/u);
  assert.match(source, /<Link href=\{selectedContent\.href\}/u);
  assert.match(source, /selectedContent\.postType === 'page' \? 'Edit Page' : 'Edit Post'/u);
  assert.match(source, /min-h-11 w-full justify-start/u);
  assert.match(source, /setSelectedContent\(null\);\s*\}, \[environment\.data\?\.site_id, previewLoaded\]\)/u);
  assert.match(source, /event\.preventDefault\(\);\s*event\.stopPropagation\(\)/u);
  assert.match(source, /useUnsavedChanges\(dirty && !updateSettings\.isPending/u);
  assert.doesNotMatch(source, /useUpdateAdminPost|window\.location\.assign|target\.href/u);
});

test('edits the typed Site design system and preserves per-field inheritance', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /design_system: settings\.design_system_overrides/);
  assert.match(source, /effectiveDraftDesignSystem/);
  assert.match(source, /effectiveDraftDesignSystem\(\{ \.\.\.settings\.data\.design_system_defaults/);
  assert.match(source, /logo_asset_id: draft\.icon_asset_id/);
  assert.match(source, /design_system_is_network_default/);
  assert.match(source, /onChange\(field\.key, null\)/);
  assert.match(source, /siteApplicationURL\(environment\.data\.site_url/);
  assert.match(source, /presentation: \{/);
});

test('manages Theme, navigation, Widgets, cover, and Site pages without leaving the Customiser', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /<ThemeControls/u);
  assert.match(source, /<NavigationControls/u);
  assert.match(source, /<WidgetControls/u);
  assert.match(source, /<SitePageControls/u);
  assert.match(source, /useUpdateAdminThemeState/u);
  assert.match(source, /presentation: \{ \.\.\.draft\.presentation, widgets \}/u);
  assert.match(source, /homepage_post_id/u);
  assert.match(source, /posts_post_id/u);
  assert.match(source, /privacy_policy_post_id/u);
  assert.match(source, /cover_asset_id/u);
  assert.doesNotMatch(source, /Additional CSS/u);
});

test('Page choices paginate and retry without losing a selected Page outside the search window', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const ast = ts.createSourceFile('CustomiserWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = ast.statements.filter((node) => ts.isFunctionDeclaration(node) && ['SitePageControls', 'PageSelect'].includes(node.name?.text ?? ''));
  assert.equal(functions.length, 2);
  const code = ts.transpileModule(`${functions.map((node) => node.getText(ast)).join('\n')}; ({ SitePageControls, PageSelect });`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, jsx: ts.JsxEmit.React },
  }).outputText;
  type Props = Record<string, unknown> & { onClick?: () => void; onRetry?: () => void; onChange?: (event: { target: { value: string } }) => void };
  type Element = { type: unknown; props: Props; children: unknown[] };
  let cursor = 0, retried = 0, query: Record<string, unknown> = {};
  const state: unknown[] = ['', 20];
  let result = { data: { items: [], page: { total: 41 } }, isFetching: false, isPending: false, error: undefined as Error | undefined, refetch: () => retried++ };
  let selected: { data?: { title: string }; error?: Error; refetch: () => void } = { data: { title: 'Older Page' }, refetch: () => { retried++; } };
  const components = vm.runInNewContext(code, {
    React: { createElement: (type: Element['type'], props: Element['props'], ...children: unknown[]) => ({ type, props: props ?? {}, children }) },
    useState: () => { const index = cursor++; return [state[index], (value: unknown) => { state[index] = value; }]; },
    useAdminPosts: (input: Record<string, unknown>, options: Record<string, unknown>) => { query = input; assert.equal(options.networkMode, 'always'); assert.equal(options.refetchOnReconnect, true); assert.equal(options.retry, false); return result; },
    useAdminPost: () => selected, useAdminTranslations: () => (message: string) => message,
    Input: 'Input', Button: 'Button', ChevronLeft: 'ChevronLeft', ChevronRight: 'ChevronRight', ErrorState: 'ErrorState', NativeSelect: 'NativeSelect',
  }) as { SitePageControls: (props: Record<string, unknown>) => Element; PageSelect: (props: Record<string, unknown>) => Element };
  const nodes = (value: unknown): Element[] => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'children' in value
    ? [value as Element, ...nodes((value as Element).children)] : [];
  const props = { mode: 'page', homePageID: '1', postsPageID: null, privacyPageID: '21', onChange: () => {} };
  const render = () => { cursor = 0; return nodes(components.SitePageControls(props)); };
  let tree = render();
  assert.equal(query.limit, 20); assert.equal(query.offset, 20);
  tree.find((node) => node.props['aria-label'] === 'Next')!.props.onClick!(); assert.equal(state[1], 40);
  tree = render(); assert.equal(tree.find((node) => node.props['aria-label'] === 'Next')!.props.disabled, true);
  tree.find((node) => node.props['aria-label'] === 'Previous')!.props.onClick!(); assert.equal(state[1], 20);
  tree.find((node) => node.type === 'Input')!.props.onChange!({ target: { value: 'Older' } });
  assert.deepEqual(state, ['Older', 0]);
  result = { ...result, error: new Error('Offline') }; tree = render();
  const error = tree.find((node) => node.type === 'ErrorState')!;
  assert.equal(error.props.title, 'Pages unavailable'); error.props.onRetry!(); assert.equal(retried, 1);
  assert.equal(tree.some((node) => node.props.role === 'status'), false, 'Failure must not look like no Pages exist');
  assert.ok(tree.filter((node) => node.type === components.PageSelect).every((node) => node.props.loading));
  const selection = { label: 'Privacy Policy Page', value: '21', pages: [], loading: false, allowEmpty: true, onChange: () => {} };
  let options = nodes(components.PageSelect(selection)).filter((node) => node.type === 'option');
  assert.equal(options.find((node) => node.props.value === '21')?.children[0], 'Older Page');
  selected = { error: new Error('Offline selected Page'), refetch: () => { retried++; } }; options = nodes(components.PageSelect(selection)).filter((node) => node.type === 'option');
  assert.equal(options.find((node) => node.props.value === '21')?.children[0], 'Page unavailable');
  nodes(components.PageSelect(selection)).find((node) => node.type === 'ErrorState')!.props.onRetry!(); assert.equal(retried, 2);
  result = { ...result, error: undefined, isFetching: false, isPending: true }; tree = render();
  assert.equal(tree.find((node) => node.props.role === 'status')?.children[0], 'Loading Page…');
  assert.ok(tree.filter((node) => node.type === components.PageSelect).every((node) => node.props.loading));
});

test('Customiser subsection navigation retains Router history and excludes internal search changes from draft protection', async () => {
  const source = await readFile(new URL('./CustomiserWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /new URLSearchParams\(searchParams\)/u);
  assert.match(source, /setSearchParams\(params\)/u);
  assert.match(source, /useUnsavedChanges\(dirty && !updateSettings\.isPending, __\('Discard unpublished Site appearance changes\?'\), false\)/u);
});

test('publishes typed Theme composition with draft preview, catalog guards and explicit save recovery', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /<ThemeLayoutControls/u);
  assert.match(source, /theme_layout: settings\.presentation\.theme_layout/u);
  assert.match(source, /data-customiser-channel=\{previewChannel\.current\}/u);
  assert.match(source, /postMessage\(payload, window\.location\.origin\)/u);
  assert.match(source, /uncertainSave/u);
  assert.match(source, /!catalogReady/u);
  assert.match(source, /Discard and reload saved settings/u);
  assert.match(source, /pending=\{updateTheme\.isPending \|\| settingsBusy \|\| dirty\}/u);
  assert.doesNotMatch(source, /documentElement\.style\.setProperty/u);
});

test('serializes settings publication and recovery, freezes edits during reads, and rejects foreign or unmounted receipts', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /useSiteSettings\(\{ retry: false, networkMode: 'always' \}\)/u);
  assert.match(source, /inert=\{settingsBusy \|\| updateTheme\.isPending\}/u);
  assert.match(source, /open=\{!settingsBusy && assetPickerTarget !== null\}/u);
  assert.match(source, /if \(!settingsAlive\.current \|\| settingsOperation\.current \|\| currentSiteID\.current !== environment\.data\.site_id\) return/u);
  assert.equal((source.match(/disabled=\{settingsBusy \|\| settings\.isFetching\}/gu) ?? []).length, 2);
  const ast = ts.createSourceFile('CustomiserWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions: ts.FunctionDeclaration[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && ['publishSettings', 'reloadSettings'].includes(node.name?.text ?? '')) functions.push(node);
    ts.forEachChild(node, visit);
  };
  visit(ast); assert.equal(functions.length, 2);
  const code = ts.transpileModule(`${functions.map(node => node.getText(ast)).join('\n')}; ({ publishSettings, reloadSettings });`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const pending: { resolve: (value: unknown) => void; reject: (error: Error) => void }[] = [];
  const request = () => new Promise((resolve, reject) => { pending.push({ resolve, reject }); });
  const operation: { current?: object } = {}, owner = { current: '1' };
  const busy: boolean[] = [], drafts: unknown[] = [], uncertain: boolean[] = [];
  const draft = { site_title: 'Submitted', icon_url: '/icon' };
  let resets = 0, previews = 0;
  class ApiError extends Error { status = 503; code = ''; }
  const context = {
    dirty: true, settingsOperation: operation, settingsAlive: { current: true }, currentSiteID: owner, environment: { data: { site_id: '1' } },
    updateTheme: { isPending: false }, catalogReady: true, uncertainSave: true, draft, ApiError,
    updateSettings: { mutateAsync: request, reset: () => { resets++; } }, settings: { refetch: request },
    setSettingsBusy: (value: boolean) => busy.push(value), setDraft: (value: unknown) => drafts.push(value),
    setDraftIconURL: () => {}, setSavedPreviewKey: () => { previews++; }, setUncertainSave: (value: boolean) => uncertain.push(value),
    toUpdateInput: (value: unknown) => value, samePublishedSettings: (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right),
  };
  const handlers = vm.runInNewContext(code, context) as { publishSettings(): Promise<void>; reloadSettings(discard: boolean): Promise<void> };
  const check = handlers.reloadSettings(false);
  assert.deepEqual(busy, [true], 'Recovery freezes controls before its first await');
  await handlers.reloadSettings(true); context.uncertainSave = false; await handlers.publishSettings();
  assert.equal(pending.length, 1, 'Recovery and publication share the immediate operation lock');
  context.uncertainSave = true; pending[0]!.resolve({ data: draft }); await check;
  assert.deepEqual(drafts, [draft]); assert.equal(resets, 1); assert.equal(previews, 1); assert.deepEqual(busy, [true, false]);

  context.uncertainSave = false;
  const publish = handlers.publishSettings(); await handlers.publishSettings(); await handlers.reloadSettings(true);
  assert.equal(pending.length, 2, 'Rapid duplicate publication is rejected before React paints');
  pending[1]!.reject(new Error('Receipt lost')); await publish;
  assert.equal(uncertain.at(-1), true); assert.equal(operation.current, undefined); assert.equal(busy.at(-1), false);

  const foreign = handlers.reloadSettings(true); owner.current = '2';
  pending[2]!.resolve({ data: { site_title: 'Foreign' } }); await foreign;
  assert.equal(drafts.length, 1, 'A Site change invalidates the pending receipt');
  await handlers.reloadSettings(true); await handlers.publishSettings(); assert.equal(pending.length, 3, 'Stale Site callbacks cannot start requests');
  owner.current = '1';
  const unmounted = handlers.reloadSettings(true); operation.current = undefined;
  const priorBusy = busy.length; pending[3]!.resolve({ data: { site_title: 'Unmounted' } }); await unmounted;
  assert.equal(drafts.length, 1); assert.equal(busy.length, priorBusy, 'Unmount cleanup prevents later state updates');
  const failed = handlers.reloadSettings(false); pending[4]!.reject(new Error('Offline')); await failed;
  assert.equal(drafts.length, 1); assert.equal(operation.current, undefined); assert.equal(busy.at(-1), false);
  context.settingsAlive.current = false;
  await handlers.reloadSettings(true); await handlers.publishSettings(); assert.equal(pending.length, 5, 'Unmounted callbacks cannot start requests');
});
