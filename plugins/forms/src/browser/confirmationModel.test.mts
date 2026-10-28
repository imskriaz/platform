import assert from 'node:assert/strict';
import test from 'node:test';
import { changeConfirmationOperator, moveConfirmationRule, selectConfirmation, resolveFormConfirmation } from './confirmationModel.ts';
import type { FormConfirmation, FormConfirmationRule, FormDefinition } from './types.ts';

const fallback: FormConfirmation = { type: 'redirect', message: 'Continue', url: 'https://example.test/thanks' };
const rule: FormConfirmationRule = { key: 'vip', name: 'VIP', match: 'all', conditions: [{ field_key: 'member', operator: 'equals', value: 'vip' }], confirmation: { type: 'message', message: 'VIP received' } };

test('repeated values participate in routing and bounded confirmation interpolation', () => {
  const repeatedRule = { ...rule, conditions: [{ field_key: 'member', operator: 'contains' as const, value: 'vip' }], confirmation: { type: 'page' as const, page: '/thanks', message: '{{ field("member") }}' } };
  const values = { 'member::occurrence::b': 'vip', 'member::occurrence::a': 'guest' };
  assert.equal(selectConfirmation([repeatedRule], values, fallback), repeatedRule.confirmation);
  const form = { id: '1', name: 'Preview', confirmation: fallback, confirmations: [repeatedRule] } as FormDefinition;
  assert.deepEqual(resolveFormConfirmation(form, values), { type: 'page', page: '/thanks', message: 'guest, vip' });
  assert.throws(() => resolveFormConfirmation(form, { 'member::occurrence::a': 'vip'.repeat(1500) }), /too large/);
});

test('selects first matching rule and preserves default when no conditions match', () => {
  assert.equal(selectConfirmation([rule], { member: 'vip' }, fallback), rule.confirmation);
  assert.equal(selectConfirmation([rule], { member: 'other' }, fallback), fallback);
  assert.equal(selectConfirmation([{ ...rule, conditions: [] }], {}, fallback), fallback);
  assert.equal(selectConfirmation(undefined, {}, fallback), fallback);
});

test('uses Core condition semantics for checkbox values, empty arrays and all/any', () => {
  const second = { field_key: 'tags', operator: 'contains' as const, value: 'accepted' };
  assert.equal(selectConfirmation([{ ...rule, conditions: [...rule.conditions, second] }], { member: 'vip', tags: ['accepted'] }, fallback), rule.confirmation);
  assert.equal(selectConfirmation([{ ...rule, conditions: [...rule.conditions, second] }], { member: 'vip', tags: [] }, fallback), fallback);
  assert.equal(selectConfirmation([{ ...rule, match: 'any', conditions: [...rule.conditions, second] }], { tags: ['accepted'] }, fallback), rule.confirmation);
  assert.equal(selectConfirmation([{ ...rule, conditions: [{ field_key: 'tags', operator: 'is_empty' }] }], { tags: [] }, fallback), rule.confirmation);
});

test('reordering changes precedence without changing rule identities or input', () => {
  const later = { ...rule, key: 'later', confirmation: { type: 'message' as const, message: 'Later' } };
  const rules = [rule, later];
  const moved = moveConfirmationRule(rules, 1, -1);
  assert.equal(selectConfirmation(moved, { member: 'vip' }, fallback), later.confirmation);
  assert.deepEqual(rules, [rule, later]);
  assert.deepEqual(moveConfirmationRule(rules, 0, -1), rules);
});

test('empty operators remove old comparison values and switching back supplies a value', () => {
  const empty = changeConfirmationOperator(rule.conditions[0]!, 'is_empty');
  assert.equal(Object.hasOwn(empty, 'value'), false);
  assert.equal(changeConfirmationOperator(empty, 'equals').value, '');
  assert.equal(rule.conditions[0]!.value, 'vip');
});

test('matches editor comparison text against typed numeric and boolean answers', () => {
  assert.equal(selectConfirmation([{ ...rule, conditions: [{ field_key: 'rating', operator: 'equals', value: '5' }] }], { rating: 5 }, fallback), rule.confirmation);
  assert.equal(selectConfirmation([{ ...rule, conditions: [{ field_key: 'consent', operator: 'equals', value: 'false' }] }], { consent: false }, fallback), rule.confirmation);
  assert.equal(selectConfirmation([{ ...rule, conditions: [{ field_key: 'rating', operator: 'equals', value: 'invalid' }] }], { rating: 5 }, fallback), fallback);
});
