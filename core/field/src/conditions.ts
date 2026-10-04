import type {
  ConditionGroup,
  ConditionOperator,
  ConditionRule,
  FieldCondition,
  FieldConditionImpact,
  FieldValue,
  FieldValueMap,
  FieldSettingPath,
} from './types.ts';

export function matchesCondition(
  condition: FieldCondition,
  values: FieldValueMap,
): boolean {
  return matchesConditionGroup(condition.match, condition.rules, values);
}

export function matchesConditionGroup(
  match: ConditionGroup['match'],
  rules: readonly ConditionRule[],
  values: FieldValueMap,
): boolean {
  if (rules.length === 0) return false;
  const results = rules.map((rule) => matchesRule(rule, Object.hasOwn(values, rule.field_key) ? values[rule.field_key] : undefined));
  return match === 'all' ? results.every(Boolean) : results.some(Boolean);
}

/** Match comparison values entered as text against typed field answers. */
export function matchesTextConditionGroup(
  match: ConditionGroup['match'],
  rules: readonly ConditionRule[],
  values: FieldValueMap,
): boolean {
  return matchesConditionGroup(match, rules.map((rule) => {
    const actual = Object.hasOwn(values, rule.field_key) ? values[rule.field_key] : undefined;
    const scalar = Array.isArray(actual) ? actual.find((value) => value !== null) : actual;
    const expected = rule.value;
    const value = typeof expected === 'string' && typeof scalar === 'number' && expected.trim() && Number.isFinite(Number(expected)) ? Number(expected)
      : typeof scalar === 'boolean' && (expected === 'true' || expected === 'false') ? expected === 'true'
      : expected;
    return { ...rule, value };
  }), values);
}

export function resolveConditionImpacts(
  conditions: readonly FieldCondition[],
  values: FieldValueMap,
): FieldConditionImpact[] {
  const resolved = new Map<FieldConditionImpact['setting'], FieldConditionImpact>();
  for (const condition of conditions) {
    if (!matchesCondition(condition, values)) continue;
    for (const impact of condition.impacts) resolved.set(impact.setting, impact);
  }
  return [...resolved.values()];
}

export function resolveConditionalSetting<T extends FieldValue>(
  setting: FieldSettingPath,
  fallback: T,
  conditions: readonly FieldCondition[],
  values: FieldValueMap,
): FieldValue {
  const impact = resolveConditionImpacts(conditions, values)
    .find((candidate) => candidate.setting === setting);
  return impact?.value ?? fallback;
}

export function matchesRule(rule: ConditionRule, actual: FieldValue | undefined): boolean {
  const expected = rule.value;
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
  if (Array.isArray(actual) || Array.isArray(expected)) return false;
  const left = typeof actual === 'number' ? actual : Number(actual);
  const right = typeof expected === 'number' ? expected : Number(expected);
  return Number.isFinite(left) && Number.isFinite(right) && comparator(left, right);
}
