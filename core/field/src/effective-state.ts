import { fieldConditionValueKinds, resolveConditionImpacts, type FieldConditionValueKinds } from './conditions.ts';
import type {
  EffectiveFieldAccess,
  EffectiveFieldState,
  FieldAudienceContext,
  FieldConditionImpact,
  FieldDefinition,
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldValueMap,
  FieldVisibilityRule,
} from './types.ts';

const accessPriority: Readonly<Record<EffectiveFieldAccess, number>> = Object.freeze({
  editable: 0,
  read_only: 1,
  redacted: 2,
  hidden: 3,
});

export function resolveEffectiveFieldState(
  definition: FieldDefinition,
  values: FieldValueMap,
  audience: FieldAudienceContext = { roles: [], member_types: [], user_memberships: [] },
  kinds?: FieldConditionValueKinds,
): EffectiveFieldState {
  const field = structuredClone(definition);
  let visible = true;
  let value = values[field.key];
  for (const impact of resolveConditionImpacts(field.conditions_enabled === false ? [] : field.conditions, values, kinds)) {
    if (impact.setting === 'display.visible') visible = impact.value;
    else if (impact.setting === 'display.value') value = impact.value;
    else applySetting(field, impact);
  }

  let access = audienceAccess(field.visibility, audience);
  if (field.input.read_only) access = moreRestrictive(access, 'read_only');
  if (field.input.redact) access = moreRestrictive(access, 'redacted');
  if (field.input.remove_field || !visible) access = 'hidden';
  visible = visible && access !== 'hidden';

  return {
    field,
    visible,
    access,
    value: access === 'redacted' || access === 'hidden' ? undefined : value,
  };
}

export function resolveEffectiveFields(
  definitions: readonly FieldDefinition[],
  values: FieldValueMap,
  audience: FieldAudienceContext = { roles: [], member_types: [], user_memberships: [] },
): EffectiveFieldState[] {
  const kinds = fieldConditionValueKinds(definitions);
  return definitions.map((field) => resolveEffectiveFieldState(field, values, audience, kinds));
}

/**
 * Removes audience facts from a schema while preserving the effective access
 * decision for one principal. Stored definitions must never use this projection.
 */
export function projectFieldSchemaForAudience(
  schema: FieldSchemaDefinition,
  audience: FieldAudienceContext,
): FieldSchemaDefinition {
  return {
    ...structuredClone(schema),
    groups: schema.groups.map((group) => projectGroup(group, audience)),
  };
}

function projectGroup(
  group: FieldGroupDefinition,
  audience: FieldAudienceContext,
): FieldGroupDefinition {
  return {
    ...structuredClone(group),
    fields: group.fields.flatMap((definition) => {
      const access = audienceAccess(definition.visibility, audience);
      if (access === 'hidden') return [];
      const field = structuredClone(definition);
      field.visibility = [];
      if (access === 'read_only') {
        field.input.read_only = true;
        field.conditions = withoutSettingImpacts(field.conditions, 'input.read_only');
      } else if (access === 'redacted') {
        field.input.redact = true;
        field.conditions = withoutSettingImpacts(field.conditions, 'input.redact');
      }
      return [field];
    }),
    groups: group.groups.map((nested) => projectGroup(nested, audience)),
  };
}

function withoutSettingImpacts(
  conditions: FieldDefinition['conditions'],
  setting: 'input.read_only' | 'input.redact',
): FieldDefinition['conditions'] {
  return conditions.map((condition) => ({
    ...condition,
    impacts: condition.impacts.filter((impact) => impact.setting !== setting),
  }));
}

function audienceAccess(
  rules: readonly FieldVisibilityRule[],
  audience: FieldAudienceContext,
): EffectiveFieldAccess {
  let access: EffectiveFieldAccess = 'editable';
  for (const rule of rules) {
    const actual = rule.audience === 'role'
      ? (audience.roles ?? [])
      : rule.audience === 'member_type'
        ? (audience.member_types ?? [])
        : (audience.user_memberships ?? []);
    if (!rule.values.some((value) => actual.includes(value))) continue;
    access = moreRestrictive(access, rule.access);
  }
  return access;
}

function moreRestrictive(
  current: EffectiveFieldAccess,
  candidate: EffectiveFieldAccess,
): EffectiveFieldAccess {
  return accessPriority[candidate] > accessPriority[current] ? candidate : current;
}

function applySetting(field: FieldDefinition, impact: FieldConditionImpact): void {
  switch (impact.setting) {
    case 'general.label': field.general.label = impact.value; break;
    case 'general.render_type': field.general.render_type = impact.value; break;
    case 'general.description': field.general.description = impact.value; break;
    case 'general.placeholder': field.general.placeholder = impact.value; break;
    case 'general.description_placement': field.general.description_placement = impact.value; break;
    case 'general.size': field.general.size = impact.value; break;
    case 'general.label_visibility': field.general.label_visibility = impact.value; break;
    case 'general.width': field.general.width = impact.value; break;
    case 'general.break_before': field.general.break_before = impact.value; break;
    case 'input.required': field.input.required = impact.value; break;
    case 'input.mask': field.input.mask = impact.value; break;
    case 'input.read_only': field.input.read_only = impact.value; break;
    case 'input.password': field.input.password = impact.value; break;
    case 'input.edit_lock': field.input.edit_lock = impact.value; break;
    case 'input.edit_lock_seconds':
      if (impact.value === null) delete field.input.edit_lock_seconds;
      else field.input.edit_lock_seconds = impact.value;
      break;
    case 'input.redact': field.input.redact = impact.value; break;
    case 'input.moderation': field.input.moderation = impact.value; break;
    case 'input.remove_field': field.input.remove_field = impact.value; break;
    case 'display.visible':
    case 'display.value': break;
  }
}
