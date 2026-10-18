import { assertBlockTreeAuthoringTransition, type BlockTreeAuthoringIntent } from './block-editor-model.ts';
import type { BlockTree } from '@platform/api-client';
import { PAGE_BUILDER_CLIPBOARD_LIMITS } from './page-builder-commands.ts';
import { validatePageBuilderTree } from './page-builder-model.ts';

export function exportPageBuilderDocument(tree: BlockTree): string {
  validatePageBuilderTree(tree);
  const value = JSON.stringify({ version: 1, blocks: tree.blocks }, null, 2);
  assertDocumentBytes(value);
  return value;
}

/** Authored code supplies blocks only; Post identity and revision remain host-owned. */
export function replacePageBuilderDocument(tree: BlockTree, source: string): BlockTree {
  validatePageBuilderTree(tree);
  assertDocumentBytes(source);
  const input: unknown = JSON.parse(source);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid document JSON.');
  const document = input as Record<string, unknown>;
  if (document.version !== 1 || !Array.isArray(document.blocks) || Object.keys(document).length !== 2
    || document.blocks.some((block) => !block || typeof block !== 'object' || Array.isArray(block)
      || Object.keys(block).length !== 6 || Object.keys(block).some((key) => !['client_id', 'block_type', 'parent_client_id', 'sort_order', 'content', 'metadata'].includes(key)))) {
    throw new Error('Invalid document JSON.');
  }
  const next = { ...tree, blocks: document.blocks } as BlockTree;
  validatePageBuilderTree(next);
  assertBlockTreeAuthoringTransition(tree, next, pageBuilderDocumentIntent(tree, next));
  return { ...next, blocks: structuredClone(next.blocks) };
}

function assertDocumentBytes(value: string) {
  if (typeof value !== 'string' || value.length > PAGE_BUILDER_CLIPBOARD_LIMITS.bytes
    || new TextEncoder().encode(value).byteLength > PAGE_BUILDER_CLIPBOARD_LIMITS.bytes) throw new Error('Document JSON exceeds its bound.');
}


/** Validated code can edit metadata explicitly; source locks still protect that same structural Apply. */
export function pageBuilderDocumentIntent(previous: BlockTree, next: BlockTree): BlockTreeAuthoringIntent {
  validatePageBuilderTree(previous); validatePageBuilderTree(next);
  if (previous.post_id !== next.post_id || previous.revision !== next.revision) throw new Error('The block draft owner or revision changed.');
  const byId = new Map(next.blocks.map((block) => [block.client_id, block]));
  return { metadataClientIds: previous.blocks.filter((block) => {
    const replacement = byId.get(block.client_id);
    return replacement && JSON.stringify(block.metadata) !== JSON.stringify(replacement.metadata);
  }).map(({ client_id }) => client_id) };
}
