import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { databaseTimestamp } from './form-records.ts';
import { confirmationSnapshotInput } from './validation.ts';
import { FormReceiptUnavailableError, FormSubmissionConflictError, InvalidStoredFormError } from './errors.ts';
import type { FormConfirmation, FormSubmissionReceipt, SubmitFormInput } from './types.ts';

export function submissionRequestFingerprint(input: SubmitFormInput): string {
  // Answer order and object key insertion order do not change request identity;
  // repeated occurrence paths and array value order remain significant.
  const answers = [...input.answers].sort((left, right) => {
    const a = `${left.field_key}\u0000${left.occurrence_path.join('/')}`;
    const b = `${right.field_key}\u0000${right.occurrence_path.join('/')}`;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return createHash('sha256').update(canonicalJson({ revision: input.revision, answers })).digest('hex');
}

export async function storedReceipt(client: PoolClient, tenant: TenantContext, formId: string, key: string, owner: string): Promise<{ receipt: FormSubmissionReceipt; fingerprint: string } | undefined> {
  const result = await client.query<{ request_fingerprint: string; confirmation: unknown; submitted_at: Date; state: 'active' | 'redacted' | null }>(`
    SELECT receipt.request_fingerprint, receipt.confirmation, receipt.submitted_at, lifecycle.state
    FROM form_submission_receipt AS receipt
    LEFT JOIN form_submission_lifecycle AS lifecycle
      ON lifecycle.network_id = receipt.network_id AND lifecycle.site_id = receipt.site_id
     AND lifecycle.form_id = receipt.form_id AND lifecycle.submission_key = receipt.submission_key
    WHERE receipt.network_id = $1::BIGINT AND receipt.site_id = $2::BIGINT AND receipt.form_id = $3::BIGINT
      AND receipt.submission_key = $4::UUID AND receipt.owner_user_id = $5::BIGINT
  `, [tenant.network_id, tenant.site_id, formId, key, owner]);
  const row = result.rows[0];
  if (!row) return undefined;
  if (row.state === 'redacted') throw new FormReceiptUnavailableError();
  let confirmation: FormConfirmation;
  try { confirmation = confirmationSnapshotInput(row.confirmation); }
  catch { throw new InvalidStoredFormError(); }
  return { fingerprint: row.request_fingerprint, receipt: { form_id: formId, submission_key: key, submitted_at: databaseTimestamp(row.submitted_at), replayed: true, confirmation } };
}

export async function assertNoHistoricalSubmission(client: PoolClient, tenant: TenantContext, formId: string, key: string, owner: string): Promise<void> {
  const lifecycle = await client.query<{ state: 'active' | 'redacted' }>(`
    SELECT state FROM form_submission_lifecycle
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT AND submission_key = $4::UUID
  `, [tenant.network_id, tenant.site_id, formId, key]);
  if (lifecycle.rows[0]?.state === 'redacted') throw new FormReceiptUnavailableError();
  const result = await client.query(`
    SELECT id FROM form_data WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
      AND form_id = $3::BIGINT AND submission_key = $4::UUID AND submitted_by_user_id = $5::BIGINT LIMIT 1
  `, [tenant.network_id, tenant.site_id, formId, key, owner]);
  if (result.rows.length) throw new FormReceiptUnavailableError();
}

export async function reserveReceipt(client: PoolClient, tenant: TenantContext, formId: string, key: string, owner: string, revision: string, fingerprint: string, confirmation: FormConfirmation): Promise<FormSubmissionReceipt> {
  if (!/^[a-f0-9]{64}$/u.test(fingerprint)) throw new InvalidStoredFormError();
  const lifecycle = await client.query<{ state: 'active' | 'redacted' }>(`
    SELECT state FROM form_submission_lifecycle
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT AND submission_key = $4::UUID
  `, [tenant.network_id, tenant.site_id, formId, key]);
  if (lifecycle.rows[0]?.state === 'redacted') throw new FormReceiptUnavailableError();
  let result;
  try { result = await client.query<{ submitted_at: Date }>(`
    INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,submitted_revision,request_fingerprint,confirmation)
    VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::UUID,$5::BIGINT,$6,$7,$8::JSONB)
    ON CONFLICT(network_id,site_id,form_id,submission_key) DO NOTHING RETURNING submitted_at
  `, [tenant.network_id, tenant.site_id, formId, key, owner, revision, fingerprint, JSON.stringify(confirmation)]); }
  catch (error) {
    if ((error as { code?: string }).code === '23505'
      && (error as { constraint?: string }).constraint === 'form_submission_redacted_key_unique') throw new FormReceiptUnavailableError();
    if ((error as { code?: string; constraint?: string }).code === '23505'
      && (error as { constraint?: string }).constraint === 'form_submission_receipt_historical_key_unique') throw new FormSubmissionConflictError();
    throw error;
  }
  if (!result.rows[0]) throw new FormSubmissionConflictError();
  return { form_id: formId, submission_key: key, submitted_at: databaseTimestamp(result.rows[0].submitted_at), replayed: false, confirmation };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
}
