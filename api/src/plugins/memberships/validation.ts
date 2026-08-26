import { validateConditionGroup } from '@alumnicommons/field';
import { createHash } from 'node:crypto';
import { InvalidMembershipInputError } from './errors.ts';
import type {
  EndUserMembershipCommand,
  MembershipEligibilityCondition,
  MembershipListQuery,
  NetworkSubscriptionCommand,
  NetworkSubscriptionListQuery,
  SaveNetworkPlanInput,
  SaveUserMembershipPlanInput,
  StartUserMembershipCommand,
} from './types.ts';

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const ID_PATTERN = /^[1-9][0-9]{0,18}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MAX_ENTITLEMENTS = 100;

export function membershipId(value: unknown): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) invalid();
  return value;
}

export function networkPlanInput(value: unknown): SaveNetworkPlanInput {
  const input = object(value);
  exactKeys(input, ['plan_key', 'name', 'description', 'status', 'entitlements']);
  if (!['draft', 'active', 'archived'].includes(input.status as string)) invalid();
  return {
    plan_key: key(input.plan_key),
    name: boundedTrimmedString(input.name, 160),
    description: boundedString(input.description, 4_000, 0),
    status: input.status as SaveNetworkPlanInput['status'],
    entitlements: entitlements(input.entitlements),
  };
}

export function userMembershipPlanInput(value: unknown): SaveUserMembershipPlanInput {
  const input = object(value);
  exactKeys(input, [
    'plan_key', 'name', 'description', 'status', 'allow_self_enrollment',
    'eligibility_conditions', 'duration_days', 'assigned_role_key', 'exit_role_key', 'entitlements', 'revision',
  ]);
  if (!['draft', 'active', 'archived'].includes(input.status as string)) invalid();
  return {
    plan_key: key(input.plan_key),
    name: boundedTrimmedString(input.name, 160),
    description: boundedString(input.description, 4_000, 0),
    status: input.status as SaveUserMembershipPlanInput['status'],
    allow_self_enrollment: boolean(input.allow_self_enrollment),
    eligibility_conditions: input.eligibility_conditions === null
      ? null
      : eligibilityCondition(input.eligibility_conditions),
    duration_days: nullablePositiveInteger(input.duration_days, 36_500),
    assigned_role_key: key(input.assigned_role_key),
    exit_role_key: key(input.exit_role_key),
    entitlements: entitlements(input.entitlements),
    ...(input.revision === undefined ? {} : { revision: revision(input.revision) }),
  };
}

export function membershipListQuery(value: unknown): MembershipListQuery {
  const input = object(value);
  exactKeys(input, ['search', 'status', 'limit', 'offset']);
  const search = boundedTrimmedString(input.search, 100, true);
  const limit = integer(input.limit, 1, 100);
  const offset = integer(input.offset, 0, 1_000_000);
  const status = input.status;
  if (status !== undefined && !['draft', 'active', 'archived', 'pending', 'cancelled', 'expired'].includes(status as string)) invalid();
  return {
    search,
    ...(status === undefined ? {} : { status: status as MembershipListQuery['status'] }),
    limit,
    offset,
  };
}

export function membershipKey(value: unknown): string {
  return key(value);
}

export function membershipRevision(value: unknown): string {
  return revision(value);
}

export function eligibilityCondition(value: unknown): MembershipEligibilityCondition {
  let condition: MembershipEligibilityCondition;
  try {
    condition = validateConditionGroup(value, undefined, true);
  } catch {
    invalid();
  }
  if (condition.rules.some(({ field_key: fieldKey }) =>
    fieldKey === 'membership'
    || fieldKey.startsWith('membership.')
    || fieldKey.startsWith('entitlement.'))) invalid();
  return condition;
}

export function startUserMembershipCommand(value: unknown): StartUserMembershipCommand {
  const input = object(value);
  exactKeys(input, ['command_key', 'network_id', 'user_id', 'user_membership_plan_key', 'effective_at']);
  return {
    command_key: commandKey(input.command_key),
    network_id: membershipId(input.network_id),
    user_id: membershipId(input.user_id),
    user_membership_plan_key: membershipKey(input.user_membership_plan_key),
    effective_at: timestamp(input.effective_at),
  };
}

export function endUserMembershipCommand(value: unknown): EndUserMembershipCommand {
  const input = object(value);
  exactKeys(input, ['command_key', 'network_id', 'user_id', 'action', 'effective_at']);
  if (input.action !== 'cancel' && input.action !== 'expire') invalid();
  return {
    command_key: commandKey(input.command_key),
    network_id: membershipId(input.network_id),
    user_id: membershipId(input.user_id),
    action: input.action,
    effective_at: timestamp(input.effective_at),
  };
}

export function networkSubscriptionCommand(value: unknown): NetworkSubscriptionCommand {
  const input = object(value);
  exactKeys(input, ['command_key', 'network_id', 'network_plan_id', 'action', 'effective_at']);
  if (!['activate', 'change', 'mark_past_due', 'suspend', 'cancel', 'expire'].includes(input.action as string)) invalid();
  const action = input.action as NetworkSubscriptionCommand['action'];
  const planId = input.network_plan_id === undefined ? undefined : membershipId(input.network_plan_id);
  if ((action === 'activate' || action === 'change') !== (planId !== undefined)) invalid();
  return {
    command_key: commandKey(input.command_key),
    network_id: membershipId(input.network_id),
    ...(planId ? { network_plan_id: planId } : {}),
    action,
    effective_at: timestamp(input.effective_at),
  };
}

export function networkSubscriptionListQuery(value: unknown): NetworkSubscriptionListQuery {
  const input = object(value);
  exactKeys(input, ['search', 'status', 'limit', 'offset']);
  const status = input.status;
  if (status !== undefined && !['trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired'].includes(status as string)) invalid();
  return {
    search: boundedTrimmedString(input.search, 100, true),
    ...(status === undefined ? {} : { status: status as NetworkSubscriptionListQuery['status'] }),
    limit: integer(input.limit, 1, 100),
    offset: integer(input.offset, 0, 1_000_000),
  };
}

export function membershipCommandRequestHash(
  command: StartUserMembershipCommand | EndUserMembershipCommand,
): string {
  return createHash('sha256').update(JSON.stringify(command)).digest('hex');
}

function entitlements(value: unknown): SaveNetworkPlanInput['entitlements'] {
  if (!Array.isArray(value) || value.length > MAX_ENTITLEMENTS) invalid();
  const result = value.map((raw) => {
    const input = object(raw);
    exactKeys(input, ['entitlement_key', 'value_kind', 'value']);
    const entitlementKey = key(input.entitlement_key);
    if (!['text', 'integer', 'decimal', 'boolean'].includes(input.value_kind as string)) invalid();
    const valueKind = input.value_kind as SaveNetworkPlanInput['entitlements'][number]['value_kind'];
    if (valueKind === 'boolean' && typeof input.value !== 'boolean') invalid();
    if (valueKind !== 'boolean' && typeof input.value !== 'string') invalid();
    if (valueKind === 'integer' && !/^-?(?:0|[1-9][0-9]*)$/u.test(input.value as string)) invalid();
    if (valueKind === 'decimal' && !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(input.value as string)) invalid();
    return { entitlement_key: entitlementKey, value_kind: valueKind, value: input.value as string | boolean };
  });
  if (new Set(result.map(({ entitlement_key: entitlementKey }) => entitlementKey)).size !== result.length) invalid();
  return result;
}

function commandKey(value: unknown): string {
  const result = boundedString(value, 36, 36).toLowerCase();
  if (!UUID_PATTERN.test(result)) invalid();
  return result;
}

function timestamp(value: unknown): string {
  const result = boundedString(value, 40, 20);
  const milliseconds = Date.parse(result);
  if (!Number.isFinite(milliseconds) || !/[zZ]|[+-][0-9]{2}:[0-9]{2}$/u.test(result)) invalid();
  // Lifecycle transitions are immediate. Accept a small clock-skew window but
  // never pretend that a future or historic command has been scheduled.
  if (Math.abs(milliseconds - Date.now()) > 5 * 60 * 1_000) invalid();
  return result;
}

function key(value: unknown): string {
  const result = boundedString(value, 100, 1);
  if (!KEY_PATTERN.test(result)) invalid();
  return result;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(value).some((item) => !allowed.includes(item))) invalid();
}

function boundedString(value: unknown, maximum: number, minimum: number): string {
  if (typeof value !== 'string' || [...value].length < minimum || [...value].length > maximum) invalid();
  return value;
}

function boundedTrimmedString(value: unknown, maximum: number, allowEmpty = false): string {
  const result = boundedString(value, maximum, allowEmpty ? 0 : 1);
  if (result.trim() !== result) invalid();
  return result;
}

function integer(value: unknown, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) invalid();
  return value as number;
}

function revision(value: unknown): string {
  const result = boundedString(value, 43, 43);
  if (!/^[A-Za-z0-9_-]{43}$/u.test(result)) invalid();
  return result;
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid();
  return value;
}

function nullablePositiveInteger(value: unknown, maximum: number): number | null {
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > maximum) invalid();
  return value as number;
}

function invalid(): never {
  throw new InvalidMembershipInputError();
}
