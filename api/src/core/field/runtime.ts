import {
  processFieldSubmission,
  recoverFieldSubmission,
  autoFillValuesForField,
  defaultValueForField,
  resolveEffectiveFieldState,
  resolveConditionImpacts,
  resolveFieldSourceRecords,
  validateFieldSchemaDefinition,
  validateRuntimeFieldDefinition,
  validateFieldSourceRecords,
  validateFieldAutoFillValues,
  assertFieldSubmissionAnswers,
  assertFieldSubmissionSchemaSupported,
  flattenFields,
  InvalidFieldSourceError,
  fieldSourceLimits,
  type FieldSourceQueryInput,
  type FieldSourceQueryResult,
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
  private readonly sources?: FieldSourceAdapter;

  constructor(hooks?: CoreHooks, sources?: FieldSourceAdapter) {
    this.hooks = hooks;
    this.sources = sources;
  }

  async querySource(schema: FieldSchemaDefinition, input: FieldSourceQueryInput, context: CoreFieldContext, options?: { signal?: AbortSignal; persisted?: import('@platform/field').FieldSubmissionPersistedState }): Promise<FieldSourceQueryResult> {
    if (!this.sources?.query) throw new InvalidFieldSourceError('Field sources are unavailable.');
    return this.sources.query(schema, input, context, options);
  }

  assertSupported(schema: FieldSchemaDefinition): void {
    if (!flattenFields(schema.groups).length) return;
    assertFieldSubmissionSchemaSupported(schema, { capabilities: { edit_locks: true,
      ...(this.sources ? { dynamic_sources: true, suggestions: true } : {}) } });
    this.sources?.assertSupported?.(schema);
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
      ? await this.hooks.applyFilters('core.field.values.before_validate', structuredClone(values), structuredClone(schema), context)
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
    const filtered = this.hooks ? await this.hooks.applyFilters('core.field.conditions.evaluate', result, field, values, context) : result;
    if (!Array.isArray(filtered)) throw new TypeError('Invalid field condition extension result.');
    if (filtered.length === 0) return [];
    return validateRuntimeFieldDefinition({ ...field, conditions: [{ key: 'runtime', match: 'all', rules: [{ field_key: field.key, operator: 'is_empty' }], impacts: filtered }] }).conditions[0]!.impacts;
  }

  async resolveSource(
    source: FieldSource,
    providers: FieldSourceProviderRegistry,
    context: CoreFieldContext,
    options: { search?: string; signal?: AbortSignal } = {},
  ): Promise<readonly FieldSourceRecord[]> {
    if (source.enabled === false) return [];
    const result = await resolveFieldSourceRecords(source, providers, options);
    const staticSource = source.type === 'custom' || source.type === 'entries';
    const limit = staticSource ? fieldSourceLimits.staticResults : source.query?.limit ?? 50;
    const filtered = this.hooks ? await this.hooks.applyFilters('core.field.source.records', result, structuredClone(source), context) : result;
    const records = validateFieldSourceRecords(filtered, limit);
    if (staticSource) {
      const identities = new Set((source.entries ?? []).map((entry) => entry.value));
      if (records.some((record) => typeof record.value !== 'string' || !identities.has(record.value)
        || typeof record.label !== 'string' || Object.keys(record).some((key) => !['value', 'label'].includes(key)))
        || new Set(records.map((record) => record.value)).size !== records.length) throw new InvalidFieldSourceError('The static source projection is invalid.');
    }
    return records;
  }

  async resolveState(
    field: FieldDefinition,
    values: FieldValueMap,
    audience: FieldAudienceContext,
    context: CoreFieldContext,
    kinds?: FieldConditionValueKinds,
  ): Promise<EffectiveFieldState> {
    const result = resolveEffectiveFieldState(field, values, audience, kinds);
    const filtered = this.hooks ? await this.hooks.applyFilters('core.field.state.resolve', structuredClone(result), field, values, audience, context) : result;
    const definition = validateRuntimeFieldDefinition(filtered.field);
    const priorities = { editable: 0, read_only: 1, redacted: 2, hidden: 3 };
    if (typeof filtered.visible !== 'boolean' || !Object.hasOwn(priorities, filtered.access)
      || definition.id !== field.id || definition.key !== field.key || definition.field_type !== field.field_type || definition.value_kind !== field.value_kind
      || priorities[filtered.access] < priorities[result.access] || (!result.visible && filtered.visible)) throw new TypeError('Invalid field state extension result.');
    const checkedValue = filtered.value === undefined ? undefined
      : validateRuntimeFieldDefinition({ ...definition, default: { type: 'custom', value: filtered.value } }).default?.value;
    return { ...filtered, field: definition, value: filtered.access === 'hidden' || filtered.access === 'redacted' ? undefined : checkedValue };
  }

  async resolveDefault(
    field: FieldDefinition,
    values: FieldValueMap,
    records: readonly FieldSourceRecord[],
    context: CoreFieldContext,
  ) {
    if (field.default?.enabled === false) return undefined;
    const result = defaultValueForField(field, values, records);
    const filtered = this.hooks ? await this.hooks.applyFilters('core.field.default.resolve', result, field, values, records, context) : result;
    return filtered === undefined ? undefined : validateRuntimeFieldDefinition({ ...field, default: { type: 'custom', value: filtered } }).default?.value;
  }

  async resolveAutoFill(
    field: FieldDefinition,
    record: FieldSourceRecord,
    allowedTargetKeys: ReadonlySet<string>,
    context: CoreFieldContext,
  ) {
    if (!field.suggestions?.enabled || field.suggestions.source.enabled === false || field.suggestions.mode !== 'auto_fill') return {};
    const result = autoFillValuesForField(field, record, allowedTargetKeys);
    const filtered = this.hooks
      ? await this.hooks.applyFilters('core.field.autofill.resolve', result, field, record, context)
      : result;
    const disabledTargets = new Set(field.suggestions.mappings.filter((mapping) => mapping.enabled === false).map((mapping) => mapping.target_field_key));
    for (const mapping of field.suggestions.mappings) if (mapping.enabled !== false) disabledTargets.delete(mapping.target_field_key);
    const enabledTargets = new Set(field.suggestions.mappings.filter((mapping) => mapping.enabled !== false && allowedTargetKeys.has(mapping.target_field_key)).map((mapping) => mapping.target_field_key));
    return validateFieldAutoFillValues(Object.fromEntries(Object.entries(filtered).filter(([key]) => !disabledTargets.has(key))), enabledTargets);
  }

  async processSubmission(
    schema: FieldSchemaDefinition,
    answers: unknown,
    context: CoreFieldContext,
    options?: FieldSubmissionOptions,
  ) {
    assertFieldSubmissionAnswers(answers);
    const candidate = answers as FieldSubmissionAnswer[];
    const filtered = this.hooks
      ? await this.validateValues(schema, candidate, context)
      : candidate;
    assertFieldSubmissionAnswers(filtered);
    const resolvedSchema = this.sources ? await this.sources.materialize(schema, filtered, context) : schema;
    const result = processFieldSubmission(resolvedSchema, filtered, { ...options, resolved_options: this.sources ? resolvedOptionKeys(schema) : options?.resolved_options });
    await this.hooks?.doAction('core.field.values.validated', schema, result, context);
    return result;
  }

  async recoverSubmission(
    schema: FieldSchemaDefinition,
    answers: readonly FieldSubmissionAnswer[],
    context: CoreFieldContext,
    options?: FieldSubmissionOptions,
  ) {
    assertFieldSubmissionAnswers(answers);
    const filtered = this.hooks ? await this.validateValues(schema, answers, context) : answers;
    assertFieldSubmissionAnswers(filtered);
    const resolvedSchema = this.sources ? await this.sources.materialize(schema, filtered, context) : schema;
    const result = recoverFieldSubmission(resolvedSchema, filtered, { ...options, resolved_options: this.sources ? resolvedOptionKeys(schema) : options?.resolved_options });
    await this.hooks?.doAction('core.field.values.validated', schema, result, context);
    return result;
  }
}

type FieldSourceAdapter = {
  assertSupported?(schema: FieldSchemaDefinition): void;
  materialize(schema: FieldSchemaDefinition, answers: readonly FieldSubmissionAnswer[], context: CoreFieldContext): Promise<FieldSchemaDefinition>;
  query?(schema: FieldSchemaDefinition, input: FieldSourceQueryInput, context: CoreFieldContext, options?: { signal?: AbortSignal; persisted?: import('@platform/field').FieldSubmissionPersistedState }): Promise<FieldSourceQueryResult>;
};
function resolvedOptionKeys(schema: FieldSchemaDefinition): ReadonlySet<string> {
  return new Set(flattenFields(schema.groups).filter((field) => field.options && field.options.enabled !== false && ['query', 'database', 'delegate'].includes(field.options.type)).map((field) => field.key));
}
