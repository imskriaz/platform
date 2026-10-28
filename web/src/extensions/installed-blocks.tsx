import { createElement, Fragment, lazy, Suspense, type ReactNode } from 'react';
import { useAdminBlockPattern, type BlockTypeDefinition } from '@platform/api-client';
import { validateBlockTreeResponse } from '@platform/api-client/block-tree';
import { parsePluginBlocks, validatePluginValues } from '@platform/extensions';
import { ErrorState, LoadingState, MAX_BLOCK_THEME_RENDERERS, createBlockThemeRegistry, createTemplateRegistry, type BlockThemeDefinition, type BlockRendererProps, type SiteThemeDefinition } from '@platform/ui';
import { isSafeThemeUrl } from '@platform/ui/theme-url';
import { createBlockResourceRenderers, formInputBindings } from './BlockResourceRenderers';

const PageFormBlock = lazy(() => import('@platform/forms/browser/PageFormBlock'));

/** Installed templates are data. The host owns typed content, visibility and React slots. */
export function createInstalledBlockTheme(base: BlockThemeDefinition, definitions: readonly BlockTypeDefinition[], unavailable?: ReactNode, siteHref: (path: string) => string = (path) => path, translate: (message: string) => string = (message) => message, resourceTheme?: Pick<SiteThemeDefinition, 'Card' | 'Collection'>): BlockThemeDefinition {
  const renderers = base.renderers.map((renderer) => {
    if (renderer.block_type === 'core.form') {
      const Form = (props: BlockRendererProps) => createElement(Suspense, { fallback: props.children }, createElement(PageFormBlock, { ...props, inputBindings: props.context.tree ? formInputBindings(props.context.tree, props.block.client_id, props.context.viewport) : [] }));
      return { ...renderer, render: base.decorateRenderer?.('core.form', Form) ?? Form };
    }
    if (renderer.block_type !== 'core.image' && renderer.block_type !== 'core.button') return renderer;
    const Renderer = renderer.render;
    const SiteRenderer = ({ block, ...props }: BlockRendererProps) => {
      const content = { ...block.content };
      for (const key of renderer.block_type === 'core.image' ? ['src', 'url'] : ['href']) {
        if (typeof content[key] === 'string' && isSafeThemeUrl(content[key])) content[key] = siteHref(content[key]);
      }
      return createElement(Renderer, { ...props, block: { ...block, content } });
    };
    return { ...renderer, render: SiteRenderer };
  });
  if (resourceTheme) {
    const resources = createBlockResourceRenderers({ theme: resourceTheme, siteHref, translate });
    for (const resource of resources) {
      const index = renderers.findIndex((renderer) => renderer.block_type === resource.block_type);
      if (index >= 0) renderers[index] = Object.freeze({ ...renderers[index], render: resource.render });
      else renderers.push(Object.freeze(resource));
    }
  }
  const known = new Set(renderers.map((renderer) => renderer.block_type));
  for (const definition of definitions) {
    const presentation = definition.presentation;
    if (!presentation) continue;
    if (known.has(definition.key) || renderers.length >= MAX_BLOCK_THEME_RENDERERS) throw new Error('The installed block registry is invalid.');
    if (!/^[1-9][0-9]{0,18}$/u.test(presentation.generation) || !/^[a-z][a-z0-9-]{0,63}$/u.test(presentation.text_domain)) throw new Error('The installed block generation is invalid.');
    const parsed = parsePluginBlocks({ sdkVersion: presentation.sdk_version,
      messages: [...new Set([definition.label, definition.category, ...presentation.fields.map((field) => field.label)])],
      definitions: [{ key: definition.key, label: definition.label, category: definition.category, icon: definition.icon, supports: definition.supports,
        fields: presentation.fields, defaults: presentation.defaults, templates: presentation.templates, entry: presentation.entry }],
    }, definition.owner).definitions[0]!;
    const templates = createTemplateRegistry({ templates: parsed.templates, slots: { children: 'required' } });
    const Renderer = ({ block, children, context }: BlockRendererProps) => {
      try {
        const content = validatePluginValues(parsed.fields, Object.fromEntries(parsed.fields.map((field) => [field.key, block.content[field.key]])));
        return templates.render(parsed.entry, { data: { content }, slots: { children } });
      } catch { return context.mode === 'public' ? null : createElement(Fragment, null, unavailable, children); }
    };
    known.add(definition.key);
    const render = base.decorateRenderer?.(definition.key, Renderer) ?? Renderer;
    renderers.push(Object.freeze({ key: `${base.key}.installed-${renderers.length}`, block_type: definition.key, render }));
  }
  const fragmentRegistry = createBlockThemeRegistry({ ...base, renderers: renderers.filter(renderer => renderer.block_type !== 'core.pattern') });
  function Pattern({ block, context }: BlockRendererProps) {
    const id = block.content.pattern_id;
    const valid = typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(id);
    const query = useAdminBlockPattern(context.postId ?? '', valid ? id : '', { enabled: context.mode === 'editor' && valid && Boolean(context.postId), retry: false });
    if (context.mode !== 'editor') return null;
    if (!valid || query.error) return createElement(ErrorState, { title: translate('Pattern unavailable'), onRetry: () => query.refetch() });
    if (!query.data) return createElement(LoadingState, { message: translate('Loading pattern…') });
    const pattern = query.data;
    if (pattern.id !== id || pattern.mode !== 'synced' || !pattern.published_revision || !pattern.published_blocks) return createElement('p', { role: 'status' }, translate('Publish this synchronized pattern before previewing it.'));
    const fragment = { post_id: context.postId!, revision: pattern.published_revision, blocks: pattern.published_blocks };
    try { validateBlockTreeResponse(fragment); if (fragment.blocks.some(node => node.block_type === 'core.pattern')) throw new Error(); }
    catch { return createElement('p', { role: 'alert' }, translate('Pattern unavailable')); }
    return createElement(Fragment, null, fragmentRegistry.render(fragment, context));
  }
  const patternIndex = renderers.findIndex(renderer => renderer.block_type === 'core.pattern');
  const patternRenderer = { key: `${base.key}.synced-pattern`, block_type: 'core.pattern', render: Pattern };
  if (patternIndex >= 0) renderers[patternIndex] = patternRenderer; else renderers.push(patternRenderer);
  return Object.freeze({ ...base, renderers: Object.freeze(renderers) });
}

/** Canonical signed defaults contain configuration only; authored text begins empty. */
export function installedBlockDefaults(definition: BlockTypeDefinition): Record<string, unknown> | undefined {
  return definition.presentation ? structuredClone(definition.presentation.defaults) : undefined;
}

export function unavailableBlockNotice(message: string): ReactNode {
  return createElement('p', { role: 'status', className: 'theme-muted' }, message);
}

/** Unknown fields stay opaque; registered child renderers retain their own visibility. */
export function unavailableBlockRenderer(message: string) {
  return ({ children }: BlockRendererProps) => createElement(Fragment, null, unavailableBlockNotice(message), children);
}
