import {
  FieldSourceProviderRegistry, InvalidFieldSourceError, flattenFields,
  assertFieldSubmissionAnswers, validateFieldSchemaDefinition, resolveEffectiveFieldState, isFieldValueLocked,
  fieldSchemaLimits, fieldSourceLimits as sharedFieldSourceLimits,
  type FieldDefinition, type FieldSchemaDefinition, type FieldSource, type FieldSourceRecord, type FieldSubmissionAnswer,
  type FieldScalarValue, type FieldSubmissionPersistedState, type FieldGroupDefinition,
  type FieldSourceQueryInput, type FieldSourceQueryResult,
} from '@platform/field';
import type { CoreFieldContext } from '../extensions/core-hooks.ts';
import type { PublicPostReferenceServiceContract } from '../posts/service.ts';
import type { FieldRuntime } from './runtime.ts';

export type { FieldSourcePurpose, FieldSourceQueryInput, FieldSourceQueryResult } from '@platform/field';
export const contentFieldSource = Object.freeze({ provider: 'core.content', resource: 'published_posts', fields: ['id', 'title', 'slug', 'post_type'] as const });
export const fieldSourceLimits = Object.freeze({ concurrency: sharedFieldSourceLimits.concurrency, pending: sharedFieldSourceLimits.pending,
  timeoutMs: sharedFieldSourceLimits.timeout, records: sharedFieldSourceLimits.results, staticResults: sharedFieldSourceLimits.staticResults,
  lookups: sharedFieldSourceLimits.lookups, bytes: sharedFieldSourceLimits.materializationBytes });

/** Providers expose owned public projections; configuration never names SQL or tables. */
export class FieldSourceService {
  private active = 0;
  private readonly posts: PublicPostReferenceServiceContract;
  private readonly runtime: Pick<FieldRuntime, 'resolveSource'>;
  constructor(posts: PublicPostReferenceServiceContract, runtime: Pick<FieldRuntime, 'resolveSource'>) {
    this.posts = posts;
    this.runtime = runtime;
  }

  assertSupported(schema: FieldSchemaDefinition): void {
    const fields = flattenFields(schema.groups); const scopes = repeatScopes(schema.groups);
    for (const field of fields) {
      for (const source of [field.options, field.default, field.suggestions?.enabled ? field.suggestions.source : undefined]) {
        if (source?.enabled !== false && source && ['query', 'database'].includes(source.type)) validateSource(source);
      }
      if (field.options?.enabled !== false && field.options?.type === 'delegate') {
        const source = fields.find((candidate) => candidate.key === field.options?.delegate_field_key);
        if (!source?.options || source.options.enabled === false || !within(scopes.get(field.key)!, scopes.get(source.key)!)) invalid('The delegated choices are unavailable.');
      }
      if (field.suggestions?.enabled && field.suggestions.source.enabled !== false) {
        if (!['text', 'select', 'radio'].includes(field.field_type) || field.repeat || field.suggestions.source.type === 'delegate') invalid('The Suggestions source is unsupported.');
        const allowed = ['query', 'database'].includes(field.suggestions.source.type) ? contentFieldSource.fields : ['value', 'label'];
        for (const mapping of field.suggestions.mappings.filter((mapping) => mapping.enabled !== false)) {
          const target = fields.find((candidate) => candidate.key === mapping.target_field_key);
          if (!target || target.repeat || ['json', 'boolean'].includes(target.value_kind) || !within(scopes.get(target.key)!, scopes.get(field.key)!) || !within(scopes.get(field.key)!, scopes.get(target.key)!) || !allowed.includes(mapping.source_field as never)) invalid('The Suggestions mapping is unavailable.');
        }
      }
    }
  }

  async resolve(source: FieldSource, context: CoreFieldContext, options: { search?: string; selected?: string; signal?: AbortSignal } = {}): Promise<readonly FieldSourceRecord[]> {
    if (source.enabled === false) return [];
    options.signal?.throwIfAborted();
    validateSearch(options.search);
    if (!context.tenant || !context.actor?.userId) invalid('The field requester is unavailable.');
    if (source.type === 'delegate') invalid('Delegated choices require their owning schema.');
    if (source.type === 'custom' || source.type === 'entries') {
      const authorizedValues = new Set((source.entries ?? []).map((entry) => entry.value));
      const records = await this.runtime.resolveSource(source, new FieldSourceProviderRegistry([]), context, options);
      if (records.some((record) => typeof record.value !== 'string' || !authorizedValues.has(record.value) || typeof record.label !== 'string' || Object.keys(record).some((key) => !['value', 'label'].includes(key)))
        || new Set(records.map((record) => record.value)).size !== records.length) invalid('The static source projection is invalid.');
      return records.filter((record) => (options.selected === undefined || record.value === options.selected)
        && (!options.search || String(record.label ?? '').toLocaleLowerCase().includes(options.search.toLocaleLowerCase())));
    }
    validateSource(source);
    const tenant = context.tenant; const authorizedIds = new Set<string>();
    const registry = new FieldSourceProviderRegistry([{
      key: contentFieldSource.provider,
      resolve: async (request, signal) => {
        signal?.throwIfAborted();
        const fixed = request.filters.find((filter) => filter.field === 'id')?.value;
        if (options.selected !== undefined && fixed !== undefined && options.selected !== fixed) invalid('The selected content does not match this source.');
        const identity = options.selected ?? fixed;
        if (identity !== undefined && !validId(identity)) invalid('The selected content is invalid.');
        if (this.active >= fieldSourceLimits.concurrency) invalid('The content source is busy.');
        this.active++;
        try {
          const records = await this.posts.listPublishedReferences(tenant, { limit: request.limit,
            ...(identity === undefined ? {} : { post_id: identity as string }), ...(request.search ? { search: request.search } : {}) });
          signal?.throwIfAborted();
          if (!Array.isArray(records) || records.length > request.limit) invalid('The content source is unavailable.');
          return records.map((post) => {
            if (!validId(post.id) || (identity !== undefined && post.id !== identity)) invalid('The content source returned a foreign identity.');
            authorizedIds.add(post.id);
            return { id: post.id, title: post.title, slug: post.slug, post_type: post.post_type };
          });
        } finally { this.active--; }
      },
    }]);
    const records = await this.runtime.resolveSource(source, registry, context, options);
    if (new Set(records.map((record) => record.id)).size !== records.length || records.some((record) => typeof record.id !== 'string' || !authorizedIds.has(record.id)
      || contentFieldSource.fields.some((key) => typeof record[key] !== 'string')
      || Object.keys(record).some((key) => !contentFieldSource.fields.includes(key as never)))) invalid('The content projection is invalid.');
    return records;
  }

  async query(schema: FieldSchemaDefinition, input: FieldSourceQueryInput, context: CoreFieldContext, options: { signal?: AbortSignal; persisted?: FieldSubmissionPersistedState } = {}): Promise<FieldSourceQueryResult> {
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || (input.answers !== undefined && !Array.isArray(input.answers)) || (input.occurrence_path !== undefined && !Array.isArray(input.occurrence_path))
      || (input.selected !== undefined && (typeof input.selected !== 'string' || input.selected.length > 500))) invalid('The source request is invalid.');
    if (input.revision !== schema.revision || !['options', 'default', 'suggestions'].includes(input.purpose)) invalid('The field schema changed.');
    assertFieldSubmissionAnswers(input.answers ?? []); validateSearch(input.search);
    const path = input.occurrence_path ?? [];
    if (path.length > 4 || path.some((part) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(part))) invalid('The field occurrence is invalid.');
    this.assertSupported(schema);
    const fields = flattenFields(schema.groups); const field = fields.find((candidate) => candidate.key === input.field_key);
    if (!field) invalid('The field is unavailable.');
    const local = occurrenceValues(input.answers ?? [], path);
    const state = resolveEffectiveFieldState(field, local, context.audience);
    if (!state.visible || state.access !== 'editable' || isFieldValueLocked(state.field, path, options.persisted)) invalid('The field is unavailable.');
    let source = input.purpose === 'suggestions' ? field.suggestions?.source : field[input.purpose];
    if (input.purpose === 'suggestions' && !field.suggestions?.enabled) source = undefined;
    if (!source || source.enabled === false) return { revision: schema.revision, records: [], choices: [], values: {} };
    if (input.purpose === 'default' && source.type === 'custom' && 'value' in source) {
      const value = source.value;
      return { revision: schema.revision, records: [], choices: [], values: value !== undefined && !Array.isArray(value) ? { [field.key]: value as FieldScalarValue } : {} };
    }
    if (source.type === 'delegate') {
      const delegated = fields.find((candidate) => candidate.key === source!.delegate_field_key);
      if (!delegated) invalid('The delegated source is unavailable.');
      const delegatedAccess = resolveEffectiveFieldState(delegated, local, context.audience);
      if (!delegatedAccess.visible || delegatedAccess.access === 'hidden' || delegatedAccess.access === 'redacted') invalid('The delegated source is unavailable.');
      if (input.purpose === 'default') {
        const value = local[source.delegate_field_key ?? ''];
        return { revision: schema.revision, records: [], choices: [], values: value !== undefined && !Array.isArray(value) ? { [field.key]: value } : {} };
      }
      const visited = new Set([field.key]);
      while (source.type === 'delegate') {
        const target = fields.find((candidate) => candidate.key === source!.delegate_field_key);
        if (!target || visited.has(target.key) || !target.options || target.options.enabled === false) invalid('The delegated choices are unavailable.');
        visited.add(target.key);
        const access = resolveEffectiveFieldState(target, local, context.audience);
        if (!access.visible || access.access === 'hidden' || access.access === 'redacted') invalid('The delegated choices are unavailable.');
        source = target.options;
      }
    }
    const records = await this.resolve(source, context, { search: input.search, selected: input.selected, signal: options.signal });
    const values: Record<string, FieldScalarValue> = {};
    const valueKey = ['query', 'database'].includes(source.type) ? source.query!.value_field : 'value';
    const labelKey = ['query', 'database'].includes(source.type) ? source.query!.label_field : 'label';
    if (input.selected !== undefined) {
      const record = records.find((record) => record[valueKey] === input.selected);
      if (!record) invalid('The selected value is no longer available.');
      values[field.key] = record[valueKey]!;
      if (input.purpose === 'suggestions' && field.suggestions?.mode === 'auto_fill') {
        for (const mapping of field.suggestions.mappings.filter((mapping) => mapping.enabled !== false)) {
          const target = fields.find((candidate) => candidate.key === mapping.target_field_key)!;
          const access = resolveEffectiveFieldState(target, { ...local, [field.key]: input.selected }, context.audience);
          if (!access.visible || access.access !== 'editable' || isFieldValueLocked(access.field, path, options.persisted)) invalid('A Suggestions target is unavailable.');
          const value = record[mapping.source_field]; if (value !== undefined) values[target.key] = value;
        }
      }
    } else if (input.purpose === 'default') {
      const value = records[0]?.[valueKey]; if (value !== undefined) values[field.key] = value;
    }
    return { revision: schema.revision, records, choices: records.map((record) => ({ value: String(record[valueKey]), label: optionLabel(record[labelKey]) })), values };
  }

  async materialize(schema: FieldSchemaDefinition, answers: readonly FieldSubmissionAnswer[], context: CoreFieldContext, signal?: AbortSignal): Promise<FieldSchemaDefinition> {
    assertFieldSubmissionAnswers(answers); this.assertSupported(schema);
    signal = signal ? AbortSignal.any([signal, AbortSignal.timeout(fieldSourceLimits.timeoutMs)]) : AbortSignal.timeout(fieldSourceLimits.timeoutMs);
    const result = structuredClone(schema); const fields = flattenFields(result.groups);
    for (const field of fields) {
      if (!field.input.remove_field || (field.conditions_enabled !== false && field.conditions.some((condition) => condition.enabled !== false
        && condition.impacts.some((impact) => impact.setting === 'input.remove_field' && impact.value === false)))) continue;
      // Permanently removed controls need no provider work, even during server validation.
      if (field.options && ['query', 'database', 'delegate'].includes(field.options.type)) field.options = { type: 'entries', entries: [] };
      delete field.default; delete field.suggestions;
    }
    const definitions = flattenFields(schema.groups);
    const optionRoot = (key: string) => {
      const visited = new Set<string>(); let candidate = definitions.find((field) => field.key === key);
      while (candidate?.options?.type === 'delegate' && candidate.options.enabled !== false) {
        if (visited.has(candidate.key)) invalid('The delegated choices are circular.');
        visited.add(candidate.key); candidate = definitions.find((field) => field.key === candidate!.options!.delegate_field_key);
      }
      return candidate?.key;
    };
    let lookups = 0; let bytes = 0;
    const cache = new Map<string, readonly FieldSourceRecord[]>();
    const resolve = async (source: FieldSource, selected?: string) => {
      const key = JSON.stringify([source, selected]); const cached = cache.get(key); if (cached) return cached;
      if (++lookups > fieldSourceLimits.lookups) invalid('The field lookup budget is exhausted.');
      signal!.throwIfAborted();
      const records = await this.resolve(source, context, { selected, signal });
      bytes += new TextEncoder().encode(JSON.stringify(records)).byteLength;
      if (bytes > fieldSourceLimits.bytes) invalid('The field source payload is too large.');
      cache.set(key, records); return records;
    };
    const visited = new Set<string>(); const visiting = new Set<string>();
    const generated = new Set<string>();
    const scopes = repeatScopes(schema.groups);
    const choices = async (field: FieldDefinition): Promise<void> => {
      if (visited.has(field.key) || !field.options || field.options.enabled === false) return;
      if (visiting.has(field.key)) invalid('The delegated choices are circular.');
      visiting.add(field.key); const source = field.options;
      if (source.type === 'delegate') {
        const target = fields.find((candidate) => candidate.key === source.delegate_field_key);
        if (!target) invalid('The delegated choices are unavailable.');
        const depth = scopes.get(field.key)?.length ?? 0;
        const paths = answers.filter((answer) => answer.field_key === field.key).map((answer) => answer.occurrence_path.slice(0, depth));
        for (const path of paths.length ? paths : [[]]) {
          const state = resolveEffectiveFieldState(target, occurrenceValues(answers, path), context.audience);
          if (!state.visible || state.access === 'hidden' || state.access === 'redacted') invalid('The delegated choices are unavailable.');
        }
        await choices(target); field.options = structuredClone(target.options);
      } else if (source.type === 'query' || source.type === 'database') {
        const records = [...await resolve(source)]; const selected = new Set(answers.filter((answer) => optionRoot(answer.field_key) === field.key)
          .flatMap((answer) => Array.isArray(answer.value) ? answer.value : [answer.value]).filter((value): value is string => typeof value === 'string' && value !== ''));
        if (selected.size > 100) invalid('Too many selected values.');
        const ids = new Set(records.map((record) => record[source.query!.value_field]));
        for (const value of selected) if (!ids.has(value)) {
          const record = (await resolve(source, value)).find((record) => record[source.query!.value_field] === value);
          if (!record) invalid('A selected value is no longer available.');
          records.push(record); ids.add(value);
        }
        field.options = { type: 'entries', entries: records.map((record) => ({ value: String(record[source.query!.value_field]), label: optionLabel(record[source.query!.label_field]) })) };
      }
      visiting.delete(field.key); visited.add(field.key);
    };
    for (const field of fields) await choices(field);
    for (const field of fields) {
      signal.throwIfAborted();
      if (field.default?.enabled !== false && field.default && ['query', 'database'].includes(field.default.type)) {
        const source = field.default; const records = await resolve(source); const value = records[0]?.[source.query!.value_field];
        field.default = value === undefined ? undefined : { type: 'custom', value };
      }
      const suggestions = field.suggestions;
      if (!suggestions?.enabled || suggestions.source.enabled === false) continue;
      for (const answer of answers.filter((answer) => answer.field_key === field.key && answer.value !== '' && answer.value !== null)) {
          if (typeof answer.value !== 'string') invalid('The selected value is invalid.');
          const local = occurrenceValues(answers, answer.occurrence_path); const access = resolveEffectiveFieldState(field, local, context.audience);
          if (!access.visible || access.access !== 'editable') invalid('The Suggestions source is unavailable.');
          const valueKey = ['query', 'database'].includes(suggestions.source.type) ? suggestions.source.query!.value_field : 'value';
          const record = (await resolve(suggestions.source, answer.value)).find((record) => record[valueKey] === answer.value);
          if (!record) invalid('The selected value is no longer available.');
          if (suggestions.mode !== 'auto_fill') continue;
          const mappings = [...new Map(suggestions.mappings.filter((mapping) => mapping.enabled !== false).map((mapping) => [mapping.target_field_key, mapping])).values()];
          for (const mapping of mappings) {
            const target = fields.find((candidate) => candidate.key === mapping.target_field_key)!; const value = record[mapping.source_field];
            if (value === undefined) continue;
            const state = resolveEffectiveFieldState(target, local, context.audience);
            if (!state.visible || state.access !== 'editable') invalid('A Suggestions target is unavailable.');
            const identity = JSON.stringify([target.key, field.key, answer.value]);
            if (generated.has(identity)) continue;
            generated.add(identity);
            if (target.conditions_enabled === false) target.conditions = target.conditions.map((condition) => ({ ...condition, enabled: false }));
            let sequence = target.conditions.length; let key = 'lookup-' + sequence;
            while (target.conditions.some((condition) => condition.key === key)) key = 'lookup-' + (++sequence);
            if (target.conditions.length >= fieldSchemaLimits.conditions) invalid('The Suggestions condition budget is exhausted.');
            const condition = { key, match: 'all' as const, rules: [{ field_key: field.key, operator: 'equals' as const, value: answer.value }], impacts: [{ setting: 'display.value' as const, value }] };
            bytes += new TextEncoder().encode(JSON.stringify(condition)).byteLength;
            if (bytes > fieldSourceLimits.bytes) invalid('The Suggestions payload is too large.');
            target.conditions.push(condition);
            target.conditions_enabled = true;
          }
      }
      delete field.suggestions;
    }
    return validateFieldSchemaDefinition(result);
  }
}

function validateSearch(search?: string) { if (search !== undefined && (typeof search !== 'string' || search.length > 160)) invalid('The source search is too long.'); }
function optionLabel(value: unknown): string { if (typeof value !== 'string') invalid('The source label is invalid.'); return value.slice(0, 500).replace(/[\uD800-\uDBFF]$/u, ''); }
function occurrenceValues(answers: readonly FieldSubmissionAnswer[], path: readonly string[]) {
  return Object.fromEntries(answers.filter((answer) => answer.occurrence_path.length <= path.length && answer.occurrence_path.every((part, index) => path[index] === part)).map((answer) => [answer.field_key, answer.value as FieldScalarValue]));
}
function repeatScopes(groups: readonly FieldGroupDefinition[], scope: readonly string[] = [], result = new Map<string, readonly string[]>()) {
  for (const group of groups) { const next = group.repeat ? [...scope, group.key] : scope; for (const field of group.fields) result.set(field.key, next); repeatScopes(group.groups, next, result); }
  return result;
}
function within(target: readonly string[], source: readonly string[]): boolean { return source.length <= target.length && source.every((key, index) => target[index] === key); }
function validateSource(source: FieldSource): void {
  const query = source.query;
  if (source.provider_key !== contentFieldSource.provider || !query || query.resource !== contentFieldSource.resource
    || query.value_field !== 'id' || !['title', 'slug'].includes(query.label_field)
    || (query.search_field !== undefined && query.search_field !== 'title') || query.order !== undefined
    || (query.filters?.length ?? 0) > 1 || (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > sharedFieldSourceLimits.results))
    || query.filters?.some((filter) => filter.field !== 'id' || filter.operator !== 'equals' || !validId(filter.value))) invalid('This field source is unsupported by the registered content provider.');
}
function validId(value: unknown): value is string { return typeof value === 'string' && /^[1-9][0-9]{0,18}$/u.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n; }
function invalid(message: string): never { throw new InvalidFieldSourceError(message); }
