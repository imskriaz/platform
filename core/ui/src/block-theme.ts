import { blockPresentationStyle } from './block-presentation.ts';
export { blockPresentationStyle } from './block-presentation.ts';
import { createElement, type ComponentType, type ReactNode } from 'react';
import type { Block, BlockCondition, BlockTree } from '@platform/api-client';
import { conditionOperators, resolveConditionalVisibility, type ConditionRule, type FieldValueMap } from '@platform/field';
import { BLOCK_TREE_LIMITS, parseBlockMetadata } from '@platform/extensions';
import type { ThemeSite } from './site-theme.ts';

export type { Block, BlockCondition, BlockTree } from '@platform/api-client';

export const BLOCK_THEME_API_VERSION = 2;
const PLUGIN_KEY = /^[a-z][a-z0-9_-]{0,63}$/u;
const NAMESPACED_KEY = /^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9-]{0,63}$/u;
export const MAX_BLOCK_THEME_RENDERERS = 1_000;

export type BlockViewport = 'desktop' | 'tablet' | 'mobile';
export type BlockRenderMode = 'public' | 'preview' | 'editor';

export type BlockRenderContext = Readonly<{
  mode: BlockRenderMode;
  viewport: BlockViewport;
  path: string;
  site: ThemeSite;
  postId?: string;
  siteHref?: (path: string) => string;
  values?: FieldValueMap;
  tree?: BlockTree;
}>;

export type BlockRendererProps = Readonly<{
  block: Block;
  children: ReactNode;
  context: BlockRenderContext;
}>;

export type BlockRenderer = ComponentType<BlockRendererProps>;

export type BlockRendererContribution = Readonly<{
  key: string;
  block_type: string;
  render: BlockRenderer;
}>;

export type BlockThemeDefinition = Readonly<{
  key: string;
  apiVersion: number;
  renderers: readonly BlockRendererContribution[];
  /** Apply the selected Theme's presentation to newly registered typed renderers. */
  decorateRenderer?: (blockType: string, renderer: BlockRenderer) => BlockRenderer;
}>;

export type BlockThemeRegistrar = Readonly<{
  register_block_renderer(block_type: string, render: BlockRenderer): string;
}>;

export type BlockThemeRegistry = Readonly<{
  key: string;
  renderer(blockType: string): BlockRenderer | undefined;
  render(tree: BlockTree, context: BlockRenderContext): ReactNode;
}>;

export function createBlockTheme(
  key: string,
  register: (registrar: BlockThemeRegistrar) => void,
): BlockThemeDefinition {
  assertPluginKey(key);
  const contributions: BlockRendererContribution[] = [];
  const registeredTypes = new Set<string>();
  const registrar: BlockThemeRegistrar = Object.freeze({
    register_block_renderer(block_type, render) {
      assertNamespacedKey(block_type, 'Block type');
      if (typeof render !== 'function') throw new TypeError(`Renderer for ${JSON.stringify(block_type)} must be callable.`);
      const contributionKey = `${key}.${block_type.replaceAll('.', '-')}`;
      if (registeredTypes.has(block_type)) throw new Error(`Block renderer ${JSON.stringify(block_type)} is registered more than once.`);
      if (contributions.length >= MAX_BLOCK_THEME_RENDERERS) throw new Error('The block renderer registry exceeds its bound.');
      registeredTypes.add(block_type);
      contributions.push(Object.freeze({ key: contributionKey, block_type, render }));
      return contributionKey;
    },
  });
  register(registrar);
  return Object.freeze({ key, apiVersion: BLOCK_THEME_API_VERSION, renderers: Object.freeze([...contributions]) });
}

export function createBlockThemeRegistry(theme: BlockThemeDefinition, unavailable?: BlockRenderer): BlockThemeRegistry {
  assertPluginKey(theme.key);
  if (theme.apiVersion !== BLOCK_THEME_API_VERSION) throw new Error(`Block theme ${theme.key} requires an unsupported API version.`);
  if (theme.renderers.length > MAX_BLOCK_THEME_RENDERERS) throw new Error('The block renderer registry exceeds its bound.');
  const renderers = new Map<string, BlockRenderer>();
  for (const contribution of theme.renderers) {
    assertNamespacedKey(contribution.key, 'Renderer key');
    assertNamespacedKey(contribution.block_type, 'Block type');
    if (!contribution.key.startsWith(`${theme.key}.`)) throw new Error(`Renderer ${JSON.stringify(contribution.key)} is not owned by theme ${JSON.stringify(theme.key)}.`);
    if (renderers.has(contribution.block_type)) throw new Error(`Block renderer ${JSON.stringify(contribution.block_type)} is registered more than once.`);
    const Renderer = contribution.render;
    const StyledRenderer = (props: BlockRendererProps) => {
      if (!props.block.metadata.style) return createElement(Renderer, props);
      return createElement('div', { 'data-block-presentation': props.block.client_id, style: blockPresentationStyle(props.block.metadata.style, props.context.viewport) }, createElement(Renderer, props));
    };
    renderers.set(contribution.block_type, StyledRenderer);
  }
  return Object.freeze({
    key: theme.key,
    renderer: (blockType: string) => renderers.get(blockType),
    render: (tree: BlockTree, context: BlockRenderContext) => renderBlockTree(tree, context, renderers, unavailable),
  });
}

export function renderBlockTree(
  tree: BlockTree,
  context: BlockRenderContext,
  renderers: ReadonlyMap<string, BlockRenderer>,
  unavailable?: BlockRenderer,
): ReactNode {
  if (tree.blocks.length > BLOCK_TREE_LIMITS.blocks) return null;
  const childrenByParent = new Map<string | null, Block[]>();
  for (const block of tree.blocks) {
    const children = childrenByParent.get(block.parent_client_id) ?? [];
    children.push(block);
    childrenByParent.set(block.parent_client_id, children);
  }
  const rendered = new Set<string>();
  const renderChildren = (parentClientId: string | null): ReactNode[] => (
    (childrenByParent.get(parentClientId) ?? []).map((block) => renderNode(block))
      .filter((node): node is ReactNode => node !== null)
  );
  const renderNode = (block: Block): ReactNode => {
    if (rendered.has(block.client_id)) return null;
    rendered.add(block.client_id);
    if (!isBlockVisible(block, context.values ?? {}, context.viewport)) return null;
    const Renderer = renderers.get(block.block_type) ?? unavailable;
    if (!Renderer) return null;
    return createElement(
      Renderer,
      { key: block.client_id, block, context: { ...context, tree }, children: renderChildren(block.client_id) },
    );
  };
  return renderChildren(null);
}

export function isBlockVisible(block: Block, values: FieldValueMap = {}, viewport?: BlockViewport): boolean {
  try {
    const { visibility } = parseBlockMetadata(block.metadata);
    if (visibility && (viewport ? !visibility[viewport] : !Object.values(visibility).every(Boolean))) return false;
  } catch { return false; }
  const conditions = block.content.conditions;
  if (conditions === undefined) return true;
  if (!Array.isArray(conditions) || conditions.length > 20 || !conditions.every(isBlockCondition)) return false;
  return resolveConditionalVisibility(conditions, values);
}

function isBlockCondition(value: unknown): value is BlockCondition {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const condition = value as Partial<BlockCondition>;
  return (condition.match === 'all' || condition.match === 'any')
    && typeof condition.visible === 'boolean'
    && Array.isArray(condition.rules)
    && condition.rules.length > 0 && condition.rules.length <= 20
    && condition.rules.every(isConditionRule);
}

function isConditionRule(value: unknown): value is ConditionRule {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const rule = value as Partial<ConditionRule>;
  return typeof rule.field_key === 'string'
    && /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(rule.field_key)
    && typeof rule.operator === 'string'
    && conditionOperators.includes(rule.operator as typeof conditionOperators[number]);
}

function assertPluginKey(value: string): void {
  if (!PLUGIN_KEY.test(value)) throw new TypeError(`Plugin key ${JSON.stringify(value)} is invalid.`);
}

function assertNamespacedKey(value: string, label: string): void {
  if (!NAMESPACED_KEY.test(value)) throw new TypeError(`${label} ${JSON.stringify(value)} is invalid.`);
}
