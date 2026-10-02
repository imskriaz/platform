import { createElement, type ReactNode } from 'react';
import type { BlockTypeDefinition } from '@platform/api-client';
import { parsePluginBlocks, validatePluginValues } from '@platform/extensions';
import { MAX_BLOCK_THEME_RENDERERS, createTemplateRegistry, type BlockThemeDefinition, type BlockRendererProps } from '@platform/ui';

/** Installed templates are data. The host owns typed content, visibility and React slots. */
export function createInstalledBlockTheme(base: BlockThemeDefinition, definitions: readonly BlockTypeDefinition[], unavailable?: ReactNode): BlockThemeDefinition {
  const renderers = [...base.renderers];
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
      } catch { return context.mode === 'public' ? null : unavailable ?? null; }
    };
    known.add(definition.key);
    const render = base.decorateRenderer?.(definition.key, Renderer) ?? Renderer;
    renderers.push(Object.freeze({ key: `${base.key}.installed-${renderers.length}`, block_type: definition.key, render }));
  }
  return Object.freeze({ ...base, renderers: Object.freeze(renderers) });
}

/** Canonical signed defaults contain configuration only; authored text begins empty. */
export function installedBlockDefaults(definition: BlockTypeDefinition): Record<string, unknown> | undefined {
  return definition.presentation ? structuredClone(definition.presentation.defaults) : undefined;
}

export function unavailableBlockNotice(message: string): ReactNode {
  return createElement('p', { role: 'status', className: 'theme-muted' }, message);
}
