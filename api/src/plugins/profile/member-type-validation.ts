import { InvalidMemberTypeInputError } from './member-type-errors.ts';
import { MEMBER_TYPE_SCOPE_TYPES, type MemberTypeScope, type SaveMemberTypeInput } from './member-type-types.ts';

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const ID_PATTERN = /^[1-9][0-9]{0,18}$/u;

export function memberTypeScope(value: MemberTypeScope): MemberTypeScope {
  if (!MEMBER_TYPE_SCOPE_TYPES.includes(value.scope_type)) invalid();
  if (value.scope_type === 'platform') {
    if (value.network_id !== undefined) invalid();
    return { scope_type: 'platform' };
  }
  return { scope_type: 'network', network_id: positiveId(value.network_id) };
}

export function memberTypeKey(value: unknown): string {
  const result = boundedString(value, 100, 1);
  if (!KEY_PATTERN.test(result)) invalid();
  return result;
}

export function saveMemberTypeInput(value: unknown): SaveMemberTypeInput {
  const input = object(value);
  if (input.definition_state === 'inherit' || input.definition_state === 'deleted') {
    exactKeys(input, ['member_type_key', 'definition_state', 'revision']);
    return { member_type_key: memberTypeKey(input.member_type_key), definition_state: input.definition_state,
      ...(input.revision === undefined ? {} : { revision: revision(input.revision) }) };
  }
  exactKeys(input, [
    'member_type_key', 'definition_state', 'singular_name', 'plural_name', 'description', 'status',
    'is_default', 'allow_self_selection', 'directory_visibility', 'directory_filterable', 'sort_order', 'revision',
  ]);
  if (input.definition_state !== 'defined') invalid();
  if (input.status !== 'active' && input.status !== 'inactive') invalid();
  if (input.directory_visibility !== 'visible' && input.directory_visibility !== 'hidden') invalid();
  const result: SaveMemberTypeInput = {
    member_type_key: memberTypeKey(input.member_type_key),
    definition_state: 'defined',
    singular_name: boundedTrimmedString(input.singular_name, 120),
    plural_name: boundedTrimmedString(input.plural_name, 120),
    description: boundedTrimmedString(input.description, 500, true),
    status: input.status,
    is_default: boolean(input.is_default),
    allow_self_selection: boolean(input.allow_self_selection),
    directory_visibility: input.directory_visibility,
    directory_filterable: boolean(input.directory_filterable),
    sort_order: integer(input.sort_order, 0, 1_000_000),
    ...(input.revision === undefined ? {} : { revision: revision(input.revision) }),
  };
  if (result.status === 'inactive' && (result.is_default || result.allow_self_selection)) invalid();
  if (result.directory_visibility === 'hidden' && result.directory_filterable) invalid();
  return result;
}

function positiveId(value: unknown): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) invalid();
  return value;
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) invalid();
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
function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid();
  return value;
}
function integer(value: unknown, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) invalid();
  return value as number;
}
export function memberTypeRevision(value: unknown): string {
  return revision(value);
}
function revision(value: unknown): string {
  const result = boundedString(value, 43, 43);
  if (!/^[A-Za-z0-9_-]{43}$/u.test(result)) invalid();
  return result;
}
function invalid(): never { throw new InvalidMemberTypeInputError(); }
