import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { parseThemeLayout, emptyThemeLayout } from '@platform/extensions/theme-layout';
import { validateContractSchema } from '@platform/api-client/validation';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';
import type { CustomiserPreview } from './customiserPreview.ts';

const origin = 'https://site.test';
const channel = '11111111-1111-4111-8111-111111111111';
const preview: CustomiserPreview = {
  kind: 'platform.customiser.preview', version: 2, channel, site_id: '4', site_name: 'Unpublished title',
  tagline: 'Unpublished tagline', icon_asset_id: null, appearance_mode: 'system',
  page_settings: { homepage_mode: 'latest_posts', homepage_post_id: null, posts_post_id: null, privacy_policy_post_id: null, cover_asset_id: null },
  design_system: testSiteDesignSystem, navigation_items: [], widgets: [], theme_layout: emptyThemeLayout(),
};

type Listener = (event: unknown) => void;
async function fixture(options: { marker?: string | null; parentOrigin?: string; topLevel?: boolean } = {}) {
  const windowListeners = new Map<string, Set<Listener>>();
  const documentListeners = new Map<string, Set<Listener>>();
  const add = (map: Map<string, Set<Listener>>, name: string, listener: Listener) => {
    const callbacks = map.get(name) ?? new Set(); callbacks.add(listener); map.set(name, callbacks);
  };
  const remove = (map: Map<string, Set<Listener>>, name: string, listener: Listener) => {
    const callbacks = map.get(name); callbacks?.delete(listener); if (!callbacks?.size) map.delete(name);
  };
  const sent: Array<{ data: unknown; targetOrigin: string }> = [];
  let readyResponse: unknown;
  const parent = { location: { origin: options.parentOrigin ?? origin }, postMessage(data: unknown, targetOrigin: string) {
    sent.push({ data, targetOrigin });
    if (readyResponse) dispatchMessage(readyResponse);
  } };
  const window = {
    location: { origin }, parent: parent as unknown,
    frameElement: { getAttribute: () => options.marker === undefined ? channel : options.marker },
    addEventListener: (name: string, listener: Listener) => add(windowListeners, name, listener),
    removeEventListener: (name: string, listener: Listener) => remove(windowListeners, name, listener),
  };
  if (options.topLevel) window.parent = window;
  const document = {
    addEventListener: (name: string, listener: Listener) => add(documentListeners, name, listener),
    removeEventListener: (name: string, listener: Listener) => remove(documentListeners, name, listener),
  };
  class Element {
    constructor(readonly action: boolean) {}
    closest() { return this.action ? this : null; }
  }
  const context = vm.createContext({ window, document, Element, TextEncoder });
  async function load(file: string, dependencies: Record<string, unknown>) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    const module = { exports: {} as Record<string, unknown> };
    const execute = vm.runInContext(`(function(require,module,exports){${code}\n})`, context);
    execute((name: string) => dependencies[name] ?? assert.fail(`Unexpected module ${name}`), module, module.exports);
    return module.exports;
  }
  const contracts = await load('./customiserPreview.ts', {
    '@platform/extensions/theme-layout': { parseThemeLayout }, '@platform/api-client/validation': { validateContractSchema },
  });
  let subscribe: (listener: () => void) => () => void;
  let serverSnapshot: () => unknown;
  const loaded = await load('./useCustomiserPreview.ts', {
    './customiserPreview': contracts,
    react: { useSyncExternalStore: (register: typeof subscribe, snapshot: () => unknown, server: () => unknown) => {
      subscribe = register; serverSnapshot = server; return snapshot();
    } },
  }) as { useCustomiserPreview(siteID?: string): CustomiserPreview | null };
  function dispatchMessage(data: unknown, eventOrigin = origin, source: unknown = parent) {
    for (const listener of [...windowListeners.get('message') ?? []]) listener({ data, origin: eventOrigin, source });
  }
  const read = (siteID: string | undefined = '4') => loaded.useCustomiserPreview(siteID) as CustomiserPreview | null;
  return {
    sent, windowListeners, documentListeners, parent, read, dispatchMessage,
    withoutSite() { return loaded.useCustomiserPreview(); },
    respondOnReady(data: unknown) { readyResponse = data; },
    mount() {
      read(); let notifications = 0;
      const unsubscribe = subscribe!(() => notifications++);
      return { unsubscribe, notifications: () => notifications };
    },
    server() { read(); return serverSnapshot!(); },
    event(name: string, action = true) {
      const event = { target: new Element(action), prevented: false, stopped: false,
        preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
      for (const listener of [...documentListeners.get(name) ?? []]) listener(event);
      return event;
    },
  };
}

test('the owned frame installs its receiver before readiness and accepts a delayed or immediate draft', async () => {
  const immediate = await fixture(); immediate.respondOnReady(preview);
  const subscriber = immediate.mount();
  assert.equal(immediate.sent.length, 1);
  assert.equal(immediate.sent[0].targetOrigin, origin);
  assert.equal((immediate.sent[0].data as { kind: string }).kind, 'platform.customiser.ready');
  assert.equal(immediate.read()?.site_name, preview.site_name, 'A synchronous ready response reaches the installed receiver');
  assert.equal(subscriber.notifications(), 1);
  assert.equal(immediate.server(), null, 'SSR never consumes a browser draft');
  subscriber.unsubscribe();

  const delayed = await fixture(); const awaiting = delayed.mount();
  assert.equal(delayed.read(), null);
  delayed.dispatchMessage(preview);
  assert.equal(delayed.read()?.site_name, preview.site_name);
  assert.equal(awaiting.notifications(), 1);
  awaiting.unsubscribe();
});

test('foreign origin, source, channel, site and malformed payloads never replace the accepted draft', async () => {
  const f = await fixture(); const subscriber = f.mount();
  f.dispatchMessage(preview);
  for (const [value, eventOrigin, source] of [
    [{ ...preview, site_name: 'foreign origin' }, 'https://foreign.test', f.parent],
    [{ ...preview, site_name: 'foreign source' }, origin, {}],
    [{ ...preview, channel: 'foreign' }, origin, f.parent],
    [{ ...preview, design_system: { body_font: 'system' } }, origin, f.parent],
    [{ ...preview, extra: 'unknown contract' }, origin, f.parent],
  ] as const) f.dispatchMessage(value, eventOrigin, source);
  assert.equal(f.read()?.site_name, preview.site_name);
  assert.equal(subscriber.notifications(), 1);
  assert.equal(f.read('5'), null);
  assert.equal(f.withoutSite(), null);
  subscriber.unsubscribe();
});

test('multiple Theme and presentation subscribers share one receiver until the final unmount', async () => {
  const f = await fixture(); const outer = f.mount(); const inner = f.mount();
  assert.equal(f.windowListeners.get('message')?.size, 1);
  assert.equal(f.sent.length, 1);
  f.dispatchMessage(preview);
  assert.equal(outer.notifications(), 1); assert.equal(inner.notifications(), 1);
  inner.unsubscribe();
  assert.equal(f.windowListeners.get('message')?.size, 1);
  f.dispatchMessage({ ...preview, site_name: 'Next draft' });
  assert.equal(outer.notifications(), 2); assert.equal(inner.notifications(), 1);
  assert.equal(f.read()?.site_name, 'Next draft');
  outer.unsubscribe();
  assert.equal(f.windowListeners.size, 0); assert.equal(f.documentListeners.size, 0);
  f.dispatchMessage({ ...preview, site_name: 'Detached draft' });
  f.respondOnReady({ ...preview, site_name: 'Latest parent draft' });
  const remounted = f.mount();
  assert.equal(f.sent.length, 2, 'A subscriber gap initiates a fresh handshake');
  assert.equal(f.read()?.site_name, 'Latest parent draft');
  remounted.unsubscribe();
});

test('a reloaded iframe document independently requests the current parent draft', async () => {
  const oldDocument = await fixture(); const old = oldDocument.mount(); oldDocument.dispatchMessage(preview); old.unsubscribe();
  const nextDocument = await fixture();
  assert.equal(nextDocument.read(), null, 'A new document never inherits another document snapshot');
  nextDocument.respondOnReady({ ...preview, site_name: 'Current unpublished title' });
  const subscriber = nextDocument.mount();
  assert.equal(nextDocument.read()?.site_name, 'Current unpublished title');
  assert.equal(nextDocument.sent.length, 1);
  subscriber.unsubscribe();
});

test('preview capture prevents respondent submissions and mutation controls without blocking navigation', async () => {
  const f = await fixture(); const first = f.mount(); const second = f.mount();
  assert.equal(f.documentListeners.get('submit')?.size, 1); assert.equal(f.documentListeners.get('click')?.size, 1);
  for (const name of ['submit', 'click']) {
    const event = f.event(name); assert.equal(event.prevented, true); assert.equal(event.stopped, true);
  }
  assert.equal(f.event('click', false).prevented, false, 'Ordinary preview links remain navigable');
  first.unsubscribe(); assert.equal(f.event('submit').prevented, true);
  second.unsubscribe(); assert.equal(f.event('submit').prevented, false);
});

test('public, unmarked and foreign frames never subscribe or disable respondent controls', async () => {
  for (const options of [{ topLevel: true }, { marker: null }, { marker: 'invalid' }, { parentOrigin: 'https://foreign.test' }]) {
    const f = await fixture(options); const subscriber = f.mount();
    assert.equal(f.sent.length, 0); assert.equal(f.windowListeners.size, 0); assert.equal(f.documentListeners.size, 0);
    assert.equal(f.read(), null); assert.equal(f.event('submit').prevented, false);
    subscriber.unsubscribe();
  }
});
