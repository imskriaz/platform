import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = await readFile(new URL('./tabs.tsx', import.meta.url), 'utf8');
const file = ts.createSourceFile('tabs.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declarations = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(file).replace(/^export /u, '')).join('\n');
const compiled = ts.transpileModule(declarations, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
const { Tabs, TabsContent, TabsList, TabsTrigger } = new Function('React', 'TabsPrimitive', 'cn', `${compiled}\nreturn { Tabs, TabsContent, TabsList, TabsTrigger };`)(React, TabsPrimitive, (...parts: string[]) => parts.filter(Boolean).join(' '));
const render = (properties: Record<string, unknown>) => renderToStaticMarkup(React.createElement(Tabs, { value: 'page', onValueChange() {} },
  React.createElement(TabsList, { 'aria-label': 'Pages' }, React.createElement(TabsTrigger, { value: 'page' }, 'Contact')),
  React.createElement(TabsContent, { value: 'page', ...properties }, 'Page content')));

test('tab panels preserve trigger labels and honor explicit names without dangling references', () => {
  const html = render({});
  const panel = html.match(/<div\b[^>]*role="tabpanel"[^>]*>/u)?.[0];
  assert.ok(panel);
  const triggerId = panel.match(/aria-labelledby="([^"]+)"/u)?.[1];
  const panelId = panel.match(/\bid="([^"]+)"/u)?.[1];
  assert.ok(triggerId); assert.ok(panelId);
  assert.ok(html.includes(`id="${triggerId}"`));
  assert.ok(html.includes(`aria-controls="${panelId}"`));
  assert.match(html, /role="tablist"/u);
  assert.match(html, /role="tab"[^>]*aria-selected="true"/u);
  const named = render({ 'aria-label': 'Contact page' });
  assert.match(named, /aria-label="Contact page"/u);
  assert.doesNotMatch(named, /aria-labelledby=/u);
  assert.match(render({ 'aria-labelledby': 'external-page-heading' }), /aria-labelledby="external-page-heading"/u);
  assert.match(render({ 'aria-label': 'Contact page', 'aria-labelledby': 'external-page-heading' }), /aria-labelledby="external-page-heading"/u);
});

test('inactive panels retain matching IDs while Radix unmounts their children', () => {
  let mounted = 0;
  const Child = () => { mounted++; return React.createElement('input', { name: 'inactive-answer' }); };
  const html = renderToStaticMarkup(React.createElement(Tabs, { value: 'page', onValueChange() {} },
    React.createElement(TabsList, { 'aria-label': 'Pages' }, ...['page', 'other'].map(value => React.createElement(TabsTrigger, { key: value, value, disabled: value === 'other' }, value))),
    ...['page', 'other'].map(value => React.createElement(TabsContent, { key: value, value }, value === 'other' ? React.createElement(Child) : 'Page content'))));
  const triggers = [...html.matchAll(/<button\b[^>]*role="tab"[^>]*>/gu)].map(match => match[0]);
  const panels = [...html.matchAll(/<div\b[^>]*role="tabpanel"[^>]*>/gu)].map(match => match[0]);
  assert.equal(triggers.length, 2); assert.equal(panels.length, 2); assert.equal(mounted, 0);
  for (const trigger of triggers) {
    const id = trigger.match(/\bid="([^"]+)"/u)?.[1];
    const target = trigger.match(/aria-controls="([^"]+)"/u)?.[1];
    assert.ok(id); assert.ok(target);
    assert.ok(panels.some(panel => panel.includes(`id="${target}"`) && panel.includes(`aria-labelledby="${id}"`)));
  }
  assert.match(triggers[1]!, /data-disabled=""[^>]*disabled=""/u);
  assert.match(panels[1]!, /hidden=""/u);
});

test('naming does not mount inactive pages unless the caller requests forceMount', () => {
  assert.doesNotMatch(render({ value: 'other', 'aria-label': 'Other page' }), /Page content/u);
  assert.doesNotMatch(render({ value: 'other', forceMount: false }), /Page content/u);
  assert.match(render({ value: 'other', forceMount: true, 'aria-label': 'Other page' }), /hidden=""/u);
  assert.match(render({ value: 'other', forceMount: true, hidden: false }), /hidden=""/u);
});
