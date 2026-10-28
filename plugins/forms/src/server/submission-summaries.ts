// SQL expressions are host-owned constants, never request input. Receipts are
// the header for new submissions; historical answer rows retain their metadata.
export function submissionSummaries(network = '$1::BIGINT', site = '$2::BIGINT', form = '$3::BIGINT', key?: string): string {
  const answerScope = `data.network_id = ${network} AND data.site_id = ${site} AND data.form_id = ${form}${key ? ` AND data.submission_key = ${key}` : ''}`;
  const receiptScope = `receipt.network_id = ${network} AND receipt.site_id = ${site} AND receipt.form_id = ${form}${key ? ` AND receipt.submission_key = ${key}` : ''}`;
  return `
    SELECT data.submission_key,
           CASE WHEN COUNT(DISTINCT data.submitted_by_user_id) = 1
             AND COUNT(data.submitted_by_user_id) = COUNT(*)
             THEN MIN(data.submitted_by_user_id)::TEXT ELSE NULL END AS submitted_by_user_id,
           MIN(data.submitted_at) AS submitted_at, COUNT(*)::TEXT AS answer_count,
           COALESCE(MAX(lifecycle.state), 'active') AS state
    FROM form_data AS data
    -- Keep the unique lifecycle probe parameterized when fresh rows have no planner statistics.
    LEFT JOIN LATERAL (
      SELECT state FROM form_submission_lifecycle AS lifecycle
      WHERE lifecycle.network_id = data.network_id AND lifecycle.site_id = data.site_id
        AND lifecycle.form_id = data.form_id AND lifecycle.submission_key = data.submission_key
      LIMIT 1
    ) AS lifecycle ON true
    WHERE ${answerScope}
    GROUP BY data.submission_key
    UNION ALL
    SELECT receipt.submission_key, receipt.owner_user_id::TEXT AS submitted_by_user_id,
           receipt.submitted_at, '0'::TEXT AS answer_count, COALESCE(lifecycle.state, 'active') AS state
    FROM form_submission_receipt AS receipt
      LEFT JOIN LATERAL (
        SELECT state FROM form_submission_lifecycle AS lifecycle
        WHERE lifecycle.network_id = receipt.network_id AND lifecycle.site_id = receipt.site_id
          AND lifecycle.form_id = receipt.form_id AND lifecycle.submission_key = receipt.submission_key
        LIMIT 1
      ) AS lifecycle ON true
    WHERE ${receiptScope}
      AND (
        SELECT 1 FROM form_data AS data WHERE ${answerScope}
          AND data.submission_key = receipt.submission_key
        LIMIT 1
      ) IS NULL
    UNION ALL
    SELECT lifecycle.submission_key, lifecycle.submitted_by_user_id::TEXT,
           lifecycle.submitted_at, '0'::TEXT, lifecycle.state
    FROM form_submission_lifecycle AS lifecycle
    WHERE lifecycle.network_id = ${network} AND lifecycle.site_id = ${site} AND lifecycle.form_id = ${form}${key ? ` AND lifecycle.submission_key = ${key}` : ''}
      AND lifecycle.state = 'redacted'
      AND (
        SELECT 1 FROM form_submission_receipt AS receipt
        WHERE receipt.network_id = lifecycle.network_id AND receipt.site_id = lifecycle.site_id
          AND receipt.form_id = lifecycle.form_id AND receipt.submission_key = lifecycle.submission_key
        LIMIT 1
      ) IS NULL
  `;
}
