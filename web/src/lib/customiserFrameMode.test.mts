import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isCustomiserPreviewFrame } from './customiserPreview.ts';
import { useCustomiserFrameMode } from './useCustomiserFrameMode.ts';

const channel = '11111111-1111-4111-8111-111111111111';
const origin = 'https://example.test';
function frame(marker: string | null = channel, parentOrigin = origin) {
  return { location: { origin }, parent: { location: { origin: parentOrigin } },
    frameElement: { getAttribute: (name: string) => name === 'data-customiser-channel' ? marker : null } };
}
function withWindow<T>(value: unknown, operation: () => T): T {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  if (value === undefined) Reflect.deleteProperty(globalThis, 'window');
  else Object.defineProperty(globalThis, 'window', { configurable: true, value });
  try { return operation(); }
  finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

// Evaluate the actual component module with side-effect traps for its owning
// services. This proves which subtree SSR reaches without a browser/DOM fixture.
async function loadModule(file: URL, dependencies: Record<string, unknown>) {
  const output = ts.transpileModule(await readFile(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} as Record<string, unknown> };
  const unavailable = () => assert.fail('The neutral frame gate must not reach respondent services.');
  const inert: unknown = new Proxy(unavailable, { get: () => inert, apply: unavailable });
  const execute = vm.runInNewContext(`(function(require,module,exports){${output}\n})`, Object.create(null)) as
    (require: (name: string) => unknown, module: { exports: Record<string, unknown> }, exports: Record<string, unknown>) => void;
  execute((name) => dependencies[name] ?? inert, module, module.exports);
  return module.exports;
}

test('the browser frame marker recognizes only the owned same-origin iframe before any preview message', async () => {
  const inaccessible = frame();
  Object.defineProperty(inaccessible.parent, 'location', { get() { throw new DOMException('Foreign frame', 'SecurityError'); } });
  const top = { location: { origin }, parent: undefined as unknown };
  top.parent = top;
  const cases = [
    { window: undefined, preview: false }, { window: top, preview: false },
    { window: frame(), preview: true }, { window: frame(null), preview: false },
    { window: frame('partial'), preview: false }, { window: frame(channel, 'https://foreign.test'), preview: false },
    { window: inaccessible, preview: false },
  ];
  const loaded = await loadModule(new URL('./useCustomiserFrameMode.ts', import.meta.url), {
    react: { useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot() },
    './customiserPreview': { isCustomiserPreviewFrame },
  });
  const browserMode = loaded.useCustomiserFrameMode as () => 'public' | 'preview';
  for (const entry of cases) withWindow(entry.window, () => {
    assert.equal(isCustomiserPreviewFrame(), entry.preview);
    assert.equal(browserMode(), entry.preview ? 'preview' : 'public');
  });
});

test('the real React server snapshot remains neutral even when an owned preview window is available', () => {
  let respondentRenders = 0;
  function Probe() {
    const mode = useCustomiserFrameMode();
    if (mode === 'public') respondentRenders++;
    return React.createElement('span', null, mode);
  }
  for (const window of [undefined, frame(), frame(null)]) withWindow(window, () => {
    assert.equal(renderToStaticMarkup(React.createElement(Probe)), '<span>pending</span>');
  });
  assert.equal(respondentRenders, 0);
});

test('Page Form and direct Form routes SSR only the loading gate and never mount query, draft, receipt or submission services', async () => {
  let respondentRenders = 0, adminReads = 0;
  const Loading = () => React.createElement('span', { role: 'status' }, 'Loading form…');
  const translations = { useAdminTranslations: () => (message: string) => message };
  const frameMode = { useCustomiserFrameMode };
  const page = await loadModule(new URL('../features/forms/PageFormBlock.tsx', import.meta.url), {
    'react/jsx-runtime': jsxRuntime,
    '@platform/ui': { LoadingState: Loading },
    '@/components/admin-v2/adminLocalization': translations,
    '@/lib/useCustomiserFrameMode': frameMode,
    './EmbeddedForm': { EmbeddedForm: () => { respondentRenders++; return React.createElement('form'); } },
    './hooks': { useAdminForm: () => { adminReads++; assert.fail('SSR must not mount the preview query before frame ownership.'); } },
  });
  const direct = await loadModule(new URL('../features/forms/EmbeddedForm.tsx', import.meta.url), {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    '@/lib/useCustomiserFrameMode': frameMode,
    './PageFormBlock': { FormEmbedLoading: Loading, PageFormPreview: () => { adminReads++; assert.fail('SSR must wait before mounting preview services.'); } },
    '@tanstack/react-query': { useQueryClient: () => { respondentRenders++; assert.fail('Respondent queries must remain unreachable during SSR.'); } },
  });
  const PageForm = page.default as React.ComponentType<{ block: { content: { form_id: string } }; context: { mode: 'public' } }>;
  const DirectForm = direct.EmbeddedForm as React.ComponentType<{ formId: string }>;
  for (const window of [undefined, frame(), frame(null)]) withWindow(window, () => {
    assert.equal(renderToStaticMarkup(React.createElement(PageForm, { block: { content: { form_id: '91' } }, context: { mode: 'public' } })), '<span role="status">Loading form…</span>');
    assert.equal(renderToStaticMarkup(React.createElement(DirectForm, { formId: '91' })), '<span role="status">Loading form…</span>');
  });
  assert.equal(respondentRenders, 0);
  assert.equal(adminReads, 0);
});
