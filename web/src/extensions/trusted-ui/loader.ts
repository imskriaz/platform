import type { PluginApplicationDescriptor } from '@platform/api-client';
import { PLUGIN_UI_MAX_ATTEMPTS, PLUGIN_UI_MAX_BYTES, PLUGIN_UI_MAX_GENERATIONS, PLUGIN_UI_MAX_SCREENS, PLUGIN_UI_SDK_VERSION, PLUGIN_UI_TIMEOUT_MS } from '@platform/extensions';

type UiDescriptor = NonNullable<PluginApplicationDescriptor['ui']>;
type CacheEntry = { attempts: number; consumers: number; controller?: AbortController; promise?: Promise<unknown> };

/** Native modules remain browser-owned; bound lifetime generations instead of pretending to unload them. */
export function createPluginUiLoader(dependencies: { fetch: typeof fetch; importModule(url: string): Promise<unknown>; createUrl(blob: Blob): string; revokeUrl(url: string): void; digest(bytes: Uint8Array): Promise<string>; origin(): string }) {
  const generations = new Map<string, CacheEntry>();
  return {
    async load(owner: string, ui: UiDescriptor, signal: AbortSignal): Promise<unknown> {
      if (signal.aborted) throw signal.reason ?? new Error('The Plugin UI request was cancelled.');
      validateUiDescriptor(owner, ui, dependencies.origin());
      const key = `${owner}:${ui.generation}:${ui.sha256}`;
      let entry = generations.get(key);
      if (!entry) {
        if (generations.size >= PLUGIN_UI_MAX_GENERATIONS) throw new Error('Reload the page to release old Plugin UI generations.');
        entry = { attempts: 0, consumers: 0 }; generations.set(key, entry);
      }
      if (!entry.promise) {
        if (entry.attempts >= PLUGIN_UI_MAX_ATTEMPTS) throw new Error('Reload the page to retry the Plugin UI.');
        entry.attempts++;
        const active = entry;
        const controller = new AbortController(); active.controller = controller;
        active.promise = withCancellation(fetchModule(ui, controller), controller.signal).catch((error: unknown) => { active.promise = undefined; throw error; }).finally(() => { active.controller = undefined; });
      }
      entry.consumers++;
      try { return await withCancellation(entry.promise!, signal); }
      finally { entry.consumers--; if (entry.consumers === 0) entry.controller?.abort(new Error('The Plugin UI was revoked.')); }
    },
  };

  async function fetchModule(ui: UiDescriptor, controller: AbortController) {
    const timeout = setTimeout(() => controller.abort(new Error('The Plugin UI deadline expired.')), PLUGIN_UI_TIMEOUT_MS);
    let blobUrl: string | undefined;
    try {
      const response = await dependencies.fetch(ui.url, { credentials: 'same-origin', signal: controller.signal, headers: { 'X-Platform-Site-Path': typeof window === 'undefined' ? '/' : window.location.pathname }, cache: 'no-store', redirect: 'error' });
      const cancelBody = () => { void response.body?.cancel().catch(() => undefined); };
      if (controller.signal.aborted) { cancelBody(); throw controller.signal.reason; }
      if (!response.ok) { cancelBody(); throw new Error(response.status === 409 ? 'The Plugin UI generation changed.' : 'The Plugin UI is unavailable.'); }
      const declared = response.headers.get('content-length');
      if (declared !== null && Number(declared) !== ui.bytes) { cancelBody(); throw new Error('The Plugin UI length is invalid.'); }
      if (!response.headers.get('content-type')?.startsWith('text/javascript') && !response.headers.get('content-type')?.startsWith('application/javascript')) { cancelBody(); throw new Error('The Plugin UI content type is invalid.'); }
      const reader = response.body?.getReader();
      if (!reader) throw new Error('The Plugin UI body is missing.');
      const chunks: Uint8Array[] = []; let size = 0;
      const abortRead = () => { void reader.cancel(controller.signal.reason).catch(() => undefined); };
      controller.signal.addEventListener('abort', abortRead, { once: true });
      try {
        while (true) {
          if (controller.signal.aborted) throw controller.signal.reason;
          const next = await reader.read(); if (next.done) break;
          size += next.value.byteLength;
          if (size > ui.bytes || size > PLUGIN_UI_MAX_BYTES) { void reader.cancel().catch(() => undefined); throw new Error('The Plugin UI size limit was exceeded.'); }
          chunks.push(next.value);
        }
      } finally { controller.signal.removeEventListener('abort', abortRead); reader.releaseLock(); }
      if (controller.signal.aborted) throw controller.signal.reason;
      if (size !== ui.bytes) throw new Error('The Plugin UI download is incomplete.');
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      if (await dependencies.digest(bytes) !== ui.sha256) throw new Error('The Plugin UI integrity check failed.');
      if (controller.signal.aborted) throw controller.signal.reason;
      blobUrl = dependencies.createUrl(new Blob([bytes], { type: 'text/javascript' }));
      return await withCancellation(dependencies.importModule(blobUrl), controller.signal);
    } finally { clearTimeout(timeout); if (blobUrl) dependencies.revokeUrl(blobUrl); }
  }
}

export function validateUiDescriptor(owner: string, ui: UiDescriptor, origin: string): void {
  const expected = `/api/v1/extensions/${encodeURIComponent(owner)}/ui/${ui.generation}/ui.mjs`;
  const url = new URL(ui.url, origin);
  if (!/^[a-z][a-z0-9-]{0,63}$/u.test(ui.text_domain) || ui.sdk_version !== PLUGIN_UI_SDK_VERSION || !/^[a-f0-9]{64}$/u.test(ui.generation) || !/^[a-f0-9]{64}$/u.test(ui.sha256)
    || !Number.isSafeInteger(ui.bytes) || ui.bytes < 1 || ui.bytes > PLUGIN_UI_MAX_BYTES
    || ui.url !== expected || url.origin !== origin || !ui.screens.length || new Set(ui.screens).size !== ui.screens.length
    || ui.screens.length > PLUGIN_UI_MAX_SCREENS || ui.screens.some((key) => !key.startsWith(`${owner}.`) || !/^[a-z][a-z0-9_]{0,47}$/u.test(key.slice(owner.length + 1)))) throw new Error('The Plugin UI descriptor is invalid.');
}

function withCancellation<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => { cleanup(); reject(signal.reason ?? new Error('The Plugin UI request was cancelled.')); };
    const cleanup = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    promise.then((result) => { cleanup(); resolve(result); }, (error: unknown) => { cleanup(); reject(error); });
  });
}

export const pluginUiLoader = createPluginUiLoader({
  fetch: (...args) => fetch(...args), importModule: (url) => import(/* @vite-ignore */ url),
  createUrl: (blob) => URL.createObjectURL(blob), revokeUrl: (url) => URL.revokeObjectURL(url),
  digest: async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map((value) => value.toString(16).padStart(2, '0')).join(''),
  origin: () => window.location.origin,
});
