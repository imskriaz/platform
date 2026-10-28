import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from '@platform/ui';
import ts from 'typescript';

const source = await readFile(new URL('./PdfExportPreview.tsx', import.meta.url), 'utf8');

test('exports the same shared form schema through a print-ready PDF preview', () => {
  assert.match(source, /CoreSchemaForm/);
  assert.match(source, /printableSchema/);
  assert.match(source, /step: undefined/);
  assert.match(source, /window\.print\(\)/);
  assert.match(source, /Save as PDF/);
  assert.match(source, /defaultValueForField/);
  assert.match(source, /print:hidden/);
});

test('uses the shared modal close contract and keeps printed content separate from its controls', () => {
  const file = ts.createSourceFile('PdfExportPreview.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set(['PdfExportPreview', 'printableSchema']);
  const declarations = file.statements.filter((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && Boolean(node.name && names.has(node.name.text)));
  assert.equal(declarations.length, names.size);
  const moduleSource = declarations.map((node) => node.getText(file).replace(/^export /u, '')).join('\n');
  const javascript = ts.transpileModule(`${moduleSource}\nreturn PdfExportPreview;`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  let closes = 0, prints = 0;
  const Preview = new Function('React', 'useAdminTranslations', 'useState', 'useEffect', 'Dialog', 'DialogContent', 'DialogTitle', 'DialogDescription', 'CoreSchemaForm', 'Button', 'ArrowLeft', 'Download', 'window', javascript)(
    React, () => (message: string) => message, () => [{}, () => {}], () => {}, 'dialog', 'section', 'h2', 'p', 'form', Button, 'svg', 'svg', { print: () => { prints++; } },
  ) as (props: { open: boolean; draft: { name: string; description: string; schema: { groups: unknown[] } }; onClose: () => void }) => React.ReactElement<Record<string, unknown>>;
  const draft = { name: 'Printable form', description: '', schema: { groups: [{ key: 'page', step: { label: 'Page' }, fields: [] }] } };
  const before = JSON.stringify(draft);
  const props = { open: true, draft, onClose: () => { closes++; } };
  const tree = Preview(props);
  assert.equal(tree.type, 'dialog');
  assert.equal(tree.props.open, true);
  const onOpenChange = tree.props.onOpenChange as (open: boolean) => void;
  onOpenChange(true); assert.equal(closes, 0);
  onOpenChange(false); assert.equal(closes, 1, 'Escape, outside and the shared Close button use the same controlled close path.');
  const elements = (node: React.ReactNode): React.ReactElement<Record<string, unknown>>[] => React.Children.toArray(node).flatMap((child) => React.isValidElement<Record<string, unknown>>(child) ? [child, ...elements(child.props.children as React.ReactNode)] : []);
  const nodes = elements(tree);
  const content = nodes.find((node) => node.type === 'section');
  assert.ok(content);
  assert.equal(content.props['data-form-print-root'], true);
  assert.deepEqual(content.props.style, { left: 0, top: 0, transform: 'none' });
  assert.match(String(content.props.className), /print:static print:block print:h-auto print:overflow-visible/u);
  assert.ok(nodes.some((node) => node.type === 'h2' && node.props.children === 'PDF export preview'));
  const buttons = nodes.filter((node) => node.type === Button);
  assert.equal(buttons.length, 2);
  for (const button of buttons) {
    const html = renderToStaticMarkup(button);
    assert.match(html, /^<button\b/u);
    assert.match(html, /type="button"/u);
    assert.match(html, /min-h-\[max\(2\.75rem,var\(--site-control-height,2\.75rem\)\)\]/u);
    assert.match(html, /focus-visible:ring-2/u);
  }
  (buttons[0]!.props.onClick as () => void)(); assert.equal(closes, 2);
  (buttons[1]!.props.onClick as () => void)(); assert.equal(prints, 1);
  const form = nodes.find((node) => node.type === 'form');
  assert.ok(form);
  assert.equal(form.props.disabled, true);
  assert.deepEqual(form.props.schema, { groups: [{ key: 'page', step: undefined, fields: [] }] });
  assert.equal(JSON.stringify(draft), before, 'Viewing and closing a PDF cannot edit the draft.');
  assert.equal(Preview({ ...props, open: false }).props.open, false);
});

test('print isolation hides background flow while preserving a body or fullscreen portal ancestry', async () => {
  const styles = await readFile(new URL('../../../../web/src/app/globals.css', import.meta.url), 'utf8');
  const printRules = styles.slice(styles.lastIndexOf('@media print {'));
  assert.match(printRules, /^@media print \{/u);
  assert.match(printRules, /body:has\(\[data-form-print-root\]\) \*:not\(\[data-form-print-root\]\):not\(\[data-form-print-root\] \*\):not\(:has\(\[data-form-print-root\]\)\)\s*\{\s*display: none !important;/u);
  assert.match(printRules, /body:has\(\[data-form-print-root\]\),\s*body:has\(\[data-form-print-root\]\) \*:has\(\[data-form-print-root\]\)\s*\{/u);
  for (const declaration of ['display: block', 'position: static', 'height: auto', 'min-height: 0', 'max-height: none', 'overflow: visible', 'margin: 0', 'padding: 0', 'transform: none']) {
    assert.ok(printRules.includes(`${declaration} !important;`), declaration);
  }
  assert.doesNotMatch(printRules, /visibility: hidden|@page|\[data-form-print-root\]\s*\{[^}]*display: none/su);
  assert.doesNotMatch(source, /beforeprint|afterprint|document\.(?:body|documentElement)|appendChild|removeChild/u,
    'Native print cancellation, failure and close cannot leave persistent page styles or reparent form content.');
});
