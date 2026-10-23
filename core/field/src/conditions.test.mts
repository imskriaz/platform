import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldConditionValueKinds, matchesConditionGroup, matchesTextConditionGroup, matchesRule, resolveConditionalSetting, resolveConditionImpacts, resolveConditionalVisibility } from './conditions.ts';
import { validateConditionGroup } from './validation.ts';

test('disabled conditions do not match or override active impacts and resume with retained rules', () => {
  const condition = {
    key: 'required', enabled: false, match: 'all' as const,
    rules: [{ field_key: 'role', operator: 'equals' as const, value: 'admin' }],
    impacts: [{ setting: 'input.required' as const, value: true }],
  };
  assert.deepEqual(resolveConditionImpacts([condition], { role: 'admin' }), []);
  assert.equal(resolveConditionalSetting('input.required', false, [condition], { role: 'admin' }), false);
  assert.deepEqual(resolveConditionImpacts([{ ...condition, enabled: true }], { role: 'admin' }), condition.impacts);
  assert.deepEqual(resolveConditionImpacts([{ ...condition, enabled: undefined }], { role: 'admin' }), condition.impacts);
  assert.deepEqual(condition.rules, [{ field_key: 'role', operator: 'equals', value: 'admin' }]);
});

test('show and hide conditions apply their inverse default and later matched overrides', () => {
  const show = { match: 'all' as const, rules: [{ field_key: 'role', operator: 'equals' as const, value: 'admin' }], visible: true };
  const hide = { ...show, visible: false };
  assert.equal(resolveConditionalVisibility([], {}), true);
  assert.equal(resolveConditionalVisibility([show], { role: 'admin' }), true);
  assert.equal(resolveConditionalVisibility([show], { role: 'guest' }), false);
  assert.equal(resolveConditionalVisibility([hide], { role: 'admin' }), false);
  assert.equal(resolveConditionalVisibility([hide], { role: 'guest' }), true);
  assert.equal(resolveConditionalVisibility([show, hide], { role: 'admin' }), false);
  assert.equal(resolveConditionalVisibility([hide, show], { role: 'admin' }), true);
});

test('matches scalar, collection, empty, and numeric rules', () => {
  assert.equal(matchesRule({ field_key: 'country', operator: 'equals', value: 'BD' }, 'BD'), true);
  assert.equal(matchesRule({ field_key: 'tags', operator: 'contains', value: 'alumni' }, ['member', 'alumni']), true);
  assert.equal(matchesRule({ field_key: 'age', operator: 'greater_than_or_equal', value: 18 }, 21), true);
  assert.equal(matchesRule({ field_key: 'name', operator: 'is_empty' }, ''), true);
});

test('numeric range rules preserve exact decimal and BIGINT order without altering strict equality', () => {
  const exact = '1000000000000.000000000001';
  assert.equal(matchesRule({ field_key: 'amount', operator: 'greater_than', value: 1000000000000 }, exact), true);
  assert.equal(matchesRule({ field_key: 'amount', operator: 'less_than', value: exact }, 1000000000000), true);
  assert.equal(matchesRule({ field_key: 'amount', operator: 'greater_than_or_equal', value: exact }, exact), true);
  assert.equal(matchesRule({ field_key: 'amount', operator: 'less_than_or_equal', value: exact }, exact), true);
  assert.equal(matchesRule({ field_key: 'count', operator: 'greater_than', value: '9007199254740992' }, '9007199254740993'), true);
  assert.equal(matchesRule({ field_key: 'amount', operator: 'equals', value: 5 }, '5'), false);
  assert.equal(matchesRule({ field_key: 'text', operator: 'equals', value: '1' }, '01'), false);
  for (const value of [undefined, null, false, '', [], 'invalid']) {
    assert.equal(matchesRule({ field_key: 'amount', operator: 'less_than_or_equal', value: 0 }, value), false);
  }
});

test('declared numeric field kinds canonicalize equality, ranges, and membership without rounding', () => {
  const kinds = fieldConditionValueKinds([
    { key: 'count', value_kind: 'integer' },
    { key: 'amount', value_kind: 'decimal' },
    { key: 'label', value_kind: 'text' },
  ]);
  const count = '9007199254740993';
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'count', operator: 'equals', value: '0009007199254740993' },
  ], { count }, kinds), true);
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'count', operator: 'in', value: ['9007199254740992', count] },
  ], { count }, kinds), true);
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'count', operator: 'greater_than', value: '9007199254740992' },
  ], { count }, kinds), true);
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'amount', operator: 'equals', value: '1000000000000.000000000001' },
  ], { amount: '1000000000000.000000000001' }, kinds), true);
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'amount', operator: 'less_than', value: '1000000000000.000000000002' },
  ], { amount: '1000000000000.000000000001' }, kinds), true);
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'label', operator: 'equals', value: '01' },
  ], { label: '1' }, kinds), false);
  assert.equal(matchesConditionGroup('all', [
    { field_key: 'count', operator: 'equals', value: 'not-a-number' },
  ], { count }, kinds), false);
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
  assert.equal(matchesTextConditionGroup('all', [{ field_key: 'amounts', operator: 'contains', value: '5' }], { amounts: ['9007199254740993', 5] }), true);
  assert.equal(matchesTextConditionGroup('any', [], {}), false);
  assert.equal(matchesTextConditionGroup('all', [{ field_key: 'constructor', operator: 'is_empty' }], {}), true);
  assert.equal(matchesTextConditionGroup('all', [{ ...rules[0]!, value: 'invalid' }], { amount: 5 }), false);
  const exact = '1000000000000.000000000001';
  assert.equal(matchesTextConditionGroup('all', [{ ...rules[0]!, value: exact }], { amount: 1000000000000 }), false);
  assert.equal(matchesTextConditionGroup('all', [{ field_key: 'amount', operator: 'less_than', value: exact }], { amount: 1000000000000 }), true);
});
