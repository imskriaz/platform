import type { Block, BlockTree, BlockTypeDefinition } from '@platform/api-client';
import { applyBlockCommand, blockChildren } from './block-editor-model.ts';
import { BLOCK_TREE_LIMITS, validatePageBuilderTree } from './page-builder-model.ts';

export type PageBuilderPattern = Readonly<{
  key: 'hero' | 'features' | 'cta' | 'faq' | 'form';
  label: string;
  blocks: readonly Block[];
  requiresForm?: boolean;
}>;

export function pageBuilderPatterns(
  catalog: readonly BlockTypeDefinition[],
  translate: (message: string) => string,
): readonly PageBuilderPattern[] {
  const block = (client_id: string, block_type: string, parent_client_id: string | null, sort_order: number, content: Block['content'] = {}): Block => ({ client_id, block_type, parent_client_id, sort_order, content, metadata: {} });
  const heading = (id: string, parent: string, order: number, text: string, level = 2) => block(id, 'core.heading', parent, order, { text: translate(text), level });
  const text = (id: string, parent: string, order: number, value: string) => block(id, 'core.text', parent, order, { text: translate(value) });
  const button = (parent: string, order: number) => block('button', 'core.button', parent, order, { text: translate('Get started'), href: '/' });
  const section = () => block('section', 'core.section', null, 0);
  const patterns: PageBuilderPattern[] = [
    { key: 'hero', label: translate('Hero'), blocks: [section(), heading('heading', 'section', 0, 'Welcome', 1), text('text', 'section', 1, 'Introduce your page here.'), button('section', 2)] },
    { key: 'features', label: translate('Feature grid'), blocks: [
      section(), heading('heading', 'section', 0, 'Features'), block('columns', 'core.columns', 'section', 1),
      ...[1, 2, 3].flatMap((index) => [block(`feature-${index}`, 'core.container', 'columns', index - 1), heading(`title-${index}`, `feature-${index}`, 0, 'Feature'), text(`text-${index}`, `feature-${index}`, 1, 'Describe this feature.')]),
    ] },
    { key: 'cta', label: translate('Call to action'), blocks: [section(), heading('heading', 'section', 0, 'Take the next step'), text('text', 'section', 1, 'Explain what happens next.'), button('section', 2)] },
    { key: 'faq', label: translate('Frequently asked questions'), blocks: [section(), heading('heading', 'section', 0, 'Frequently asked questions'), heading('question', 'section', 1, 'Your question', 3), text('answer', 'section', 2, 'Your answer')] },
    { key: 'form', label: translate('Form embed'), requiresForm: true, blocks: [section(), heading('heading', 'section', 0, 'Contact'), block('form', 'core.form', 'section', 1)] },
  ];
  const available = new Set(catalog.map((definition) => definition.key));
  return patterns.filter((pattern) => pattern.blocks.every((node) => available.has(node.block_type)));
}

export function insertPageBuilderPattern(
  tree: BlockTree,
  pattern: PageBuilderPattern,
  options: Readonly<{ id: () => string; parentClientId: string | null; index?: number; formId?: string }>,
): BlockTree {
  validatePageBuilderTree(tree);
  if (tree.blocks.length + pattern.blocks.length > BLOCK_TREE_LIMITS.blocks) throw new Error('The block tree exceeds its bound.');
  const template = { ...tree, blocks: [...pattern.blocks] };
  validatePageBuilderTree(template);
  if (pattern.requiresForm && (!options.formId || !/^[1-9][0-9]{0,18}$/u.test(options.formId) || BigInt(options.formId) > 9_223_372_036_854_775_807n)) throw new Error('Choose a valid form to embed.');
  const ids = new Map(pattern.blocks.map((block) => [block.client_id, options.id()]));
  if (new Set(ids.values()).size !== ids.size || [...ids.values()].some((id) => tree.blocks.some((block) => block.client_id === id))) throw new Error('Pattern block client identifiers must be unique.');
  let result = tree;
  const insert = (sourceParent: string | null): void => {
    blockChildren(template, sourceParent).forEach((source, offset) => {
      const parent = sourceParent === null ? options.parentClientId : ids.get(sourceParent)!;
      const content = source.block_type === 'core.form' && pattern.requiresForm
        ? { ...structuredClone(source.content), form_id: options.formId! }
        : structuredClone(source.content);
      result = applyBlockCommand(result, {
        type: 'insert', parent_client_id: parent, index: sourceParent === null && options.index !== undefined ? options.index + offset : undefined,
        block: { ...source, client_id: ids.get(source.client_id)!, parent_client_id: parent, content, metadata: structuredClone(source.metadata) },
      });
      insert(source.client_id);
    });
  };
  insert(null);
  validatePageBuilderTree(result);
  return result;
}
