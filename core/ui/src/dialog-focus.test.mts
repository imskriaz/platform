import assert from 'node:assert/strict';
import test from 'node:test';
import { createDialogFocusHandlers } from './dialog-focus.ts';

function fixture() {
  const document: { activeElement: Element | null; body: Element | null; defaultView: { HTMLElement: typeof FocusElement } } = {
    activeElement: null, body: null, defaultView: { HTMLElement: undefined! },
  };
  class FocusElement {
    ownerDocument = document;
    isConnected = true;
    disabled = false;
    inert = false;
    state = '';
    children: FocusElement[] = [];
    calls = 0;
    focus(options?: FocusOptions) { assert.deepEqual(options, { preventScroll: true }); this.calls++; document.activeElement = this as unknown as Element; }
    contains(target: unknown) { return target === this || this.children.includes(target as FocusElement); }
    getAttribute(name: string) { return name === 'data-state' ? this.state : null; }
    matches(selector: string) { assert.equal(selector, ':disabled'); return this.disabled; }
    closest(selector: string) { assert.equal(selector, '[inert]'); return this.inert ? this : null; }
  }
  // Each event is dispatched against its owning content, as in Radix FocusScope.
  const event = (target: FocusElement) => {
    const event = new Event('autofocus', { cancelable: true });
    Object.defineProperty(event, 'target', { value: target });
    return event;
  };
  document.defaultView.HTMLElement = FocusElement;
  const opener = new FocusElement();
  const content = new FocusElement();
  const inside = new FocusElement();
  const body = new FocusElement();
  document.body = body as unknown as Element;
  document.activeElement = opener as unknown as Element;
  content.children.push(inside); content.state = 'open';
  return { document, opener, content, inside, body, event, handlers: createDialogFocusHandlers() };
}

test('controlled dialog restores pre-autofocus opener on every close path and fresh reopen', () => {
  for (const closePath of ['escape', 'cancel', 'close', 'outside', 'controlled']) {
    const f = fixture();
    let customOpen = 0;
    f.handlers.open(f.event(f.content), () => { customOpen++; f.document.activeElement = f.inside as unknown as Element; });
    assert.equal(customOpen, 1, closePath);
    f.content.isConnected = false; f.document.activeElement = f.body as unknown as Element;
    const closed = f.event(f.content); f.handlers.close(closed, undefined, true);
    assert.equal(f.document.activeElement, f.opener); assert.equal(closed.defaultPrevented, true);
    f.document.activeElement = f.inside as unknown as Element; f.content.children = [];
    f.handlers.open(f.event(f.content)); f.document.activeElement = f.body as unknown as Element;
    f.handlers.close(f.event(f.content), undefined, true); assert.equal(f.document.activeElement, f.inside);
  }
});

test('custom close cancellation remains authoritative; observing handlers retain default restoration', () => {
  const f = fixture(); f.handlers.open(f.event(f.content)); f.content.isConnected = false;
  const cancelled = f.event(f.content);
  f.handlers.close(cancelled, (event) => { f.document.activeElement = f.inside as unknown as Element; event.preventDefault(); }, true);
  assert.equal(f.opener.calls, 0); assert.equal(f.document.activeElement, f.inside);
  let observed = false;
  f.handlers.close(f.event(f.content), () => { observed = true; }, true);
  assert.equal(observed, true); assert.equal(f.document.activeElement, f.opener);
});

test('removed, disabled, inert, body or unfocusable opener leaves Radix fallback available', () => {
  for (const unavailable of ['removed', 'disabled', 'inert', 'body', 'unfocusable']) {
    const f = fixture();
    if (unavailable === 'body') f.document.activeElement = f.body as unknown as Element;
    f.handlers.open(f.event(f.content)); f.content.isConnected = false;
    if (unavailable === 'removed') f.opener.isConnected = false;
    if (unavailable === 'disabled') f.opener.disabled = true;
    if (unavailable === 'inert') f.opener.inert = true;
    if (unavailable === 'unfocusable') f.opener.focus = () => {};
    f.document.activeElement = f.body as unknown as Element;
    const closed = f.event(f.content); f.handlers.close(closed, undefined, true);
    assert.equal(closed.defaultPrevented, false, unavailable); assert.equal(f.document.activeElement, f.body);
  }
});

test('Strict Mode cleanup and a later modal do not steal focus or overwrite captured opener', () => {
  const f = fixture(); f.handlers.open(f.event(f.content));
  f.document.activeElement = f.inside as unknown as Element;
  const replayClose = f.event(f.content); f.handlers.close(replayClose, undefined, true);
  assert.equal(replayClose.defaultPrevented, true); assert.equal(f.opener.calls, 0);
  f.handlers.open(f.event(f.content));
  f.content.isConnected = false; f.content.children = [];
  const supersededClose = f.event(f.content); f.handlers.close(supersededClose, undefined, true);
  assert.equal(supersededClose.defaultPrevented, true); assert.equal(f.opener.calls, 0);
  f.document.activeElement = f.body as unknown as Element;
  f.handlers.close(f.event(f.content), undefined, true); assert.equal(f.document.activeElement, f.opener);
});

test('nonmodal dialog delegates close autofocus unchanged, including custom cancellation', () => {
  const f = fixture(); f.handlers.open(f.event(f.content)); f.content.isConnected = false;
  f.document.activeElement = f.body as unknown as Element;
  const closed = f.event(f.content); let observed = false;
  f.handlers.close(closed, () => { observed = true; }, false);
  assert.equal(observed, true); assert.equal(closed.defaultPrevented, false); assert.equal(f.opener.calls, 0);
  f.handlers.close(closed, (event) => event.preventDefault(), false);
  assert.equal(closed.defaultPrevented, true); assert.equal(f.opener.calls, 0);
});
