import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

type Element = React.ReactElement<Record<string, any>>;
const nodes = (value: unknown): Element[] => Array.isArray(value) ? value.flatMap(nodes)
  : React.isValidElement(value) ? [value as Element, ...nodes((value as Element).props.children)] : [];
const source = await readFile(new URL('./states.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const loaded = { exports: {} as Record<string, (props: Record<string, unknown>) => React.ReactNode> };
const dependencies: Record<string, unknown> = {
  react: React,
  'react/jsx-runtime': await import('react/jsx-runtime'),
  'lucide-react': new Proxy({}, { get: () => () => null }),
  './primitives': { Button: 'button' },
  './utils': { cn: (...values: unknown[]) => values.filter(Boolean).join(' ') },
};
new Function('require', 'module', 'exports', compiled)((name: string) => dependencies[name] ?? assert.fail(name), loaded, loaded.exports);

test('shared state callbacks remain non-submit actions inside forms', () => {
  for (const state of ['EmptyState', 'ErrorState']) {
    let calls = 0;
    const callback = () => { calls++; };
    const props = state === 'EmptyState' ? { title: 'No matches', action: { label: 'Clear search', onClick: callback } } : { onRetry: callback };
    const element = loaded.exports[state](props);
    const button = nodes(element).find(node => node.type === 'button');
    assert.ok(button);
    assert.equal(button.props.type, 'button', `${state} must not submit its owning form`);
    button.props.onClick();
    assert.equal(calls, 1);
    assert.match(renderToStaticMarkup(React.createElement('form', null, element)), /<button type="button"/u);
  }
});

test('shared states omit actions when no callback is available', () => {
  for (const state of ['EmptyState', 'ErrorState']) {
    assert.equal(nodes(loaded.exports[state]({ title: 'Unavailable' })).some(node => node.type === 'button'), false);
  }
});

test('shared empty, error and permission surfaces use the Site card geometry', () => {
  for (const state of ['EmptyState', 'ErrorState', 'PermissionState']) {
    const html = renderToStaticMarkup(loaded.exports[state]({ title: 'Unavailable' }));
    assert.match(html, /rounded-\[var\(--site-card-radius\)\]/u);
    assert.doesNotMatch(html, /rounded-(?:md|lg|xl)\b|sm:p-12/u);
  }
});
