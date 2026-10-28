import type { FormSubmissionDetailRecord } from './types.ts';
export { formExportPolicy } from '@platform/api-client/form-export-policy';
export class FormExportCapacityError extends Error {}
export const submissionExportHeader = 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\n';

export function submissionExportLine(item: { submission_key: string; submitted_at: string; submitted_by_user_id: string | null }, answer?: { field_key: string; occurrence_path: string[]; value: unknown; attachment?: { file_name: string } }): string {
  const value = answer?.attachment?.file_name ?? (answer?.value === null || answer?.value === undefined ? '' : typeof answer.value === 'string' ? answer.value : JSON.stringify(answer.value));
  return [item.submission_key, item.submitted_at, item.submitted_by_user_id ?? '', answer?.field_key ?? '', answer?.occurrence_path.join('.') ?? '', value]
    .map(csvCell).join(',') + '\r\n';
}

export function submissionAnswerCsv(items: readonly FormSubmissionDetailRecord[]): string {
  return submissionExportHeader + items.map((item) => item.state === 'redacted' || item.answers.length === 0
    ? submissionExportLine(item) : item.answers.map((answer) => submissionExportLine(item, answer)).join('')).join('');
}

function csvCell(value: string): string {
  if (/^\s*[=+\-@]|^[\t\r\n]/u.test(value)) value = `'${value}`;
  return /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}
