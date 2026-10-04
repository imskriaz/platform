import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesConditionGroup, matchesTextConditionGroup, matchesRule, resolveConditionalSetting, resolveConditionImpacts } from './conditions.ts';
import { validateConditionGroup } from './validation.ts';

test('matches scalar, collection, empty, and numeric rules', () => {
  assert.equal(matchesRule({ field_key: 'country', operator: 'equals', value: 'BD' }, 'BD'), true);
  assert.equal(matchesRule({ field_key: 'tags', operator: 'contains', value: 'alumni' }, ['member', 'alumni']), true);
  assert.equal(matchesRule({ field_key: 'age', operator: 'greater_than_or_equal', value: 18 }, 21), true);
  assert.equal(matchesRule({ field_key: 'name', operator: 'is_empty' }, ''), true);
});

test('validates a reusable condition group against declared context keys', () => {
  assert.deepEqual(validateConditionGroup({
    match: 'all',
    rules: [{ field_key: 'member_type', operator: 'equals', value: 'alumni' }],
  }, new Set(['member_type', 'role'])), {
    match: 'all',
    rules: [{ field_key: 'member_type', operator: 'equals', value: 'alumni' }],
  });
  assert.throws(
    () => validateConditionGroup({ match: 'all', rules: [{ field_key: 'unknown', operator: 'equals', value: true }] }, new Set(['member_type'])),
    /condition rule field is invalid/u,
  );
});

test('reuses the same operator processor for arbitrary condition groups', () => {
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'role', operator: 'equals', value: 'admin' },
    { field_key: 'active', operator: 'equals', value: true },
  ], { role: 'admin', active: true }), true);
  assert.equal(matchesConditionGroup('any', [
    { field_key: 'role', operator: 'equals', value: 'admin' },
    { field_key: 'role', operator: 'equals', value: 'editor' },
  ], { role: 'editor' }), true);
  assert.equal(matchesConditionGroup('all', [], {}), false);
});

test('resolves matching impacts in declaration order with later settings winning', () => {
  const impacts = resolveConditionImpacts([
    {
      key: 'student', match: 'all',
      rules: [{ field_key: 'role', operator: 'equals', value: 'student' }],
      impacts: [{ setting: 'display.visible', value: true }, { setting: 'input.required', value: false }],
    },
    {
      key: 'adult-student', match: 'all',
      rules: [
        { field_key: 'role', operator: 'equals', value: 'student' },
        { field_key: 'age', operator: 'greater_than_or_equal', value: 18 },
      ],
      impacts: [{ setting: 'input.required', value: true }],
    },
  ], { role: 'student', age: 22 });

  assert.deepEqual(impacts, [
    { setting: 'display.visible', value: true },
    { setting: 'input.required', value: true },
  ]);
  assert.equal(resolveConditionalSetting('input.required', false, [{
    key: 'adult', match: 'all',
    rules: [{ field_key: 'age', operator: 'greater_than_or_equal', value: 18 }],
    impacts: [{ setting: 'input.required', value: true }],
  }], { age: 22 }), true);
});


test('text-entered comparisons reuse typed matching without changing ordinary strict rules', () => {
  const rules = [{ field_key: 'amount', operator: 'equals' as const, value: '5' }, { field_key: 'accepted', operator: 'equals' as const, value: 'false' }];
  assert.equal(matchesTextConditionGroup('all', rules, { amount: 5, accepted: false }), true);
  assert.equal(matchesConditionGroup('all', rules, { amount: 5, accepted: false }), false);
  assert.equal(matchesTextConditionGroup('all', [{ field_key: 'tags', operator: 'contains', value: 'false' }], { tags: [false, true] }), true);
  assert.equal(matchesTextConditionGroup('any', [], {}), false);
  assert.equal(matchesTextConditionGroup('all', [{ field_key: 'constructor', operator: 'is_empty' }], {}), true);
  assert.equal(matchesTextConditionGroup('all', [{ ...rules[0]!, value: 'invalid' }], { amount: 5 }), false);
});
