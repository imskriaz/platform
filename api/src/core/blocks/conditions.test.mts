import assert from 'node:assert/strict';
import test from 'node:test';
import type { Block, BlockCondition } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { FieldValue, ConditionRule } from '@platform/field';
import { evaluateBlockConditions, publicConditionBlocks, resolveBlockConditions } from './conditions.ts';

const block = (id: string, parent: string | null, content = {}): Block => ({ client_id: id, parent_client_id: parent, block_type: 'core.text', sort_order: 0, content, metadata: {} });
const condition: BlockCondition[] = [{ match: 'all', visible: false, rules: [{ field_key: 'private_flag', operator: 'equals', value: 'secret' }] }];
const source = (value = 'secret'): { post_id: string; fields: Array<{ field_key: string; value_kind: string; updated_at: string; answers: Array<{ occurrence_path: string[]; value: string; updated_at: string }> }> } => ({ post_id: '1', fields: [{ field_key: 'private_flag', value_kind: 'text', updated_at: '2026-01-01', answers: [{ occurrence_path: [], value, updated_at: '2026-01-01' }] }] });
const numericSource = (kind: 'integer' | 'decimal', value: FieldValue) => ({ post_id: '1', fields: [{ field_key: 'score', value_kind: kind, updated_at: '2026-01-01', answers: [{ occurrence_path: [], value, updated_at: '2026-01-01' }] }] });
const numericBlock = (operator: ConditionRule['operator'], value?: FieldValue) => block('parent', null, { conditions: [{ match: 'all', visible: true, rules: [{ field_key: 'score', operator, ...(value === undefined ? {} : { value }) }] }] });

test('show when matched hides nonmatching values and descendants while missing sources fail closed', () => {
  const blocks = [block('parent', null, { conditions: [{ ...condition[0], visible: true }] }), block('child', 'parent')];
  assert.deepEqual([...evaluateBlockConditions(blocks, source()).visible], ['parent', 'child']);
  assert.deepEqual([...evaluateBlockConditions(blocks, source('different')).visible], []);
  assert.deepEqual([...evaluateBlockConditions(blocks, { post_id: '1', fields: [] }).unavailable], ['parent']);
});

test('private source conditions suppress descendants and public output contains no private values or rules', () => {
  const blocks = [block('parent', null, { conditions: condition }), block('child', 'parent', { text: 'hidden' }), block('safe', null, { text: 'visible' })];
  const hidden = evaluateBlockConditions(blocks, source());
  assert.deepEqual([...hidden.visible], ['safe']);
  const shown = evaluateBlockConditions(blocks, source('different'));
  assert.equal(shown.visible.size, 3);
  assert.deepEqual(publicConditionBlocks(blocks, shown)[0]!.content, {});
  assert.doesNotMatch(JSON.stringify(publicConditionBlocks(blocks, shown)), /private_flag|secret|conditions/u);
  assert.deepEqual(blocks[0]!.content, { conditions: condition });
  assert.notEqual(hidden.sourceRevision, shown.sourceRevision);
});

test('missing, malformed, retired and ambiguous repeated sources fail closed instead of evaluating against empty data', () => {
  const blocks = [block('parent', null, { conditions: condition }), block('child', 'parent')];
  assert.deepEqual([...evaluateBlockConditions(blocks, { post_id: '1', fields: [] }).visible], []);
  const repeated = source(); repeated.fields[0]!.answers[0]!.occurrence_path = ['occurrence'];
  assert.deepEqual([...evaluateBlockConditions(blocks, repeated).unavailable], ['parent']);
  assert.deepEqual([...evaluateBlockConditions([block('bad', null, { conditions: [{ match: 'all', rules: [], visible: true }] })], source()).visible], []);
});

test('projection uses only referenced keys on the supplied source transaction and rejects foreign or excessive responses', async () => {
  const calls: unknown[][] = [];
  const client = { query: async (...args: unknown[]) => { calls.push(args); return { rows: [{ source: source() }] }; } } as unknown as PoolClient;
  const decision = await resolveBlockConditions(client, '1', [block('parent', null, { conditions: condition })]);
  assert.equal(decision.visible.size, 0);
  assert.deepEqual(calls[0]![1], ['1', ['private_flag']]);
  await resolveBlockConditions(client, '1', [block('safe', null)]); assert.equal(calls.length, 1);
  const foreign = { query: async () => ({ rows: [{ source: { ...source(), post_id: '2' } }] }) } as unknown as PoolClient;
  await assert.rejects(resolveBlockConditions(foreign, '1', [block('parent', null, { conditions: condition })]), /unavailable/u);
});

test('exact numeric canonicalization preserves adjacent BIGINT and decimal equality, ranges and membership', () => {
  const integer = '9007199254740993'; const adjacent = '9007199254740992';
  const decimal = '9007199254740992.000000000002'; const decimalAdjacent = '9007199254740992.000000000001';
  const cases: Array<[kind: 'integer' | 'decimal', actual: string, operator: ConditionRule['operator'], expected: FieldValue, matched: boolean]> = [
    ['integer', integer, 'equals', integer, true], ['integer', integer, 'equals', adjacent, false],
    ['integer', integer, 'greater_than', adjacent, true], ['integer', integer, 'less_than_or_equal', adjacent, false],
    ['integer', adjacent, 'less_than', integer, true], ['integer', integer, 'greater_than_or_equal', integer, true],
    ['integer', integer, 'in', [adjacent, `00${integer}`], true], ['integer', integer, 'not_in', [adjacent], true],
    ['integer', '00010', 'equals', 10, true], ['integer', '-0', 'in', ['000', 1], true],
    ['integer', '-9223372036854775808', 'less_than', '-9223372036854775807', true],
    ['integer', '9223372036854775807', 'equals', '9223372036854775807', true],
    ['decimal', decimal, 'equals', decimal, true], ['decimal', decimal, 'equals', decimalAdjacent, false],
    ['decimal', decimal, 'greater_than', decimalAdjacent, true], ['decimal', decimalAdjacent, 'less_than', decimal, true],
    ['decimal', decimal, 'in', [decimalAdjacent, `00${decimal}`], true], ['decimal', decimal, 'not_in', [decimal], false],
    ['decimal', '00010.500000', 'equals', 10.5, true], ['decimal', '-0.000000000000', 'equals', '0', true],
    ['decimal', '0.0000001', 'equals', 1e-7, true],
  ];
  for (const [kind, actual, operator, expected, matched] of cases) {
    const result = evaluateBlockConditions([numericBlock(operator, expected), block('child', 'parent'), block('safe', null)], numericSource(kind, actual));
    assert.deepEqual([...result.visible], matched ? ['parent', 'child', 'safe'] : ['safe'], `${kind} ${actual} ${operator} ${JSON.stringify(expected)}`);
    assert.equal(result.unavailable.size, 0);
  }
  const before = evaluateBlockConditions([], numericSource('integer', adjacent));
  const after = evaluateBlockConditions([], numericSource('integer', integer));
  assert.notEqual(before.sourceRevision, after.sourceRevision, 'Exact adjacent values must produce different source revisions.');
});

test('ordinary text equality remains strict and numeric missing answers retain empty semantics', () => {
  const text = { ...source('10'), fields: [{ ...source('10').fields[0]!, field_key: 'score' }] };
  assert.equal(evaluateBlockConditions([numericBlock('equals', 10)], text).visible.size, 0);
  assert.equal(evaluateBlockConditions([numericBlock('equals', '10')], text).visible.size, 1);
  for (const kind of ['integer', 'decimal'] as const) {
    const missing = numericSource(kind, null); missing.fields[0]!.answers = [];
    assert.equal(evaluateBlockConditions([numericBlock('is_empty')], missing).visible.size, 1);
    assert.equal(evaluateBlockConditions([numericBlock('is_not_empty')], missing).visible.size, 0);
    assert.equal(evaluateBlockConditions([numericBlock('equals', null)], missing).visible.size, 1);
    assert.equal(evaluateBlockConditions([numericBlock('greater_than', null)], missing).visible.size, 0);
    assert.equal(evaluateBlockConditions([numericBlock('in', [null, '10'])], missing).visible.size, 1);
  }
});

test('invalid numeric source or rule fails only its affected subtree and never coerces rounded numbers', () => {
  const affected = [numericBlock('equals', '10'), block('child', 'parent'), block('safe', null, { text: 'Public sibling' })];
  for (const [kind, invalid] of [
    ['integer', 10], ['integer', 9007199254740992], ['integer', '9223372036854775808'], ['integer', '-9223372036854775809'],
    ['integer', '10.5'], ['integer', true], ['integer', ['10']], ['decimal', 10.5], ['decimal', '0.0000000000001'],
    ['decimal', '123456789012345678901234567890123456789'], ['decimal', '1e-7'], ['decimal', 'NaN'], ['decimal', ''],
  ] as Array<['integer' | 'decimal', FieldValue]>) {
    const result = evaluateBlockConditions(affected, numericSource(kind, invalid));
    assert.deepEqual([...result.visible], ['safe']); assert.deepEqual([...result.unavailable], ['parent']);
    assert.deepEqual(publicConditionBlocks(affected, result).map(({ content }) => content), [{ text: 'Public sibling' }]);
  }
  for (const [kind, invalid] of [
    ['integer', undefined], ['integer', 'bad'], ['integer', 9007199254740992], ['integer', ['10', 'bad']],
    ['integer', '9223372036854775808'], ['decimal', 9007199254740992], ['decimal', ['10', true]],
    ['decimal', '0.0000000000001'], ['decimal', 1e-13],
  ] as Array<['integer' | 'decimal', FieldValue | undefined]>) {
    const blocks = [numericBlock(Array.isArray(invalid) ? 'in' : 'equals', invalid), block('child', 'parent'), block('safe', null)];
    const result = evaluateBlockConditions(blocks, numericSource(kind, '10'));
    assert.deepEqual([...result.visible], ['safe']); assert.deepEqual([...result.unavailable], ['parent']);
  }
});
