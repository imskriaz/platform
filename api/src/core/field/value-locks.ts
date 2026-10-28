import type { PoolClient } from 'pg';
import { fieldValueLockIdentity, isFieldValueLocked, resolveEffectiveFieldState, fieldConditionValueKinds, type FieldDefinition, type FieldGroupDefinition, type FieldAudienceContext, type FieldSchemaDefinition, type FieldSubmissionPersistedState, type NormalizedFieldSubmissionAnswer } from '@platform/field';

export type FieldValueLockOwner = {
  context: 'profile' | 'post' | 'form_draft'; resourceKey: string; userId: string;
  networkId?: string; siteId?: string;
};
export const fieldValueLockLimits = Object.freeze({ markers: 2_000 });

export class PostgreSQLFieldValueLocks {
  async serialize(client: PoolClient, owner: FieldValueLockOwner): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`field-values:${JSON.stringify(scope(owner))}`]);
  }

  async snapshot(client: PoolClient, owner: FieldValueLockOwner, answers: readonly NormalizedFieldSubmissionAnswer[]): Promise<FieldSubmissionPersistedState> {
    const result = await client.query<{ field_id: string; occurrence_path: string[]; first_saved_at: Date; server_now: Date }>(`
      SELECT field_id::TEXT, occurrence_path, first_saved_at, clock_timestamp() AS server_now
      FROM field_value_lock WHERE context_key=$1 AND resource_key=$2 AND network_id=$3::BIGINT AND site_id=$4::BIGINT
      ORDER BY field_id, occurrence_path LIMIT 2001
    `, scope(owner));
    if (result.rows.length > fieldValueLockLimits.markers) throw new RangeError('Field first-save history exceeds its bound.');
    const serverNow = result.rows[0]?.server_now ?? (await client.query<{ server_now: Date }>('SELECT clock_timestamp() AS server_now')).rows[0]?.server_now;
    if (!(serverNow instanceof Date) || !Number.isFinite(serverNow.getTime())) throw new TypeError('Field lock clock is unavailable.');
    return { now: serverNow.getTime(), first_saved: Object.fromEntries(result.rows.map((row) => [fieldValueLockIdentity(row.field_id, row.occurrence_path), row.first_saved_at.getTime()])), answers };
  }

  async record(client: PoolClient, owner: FieldValueLockOwner, answers: readonly NormalizedFieldSubmissionAnswer[]): Promise<void> {
    if (answers.length > 500) throw new RangeError('Field value history exceeds its bound.');
    if (answers.length === 0) return;
    await this.serialize(client, owner);
    const existing = await this.snapshot(client, owner, []);
    const added = new Set(answers.flatMap((answer) => answer.field_id && existing.first_saved[fieldValueLockIdentity(answer.field_id, answer.occurrence_path)] === undefined
      ? [fieldValueLockIdentity(answer.field_id, answer.occurrence_path)] : []));
    if (Object.keys(existing.first_saved).length + added.size > fieldValueLockLimits.markers) throw new RangeError('Field first-save history is full.');
    if (answers.some((answer) => !answer.field_id || !/^[1-9][0-9]*$/u.test(answer.field_id))) throw new TypeError('Field identity is unavailable.');
    await client.query(`INSERT INTO field_value_lock (context_key, resource_key, network_id, site_id, owner_user_id, field_id, occurrence_path)
      SELECT $1,$2,$3::BIGINT,$4::BIGINT,$5::BIGINT, value.field_id::BIGINT,value.occurrence_path
      FROM jsonb_to_recordset($6::JSONB) AS value(field_id TEXT, occurrence_path UUID[]) ON CONFLICT DO NOTHING`,
    [...scope(owner), owner.context === 'post' ? null : owner.userId, JSON.stringify(answers.map(({ field_id, occurrence_path }) => ({ field_id, occurrence_path })))]);
  }

  async erase(client: PoolClient, owner: FieldValueLockOwner): Promise<void> {
    await client.query('DELETE FROM field_value_lock WHERE context_key=$1 AND resource_key=$2 AND network_id=$3::BIGINT AND site_id=$4::BIGINT', scope(owner));
  }
}

export function fieldValueLockedOccurrences(schema: FieldSchemaDefinition, persisted: FieldSubmissionPersistedState, audience?: FieldAudienceContext): Array<{ field_key: string; occurrence_path: string[] }> {
  type Definition = { field: FieldDefinition; groups: readonly FieldGroupDefinition[] };
  const definitions = new Map<string, Definition>();
  const visit = (groups: readonly FieldGroupDefinition[], ancestors: readonly FieldGroupDefinition[] = []): void => {
    for (const group of groups) {
      const lineage = group.repeat ? [...ancestors, group] : ancestors;
      for (const field of group.fields) if (field.id) definitions.set(field.id, { field, groups: lineage });
      visit(group.groups, lineage);
    }
  };
  visit(schema.groups);
  const kinds = fieldConditionValueKinds([...definitions.values()].map(({ field }) => field));
  const validPath = (definition: Definition, path: unknown): path is string[] =>
    Array.isArray(path) && path.length <= 4 && path.length === definition.groups.length + (definition.field.repeat ? 1 : 0)
    && path.every((part) => typeof part === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(part));
  return Object.keys(persisted.first_saved).flatMap((identity) => {
    let decoded: unknown;
    try { decoded = JSON.parse(identity); } catch { return []; }
    if (!Array.isArray(decoded) || decoded.length !== 2 || typeof decoded[0] !== 'string') return [];
    const target = definitions.get(decoded[0]); const path = decoded[1];
    if (!target || !validPath(target, path) || fieldValueLockIdentity(decoded[0], path) !== identity) return [];
    if (target.field.input.password || target.field.field_type === 'password' || target.field.field_type === 'hidden') return [];
    const values = Object.fromEntries(persisted.answers.flatMap((answer) => {
      const source = answer.field_id ? definitions.get(answer.field_id) : undefined;
      if (!source || source.field.key !== answer.field_key || source.field.value_kind !== answer.value_kind || !validPath(source, answer.occurrence_path)
        || (source.field.repeat && source !== target) || source.groups.length > target.groups.length
        || !source.groups.every((group, index) => target.groups[index] === group)
        || !answer.occurrence_path.every((part, index) => path[index] === part)) return [];
      return [[answer.field_key, answer.value]];
    }));
    const state = resolveEffectiveFieldState(target.field, values, audience, kinds);
    return state.visible && state.access !== 'hidden' && state.access !== 'redacted' && isFieldValueLocked(state.field, path, persisted)
      ? [{ field_key: target.field.key, occurrence_path: [...path] }] : [];
  });
}

function scope(owner: FieldValueLockOwner): [string, string, string, string] {
  if (!['profile', 'post', 'form_draft'].includes(owner.context) || !owner.resourceKey || owner.resourceKey.length > 200 || !/^[1-9][0-9]*$/u.test(owner.userId)
    || (owner.context === 'profile' && owner.resourceKey !== owner.userId)
    || (owner.context === 'post' && !/^[1-9][0-9]*$/u.test(owner.resourceKey))
    || (owner.context !== 'profile' && (!/^[1-9][0-9]*$/u.test(owner.networkId ?? '') || !/^[1-9][0-9]*$/u.test(owner.siteId ?? '')))) throw new TypeError('Invalid field value owner.');
  return [owner.context, owner.resourceKey, owner.context === 'profile' ? '0' : owner.networkId!, owner.context === 'profile' ? '0' : owner.siteId!];
}
