import { matchesTextConditionGroup, type FieldValueMap } from '@platform/field';
import type { FormConfirmation, FormConfirmationCondition, FormConfirmationRule } from './types';

export function selectConfirmation(rules: readonly FormConfirmationRule[] | undefined, values: FieldValueMap, fallback: FormConfirmation): FormConfirmation {
  return rules?.find((rule) => matchesTextConditionGroup(rule.match, rule.conditions, values))?.confirmation ?? fallback;
}

export function changeConfirmationOperator(condition: FormConfirmationCondition, operator: FormConfirmationCondition['operator']): FormConfirmationCondition {
  return { field_key: condition.field_key, operator,
    ...(operator === 'is_empty' || operator === 'is_not_empty' ? {} : { value: condition.value ?? '' }),
  };
}

export function moveConfirmationRule(rules: readonly FormConfirmationRule[], index: number, direction: -1 | 1): FormConfirmationRule[] {
  const next = [...rules];
  const target = index + direction;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
