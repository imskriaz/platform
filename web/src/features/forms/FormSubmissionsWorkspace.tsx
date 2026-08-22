'use client';

import { ErrorState } from '@alumnicommons/ui';
import { useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import {
  AdminListEmpty,
  AdminListPagination,
  AdminListTable,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { useAdminForm, useFormSubmissions } from './hooks';
import { formatSubmissionTime } from './model';

const pageSize = 20;

export function FormSubmissionsWorkspace({ formId }: { formId: string }) {
  const [offset, setOffset] = useState(0);
  const form = useAdminForm(formId);
  const submissions = useFormSubmissions(formId, { limit: pageSize, offset });
  const title = form.data ? `${form.data.name} responses` : 'Form responses';

  return (
    <AdminWorkspace
      title={title}
      description="Review responses received by this form."
      help="Responses are read-only. Each row shows when a response arrived and how many answers it contains."
      action={<Link href={`/admin/forms/${formId}`} className="inline-flex min-h-11 items-center border border-[var(--teal-600)] px-3 text-[13px] font-medium text-[var(--teal-700)] hover:bg-[var(--accent-subtle)] sm:min-h-8">Edit form</Link>}
      listControls={<AdminListToolbar label="Responses" total={submissions.data?.page.total} />}
    >
      {form.error ? (
        <ErrorState title="Form unavailable" onRetry={() => form.refetch()} />
      ) : submissions.isLoading || form.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-white py-10 text-center text-[13px] text-[var(--text-secondary)]" role="status">Loading responses…</p>
      ) : submissions.error ? (
        <ErrorState title="Responses unavailable" onRetry={() => submissions.refetch()} />
      ) : submissions.data?.items.length === 0 ? (
        <AdminListEmpty title="No responses yet" description="Responses will appear here after members submit this form." />
      ) : (
        <>
          <AdminListTable className="min-w-[620px]">
            <caption className="sr-only">Responses received by {form.data?.name ?? 'this form'}</caption>
            <AdminListTableHead><tr><th className="w-[45%] px-4 py-2" scope="col">Received</th><th className="w-[30%] px-3 py-2" scope="col">Submitted by</th><th className="w-[25%] px-3 py-2" scope="col">Answers</th></tr></AdminListTableHead>
            <tbody>
              {submissions.data?.items.map((submission) => (
                <AdminListTableRow key={submission.submission_key} className="border-t border-[var(--border)]">
                  <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{formatSubmissionTime(submission.submitted_at)}</td>
                  <td className="px-3 py-3 text-[var(--text-secondary)]">{submission.submitted_by_user_id ? 'Signed-in member' : 'Unavailable'}</td>
                  <td className="px-3 py-3 text-[var(--text-secondary)]">{submission.answer_count}</td>
                </AdminListTableRow>
              ))}
            </tbody>
          </AdminListTable>
          {submissions.data && <AdminListPagination label="Responses" limit={pageSize} offset={offset} total={submissions.data.page.total} onOffsetChange={setOffset} />}
        </>
      )}
    </AdminWorkspace>
  );
}
