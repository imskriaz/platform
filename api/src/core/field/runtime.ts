import {
  processFieldSubmission,
  recoverFieldSubmission,
  autoFillValuesForField,
  defaultValueForField,
  resolveEffectiveFieldState,
  resolveConditionImpacts,
  resolveFieldSourceRecords,
  validateFieldSchemaDefinition,
  type FieldConditionImpact,
  type FieldDefinition,
  type EffectiveFieldState,
  type FieldSchemaDefinition,
  type FieldSource,
  type FieldSourceProviderRegistry,
  type FieldSourceRecord,
  type FieldSubmissionOptions,
  type FieldSubmissionAnswer,
  type FieldValueMap,
  type FieldAudienceContext,
  type FieldConditionValueKinds,
} from '@platform/field';
import type { CoreFieldContext, CoreHooks } from '../extensions/core-hooks.ts';

/** Universal Core field runtime used by every schema-driven screen. */
export class FieldRuntime {
  private readonly hooks?: CoreHooks;

  constructor(hooks?: CoreHooks) {
    this.hooks = hooks;
  }

  async validateSchema(
    value: unknown,
    context: CoreFieldContext,
    expected?: { contextKey?: string; schemaKey?: string },
  ): Promise<FieldSchemaDefinition> {
    const candidate = validateFieldSchemaDefinition(
      this.hooks
        ? await this.hooks.applyFilters('core.field.schema.before_validate', value as FieldSchemaDefinition, context)
        : value,
      expected,
    );
    await this.hooks?.doAction('core.field.schema.validated', candidate, context);
    return candidate;
  }

  async validateValues(
    schema: FieldSchemaDefinition,
    values: readonly FieldSubmissionAnswer[],
    context: CoreFieldContext,
  ): Promise<readonly FieldSubmissionAnswer[]> {
    const candidate = this.hooks
      ? await this.hooks.applyFilters('core.field.values.before_validate', values, schema, context)
      : values;
    return candidate;
  }

  async evaluateConditions(
    field: FieldDefinition,
    values: FieldValueMap,
    context: CoreFieldContext,
    kinds?: FieldConditionValueKinds,
  ): Promise<readonly FieldConditionImpact[]> {
    if (field.conditions_enabled === false) return [];
    const result = resolveConditionImpacts(field.conditions, values, kinds);
    return this.hooks
      ? this.hooks.applyFilters('core.field.conditions.evaluate', result, field, values, context)
      : result;
  }

  async resolveSource(
    source: FieldSource,
    providers: FieldSourceProviderRegistry,
    context: CoreFieldContext,
    options: { search?: string; signal?: AbortSignal } = {},
  ): Promise<readonly FieldSourceRecord[]> {
    if (source.enabled === false) return [];
    const result = await resolveFieldSourceRecords(source, providers, options);
    return this.hooks
      ? this.hooks.applyFilters('core.field.source.records', result, source, context)
      : result;
  }

  async resolveState(
    field: FieldDefinition,
    values: FieldValueMap,
    audience: FieldAudienceContext,
    context: CoreFieldContext,
    kinds?: FieldConditionValueKinds,
  ): Promise<EffectiveFieldState> {
    const result = resolveEffectiveFieldState(field, values, audience, kinds);
    return this.hooks
      ? this.hooks.applyFilters('core.field.state.resolve', result, field, values, audience, context)
      : result;
  }

  async resolveDefault(
    field: FieldDefinition,
    values: FieldValueMap,
    records: readonly FieldSourceRecord[],
    context: CoreFieldContext,
  ) {
    if (field.default?.enabled === false) return undefined;
    const result = defaultValueForField(field, values, records);
    return this.hooks
      ? this.hooks.applyFilters('core.field.default.resolve', result, field, values, records, context)
      : result;
  }

  async resolveAutoFill(
    field: FieldDefinition,
    record: FieldSourceRecord,
    allowedTargetKeys: ReadonlySet<string>,
    context: CoreFieldContext,
  ) {
    if (!field.suggestions?.enabled || field.suggestions.source.enabled === false) return {};
    const result = autoFillValuesForField(field, record, allowedTargetKeys);
    const filtered = this.hooks
      ? await this.hooks.applyFilters('core.field.autofill.resolve', result, field, record, context)
      : result;
    const disabledTargets = new Set(field.suggestions.mappings.filter((mapping) => mapping.enabled === false).map((mapping) => mapping.target_field_key));
    for (const mapping of field.suggestions.mappings) if (mapping.enabled !== false) disabledTargets.delete(mapping.target_field_key);
    return Object.fromEntries(Object.entries(filtered).filter(([key]) => !disabledTargets.has(key)));
  }

  async processSubmission(
    schema: FieldSchemaDefinition,
    answers: unknown,
    context: CoreFieldContext,
    options?: FieldSubmissionOptions,
  ) {
    const candidate = Array.isArray(answers) ? answers as FieldSubmissionAnswer[] : [];
    const filtered = this.hooks
      ? await this.validateValues(schema, candidate, context)
      : candidate;
    const result = processFieldSubmission(schema, filtered, options);
    await this.hooks?.doAction('core.field.values.validated', schema, result, context);
    return result;
  }

  async recoverSubmission(
    schema: FieldSchemaDefinition,
    answers: readonly FieldSubmissionAnswer[],
    context: CoreFieldContext,
    options?: FieldSubmissionOptions,
  ) {
    const filtered = this.hooks ? await this.validateValues(schema, answers, context) : answers;
    const result = recoverFieldSubmission(schema, filtered, options);
    await this.hooks?.doAction('core.field.values.validated', schema, result, context);
    return result;
  }
}
