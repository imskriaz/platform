import type { PoolClient } from 'pg';

export type FormSubmissionState = 'active' | 'redacted';
export type FormSubmissionRedactionReason = 'manual' | 'retention';

export async function recordAcceptedSubmission(
  client: PoolClient,
  tenant: { network_id: string; site_id: string },
  formId: string,
  submissionKey: string,
  actorUserId: string,
): Promise<void> {
  await client.query(
    'SELECT record_form_submission($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::UUID,$5::BIGINT)',
    [tenant.network_id, tenant.site_id, formId, submissionKey, actorUserId],
  );
}

export async function redactSubmission(
  client: PoolClient,
  tenant: { network_id: string; site_id: string },
  formId: string,
  submissionKey: string,
  actorUserId: string | null,
  reason: FormSubmissionRedactionReason,
): Promise<'redacted' | 'not_found'> {
  const result = await client.query<{ redact_form_submission: 'redacted' | 'not_found' }>(
    'SELECT redact_form_submission($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::UUID,$5::BIGINT,$6::TEXT)',
    [tenant.network_id, tenant.site_id, formId, submissionKey, actorUserId, reason],
  );
  return result.rows[0]?.redact_form_submission ?? 'not_found';
}

export type FormSubmissionLifecycleRow = {
  state: FormSubmissionState;
  redacted_at: Date | null;
};

export async function submissionLifecycle(
  client: PoolClient,
  tenant: { network_id: string; site_id: string },
  formId: string,
  submissionKey: string,
): Promise<FormSubmissionLifecycleRow | undefined> {
  const result = await client.query<FormSubmissionLifecycleRow>(`
    SELECT state, redacted_at FROM form_submission_lifecycle
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
      AND form_id = $3::BIGINT AND submission_key = $4::UUID
  `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
  return result.rows[0];
}
