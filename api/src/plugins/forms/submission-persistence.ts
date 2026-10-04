import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FormSubmissionConflictError, InvalidStoredFormError } from './errors.ts';
import { databaseTimestamp } from './form-records.ts';
import type { FormSubmissionReceipt, NormalizedFormAnswer } from './types.ts';

type StoredAnswerRow = {
  field_id: string;
  field_key: string;
  occurrence_path: string[];
  submitted_by_user_id: string | null;
  value_kind: NormalizedFormAnswer['valueKind'];
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: Date | null;
  value_json: unknown | null;
  submitted_at: Date;
};

export async function storeSubmission(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
  submissionKey: string,
  submitterId: string,
  answers: readonly NormalizedFormAnswer[],
  beforeInsert?: () => Promise<void>,
): Promise<FormSubmissionReceipt> {
  validateNormalizedAnswers(answers);
  const existing = await existingSubmission(client, tenant, formId, submissionKey);
  if (existing.length > 0) {
    if (!sameSubmission(existing, answers, submitterId)) throw new FormSubmissionConflictError();
    return receipt(formId, submissionKey, existing[0]!.submitted_at, true);
  }
  await beforeInsert?.();
  const submittedAt = await insertSubmission(
    client,
    tenant,
    formId,
    submissionKey,
    submitterId,
    answers,
  );
  return receipt(formId, submissionKey, submittedAt, false);
}

async function existingSubmission(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
  submissionKey: string,
): Promise<StoredAnswerRow[]> {
  const result = await client.query<StoredAnswerRow>(`
    SELECT data.field_id::TEXT,
           field.field_key,
           data.occurrence_path,
           data.submitted_by_user_id::TEXT,
           data.value_kind,
           data.value_text,
           data.value_integer::TEXT,
           data.value_decimal::TEXT,
           data.value_boolean,
           data.value_timestamp,
           data.value_json,
           data.submitted_at
    FROM form_data AS data
    JOIN fields AS field ON field.id = data.field_id
    WHERE data.network_id = $1::BIGINT AND data.site_id = $2::BIGINT
      AND data.form_id = $3::BIGINT AND data.submission_key = $4::UUID
    ORDER BY field.field_key, data.occurrence_path
  `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
  return result.rows;
}

async function insertSubmission(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
  submissionKey: string,
  submitterId: string,
  answers: readonly NormalizedFormAnswer[],
): Promise<Date> {
  const result = await client.query<{ submitted_at: Date }>(`
    INSERT INTO form_data (
      network_id, site_id, form_id, submission_key, field_id, occurrence_path, submitted_by_user_id,
      value_kind, value_text, value_integer, value_decimal,
      value_boolean, value_timestamp, value_json
    )
    SELECT $1::BIGINT, $2::BIGINT, $3::BIGINT, $4::UUID,
           answer.field_id, answer.occurrence_path_text::UUID[], $5::BIGINT, answer.value_kind,
           answer.value_text, answer.value_integer, answer.value_decimal,
           answer.value_boolean, answer.value_timestamp, answer.value_json
    FROM unnest(
      $6::BIGINT[], $7::TEXT[], $8::meta_value_kind[], $9::TEXT[], $10::BIGINT[],
      $11::NUMERIC[], $12::BOOLEAN[], $13::TIMESTAMPTZ[], $14::JSONB[]
    ) AS answer(
      field_id, occurrence_path_text, value_kind, value_text, value_integer,
      value_decimal, value_boolean, value_timestamp, value_json
    )
    RETURNING submitted_at
  `, [
    tenant.network_id,
    tenant.site_id,
    formId,
    submissionKey,
    submitterId,
    answers.map((answer) => answer.fieldId),
    answers.map((answer) => postgresqlUuidArray(answer.occurrencePath)),
    answers.map((answer) => answer.valueKind),
    answers.map((answer) => answer.valueText),
    answers.map((answer) => answer.valueInteger),
    answers.map((answer) => answer.valueDecimal),
    answers.map((answer) => answer.valueBoolean),
    answers.map((answer) => answer.valueTimestamp),
    answers.map((answer) => answer.valueJson === null ? null : JSON.stringify(answer.valueJson)),
  ]);
  const submittedAt = result.rows[0]?.submitted_at;
  if (!submittedAt) throw new Error('PostgreSQL did not return the Form submission timestamp.');
  return submittedAt;
}

function validateNormalizedAnswers(answers: readonly NormalizedFormAnswer[]): void {
  if (answers.length < 1 || answers.length > 500) throw new InvalidStoredFormError();
  const keys = new Set<string>();
  const ids = new Set<string>();
  for (const answer of answers) {
    if (!validOccurrencePath(answer.occurrencePath)) throw new InvalidStoredFormError();
    const occurrence = answer.occurrencePath.join('/');
    const key = `${answer.fieldKey}\u0000${occurrence}`;
    const id = `${answer.fieldId}\u0000${occurrence}`;
    if (keys.has(key) || ids.has(id)) throw new InvalidStoredFormError();
    keys.add(key);
    ids.add(id);
    const values = [
      answer.valueText,
      answer.valueInteger,
      answer.valueDecimal,
      answer.valueBoolean,
      answer.valueTimestamp,
      answer.valueJson,
    ];
    if (values.filter((value) => value !== null).length !== 1) throw new InvalidStoredFormError();
  }
}

function sameSubmission(
  stored: readonly StoredAnswerRow[],
  answers: readonly NormalizedFormAnswer[],
  submitterId: string,
): boolean {
  if (stored.length !== answers.length) return false;
  const expected = new Map(answers.map((answer) => [
    answerIdentity(answer.fieldKey, answer.occurrencePath),
    answer,
  ]));
  return stored.every((row) => {
    const answer = expected.get(answerIdentity(row.field_key, row.occurrence_path));
    return answer !== undefined
      && row.field_id === answer.fieldId
      && sameOccurrencePath(row.occurrence_path, answer.occurrencePath)
      && row.submitted_by_user_id === submitterId
      && row.value_kind === answer.valueKind
      && row.value_text === answer.valueText
      && row.value_integer === answer.valueInteger
      && normalizedDecimal(row.value_decimal) === normalizedDecimal(answer.valueDecimal)
      && row.value_boolean === answer.valueBoolean
      && timestampOrNull(row.value_timestamp) === answer.valueTimestamp
      && canonicalJson(row.value_json) === canonicalJson(answer.valueJson);
  });
}

function validOccurrencePath(path: readonly string[]): boolean {
  return path.length <= 4
    && path.every((part) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(part));
}

function postgresqlUuidArray(path: readonly string[]): string {
  return `{${path.join(',')}}`;
}

function answerIdentity(fieldKey: string, path: readonly string[]): string {
  return `${fieldKey}\u0000${path.join('/')}`;
}

function sameOccurrencePath(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((part, index) => part === right[index]);
}

/**
 * PostgreSQL JSONB has no object-key ordering, while JSON.stringify preserves
 * the insertion order supplied by each request. Canonicalize objects before
 * comparing an idempotent replay so equivalent JSON payloads do not conflict
 * merely because their keys arrived in a different order.
 */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    // Use code-unit ordering instead of localeCompare so every process and
    // deployment produces the same canonical bytes regardless of locale.
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
  return `{${entries.join(',')}}`;
}

function receipt(
  formId: string,
  submissionKey: string,
  submittedAt: Date,
  replayed: boolean,
): FormSubmissionReceipt {
  return {
    form_id: formId,
    submission_key: submissionKey,
    submitted_at: databaseTimestamp(submittedAt),
    replayed,
  };
}

function timestampOrNull(value: Date | null): string | null {
  return value === null ? null : databaseTimestamp(value);
}

function normalizedDecimal(value: string | null): string | null {
  if (value === null) return null;
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/u.exec(value);
  if (!match) return value;
  const integer = (match[2] ?? '').replace(/^0+(?=[0-9])/u, '');
  const fraction = (match[3] ?? '').replace(/0+$/u, '');
  const normalized = fraction ? `${integer}.${fraction}` : integer;
  return match[1] === '-' && normalized !== '0' ? `-${normalized}` : normalized;
}
