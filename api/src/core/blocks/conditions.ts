import { createHash } from 'node:crypto';
import { normalizedInteger, normalizedDecimal, resolveConditionalVisibility, type FieldValue, type FieldValueMap, type ConditionGroup } from '@platform/field';
import type { Block } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { normalizeBlockConditions } from './validation.ts';

export type BlockConditionPreview = { post_id: string; revision: string; source_revision: string; visible_client_ids: string[]; unavailable_client_ids: string[]; rendered_blocks: Block[] };
type SourceField = { field_key: string; value_kind: string; updated_at: string; answers: Array<{ occurrence_path: string[]; value: FieldValue; updated_at: string }> };
type Source = { post_id: string; fields: SourceField[] };
export type BlockConditionDecisions = { sourceRevision: string; visible: Set<string>; unavailable: Set<string> };
const emptySource: Source = { post_id: '', fields: [] };

export function publicConditionBlocks(blocks: readonly Block[], decisions: BlockConditionDecisions): Block[] {
  return blocks.filter(({ client_id }) => decisions.visible.has(client_id)).map((block) => {
    const content = { ...block.content }; delete content.conditions;
    return { ...block, content };
  });
}

/** Only the owning API transaction can read this private projection. */
export async function resolveBlockConditions(client: PoolClient, postId: string, blocks: readonly Block[]): Promise<BlockConditionDecisions> {
  const references = new Set<string>();
  for (const block of blocks) if (block.content.conditions !== undefined) {
    for (const condition of normalizeBlockConditions(block.content.conditions)) for (const rule of condition.rules as Array<{ field_key: string }>) references.add(rule.field_key);
  }
  if (references.size > 500) throw new RangeError('Block condition sources exceed their bound.');
  const result = references.size ? await client.query<{ source: unknown }>('SELECT block_condition_source($1::BIGINT, $2::TEXT[]) AS source', [postId, [...references].sort()]) : undefined;
  const source = result ? parseSource(result.rows[0]?.source, postId) : emptySource;
  return evaluateBlockConditions(blocks, source);
}

export function evaluateBlockConditions(blocks: readonly Block[], source: Source): BlockConditionDecisions {
  const sourceRevision = createHash('sha256').update(JSON.stringify(source)).digest('base64url');
  const fields = new Map(source.fields.map((field) => [field.field_key, field]));
  const values: Record<string, FieldValue | undefined> = {};
  const unavailableFields = new Set<string>();
  for (const field of source.fields) {
    if (field.answers.length > 1 || field.answers.some(({ occurrence_path }) => occurrence_path.length > 0)) unavailableFields.add(field.field_key);
    else {
      try {
        const value = field.answers[0]?.value ?? null;
        if (numericKind(field.value_kind) && value !== null && typeof value !== 'string') throw new TypeError('Numeric condition sources must preserve exact text.');
        values[field.field_key] = numericKind(field.value_kind) ? numericValue(value, field.value_kind) : value;
      } catch { unavailableFields.add(field.field_key); }
    }
  }
  const visible = new Set<string>(); const unavailable = new Set<string>();
  const byId = new Map(blocks.map((block) => [block.client_id, block]));
  const own = new Map<string, boolean>();
  for (const block of blocks) {
    let show = true;
    try {
      if (block.content.conditions !== undefined) {
        const conditions = normalizeBlockConditions(block.content.conditions) as unknown as Array<ConditionGroup & { visible: boolean }>;
        if (conditions.some(({ rules }) => rules.some(({ field_key }) => !fields.has(field_key) || unavailableFields.has(field_key)))) {
          unavailable.add(block.client_id); show = false;
        } else {
          const typed = conditions.map((group) => ({ ...group, rules: group.rules.map((rule) => {
            const kind = fields.get(rule.field_key)!.value_kind;
            if (!numericKind(kind) || rule.operator === 'is_empty' || rule.operator === 'is_not_empty') return rule;
            return { ...rule, value: Array.isArray(rule.value) ? rule.value.map((value) => numericValue(value, kind)) : numericValue(rule.value, kind) };
          }) }));
          show = resolveConditionalVisibility(typed, values as FieldValueMap);
        }
      }
    } catch { unavailable.add(block.client_id); show = false; }
    own.set(block.client_id, show);
  }
  for (const block of blocks) {
    let current: Block | undefined = block; const visited = new Set<string>(); let show = true;
    while (current) {
      if (visited.has(current.client_id) || !own.get(current.client_id)) { show = false; break; }
      visited.add(current.client_id);
      if (!current.parent_client_id) break;
      current = byId.get(current.parent_client_id);
      if (!current) show = false;
    }
    if (show) visible.add(block.client_id);
  }
  return { sourceRevision, visible, unavailable };
}

function numericKind(value: string): value is 'integer' | 'decimal' {
  return value === 'integer' || value === 'decimal';
}

function numericValue(value: unknown, kind: 'integer' | 'decimal'): string | null {
  if (value === null) return null;
  // Historical JSON numbers beyond the safe range may already have lost digits.
  if (typeof value === 'number' && Math.abs(value) > Number.MAX_SAFE_INTEGER) throw new TypeError('Unsafe numeric condition value.');
  return kind === 'integer' ? normalizedInteger(value) : normalizedDecimal(value);
}

function parseSource(value: unknown, postId: string): Source {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Buffer.byteLength(JSON.stringify(value), 'utf8') > 1024 * 1024) throw new Error('Block condition source is unavailable.');
  const source = value as Partial<Source>;
  if (!hasOnlyKeys(source, ['post_id', 'fields']) || source.post_id !== postId || !Array.isArray(source.fields) || source.fields.length > 500) throw new Error('Block condition source is unavailable.');
  const keys = new Set<string>(); let answers = 0;
  for (const field of source.fields) {
    if (!field || typeof field !== 'object' || Array.isArray(field) || !hasOnlyKeys(field, ['field_key', 'value_kind', 'updated_at', 'answers'])
      || typeof field.field_key !== 'string' || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(field.field_key)
      || keys.has(field.field_key) || !['text', 'integer', 'decimal', 'boolean', 'timestamp', 'json'].includes(field.value_kind)
      || !Array.isArray(field.answers) || typeof field.updated_at !== 'string' || field.updated_at.length > 128) throw new Error('Block condition source is unavailable.');
    keys.add(field.field_key);
    for (const answer of field.answers) {
      answers += 1;
      if (answers > 500 || !answer || typeof answer !== 'object' || Array.isArray(answer) || !hasOnlyKeys(answer, ['occurrence_path', 'value', 'updated_at'])
        || !Array.isArray(answer.occurrence_path) || answer.occurrence_path.length > 4
        || answer.occurrence_path.some((part) => typeof part !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(part))
        || typeof answer.updated_at !== 'string' || answer.updated_at.length > 128 || !isValue(answer.value)) throw new Error('Block condition source is unavailable.');
    }
  }
  return source as Source;
}

function hasOnlyKeys(value: object, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(value).every((key) => allowed.has(key));
}

function isValue(value: unknown): value is FieldValue {
  return value === null || typeof value === 'boolean' || typeof value === 'string' && value.length <= 16_384
    || typeof value === 'number' && Number.isFinite(value)
    || Array.isArray(value) && value.length <= 200 && value.every((part) => !Array.isArray(part) && isValue(part));
}
