import { compareNumericValues, normalizedDecimal, normalizedInteger } from './numeric.ts';
import type {
  ConditionGroup,
  ConditionOperator,
  ConditionRule,
  FieldCondition,
  FieldConditionImpact,
  FieldDefinition,
  FieldValue,
  FieldValueKind,
  FieldValueMap,
  FieldSettingPath,
} from './types.ts';

export type FieldConditionValueKinds = ReadonlyMap<string, FieldValueKind>;

export function fieldConditionValueKinds(fields: readonly Pick<FieldDefinition, 'key' | 'value_kind'>[]): FieldConditionValueKinds {
  return new Map(fields.map((field) => [field.key, field.value_kind]));
}

export function matchesCondition(
  condition: FieldCondition,
  values: FieldValueMap,
  kinds?: FieldConditionValueKinds,
): boolean {
  return condition.enabled !== false && matchesConditionGroup(condition.match, condition.rules, values, kinds);
}

export function matchesConditionGroup(
  match: ConditionGroup['match'],
  rules: readonly ConditionRule[],
  values: FieldValueMap,
  kinds?: FieldConditionValueKinds,
): boolean {
  if (rules.length === 0) return false;
  const results = rules.map((rule) => matchesRule(rule, Object.hasOwn(values, rule.field_key) ? values[rule.field_key] : undefined, kinds?.get(rule.field_key)));
  return match === 'all' ? results.every(Boolean) : results.some(Boolean);
}

/** The first action sets the inverse default; later matching groups override it. */
export function resolveConditionalVisibility(
  conditions: readonly (ConditionGroup & { visible: boolean })[],
  values: FieldValueMap,
  kinds?: FieldConditionValueKinds,
): boolean {
  let visible = conditions.length === 0 || !conditions[0]!.visible;
  for (const condition of conditions) {
    if (matchesConditionGroup(condition.match, condition.rules, values, kinds)) visible = condition.visible;
  }
  return visible;
}

/** Match comparison values entered as text against typed field answers. */
export function matchesTextConditionGroup(
  match: ConditionGroup['match'],
  rules: readonly ConditionRule[],
  values: FieldValueMap,
): boolean {
  return matchesConditionGroup(match, rules.map((rule) => {
    const actual = Object.hasOwn(values, rule.field_key) ? values[rule.field_key] : undefined;
    const scalar = Array.isArray(actual)
      ? actual.find((value) => typeof value === 'number') ?? actual.find((value) => value !== null)
      : actual;
    const expected = rule.value;
    const value = typeof expected === 'string' && typeof scalar === 'number' && compareNumericValues(expected, Number(expected)) === 0 ? Number(expected)
      : typeof scalar === 'boolean' && (expected === 'true' || expected === 'false') ? expected === 'true'
      : expected;
    return { ...rule, value };
  }), values);
}

export function resolveConditionImpacts(
  conditions: readonly FieldCondition[],
  values: FieldValueMap,
  kinds?: FieldConditionValueKinds,
): FieldConditionImpact[] {
  const resolved = new Map<FieldConditionImpact['setting'], FieldConditionImpact>();
  for (const condition of conditions) {
    if (!matchesCondition(condition, values, kinds)) continue;
    for (const impact of condition.impacts) resolved.set(impact.setting, impact);
  }
  return [...resolved.values()];
}

export function resolveConditionalSetting<T extends FieldValue>(
  setting: FieldSettingPath,
  fallback: T,
  conditions: readonly FieldCondition[],
  values: FieldValueMap,
  kinds?: FieldConditionValueKinds,
): FieldValue {
  const impact = resolveConditionImpacts(conditions, values, kinds)
    .find((candidate) => candidate.setting === setting);
  return impact?.value ?? fallback;
}

export function matchesRule(rule: ConditionRule, actual: FieldValue | undefined, kind?: FieldValueKind): boolean {
  let expected = rule.value;
  if ((kind === 'integer' || kind === 'decimal') && rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty') {
    try { actual = numericOperand(actual, kind); expected = numericOperand(expected, kind); }
    catch { return false; }
  }
  switch (rule.operator) {
    case 'is_empty': return isEmpty(actual);
    case 'is_not_empty': return !isEmpty(actual);
    case 'equals': return equals(actual, expected);
    case 'not_equals': return !equals(actual, expected);
    case 'contains': return contains(actual, expected);
    case 'not_contains': return !contains(actual, expected);
    case 'starts_with': return text(actual).startsWith(text(expected));
    case 'ends_with': return text(actual).endsWith(text(expected));
    case 'greater_than': return compare(actual, expected, (left, right) => left > right);
    case 'greater_than_or_equal': return compare(actual, expected, (left, right) => left >= right);
    case 'less_than': return compare(actual, expected, (left, right) => left < right);
    case 'less_than_or_equal': return compare(actual, expected, (left, right) => left <= right);
    case 'in': return Array.isArray(expected) && expected.some((value) => equals(actual, value));
    case 'not_in': return Array.isArray(expected) && expected.every((value) => !equals(actual, value));
  }
}

function numericOperand(value: FieldValue | undefined, kind: 'integer' | 'decimal'): FieldValue | undefined {
  const normalize = kind === 'integer' ? normalizedInteger : normalizedDecimal;
  const scalar = (item: Exclude<FieldValue, readonly unknown[]> | undefined) => {
    if (item === undefined || item === null || item === '') return item;
    if (typeof item === 'number' && Math.abs(item) > Number.MAX_SAFE_INTEGER) throw new TypeError('Unsafe numeric condition value.');
    return normalize(item);
  };
  return Array.isArray(value) ? value.map((item) => scalar(item)!) : scalar(value);
}

function isEmpty(value: FieldValue | undefined): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function equals(left: FieldValue | undefined, right: FieldValue | undefined): boolean {
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left)
      && Array.isArray(right)
      && left.length === right.length
      && left.every((value, index) => equals(value, right[index]));
  }
  return left === right;
}

function contains(actual: FieldValue | undefined, expected: FieldValue | undefined): boolean {
  if (Array.isArray(actual)) return actual.some((value) => equals(value, expected));
  return text(actual).includes(text(expected));
}

function text(value: FieldValue | undefined): string {
  if (value === undefined || value === null || Array.isArray(value)) return '';
  return String(value);
}

function compare(
  actual: FieldValue | undefined,
  expected: FieldValue | undefined,
  comparator: (left: number, right: number) => boolean,
): boolean {
  const order = compareNumericValues(actual, expected);
  return order !== undefined && comparator(order, 0);
}
