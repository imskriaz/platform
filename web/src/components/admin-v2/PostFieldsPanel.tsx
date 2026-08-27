'use client';

import { ApiError, useAdminPostFields, useUpdateAdminPostFields } from '@platform/api-client';
import type { FieldValueMap } from '@platform/field';
import { AdminSchemaForm, Button, encodeFieldValueKey } from '@platform/ui';
import { useEffect, useState } from 'react';
import { formAnswers } from '@/features/forms/model';

export function PostFieldsPanel({ postId }: { postId: string }) {
  const query = useAdminPostFields(postId, { retry: false });
  const update = useUpdateAdminPostFields();
  const [values, setValues] = useState<FieldValueMap>({});

  useEffect(() => {
    if (!query.data) return;
    setValues(Object.fromEntries(query.data.answers.map((answer) => [
      encodeFieldValueKey(answer.field_key, answer.occurrence_path),
      answer.value,
    ])));
  }, [query.data]);

  if (query.isLoading) return <p className="p-3 text-[13px] text-[var(--text-secondary)]" aria-live="polite">Loading Post Fields…</p>;
  if (query.error || !query.data) return <div className="p-3"><p className="text-[13px] text-red-700">Post Fields are unavailable.</p><Button type="button" size="sm" variant="outline" className="mt-2 rounded-[2px]" onClick={() => query.refetch()}>Try again</Button></div>;
  if (query.data.schema.groups.length === 0) return <p className="p-3 text-[13px] text-[var(--text-secondary)]">No fields are assigned to this Post Type.</p>;

  return <div className="p-3">
    {update.error && <p role="alert" className="mb-3 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-900">{update.error instanceof ApiError && update.error.status === 409 ? 'These values or their fields changed. Reload and try again.' : 'Post Field values could not be saved.'}</p>}
    {update.isSuccess && <p role="status" className="mb-3 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900">Post Fields saved.</p>}
    <AdminSchemaForm
      schema={query.data.schema}
      values={values}
      pending={update.isPending}
      actions={<Button type="submit" size="sm" variant="outline" className="rounded-[2px]" disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save Fields'}</Button>}
      onValuesChange={(next) => { update.reset(); setValues(next); }}
      onSubmit={(next) => update.mutate({ postId, input: { revision: query.data.revision, answers: formAnswers(next) } })}
    />
  </div>;
}
