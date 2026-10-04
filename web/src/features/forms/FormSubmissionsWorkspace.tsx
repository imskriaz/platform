'use client';

import { ErrorState } from '@platform/ui';
import { useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import {
  AdminListEmpty,
  AdminListBottomControls,
  AdminListPagination,
  AdminListTable,
  AdminListToolbar,
  type AdminListColumn,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useAdminForm, useFormSubmissions } from './hooks';
import { formatSubmissionTime } from './model';
import type { FormSubmissionSummary } from './types';

const pageSize = 20;

function submissionColumns(__: ReturnType<typeof useAdminTranslations>): AdminListColumn<FormSubmissionSummary>[] { return [
  {
    key: 'received',
    header: 'Received',
    primary: true,
    headerClassName: 'w-[45%] px-4 py-2',
    className: 'px-4 py-3 font-medium text-[var(--text-primary)]',
    render: (submission) => formatSubmissionTime(submission.submitted_at),
  },
  {
    key: 'submitted-by',
    header: 'Submitted by',
    headerClassName: 'w-[30%] px-3 py-2',
    className: 'px-3 py-3 text-[var(--text-secondary)]',
    render: (submission) => __(submission.submitted_by_user_id ? 'Signed-in member' : 'Unavailable'),
  },
  {
    key: 'answers',
    header: 'Answers',
    headerClassName: 'w-[25%] px-3 py-2',
    className: 'px-3 py-3 text-[var(--text-secondary)]',
    render: (submission) => submission.answer_count,
  },
]; }

export function FormSubmissionsWorkspace({ formId }: { formId: string }) {
  const __ = useAdminTranslations();
  const [offset, setOffset] = useState(0);
  const form = useAdminForm(formId);
  const submissions = useFormSubmissions(formId, { limit: pageSize, offset });
  const title = form.data ? __('{name} responses', { name: form.data.name }) : __('Form responses');

  return (
    <AdminWorkspace
      title={title}
      description="Review responses received by this form."
      help="Responses are read-only. Each row shows when a response arrived and how many answers it contains."
      action={<Link href={`/admin/forms/${formId}`} className="inline-flex min-h-11 items-center border border-[var(--teal-600)] px-3 text-[13px] font-medium text-[var(--link)] hover:bg-[var(--accent-subtle)] sm:min-h-8">{__('Edit form')}</Link>}
      listControls={<AdminListToolbar label="Responses" total={submissions.data?.page.total} />}
    >
      {form.error ? (
        <ErrorState title={__('Form unavailable')} onRetry={() => form.refetch()} />
      ) : submissions.isLoading || form.isLoading ? (
        <p className="border border-[var(--border-strong)] bg-[var(--surface)] py-10 text-center text-[13px] text-[var(--text-secondary)]" role="status">{__('Loading responses…')}</p>
      ) : submissions.error ? (
        <ErrorState title={__('Responses unavailable')} onRetry={() => submissions.refetch()} />
      ) : submissions.data?.items.length === 0 ? (
        <AdminListEmpty title="No responses yet" description="Responses will appear here after members submit this form." />
      ) : (
        <>
          <AdminListTable
            listId="form-submissions"
            caption={__('Responses received by {name}', { name: form.data?.name ?? __('this form') })}
            items={submissions.data?.items ?? []}
            getRowKey={(submission) => submission.submission_key}
            columns={submissionColumns(__)}
            className="min-w-[620px]"
          />
          {submissions.data && (
            <AdminListBottomControls>
              <AdminListPagination embedded label="Responses" limit={pageSize} offset={offset} total={submissions.data.page.total} onOffsetChange={setOffset} />
            </AdminListBottomControls>
          )}
        </>
      )}
    </AdminWorkspace>
  );
}
