import { matchesConditionGroup, type FieldValueMap } from '@alumnicommons/field';
import type { MembershipEligibilityCondition } from './types.ts';

/** Uses the shared field condition engine so Profile and membership rules have identical semantics. */
export class MembershipEligibilityEvaluator {
  matches(condition: MembershipEligibilityCondition, values: FieldValueMap): boolean {
    if (condition.rules.length === 0) return true;
    return matchesConditionGroup(condition.match, condition.rules, values);
  }
}
