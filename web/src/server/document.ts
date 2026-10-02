import type { ApiInfo } from '@platform/api-client';

export function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function serializedBootstrap(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

export function htmlDocument(input: { html: string; bootstrap: unknown; site: ApiInfo; locale?: string; assetTags: string }): string {
  const { site } = input;
  const icon = `<link rel="icon" href="${site.site_icon_url ? escapeHtml(site.site_icon_url) : 'data:,'}">`;
  return `<!doctype html><html lang="${escapeHtml(input.locale ?? site.primary_locale)}" class="h-full antialiased" data-scroll-behavior="smooth"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(site.site_name)}</title><meta name="description" content="${escapeHtml(site.site_name)}, part of ${escapeHtml(site.network_name)}.">${site.search_engine_visibility ? '' : '<meta name="robots" content="noindex,nofollow">'}${icon}${input.assetTags}</head><body class="flex min-h-screen flex-col overflow-x-hidden"><div id="root" class="flex-1 w-full flex flex-col">${input.html}</div><script type="application/json" id="platform-bootstrap">${serializedBootstrap(input.bootstrap)}</script></body></html>`;
}
