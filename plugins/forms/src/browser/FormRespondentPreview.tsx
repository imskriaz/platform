'use client';

import { fieldSubmissionSchemaIssues, flattenFields, type FieldSchemaDefinition, type FieldValueMap } from '@platform/field';
import { Button, SchemaForm, type FormInputBinding } from '@platform/ui';
import { useCallback, useId, useState } from 'react';
import { queryFormPreviewSource } from './api.ts';
import { useAdminTranslations } from './host.tsx';
import { resolveFormConfirmation } from './confirmationModel.ts';
import { prepareFormResponse } from './model.ts';
import { SubmissionSuccess } from './EmbeddedForm.tsx';
import type { FormConfirmation, FormDefinition } from './types.ts';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';

export function FormRespondentPreview({ draft, inputBindings = [] }: { draft: FormDefinition; inputBindings?: readonly FormInputBinding[] }) {
  const __ = useAdminTranslations();
  const headingId = useId();
  const [values, setValues] = useState<FieldValueMap>({});
  const [confirmation, setConfirmation] = useState<FormConfirmation>();
  const [error, setError] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [fileNames, setFileNames] = useState<Readonly<Record<string, string>>>({});
  const resolveSource = useCallback((input: import('@platform/field').FieldSourceQueryInput, signal: AbortSignal) => queryFormPreviewSource(draft.id, draft.schema as FieldSchemaDefinition, input, signal), [draft.id, draft.schema]);
  const supported = fieldSubmissionSchemaIssues(draft.schema as FieldSchemaDefinition, { capabilities: { files: true, edit_locks: true, dynamic_sources: true, suggestions: true } }).length === 0 && flattenFields(draft.schema.groups).some((field) => !field.input.remove_field);
  const reset = () => { setValues({}); setFileNames({}); setConfirmation(undefined); setError(false); setGeneration((current) => current + 1); };
  return <section className="mx-auto min-w-0 max-w-[var(--site-content-width)] rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--site-card-shadow)] sm:p-4" aria-labelledby={headingId}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div><h2 id={headingId} className="font-semibold">{__('Respondent preview')}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{__('Try your form. Responses are not saved and links stay in preview.')}</p></div>
      <Button type="button" size="sm" variant="outline" onClick={reset}>{__('Reset preview')}</Button>
    </div>
    <h3 className="mb-2 text-lg font-semibold">{draft.name}</h3>
    {(draft.opens_at !== null || draft.closes_at !== null || draft.response_limit !== null) && <p className="mb-3 text-sm text-[var(--text-secondary)]">{__('Preview ignores the schedule and response limit.')}</p>}
    {draft.description && <p className="mb-4 text-sm">{draft.description}</p>}
    {(error || !supported) && <p role="alert" className="mb-3 text-sm text-[var(--danger)]">{__('Check your fields and confirmation settings, then try again.')}</p>}
    {confirmation ? <SubmissionSuccess preview translate={__} confirmation={confirmation} onAnother={reset} /> : <SchemaForm resolveSource={resolveSource} sourceRevision={draft.schema.revision} key={generation} inputBindings={inputBindings} onFilesChange={(key, files) => { const file = files?.[0]; if (file && (file.size < 1 || file.size > formAttachmentPolicy.maximumFileBytes)) { setError(true); return; } const id = file ? createFormCreationCommandKey() : undefined; setValues((current) => ({ ...current, [key]: id ? [id] : [] })); if (id && file) setFileNames((current) => ({ ...current, [id]: file.name })); setError(false); }} translate={__} disabled={!supported} schema={draft.schema as FieldSchemaDefinition} values={values} onValuesChange={(next) => { setValues(next); setError(false); }} actions={<Button type="submit" disabled={!supported}>{draft.submit_label || __('Submit')}</Button>} onSubmit={(next) => {
      try { const prepared = prepareFormResponse(draft.schema as FieldSchemaDefinition, next); const display = Object.fromEntries(Object.entries(prepared.values).map(([key, value]) => [key, Array.isArray(value) ? value.map((part) => typeof part === 'string' ? fileNames[part] ?? part : part) : value])); setConfirmation(resolveFormConfirmation(draft, display)); setError(false); }
      catch { setError(true); }
    }} />}
  </section>;
}
