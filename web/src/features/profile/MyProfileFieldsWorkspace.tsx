'use client';

import { apiRequest, ApiError, useMyProfileFields, useUpdateMyProfileFields } from '@platform/api-client';
import type { FieldSchemaDefinition, FieldValueMap, FieldSourceQueryInput, FieldSourceQueryResult } from '@platform/field';
import { Button, ErrorState, SchemaForm } from '@platform/ui';
import { useCallback, useEffect, useState } from 'react';
import { SitePageChrome } from '@/components/SiteChrome';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { LoginRedirect } from '@/components/LoginRedirect';
import { encodeFieldValueKey } from '@platform/ui/form-occurrences';

export function MyProfileFieldsWorkspace() {
  const { translate: __ } = usePublicLocalization();
  const query = useMyProfileFields();
  const update = useUpdateMyProfileFields();
  const resolveSource = useCallback((input: FieldSourceQueryInput, signal: AbortSignal) => apiRequest<FieldSourceQueryResult>('/api/v1/members/me/fields/sources', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal }), []);
  const [values, setValues] = useState<FieldValueMap>({});
  const [revision, setRevision] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!query.data || revision) return;
    setValues(Object.fromEntries(query.data.answers.map((answer) => [
      encodeFieldValueKey(answer.field_key, answer.occurrence_path), answer.value,
    ])));
    setRevision(query.data.revision);
  }, [query.data, revision]);

  if (query.error instanceof ApiError && query.error.status === 401) return <LoginRedirect next="/me" />;
  return <SitePageChrome><main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6" aria-labelledby="my-profile-title">
    <h1 id="my-profile-title" className="text-2xl font-semibold text-[var(--site-text)]">{__('My profile')}</h1>
    <p className="mt-2 text-sm text-[var(--site-muted-text)]">{__('Update the Profile fields you are allowed to edit in this Network.')}</p>
    {query.isLoading ? <p className="mt-6" role="status">{__('Loading profile fields…')}</p> : query.error ? <ErrorState title={__('Profile fields unavailable')} onRetry={() => query.refetch()} /> : query.data ? <>
      {update.error && <p role="alert" className="mt-6 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]">{update.error instanceof ApiError && update.error.status === 409 ? __('These fields changed elsewhere. Reload and compare before saving.') : __('Your profile could not be saved. Try again.')}</p>}
      {update.isSuccess && !dirty && <p role="status" className="mt-6 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm text-[var(--success)]">{__('Profile saved.')}</p>}
      <SchemaForm translate={__} schema={query.data.schema as FieldSchemaDefinition} sourceRevision={query.data.schema.revision} resolveSource={resolveSource} readOnlyValues={(query.data.locked_occurrences ?? []).map((answer) => encodeFieldValueKey(answer.field_key, answer.occurrence_path))} values={values} pending={update.isPending} onValuesChange={(next) => { update.reset(); setDirty(true); setValues(next); }} actions={<Button type="submit" disabled={!dirty || update.isPending}>{update.isPending ? __('Saving…') : __('Save profile')}</Button>} onSubmit={(next) => update.mutate({ revision, answers: answers(next) }, { onSuccess: (saved) => { setRevision(saved.revision); setValues(Object.fromEntries(saved.answers.map((answer) => [encodeFieldValueKey(answer.field_key, answer.occurrence_path), answer.value]))); setDirty(false); } })} />
    </> : null}
  </main></SitePageChrome>;
}

function answers(values: FieldValueMap) {
  return Object.entries(values).filter((entry): entry is [string, Exclude<typeof entry[1], undefined>] => entry[1] !== undefined).map(([key, value]) => {
    const separator = key.indexOf('::occurrence::');
    const fieldKey = separator < 0 ? key : key.slice(0, separator);
    const occurrencePath = separator < 0 ? [] : key.slice(separator + 13).split('.');
    return { field_key: fieldKey, occurrence_path: occurrencePath, value };
  });
}
