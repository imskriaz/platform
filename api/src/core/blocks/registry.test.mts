import assert from 'node:assert/strict';
import test from 'node:test';
import { compileBlocks, createBlockRegistry, registerCoreBlocks } from './registry.ts';
import { normalizeBlockTree } from './validation.ts';
import type { ReplaceBlocks } from '@platform/api-client';

test('compiles immutable Core blocks and rejects invalid ownership or duplicates', () => {
  const catalog = compileBlocks(registerCoreBlocks, [{
    owner: 'events',
    registrar: ({ register_block }) => register_block({
      key: 'events.event-card', owner: 'events', category: 'Events', label: 'Event card', icon: 'calendar',
      supports: ['responsive'], schema: {}, render_type: 'component',
    }),
  }]);
  assert.ok(catalog.get('core.heading'));
  assert.deepEqual(catalog.get('core.heading')?.editor_schema?.groups[0]?.fields.map(({ key }) => key), ['text', 'level']);
  assert.ok(catalog.get('events.event-card'));
  assert.equal(catalog.types().length, 14);
  assert.deepEqual(catalog.get('core.pattern')?.editor_schema?.groups[0]?.fields.map(({ key }) => key), ['pattern_id']);
  assert.ok(catalog.get('core.pattern')?.supports.includes('conditions'));
  assert.throws(() => createBlockRegistry('events').register_block({
    key: 'core.bad', owner: 'core', category: 'x', label: 'Bad', icon: 'x', supports: [], render_type: 'component',
  }), /must be owned/u);
  assert.throws(() => createBlockRegistry('events').register_block({
    key: 'events.invalid', owner: 'events', category: 'x', label: 'Invalid', icon: 'x', supports: [], render_type: 'component',
    editor_schema: { groups: [{ key: 'content', label: 'Content', description: '', sort_order: 0, groups: [], fields: [{}] }] },
  } as never), /invalid editor schema/u);
});

test('validates bounded block trees, parents, cycles, and registered types', () => {
  const catalog = compileBlocks(registerCoreBlocks);
  const input = {
    revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    blocks: [
      { metadata: {}, client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
      { metadata: {}, client_id: 'heading', block_type: 'core.heading', parent_client_id: 'root', sort_order: 0, content: { text: 'Hello' } },
    ],
  } satisfies ReplaceBlocks;
  assert.deepEqual(normalizeBlockTree(input, catalog), input);
  assert.throws(() => normalizeBlockTree({ ...input, blocks: [{ ...input.blocks[0], block_type: 'events.unknown' }] }, catalog), /not registered/u);
  assert.throws(() => normalizeBlockTree({ ...input, blocks: [{ ...input.blocks[0], parent_client_id: 'heading' }, input.blocks[1]] }, catalog), /cycle/u);
  assert.throws(() => normalizeBlockTree({ ...input, blocks: [{ ...input.blocks[0], parent_client_id: 'missing' }] }, catalog), /parent/u);
  const withCondition = normalizeBlockTree({
    ...input,
    blocks: [{ ...input.blocks[0], content: { conditions: [{ match: 'all', visible: false, rules: [{ field_key: 'role', operator: 'equals', value: 'guest' }] }] } }],
  }, catalog);
  assert.equal((withCondition.blocks[0]?.content.conditions as Array<{ visible: boolean }>)[0]?.visible, false);
  assert.throws(() => normalizeBlockTree({ ...input, blocks: [{ ...input.blocks[0], content: { conditions: [{ match: 'all', visible: false, rules: [{ field_key: 'role', operator: 'unsafe' }] }] } }] } as unknown as ReplaceBlocks, catalog), /condition rule is invalid/u);
});
