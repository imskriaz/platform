import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const sourceURL = new URL('./AdminScreenMeta.tsx', import.meta.url);

test('keeps shared Screen Options and Help compact and accessible', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /panel[\s\S]*-mx-4 -mt-4 mb-11[\s\S]*h-7 sm:h-0/);
  assert.match(source, /panel \? '-bottom-11' : '-top-4 sm:-top-5'/);
  assert.match(source, /<Button variant="ghost"/u);
  assert.doesNotMatch(source, /sm:h-8|sm:min-h-8/u);
  assert.match(source, /aria-controls=\{expanded \? controls : undefined\}/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /event\.key === 'Escape'/);
});

test('folds an expanded panel into the page like a familiar CMS', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /border-b border-\[var\(--border-strong\)\] bg-\[var\(--surface\)\]/);
  assert.match(source, /px-4 py-4[\s\S]*sm:px-5/);
  assert.match(source, /admin-help-panel/);
  assert.match(source, /<h3 id=\{`\$\{panelId\}-overview`\}/u);
  assert.match(source, /<section className="admin-help-topic" aria-labelledby=\{`\$\{panelId\}-overview`\}/u);
  assert.doesNotMatch(source, /role="tab(?:list|panel)?"/u);
  assert.doesNotMatch(source, /shadow-md/);
});

test('contextual Help opens localized shared Dialog content and can close and reopen without retaining state', async () => {
  type Tree = { type: unknown; props: Record<string, unknown> };
  const nodes = (value: unknown): Tree[] => Array.isArray(value) ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value ? [value as Tree, ...nodes((value as Tree).props.children)] : [];
  let open = false;
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const dependencies: Record<string, unknown> = {
    react: { useState: () => [open, (next: boolean) => { open = next; }], useId: () => 'context-help', useEffect() {} },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { CircleHelp: 'CircleHelp', ChevronDown: 'ChevronDown' },
    '@platform/ui': new Proxy({}, { get: (_target, key) => key }),
    './adminLocalization': { useAdminTranslations: () => (message: string) => `localized:${message}` },
  };
  const compiled = ts.transpileModule(await readFile(sourceURL, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} as { AdminHelpAction: (props: { help: unknown }) => unknown } };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`) as
    (require: (name: string) => unknown, module: typeof loaded, exports: typeof loaded.exports) => void;
  execute((name) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), loaded, loaded.exports);
  const render = (help: unknown = 'Field guidance') => nodes(loaded.exports.AdminHelpAction({ help }));
  let tree = render();
  const button = tree.find((node) => node.type === 'Button')!;
  assert.match(String(button.props.className), /min-h-11 min-w-11/u);
  assert.equal(button.props['aria-haspopup'], 'dialog');
  assert.equal(button.props['aria-expanded'], false);
  assert.equal(button.props['aria-controls'], undefined);
  assert.equal(tree.find((node) => node.type === 'DialogTitle')!.props.children, 'localized:Help');
  assert.equal(tree.find((node) => node.type === 'DialogDescription')!.props.children, 'localized:Field guidance');
  (button.props.onClick as () => void)(); tree = render();
  assert.equal(tree[0]!.props.open, true);
  assert.equal(tree.find((node) => node.type === 'Button')!.props['aria-controls'], 'context-help');
  assert.equal(tree.find((node) => node.type === 'DialogContent')!.props.id, 'context-help');
  (tree[0]!.props.onOpenChange as (open: boolean) => void)(false);
  assert.equal(render()[0]!.props.open, false);
  const content = jsx('span', { children: 'Structured help' });
  assert.equal(render(content).find((node) => node.type === 'DialogDescription')!.props.children, content);
  (render().find((node) => node.type === 'Button')!.props.onClick as () => void)();
  assert.equal(render()[0]!.props.open, true);
});

test('field workspaces place Help alongside header actions without a separate Screen Meta row', async () => {
  for (const url of [new URL('./PostFieldsWorkspace.tsx', import.meta.url), new URL('../../features/profile/ProfileFieldsWorkspace.tsx', import.meta.url)]) {
    const source = await readFile(url, 'utf8');
    assert.doesNotMatch(source, /<AdminScreenMeta\b/u);
    assert.match(source, /<AdminPageHeader[^\n]*action=\{<div[^\n]*<AdminHelpAction/u);
  }
  const profile = await readFile(new URL('../../features/profile/ProfileFieldsWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(profile, /<AdminHelpAction[^\n]*translate\(description\)/u);
  assert.match(profile, /<AdminHelpAction[^\n]*\{action\}<\/div>/u);
});
