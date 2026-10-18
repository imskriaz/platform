import type { BlockEditorSchema, BlockTypeDefinition } from '@platform/api-client';
import { MAX_API_RESPONSE_BYTES } from '@platform/api-client/transport';
import { createFieldDefinition, createFieldGroupDefinition, validateFieldSchemaDefinition } from '@platform/field';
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
      ...(block.editor_schema ? { editor_schema: normalizeEditorSchema(block.editor_schema, block.key) } : {}),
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

export function compileBlocks(registerCore: BlockRegistrar, plugins: readonly { owner: string; registrar: BlockRegistrar }[] = []): BlockCatalog {
  const state: BlockTypeDefinition[] = [];
  registerCore(createBlockRegistry('core', state));
  for (const registration of plugins) registration.registrar(createBlockRegistry(registration.owner, state));
  if (Buffer.byteLength(JSON.stringify({ items: state }), 'utf8') > MAX_API_RESPONSE_BYTES) throw new Error('The block catalog exceeds its HTTP response budget.');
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
    ['post-card', 'Dynamic', 'Post card'], ['form', 'Field', 'Form'], ['input', 'Field', 'Input'], ['pattern', 'Reusable', 'Synced pattern'],
  ] as const;
  for (const [key, category, label] of blocks) {
    scope.register_block({
      key: `core.${key}`, owner: 'core', category, label, icon: key,
      supports: ['align', 'spacing', 'responsive', 'conditions', 'style'], schema: {}, render_type: 'component',
      ...(coreEditorSchemas[key] ? { editor_schema: coreEditorSchemas[key] } : {}),
    });
  }
}

function cloneBlock(block: BlockTypeDefinition): BlockTypeDefinition {
  return Object.freeze({
    ...block,
    supports: [...block.supports],
    ...(block.schema ? { schema: { ...block.schema } } : {}),
    ...(block.editor_schema ? { editor_schema: structuredClone(block.editor_schema) } : {}),
  });
}

const coreEditorSchemas: Readonly<Record<string, BlockEditorSchema>> = Object.freeze({
  heading: editorSchema([
    createFieldDefinition({ key: 'text', label: 'Heading text', field_type: 'text' }),
    createFieldDefinition({ key: 'level', label: 'Heading level', field_type: 'number', value_kind: 'integer' }),
  ]),
  text: editorSchema([
    createFieldDefinition({ key: 'text', label: 'Text', field_type: 'textarea' }),
  ]),
  'rich-text': editorSchema([
    createFieldDefinition({ key: 'markdown', label: 'Rich text', field_type: 'textarea' }),
  ]),
  image: editorSchema([
    createFieldDefinition({ key: 'src', label: 'Image URL', field_type: 'url' }),
    createFieldDefinition({ key: 'alt', label: 'Alternative text', field_type: 'text' }),
    createFieldDefinition({ key: 'decorative', label: 'Decorative image', field_type: 'toggle' }),
  ]),
  button: editorSchema([
    createFieldDefinition({ key: 'text', label: 'Button label', field_type: 'text' }),
    createFieldDefinition({ key: 'href', label: 'Button link', field_type: 'url' }),
  ]),
  form: editorSchema([
    createFieldDefinition({ key: 'form_id', label: 'Form ID', field_type: 'text' }),
  ]),
  query: editorSchema([
    createFieldDefinition({ key: 'limit', label: 'Result limit', field_type: 'number', value_kind: 'integer' }),
    createFieldDefinition({ key: 'offset', label: 'Result offset', field_type: 'number', value_kind: 'integer' }),
    ...(['locale', 'search', 'category', 'tag', 'author'] as const).map((key) => createFieldDefinition({ key, label: key === 'locale' ? 'Post language' : key === 'search' ? 'Post search' : key === 'category' ? 'Category slug' : key === 'tag' ? 'Tag slug' : 'Author slug', field_type: 'text' })),
  ]),
  'post-card': editorSchema([createFieldDefinition({ key: 'post_id', label: 'Post ID', field_type: 'text' })]),
  input: editorSchema([createFieldDefinition({ key: 'field_key', label: 'Form field key', field_type: 'text' })]),
  pattern: editorSchema([createFieldDefinition({ key: 'pattern_id', label: 'Pattern ID', field_type: 'text' })]),
});

function editorSchema(fields: readonly ReturnType<typeof createFieldDefinition>[]): BlockEditorSchema {
  return {
    groups: [createFieldGroupDefinition({
      key: 'content', label: 'Content', fields, groups: [],
    })],
  };
}

function normalizeEditorSchema(schema: BlockEditorSchema, blockKey: string): BlockEditorSchema {
  try {
    const normalized = validateFieldSchemaDefinition({
      context_key: 'block', schema_key: blockKey, revision: 'A'.repeat(43), groups: schema.groups,
    }, { contextKey: 'block', schemaKey: blockKey });
    return { groups: normalized.groups };
  } catch (error) {
    throw new TypeError(`Block ${JSON.stringify(blockKey)} has an invalid editor schema.`, { cause: error });
  }
}
