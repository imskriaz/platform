import { useMemo, type ReactNode } from 'react';
import { usePublicPostBlocks, type BlockTree, type BlockTypeDefinition, type SiteWidgetPlacement } from '@platform/api-client';
import { createBlockThemeRegistry, isBlockVisible, type BlockViewport, type BlockThemeDefinition, type SiteExtensionRegistry, type ThemeExtensionContext, type ThemeWidgetContribution } from '@platform/ui';
import { validatePluginValues } from '@platform/extensions';
import { createInstalledBlockTheme } from './installed-blocks';
import { useBlockViewport } from '@/lib/blockViewport';
import { useCustomiserFrameMode } from '@/lib/useCustomiserFrameMode';

/** Select the canonical source subtree; another block's content never substitutes
 * for a missing, hidden, or changed source. Ancestor visibility is API-owned. */
export function widgetSourceTree(tree: BlockTree, placement: SiteWidgetPlacement, blockKey: string, viewport?: BlockViewport): BlockTree | undefined {
  const root = tree.blocks.find((block) => block.client_id === placement.source_client_id && block.block_type === blockKey);
  if (!root || tree.post_id !== placement.source_post_id || !isBlockVisible(root, {}, viewport)) return undefined;
  const byId = new Map(tree.blocks.map((block) => [block.client_id, block]));
  const ancestors = new Set<string>();
  for (let parent = root.parent_client_id; parent !== null;) {
    const block = byId.get(parent);
    if (!block || ancestors.has(parent) || !isBlockVisible(block, {}, viewport)) return undefined;
    ancestors.add(parent); parent = block.parent_client_id;
  }
  const included = new Set([root.client_id]);
  for (let changed = true; changed;) {
    changed = false;
    for (const block of tree.blocks) if (block.parent_client_id && included.has(block.parent_client_id) && !included.has(block.client_id)) {
      included.add(block.client_id); changed = true;
    }
  }
  return { ...tree, blocks: tree.blocks.filter(({ client_id }) => included.has(client_id))
    .map((block) => block.client_id === root.client_id ? { ...block, parent_client_id: null, sort_order: 0 } : block) };
}

function InstalledWidget({ placement, definition, definitions, theme, context }: {
  placement?: SiteWidgetPlacement; definition: BlockTypeDefinition; definitions: readonly BlockTypeDefinition[];
  theme: BlockThemeDefinition; context: ThemeExtensionContext;
}) {
  const frameMode = useCustomiserFrameMode();
  const content = usePublicPostBlocks(placement?.source_post_id ?? '', { enabled: Boolean(placement?.source_post_id), retry: false });
  const viewport = useBlockViewport();
  const tree = content.data && placement ? widgetSourceTree(content.data, placement, definition.key, viewport) : undefined;
  const registry = useMemo(() => createBlockThemeRegistry(createInstalledBlockTheme(theme, definitions, undefined, context.siteHref)), [theme, definitions, context.siteHref]);
  // No stale content after an unsuccessful revalidation. Missing sources remain
  // stored for repair in the Customiser, while public presentation fails closed.
  if (!placement || content.isFetching || content.error || !content.data) return null;
  return tree ? registry.render(tree, { mode: frameMode === 'preview' ? 'preview' : 'public', viewport, path: context.path, postId: tree.post_id, siteHref: context.siteHref, site: context.site }) : null;
}

export function installedContributionRegistry(base: SiteExtensionRegistry, definitions: readonly BlockTypeDefinition[], theme: BlockThemeDefinition): SiteExtensionRegistry {
  const blockRegistry = createBlockThemeRegistry(createInstalledBlockTheme(theme, definitions));
  const widgets: ThemeWidgetContribution[] = [];
  const shortcodes = new Map<string, NonNullable<ReturnType<SiteExtensionRegistry['shortcode']>>>();
  for (const definition of definitions) {
    const presentation = definition.presentation;
    if (!presentation) continue;
    for (const descriptor of presentation.widgets) widgets.push(Object.freeze({ key: descriptor.key, sidebarId: descriptor.sidebar_id,
    render: (props: { context: ThemeExtensionContext; placement?: SiteWidgetPlacement }) =>
        <InstalledWidget {...props} definition={definition} definitions={definitions} theme={theme} /> }));
    if (presentation.shortcode_tag) {
      const tag = presentation.shortcode_tag;
      if (shortcodes.has(tag) || base.shortcode(tag)) throw new Error('The shortcode registry is invalid.');
      shortcodes.set(tag, Object.freeze({ tag,
        render: function InstalledShortcode({ attributes, children, context }: { attributes: Readonly<Record<string, string>>; children: ReactNode; context: ThemeExtensionContext }) {
          const frameMode = useCustomiserFrameMode();
          const viewport = useBlockViewport();
          try {
            const values = { ...presentation.defaults };
            for (const [key, raw] of Object.entries(attributes)) {
              const field = presentation.fields.find((candidate) => candidate.key === key);
              if (!field) return null;
              if (field.kind === 'integer') {
                if (!/^-?(?:0|[1-9][0-9]*)$/u.test(raw) || !Number.isSafeInteger(Number(raw))) return null;
                values[key] = Number(raw);
              } else if (field.kind === 'boolean') {
                if (raw !== 'true' && raw !== 'false') return null;
                values[key] = raw === 'true';
              } else values[key] = raw;
            }
            const content = validatePluginValues(presentation.fields, values);
            const Renderer = blockRegistry.renderer(definition.key);
            return Renderer ? <Renderer block={{ client_id: 'shortcode', block_type: definition.key, parent_client_id: null, sort_order: 0, content, metadata: {} }}
              context={{ mode: frameMode === 'preview' ? 'preview' : 'public', viewport, path: context.path, site: context.site }} children={children} /> : null;
          } catch { return null; }
        } }));
    }
  }
  return Object.freeze({ ...base,
    widgets: (sidebarId: string) => Object.freeze([...base.widgets(sidebarId), ...widgets.filter((widget) => widget.sidebarId === sidebarId)]),
    shortcode: (tag: string) => shortcodes.get(tag) ?? base.shortcode(tag),
    shortcodeTags: () => Object.freeze([...base.shortcodeTags(), ...shortcodes.keys()]),
  });
}
