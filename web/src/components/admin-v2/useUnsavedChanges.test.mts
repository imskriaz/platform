import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import type { ComponentType, ReactNode } from 'react';

const sourceURL = new URL('./useUnsavedChanges.ts', import.meta.url);

type Location = { pathname: string; search: string };
type TestEvent = { prevented: boolean; returnValue?: string; preventDefault: () => void; target?: unknown; defaultPrevented?: boolean; button?: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; stopped?: boolean; stopPropagation?: () => void };
async function fixture() {
  const listeners = new Map<string, (event: TestEvent) => void>();
  const timers = new Map<number, () => void>(); let timerId = 0;
  type Slot = { current?: unknown; dependencies?: unknown[]; cleanup?: () => void; callback?: unknown };
  const instances = new Map<string, Slot[]>(); let slots: Slot[] = []; let cursor = 0;
  const blockerOwners = new Set<string>(); let instanceName = '';
  const render = (name: string, callback: () => unknown) => {
    const previous = { slots, cursor, instanceName }; slots = instances.get(name) ?? []; instances.set(name, slots); cursor = 0; instanceName = name;
    try { return callback(); } finally { ({ slots, cursor, instanceName } = previous); }
  };
  const unmount = (name: string) => { instances.get(name)?.forEach(slot => slot.cleanup?.()); instances.delete(name); };
  let predicate: (transition: { currentLocation: Location; nextLocation: Location }) => boolean;
  let consent = false; let confirmations = 0; let proceeded = 0; let reset = 0;
  const prompts: string[] = [];
  let blocker = { state: 'unblocked', proceed: () => proceeded++, reset: () => reset++ };
  const react = {
    createContext: (value: unknown) => ({ value, Provider: 'GuardProvider' }),
    createElement: (type: unknown, props: Record<string, unknown>, children?: unknown): unknown => {
      if (typeof type === 'function') return render('host', () => type(props));
      context.value = props.value; return children;
    },
    useContext: () => context.value,
    useCallback: (callback: unknown, dependencies: unknown[]) => {
      const index = cursor++, previous = slots[index];
      if (previous?.dependencies && dependencies.every((value, offset) => Object.is(value, previous.dependencies![offset]))) return previous.callback;
      slots[index] = { dependencies, callback }; return callback;
    },
    useRef: (value: unknown) => slots[cursor++] ?? (slots[cursor - 1] = { current: value }),
    useEffect: (effect: () => void | (() => void), dependencies: unknown[]) => {
      const index = cursor++, previous = slots[index];
      if (previous?.dependencies && dependencies.every((value, offset) => Object.is(value, previous.dependencies![offset]))) return;
      previous?.cleanup?.(); const cleanup = effect(); slots[index] = { dependencies, cleanup: cleanup || undefined };
    },
  };
  const context: { value: unknown } = { value: null };
  class Element { constructor(public anchor: unknown) {} closest() { return this.anchor; } }
  const window = { location: { href: 'https://site.test/admin/customiser?section=composition&subsection=parts' },
    confirm: (message: string) => { confirmations++; prompts.push(message); return consent; },
    addEventListener: (name: string, callback: (event: TestEvent) => void) => listeners.set(name, callback),
    removeEventListener: (name: string) => listeners.delete(name) };
  const document = { addEventListener: window.addEventListener, removeEventListener: window.removeEventListener };
  const loaded = { exports: {} as { UnsavedChangesProvider: (props: { children: unknown }) => unknown; useUnsavedChanges: (enabled: boolean | (() => boolean), message?: string, includeSearchChanges?: boolean) => void } };
  const compiled = ts.transpileModule(await readFile(sourceURL, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, { window, document, Element, URL,
    setTimeout: (callback: () => void) => { timers.set(++timerId, callback); return timerId; }, clearTimeout: (id: number) => timers.delete(id) });
  execute((name: string) => name === 'react' ? react : name === 'react-router' ? { useBlocker: (callback: typeof predicate) => { blockerOwners.add(instanceName); predicate = callback; return blocker; } } : assert.fail(name), loaded, loaded.exports);
  const provider = () => { context.value = null; render('provider', () => loaded.exports.UnsavedChangesProvider({ children: null })); };
  const guard = (name: string, enabled: boolean | (() => boolean), includeSearchChanges = true, message = 'Discard draft?') => render(name, () => loaded.exports.useUnsavedChanges(enabled, message, includeSearchChanges));
  provider();
  return {
    mount(enabled: boolean | (() => boolean), includeSearchChanges?: boolean) { guard('default', enabled, includeSearchChanges); provider(); },
    guard, unmount, provider, prompts, blockerOwners,
    nestedProvider() { return render('nested-provider', () => loaded.exports.UnsavedChangesProvider({ children: 'Nested children' })); },
    settle() { provider(); },
    transition(state = 'blocked') { blocker = { ...blocker, state }; },
    blocked(next: Location) { return predicate!({ currentLocation: { pathname: '/admin/customiser', search: '?section=composition&subsection=parts' }, nextLocation: next }); },
    confirm(value: boolean) { consent = value; }, get blocker() { return blocker; },
    counts: () => ({ confirmations, proceeded, reset }),
    unload() { const event = { prevented: false, returnValue: undefined as string | undefined, preventDefault() { this.prevented = true; } }; listeners.get('beforeunload')?.(event); return event; },
    link(href: string, extra = {}, target = '', download = false) {
      const event = { target: new Element({ href, target, hasAttribute: () => download }), defaultPrevented: false,
        button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, prevented: false, stopped: false,
        preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra };
      listeners.get('click')?.(event); return event;
    },
    nextTask() { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); },
    cleanup() { [...instances.keys()].forEach(unmount); }, listeners, timers,
  };
}

test('dirty internal Customiser sections and history stay usable while leaving the path remains protected', async () => {
  const f = await fixture(); f.mount(true, false);
  for (const search of ['', '?section=composition', '?section=composition&subsection=responsive', '?section=composition&subsection=header.primary']) {
    assert.equal(f.blocked({ pathname: '/admin/customiser', search }), false);
    assert.equal(f.link(`https://site.test/admin/customiser${search}`).prevented, false);
  }
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true);
  assert.equal(f.unload().prevented, true);
  assert.equal(f.counts().confirmations, 0);
  f.cleanup(); assert.equal(f.listeners.size, 0);
});

test('a confirmed link approves only its exact destination during its own event task', async () => {
  const f = await fixture(); f.mount(true); f.confirm(true);
  f.link('https://site.test/admin/pages');
  assert.equal(f.blocked({ pathname: '/admin/posts', search: '' }), true, 'A different Router destination still needs protection');
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true, 'A mismatched transition consumes the approval');
  f.link('https://site.test/admin/pages'); f.nextTask();
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true, 'A cancelled link does not approve a later navigation');
  f.link('https://site.test/admin/pages'); f.mount(true);
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), false, 'Rerendering retains the approval for the current link');
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true, 'The same approval cannot be replayed');
  f.link('https://other.test/admin/pages');
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true, 'External approval does not bypass same-origin Router protection');
  f.cleanup();
});

test('confirmed native links do not repeat the prompt at unload, while later refresh remains protected', async () => {
  const f = await fixture(); f.mount(true); f.confirm(true);
  for (const href of ['https://site.test/admin/pages', 'https://other.test/']) {
    f.link(href);
    assert.equal(f.unload().prevented, false);
    assert.equal(f.unload().prevented, true, 'Native navigation approval can only be used once');
  }
  f.link('https://site.test/admin/pages'); f.nextTask();
  assert.equal(f.unload().prevented, true, 'A later refresh is not an approved link navigation');
  assert.equal(f.counts().confirmations, 3);
  f.cleanup();
});

test('new browsing contexts, downloads and non-navigation links preserve the current draft without prompting', async () => {
  const f = await fixture(); f.mount(true);
  for (const target of ['_blank', 'preview']) assert.equal(f.link('https://other.test/', {}, target).prevented, false);
  assert.equal(f.link('https://other.test/file', {}, '', true).prevented, false);
  assert.equal(f.link('mailto:admin@site.test').prevented, false);
  assert.equal(f.link('https://site.test/admin/customiser?section=composition&subsection=parts#preview').prevented, false);
  assert.equal(f.counts().confirmations, 0);
  assert.equal(f.unload().prevented, true);
  f.cleanup();
});

test('default guards still protect search changes and honor cancel or confirm when the Router blocks', async () => {
  const f = await fixture(); f.mount(true);
  assert.equal(f.blocked({ pathname: '/admin/customiser', search: '?section=theme' }), true);
  f.transition(); f.mount(true);
  assert.deepEqual(f.counts(), { confirmations: 1, proceeded: 0, reset: 1 });
  f.confirm(true); f.transition(); f.mount(true);
  assert.deepEqual(f.counts(), { confirmations: 2, proceeded: 1, reset: 1 });
  f.cleanup();
});

test('search exclusion preserves external-link protection and reads the current dirty state', async () => {
  const f = await fixture(); let dirty = true; f.mount(() => dirty, false);
  const cancelled = f.link('https://other.test/'); assert.equal(cancelled.prevented, true); assert.equal(cancelled.stopped, true);
  f.confirm(true); assert.equal(f.link('https://other.test/').prevented, false);
  assert.equal(f.link('https://other.test/', { ctrlKey: true }).prevented, false);
  f.confirm(false);
  assert.equal(f.link('https://site.test/admin/pages').prevented, true, 'Same-origin links must stay protected when the Router does not surface its blocker');
  f.confirm(true);
  assert.equal(f.link('https://site.test/admin/pages').prevented, false);
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), false, 'A confirmed same-origin link may pass through the Router once');
  dirty = false;
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), false);
  assert.equal(f.unload().prevented, false);
  assert.equal(f.link('https://other.test/').prevented, false);
  f.cleanup(); assert.equal(f.listeners.size, 0);
});

test('one shared blocker protects simultaneous parent and child drafts in either registration order', async () => {
  for (const order of [['parent', 'child'], ['child', 'parent']]) {
    const f = await fixture(); let parentDirty = true, childDirty = false;
    for (const name of order) f.guard(name!, () => name === 'parent' ? parentDirty : childDirty, true, `Discard ${name}?`);
    assert.equal(f.blockerOwners.size, 1);
    assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true, 'An empty child cannot mask its dirty Page');
    f.transition(); f.settle(); assert.equal(f.counts().reset, 1); assert.equal(f.prompts.at(-1), 'Discard parent?');
    parentDirty = false; childDirty = true;
    assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true, 'A clean Page cannot mask its dirty child');
    f.confirm(true); f.transition(); f.settle(); assert.equal(f.counts().proceeded, 1); assert.equal(f.prompts.at(-1), 'Discard child?');
    parentDirty = true;
    assert.equal(f.link('https://site.test/admin/pages').prevented, false);
    assert.match(f.prompts.at(-1)!, /Discard parent\?/); assert.match(f.prompts.at(-1)!, /Discard child\?/);
    assert.equal(f.counts().confirmations, 3, 'Both dirty guards share one link prompt');
    assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), false, 'The approved link does not repeat its prompt');
    f.cleanup(); assert.equal(f.listeners.size, 0); assert.equal(f.timers.size, 0);
  }
});

test('guard updates, search policies and child unmount retain the other mounted guards', async () => {
  const f = await fixture(); f.guard('parent', true, false, 'Parent'); f.guard('child', true, true, 'Child');
  assert.equal(f.blocked({ pathname: '/admin/customiser', search: '?section=theme' }), true);
  f.transition(); f.settle(); assert.equal(f.prompts.at(-1), 'Child');
  f.guard('child', false, true, 'Updated child');
  assert.equal(f.blocked({ pathname: '/admin/customiser', search: '?section=theme' }), false);
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true);
  f.unmount('parent');
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), false);
  assert.equal(f.unload().prevented, false);
  f.guard('child', true, true, 'Updated child');
  assert.equal(f.unload().prevented, true);
  f.unmount('child'); assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), false);
  f.cleanup();
});

test('native links aggregate drafts once, expire approvals, and nested providers reuse the host', async () => {
  const f = await fixture(); f.guard('parent', true, true, 'Same prompt'); f.guard('child', true, true, 'Same prompt');
  assert.equal(f.nestedProvider(), 'Nested children'); assert.equal(f.blockerOwners.size, 1);
  const cancelled = f.link('https://other.test/'); assert.equal(cancelled.prevented, true); assert.equal(cancelled.stopped, true);
  assert.equal(f.prompts.at(-1), 'Same prompt', 'Identical draft messages are deduplicated');
  f.confirm(true); f.link('https://other.test/');
  assert.equal(f.unload().prevented, false); assert.equal(f.unload().prevented, true);
  f.link('https://other.test/'); f.nextTask(); assert.equal(f.unload().prevented, true);
  f.link('https://other.test/'); assert.equal(f.timers.size, 1); f.cleanup(); assert.equal(f.timers.size, 0);
});

test('a draft cleared or unmounted before the blocked transition settles proceeds without stale prompts', async () => {
  const f = await fixture(); f.guard('child', true);
  assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true);
  f.unmount('child'); f.transition(); f.settle(); f.settle();
  assert.deepEqual(f.counts(), { confirmations: 0, proceeded: 1, reset: 0 });
  f.guard('child', true); assert.equal(f.blocked({ pathname: '/admin/pages', search: '' }), true);
  f.guard('child', false); f.transition(); f.settle();
  assert.deepEqual(f.counts(), { confirmations: 0, proceeded: 2, reset: 0 });
  f.cleanup();
});

test('the single host is mounted inside the shared data-router layout in client and SSR', async () => {
  const providers = await readFile(new URL('../../app/providers.tsx', import.meta.url), 'utf8');
  const routes = await readFile(new URL('../../router.tsx', import.meta.url), 'utf8');
  const server = await readFile(new URL('../../entry-server.tsx', import.meta.url), 'utf8');
  assert.equal((providers.match(/<UnsavedChangesProvider>/gu) ?? []).length, 1);
  assert.match(routes, /element: <RootLayout/u); assert.match(routes, /createBrowserRouter\(routes/u);
  assert.match(server, /createStaticRouter\(handler.dataRoutes, context\)/u); assert.match(server, /<StaticRouterProvider router=\{router\}/u);
});

test('the shared host and a registered editor render in the real SSR static data router without browser globals', async () => {
  const [react, router, { renderToStaticMarkup }] = await Promise.all([import('react'), import('react-router'), import('react-dom/server')]);
  const loaded = { exports: {} as { UnsavedChangesProvider: ComponentType<{ children: ReactNode }>; useUnsavedChanges: (enabled: boolean) => void } };
  const compiled = ts.transpileModule(await readFile(sourceURL, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, {});
  execute((name: string) => name === 'react' ? react : name === 'react-router' ? router : assert.fail(name), loaded, loaded.exports);
  function Editor() { loaded.exports.useUnsavedChanges(true); return react.createElement('p', null, 'Guarded editor'); }
  const handler = router.createStaticHandler([{ path: '/', element: react.createElement(loaded.exports.UnsavedChangesProvider, { children: react.createElement(Editor) }) }]);
  const context = await handler.query(new Request('https://site.test/'));
  assert.ok(!(context instanceof Response));
  const staticRouter = router.createStaticRouter(handler.dataRoutes, context);
  assert.match(renderToStaticMarkup(react.createElement(router.StaticRouterProvider, { router: staticRouter, context, hydrate: false })), /Guarded editor/u);
});
