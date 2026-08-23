import type { BlockTypeDefinition } from '@alumnicommons/api-client';
import type { BlockCatalog, BlockRegistrar, BlockRegistrationScope } from './types.ts';

const BLOCK_KEY = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;
const MAX_BLOCK_TYPES = 1_000;

export function createBlockRegistry(owner: string, state: BlockTypeDefinition[] = []): BlockRegistrationScope & BlockCatalog {
  const register_block = (block: BlockTypeDefinition): BlockTypeDefinition => {
    if (!BLOCK_KEY.test(block.key)) throw new TypeError(`Block key ${JSON.stringify(block.key)} is invalid.`);
    if (block.owner !== owner) throw new Error(`Block ${JSON.stringify(block.key)} must be owned by ${JSON.stringify(owner)}.`);
    if (state.some((current) => current.key === block.key)) throw new Error(`Block ${JSON.stringify(block.key)} is registered more than once.`);
    if (state.length >= MAX_BLOCK_TYPES) throw new Error('The compiled block registry exceeds its bound.');
    const normalized = {
      ...block,
      supports: [...block.supports],
      schema: block.schema ? { ...block.schema } : undefined,
    } satisfies BlockTypeDefinition;
    state.push(normalized);
    return normalized;
  };
  return Object.freeze({
    register_block,
    types: () => Object.freeze(state.map((block) => cloneBlock(block))),
    get: (key: string) => {
      const block = state.find((candidate) => candidate.key === key);
      return block ? cloneBlock(block) : undefined;
    },
  });
}

export function compileBlocks(registerCore: BlockRegistrar, packages: readonly { owner: string; registrar: BlockRegistrar }[] = []): BlockCatalog {
  const state: BlockTypeDefinition[] = [];
  registerCore(createBlockRegistry('core', state));
  for (const registration of packages) registration.registrar(createBlockRegistry(registration.owner, state));
  return Object.freeze({
    types: () => Object.freeze(state.map((block) => cloneBlock(block))),
    get: (key: string) => {
      const block = state.find((candidate) => candidate.key === key);
      return block ? cloneBlock(block) : undefined;
    },
  });
}

export function registerCoreBlocks(scope: BlockRegistrationScope): void {
  const blocks = [
    ['container', 'Layout', 'Container'], ['section', 'Layout', 'Section'], ['columns', 'Layout', 'Columns'],
    ['heading', 'Content', 'Heading'], ['text', 'Content', 'Text'], ['rich-text', 'Content', 'Rich text'],
    ['image', 'Content', 'Image'], ['button', 'Content', 'Button'], ['query', 'Dynamic', 'Query'],
    ['post-card', 'Dynamic', 'Post card'], ['form', 'Field', 'Form'], ['input', 'Field', 'Input'],
  ] as const;
  for (const [key, category, label] of blocks) {
    scope.register_block({
      key: `core.${key}`, owner: 'core', category, label, icon: key,
      supports: ['align', 'spacing', 'responsive', 'conditions'], schema: {}, render_type: 'component',
    });
  }
}

function cloneBlock(block: BlockTypeDefinition): BlockTypeDefinition {
  return Object.freeze({
    ...block,
    supports: [...block.supports],
    ...(block.schema ? { schema: { ...block.schema } } : {}),
  });
}
