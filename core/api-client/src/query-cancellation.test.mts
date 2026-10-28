import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider, QueryObserver, type QueryObserverOptions } from '@tanstack/react-query';
import { ApiError, queryKeys, useActiveLanguages, useAdminTerm, useAdminTerms, useSiteSettings, useApiInfo, useAuthSession, useAdminEnvironment } from './index.ts';

type Family = 'list' | 'detail' | 'settings' | 'languages';
const families: Family[] = ['list', 'detail', 'settings', 'languages'];
const term = { id: '1', network_id: '2', inherited: false, translation_group_id: '1', taxonomy: 'category',
  locale: 'en', name: 'Example', slug: 'example', sort_order: 0, status: 'active', post_count: 0,
  created_at: '2026-10-11T00:00:00Z', updated_at: '2026-10-11T00:00:00Z', revision: 'a'.repeat(43) };

function payload(family: Family, identity = 'initial'): unknown {
  if (family === 'list') return { items: [{ ...term, name: identity }], page: { limit: 50, offset: 0, total: 1 } };
  if (family === 'detail') return { ...term, id: identity === 'initial' ? '1' : '2', name: identity };
  if (family === 'languages') return [{ language_key: 'language-english', locale: 'en', name: identity, flag_emoji: '🇬🇧', path_segment: 'en' }];
  if (family === 'settings') {
    const revision = 'a'.repeat(43);
    const design = { logo_asset_id: null, primary_color: '#111111', secondary_color: '#222222', accent_color: '#333333',
      background_color: '#FFFFFF', surface_color: '#F8F8F8', text_color: '#111111', muted_text_color: '#666666',
      border_color: '#DDDDDD', link_color: '#0000EE', focus_color: '#0000EE', success_color: '#008000',
      warning_color: '#AA6600', danger_color: '#CC0000', body_font: 'system', heading_font: 'system', base_font_size: 16,
      heading_scale: 1.25, body_line_height: 1.5, heading_weight: 700, letter_spacing: 0, spacing_scale: 1,
      page_gutter: 24, section_gap: 32, component_gap: 16, card_padding: 16, content_width: 1200, wide_content_width: 1600,
      header_height: 64, navigation_width: 240, control_radius: 4, card_radius: 4, border_width: 1, shadow_preset: 'subtle',
      control_height: 44, button_size: 'md', icon_size: 20, input_density: 'comfortable', focus_ring_width: 2,
      card_treatment: 'bordered', navigation_treatment: 'plain', field_treatment: 'outline', button_treatment: 'solid',
      motion_preset: 'standard', transition_duration: 150 };
    return { site_title: identity === 'initial' ? 'Example' : identity, tagline: '', administration_email: '', phone: '', status: 'public', primary_locale: 'en',
      language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null, icon_url: null, browser_locale_fallback: true,
      design_system: design, design_system_defaults: design, design_system_overrides: Object.fromEntries(Object.keys(design).map(key => [key, null])),
      design_system_sources: {}, design_system_is_network_default: true,
      presentation: { tagline: '', homepage_mode: 'latest_posts', homepage_post_id: null, homepage_post: null, cover_asset_id: null, cover_url: null,
        posts_post_id: null, posts_post: null, privacy_policy_post_id: null, privacy_policy_post: null, posts_per_page: 10,
        archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' }, navigation_items: [], widgets: [], active_plugin_keys: [], revision },
      behavior: { time_format: 'g:i a', week_starts_on: 0, default_post_category_term_id: null, default_post_format: 'standard',
        posts_per_page: 10, search_engine_visibility: true, comments_enabled: true, comment_thread_depth: 3, revision } };
  }
}

// Capture the real public hooks' options; observers below own their actual subscription lifecycle.
function optionsFor(client: QueryClient, family: Family, identity = 'initial', retry = 0): QueryObserverOptions<unknown, Error> {
  const options = { retry, retryDelay: 0 };
  const probes = {
    list: function ListProbe() { useAdminTerms({ taxonomy: 'category', locale: 'en', search: identity }, options); return null; },
    detail: function DetailProbe() { useAdminTerm(identity === 'initial' ? '1' : '2', options); return null; },
    settings: function SettingsProbe() { useSiteSettings(options); return null; },
    languages: function LanguagesProbe() { useActiveLanguages(options); return null; },
  };
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(probes[family])));
  const queryKey = family === 'list' ? queryKeys.adminTermList({ taxonomy: 'category', locale: 'en', search: identity })
    : family === 'detail' ? queryKeys.adminTerm(identity === 'initial' ? '1' : '2')
      : family === 'settings' ? queryKeys.siteSettings : queryKeys.activeLanguages;
  const query = client.getQueryCache().find({ queryKey, exact: true });
  assert.ok(query, 'The owning hook must register its query.');
  return { ...query.options, queryKey: query.queryKey };
}

async function until(predicate: () => boolean): Promise<void> {
  const deadline = performance.now() + 1_000;
  while (!predicate()) {
    assert.ok(performance.now() < deadline, 'Query lifecycle did not settle within one second.');
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function controlledFetch(t: TestContext) {
  const calls: Array<{ path: string; signal: AbortSignal; resolve: (response: Response) => void; reject: (error: Error) => void }> = [];
  t.mock.method(globalThis, 'fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    assert.ok(signal, 'The public query must pass its cancellation signal to transport.');
    return new Promise<Response>((resolve, reject) => { calls.push({ path: String(input), signal, resolve, reject }); });
  });
  return calls;
}

function lateResponse(value: unknown, cancelled: () => void): Response {
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new TextEncoder().encode(JSON.stringify(value))); },
    cancel: cancelled,
  }), { headers: { 'content-type': 'application/json' } });
}

test('tenant and authentication boundary hooks cancel their transport when the owning cache retires', async (t) => {
  const calls = controlledFetch(t);
  const probes = [
    { key: queryKeys.info, Component: function InfoProbe() { useApiInfo(); return null; } },
    { key: queryKeys.session, Component: function SessionProbe() { useAuthSession(); return null; } },
    { key: queryKeys.adminEnvironment, Component: function EnvironmentProbe() { useAdminEnvironment(); return null; } },
  ];
  for (const [index, probe] of probes.entries()) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    try {
      renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(probe.Component)));
      const query = client.getQueryCache().find({ queryKey: probe.key, exact: true }); assert.ok(query);
      const cancelled = assert.rejects(query.fetch());
      await until(() => calls.length === index + 1);
      client.clear();
      assert.equal(calls[index]!.signal.aborted, true);
      calls[index]!.resolve(Response.json({})); await cancelled;
      assert.equal(client.getQueryCache().getAll().length, 0);
    } finally { calls[index]?.resolve(Response.json({})); client.clear(); }
  }
});

test('pilot reads and active languages finish normally and abort late transport after the last observer unmounts', { timeout: 10_000 }, async (t) => {
  const calls = controlledFetch(t);
  for (const family of families) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const options = optionsFor(client, family);
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      calls[first].resolve(Response.json(payload(family)));
      await until(() => observer.getCurrentResult().isSuccess);
      assert.deepEqual(client.getQueryData(options.queryKey!), payload(family));
      assert.equal(calls[first].signal.aborted, false);
      const pending = observer.refetch();
      await until(() => calls.length === first + 2);
      unsubscribe();
      await until(() => calls[first + 1].signal.aborted);
      await pending;
      let cancelled = false;
      calls[first + 1].resolve(lateResponse(payload(family, 'late'), () => { cancelled = true; }));
      await until(() => cancelled);
      assert.deepEqual(client.getQueryData(options.queryKey!), payload(family));
      assert.equal(client.getQueryState(options.queryKey!)?.fetchStatus, 'idle');
      assert.equal(calls.length, first + 2);
    } finally { unsubscribe(); observer.destroy(); client.clear(); }
  }
});

test('changed Terms list/detail identity cancels the former query and only publishes the current key', { timeout: 5_000 }, async (t) => {
  const calls = controlledFetch(t);
  for (const family of ['list', 'detail'] as const) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const original = optionsFor(client, family);
    const observer = new QueryObserver(client, original);
    const unsubscribe = observer.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      const current = optionsFor(client, family, 'current');
      observer.setOptions(current);
      await until(() => calls.length === first + 2 && calls[first].signal.aborted);
      assert.notEqual(calls[first].path, calls[first + 1].path);
      calls[first + 1].resolve(Response.json(payload(family, 'current')));
      await until(() => observer.getCurrentResult().isSuccess);
      let cancelled = false;
      calls[first].resolve(lateResponse(payload(family, 'late'), () => { cancelled = true; }));
      await until(() => cancelled);
      assert.equal(client.getQueryData(original.queryKey!), undefined);
      assert.deepEqual(client.getQueryData(current.queryKey!), payload(family, 'current'));
      assert.deepEqual(observer.getCurrentResult().data, payload(family, 'current'));
      assert.equal(calls[first + 1].signal.aborted, false);
      assert.equal(calls.length, first + 2);
    } finally { unsubscribe(); observer.destroy(); client.clear(); }
  }
});

test('explicit query cancellation settles ignored transports and permits a clean retry without late publication', { timeout: 10_000 }, async (t) => {
  const calls = controlledFetch(t);
  for (const family of families) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const options = optionsFor(client, family);
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      assert.equal(calls[first].signal.aborted, true);
      assert.equal(client.getQueryState(options.queryKey!)?.fetchStatus, 'idle');
      assert.equal(client.getQueryData(options.queryKey!), undefined);
      const retry = observer.refetch();
      await until(() => calls.length === first + 2);
      calls[first + 1].resolve(Response.json(payload(family, 'retry')));
      await retry;
      let cancelled = false;
      calls[first].resolve(lateResponse(payload(family, 'late'), () => { cancelled = true; }));
      await until(() => cancelled);
      assert.deepEqual(observer.getCurrentResult().data, payload(family, 'retry'));
      assert.equal(calls[first + 1].signal.aborted, false);
      assert.equal(calls.length, first + 2);
    } finally { unsubscribe(); observer.destroy(); client.clear(); }
  }
});

test('cancelled response readers release their locks and leave explicit retry usable', { timeout: 10_000 }, async (t) => {
  const calls = controlledFetch(t);
  for (const family of families) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const options = optionsFor(client, family);
    const observer = new QueryObserver(client, options);
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
    const unsubscribe = observer.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      calls[first].resolve(new Response(body, { headers: { 'content-type': 'application/json' } }));
      await until(() => body.locked);
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      await until(() => cancelled && !body.locked);
      assert.equal(client.getQueryData(options.queryKey!), undefined);
      const retry = observer.refetch();
      await until(() => calls.length === first + 2);
      calls[first + 1].resolve(Response.json(payload(family, 'retry')));
      await retry;
      assert.deepEqual(observer.getCurrentResult().data, payload(family, 'retry'));
    } finally { unsubscribe(); observer.destroy(); client.clear(); }
  }
});

test('shared readers retain their transport until the final observer leaves', { timeout: 10_000 }, async (t) => {
  const calls = controlledFetch(t);
  for (const family of families) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const options = optionsFor(client, family);
    const firstObserver = new QueryObserver(client, options);
    const secondObserver = new QueryObserver(client, options);
    const unsubscribeFirst = firstObserver.subscribe(() => {});
    const unsubscribeSecond = secondObserver.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      unsubscribeFirst();
      assert.equal(calls[first].signal.aborted, false);
      calls[first].resolve(Response.json(payload(family)));
      await until(() => secondObserver.getCurrentResult().isSuccess);
      assert.deepEqual(secondObserver.getCurrentResult().data, payload(family));
      assert.equal(calls.length, first + 1);
    } finally { unsubscribeFirst(); unsubscribeSecond(); firstObserver.destroy(); secondObserver.destroy(); client.clear(); }
  }
});

test('denied, unavailable, malformed and offline reads preserve safe failures and require explicit retry when retry is disabled', { timeout: 10_000 }, async (t) => {
  const calls = controlledFetch(t);
  const failures = [
    { response: () => Response.json({ error: { code: 'authentication_required', message: 'Sign in.' } }, { status: 401 }), code: 'authentication_required', status: 401 },
    { response: () => Response.json({ error: { code: 'admin_unavailable', message: 'Try again.' } }, { status: 503 }), code: 'admin_unavailable', status: 503 },
    { response: () => new Response('{broken', { headers: { 'content-type': 'application/json' } }), code: 'invalid_response', status: 0 },
    { code: 'network_unavailable', status: 0 },
  ];
  for (const family of families) for (const failure of failures.filter((failure) => !(family === 'languages' && failure.status === 401))) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const options = optionsFor(client, family);
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      if (failure.response) calls[first].resolve(failure.response());
      else calls[first].reject(new TypeError('offline fixture detail'));
      await until(() => observer.getCurrentResult().isError);
      const error = observer.getCurrentResult().error;
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, failure.code);
      assert.equal(error.status, failure.status);
      assert.doesNotMatch(error.message, /broken|fixture/u);
      assert.equal(client.getQueryData(options.queryKey!), undefined);
      assert.equal(calls.length, first + 1);
      const retry = observer.refetch();
      await until(() => calls.length === first + 2);
      calls[first + 1].resolve(Response.json(payload(family, 'retry')));
      await retry;
      assert.deepEqual(observer.getCurrentResult().data, payload(family, 'retry'));
      assert.equal(observer.getCurrentResult().error, null);
      assert.equal(calls.length, first + 2);
    } finally { unsubscribe(); observer.destroy(); client.clear(); }
  }
});

test('safe read retries consume fresh signals and cancelled retry attempts do not resume in the background', { timeout: 10_000 }, async (t) => {
  const calls = controlledFetch(t);
  for (const family of families) {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const options = optionsFor(client, family, 'initial', 1);
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});
    try {
      const first = calls.length;
      await until(() => calls.length === first + 1);
      calls[first].reject(new TypeError('offline'));
      await until(() => calls.length === first + 2);
      assert.equal(calls[first].signal.aborted, true);
      assert.equal(calls[first + 1].signal.aborted, false);
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      assert.equal(calls[first + 1].signal.aborted, true);
      let cancelled = false;
      calls[first + 1].resolve(lateResponse(payload(family, 'late'), () => { cancelled = true; }));
      await until(() => cancelled);
      assert.equal(client.getQueryData(options.queryKey!), undefined);
      assert.equal(calls.length, first + 2);
      const retry = observer.refetch();
      await until(() => calls.length === first + 3);
      calls[first + 2].resolve(Response.json(payload(family, 'retry')));
      await retry;
      assert.deepEqual(observer.getCurrentResult().data, payload(family, 'retry'));
      assert.equal(observer.getCurrentResult().error, null);
      assert.equal(calls.length, first + 3);
    } finally { unsubscribe(); observer.destroy(); client.clear(); }
  }
});
