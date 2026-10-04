import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FormSubmissionConflictError, InvalidStoredFormError } from './errors.ts';
import type { NormalizedFormAnswer } from './types.ts';

export async function storeSubmission(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
  submissionKey: string,
  submitterId: string,
  answers: readonly NormalizedFormAnswer[],
): Promise<void> {
  validateNormalizedAnswers(answers);
  // The already-reserved immutable receipt records a valid zero-answer response.
  if (answers.length === 0) return;
  try {
    await insertSubmission(client, tenant, formId, submissionKey, submitterId, answers);
  } catch (error) {
    // A different owner's historical response can be invisible under RLS.
    // Its unique key still cannot be reused to manufacture a new receipt.
    if ((error as { code?: string; constraint?: string }).code === '23505'
      && ['form_data_submission_field_unique', 'form_data_receipt_owner_unique'].includes((error as { constraint?: string }).constraint ?? '')) throw new FormSubmissionConflictError();
    throw error;
  }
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
  if (answers.length > 500) throw new InvalidStoredFormError();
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

function validOccurrencePath(path: readonly string[]): boolean {
  return path.length <= 4
    && path.every((part) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(part));
}

function postgresqlUuidArray(path: readonly string[]): string {
  return `{${path.join(',')}}`;
}
