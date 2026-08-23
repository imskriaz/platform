import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition } from '@alumnicommons/field';
import type { BlockTypeDefinition } from '@alumnicommons/api-client';
import { blockEditorFieldSchema } from './block-editor.ts';

const definition = {
  key: 'core.heading', owner: 'core', category: 'Content', label: 'Heading', icon: 'heading',
  supports: ['responsive'], render_type: 'component',
  editor_schema: {
    groups: [createFieldGroupDefinition({
      key: 'content', label: 'Content', fields: [createFieldDefinition({ key: 'text', label: 'Heading text' })],
    })],
  },
} as BlockTypeDefinition;

test('maps a Core block editor schema to the shared Field schema contract', () => {
  const schema = blockEditorFieldSchema(definition);
  assert.equal(schema?.context_key, 'block');
  assert.equal(schema?.groups[0]?.fields[0]?.key, 'text');
});
