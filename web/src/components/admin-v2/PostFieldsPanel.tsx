'use client';

import { apiRequest, ApiError, type PostFieldValues, useAdminPostFields, useUpdateAdminPostFields } from '@platform/api-client';
import { validatePostFieldValuesResponse } from '@platform/api-client/post-field-values';
import { flattenFields, processFieldSubmission, validateFieldSchemaDefinition, type FieldValueMap, type NormalizedFieldSubmissionAnswer, type FieldSourceQueryInput, type FieldSourceQueryResult } from '@platform/field';
import { AdminSchemaForm, Button, ErrorState, LoadingState, encodeFieldValueKey } from '@platform/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSiteBasePath } from '@/components/SitePathProvider';
import { fieldValueAnswers } from '@platform/ui/form-occurrences';
import { hasRuntimeFieldSources } from '@platform/ui/field-sources';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useAdminTranslations } from './adminLocalization';

type Draft = { owner: string; base: PostFieldValues; values: FieldValueMap; previousRevision?: string };

export function PostFieldsPanel({ postId, postType, disabled = false }: { postId: string; postType: string; disabled?: boolean }) {
  const __ = useAdminTranslations();
  const sitePath = useSiteBasePath();
  const owner = `${sitePath}:${postId}:${postType}`;
  const resolveSource = useCallback((input: FieldSourceQueryInput, signal: AbortSignal) => apiRequest<FieldSourceQueryResult>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/fields/sources`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal }), [postId]);
  const query = useAdminPostFields(postId, { retry: false, networkMode: 'always' });
  const update = useUpdateAdminPostFields({ retry: false });
  const received = useMemo(() => ownedValues(query.data, postType), [query.data, postType]);
  const [draft, setDraft] = useState<Draft>();
  const latest = useRef(draft); latest.current = draft;
  const current = useRef({ owner, version: 0, disabled });
  if (current.current.owner !== owner) current.current.version++;
  current.current.owner = owner; current.current.disabled = disabled;
  const version = current.current.version;
  const alive = useRef(false);
  const operation = useRef<object | undefined>(undefined);
  const [pending, setPending] = useState<'save' | 'reload'>();
  const [notice, setNotice] = useState<{ owner: string; error?: string; saved?: boolean; recovery?: boolean; conflict?: boolean }>();
  const ownDraft = draft?.owner === owner ? draft : undefined;
  const dirty = Boolean(ownDraft && !sameValues(ownDraft.values, answerValues(ownDraft.base)));
  const retainedDirty = Boolean(draft && !sameValues(draft.values, answerValues(draft.base)));
  const stale = Boolean(ownDraft && received && received.revision !== ownDraft.base.revision && received.revision !== ownDraft.previousRevision);
  const recovery = notice?.owner === owner && notice.recovery;
  const blocked = Boolean(disabled || pending === 'reload' || query.error || !received || stale || recovery);
  const live = (token?: object) => alive.current && current.current.owner === owner && current.current.version === version && (!token || operation.current === token);
  useUnsavedChanges(() => Boolean(operation.current || latest.current && !sameValues(latest.current.values, answerValues(latest.current.base))), __('Discard your unsaved Post Field changes?'));

  useEffect(() => { alive.current = true; return () => { alive.current = false; operation.current = undefined; }; }, []);
  useEffect(() => {
    if (operation.current || latest.current?.owner === owner || latest.current && !sameValues(latest.current.values, answerValues(latest.current.base)) || !received || query.error) return;
    const next = { owner, base: received, values: answerValues(received) };
    latest.current = next; setDraft(next); setNotice(undefined);
  }, [owner, received, query.error]);

  async function reload() {
    if (!live() || operation.current || current.current.disabled) return;
    if (retainedDirty && !window.confirm(__('Discard your unsaved Post Field changes?'))) return;
    const conflict = notice?.owner === owner && notice.conflict;
    const token = {}; operation.current = token; setPending('reload');
    try {
      if (!navigator.onLine) throw new Error('offline');
      const result = await query.refetch();
      if (!live(token)) return;
      const value = ownedValues(result.data, postType);
      if (result.error || !value || latest.current?.owner === owner && (value.revision === latest.current.previousRevision
        || conflict && value.revision === latest.current.base.revision)) throw new Error('unavailable');
      const next = { owner, base: value, values: answerValues(value) };
      latest.current = next; setDraft(next); setNotice(undefined); update.reset();
    } catch {
      if (live(token)) setNotice({ owner, recovery: true, conflict, error: __('Post Fields are unavailable. Your changes are kept here.') });
    } finally {
      if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(undefined); }
    }
  }

  function save(values: FieldValueMap) {
    const submitted = latest.current;
    if (!live() || current.current.disabled || operation.current || blocked || !submitted || submitted.owner !== owner) return;
    let expected: string | undefined;
    try { expected = hasRuntimeFieldSources(submitted.base.schema) ? undefined : normalizedAnswers(submitted.base, fieldValueAnswers(values)); }
    catch { setNotice({ owner, error: __('Post Field values could not be saved.') }); return; }
    const submittedValues = { ...values };
    const beforeValues = submitted.values;
    const token = {}; operation.current = token; setPending('save'); setNotice(undefined);
    update.mutate({ postId, input: { revision: submitted.base.revision, answers: fieldValueAnswers(submittedValues) } }, {
      onSuccess(saved) {
        if (!live(token)) return;
        const receipt = ownedValues(saved, postType);
        try {
          if (!receipt || receipt.schema.revision !== submitted.base.schema.revision || expected !== undefined && normalizedAnswers(receipt, receipt.answers) !== expected) throw new Error('receipt');
          const values = { ...answerValues(receipt) };
          const retained = latest.current?.owner === owner ? latest.current.values : submittedValues;
          // Apply only edits made after dispatch over the normalized saved values.
          for (const key of new Set([...Object.keys(beforeValues), ...Object.keys(retained)])) {
            if (JSON.stringify(beforeValues[key]) === JSON.stringify(retained[key])) continue;
            if (retained[key] === undefined) delete values[key]; else values[key] = retained[key];
          }
          const next = { owner, base: receipt, values, previousRevision: submitted.base.revision === receipt.revision ? submitted.previousRevision : submitted.base.revision };
          latest.current = next; setDraft(next); setNotice({ owner, saved: true });
        } catch {
          setNotice({ owner, recovery: true, error: __('The save result is unavailable. Reload fields before saving again.') });
        }
      },
      onError(error) {
        if (!live(token)) return;
        const conflict = error instanceof ApiError && error.status === 409;
        setNotice({ owner, recovery: true, conflict, error: conflict
          ? __('These values or their fields changed. Reload and try again.')
          : __('The save result is unavailable. Reload fields before saving again.') });
      },
      onSettled() { if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(undefined); } },
    });
  }

  const error = notice?.owner === owner ? notice.error : undefined;
  if (!ownDraft && retainedDirty) return <div className="space-y-3 p-3"><p role="status">{__('Return to the previous Post to keep editing, or discard its changes to load these fields.')}</p><Button type="button" variant="outline" className="min-h-11" disabled={disabled || Boolean(pending)} onClick={reload}>{__('Discard changes and load fields')}</Button></div>;
  if (!ownDraft) return <div className="p-3">{query.error || !query.isLoading && !received ? <ErrorState title={__('Post Fields unavailable')} onRetry={reload} /> : <LoadingState message={__('Loading Post Fields…')} />}</div>;
  const unavailable = Boolean(query.error || !received);
  return <div className="space-y-3 p-3" aria-busy={Boolean(pending)}>
    {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
    {(stale || unavailable) && <p role="status" className="text-[13px] text-[var(--text-secondary)]">{unavailable ? __('Post Fields are unavailable. Your changes are kept here.') : __('These values or their fields changed. Reload and try again.')}</p>}
    {notice?.owner === owner && notice.saved && !dirty && !stale && !unavailable && <p role="status" className="text-[13px] text-[var(--success)]">{__('Post Fields saved.')}</p>}
    {(stale || unavailable || error || recovery) && <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled || Boolean(pending)} onClick={reload}>{pending === 'reload' ? __('Reloading…') : __('Reload fields')}</Button>}
    {ownDraft.base.schema.groups.length === 0 ? <p className="text-[13px] text-[var(--text-secondary)]">{__('No fields are assigned to this Post Type.')}</p> : <AdminSchemaForm
      key={owner} translate={__} schema={ownDraft.base.schema} sourceRevision={ownDraft.base.schema.revision} resolveSource={resolveSource} readOnlyValues={(ownDraft.base.locked_occurrences ?? []).map((answer) => encodeFieldValueKey(answer.field_key, answer.occurrence_path))} values={ownDraft.values} disabled={blocked}
      actions={<Button type="submit" size="sm" variant="outline" className="min-h-11" disabled={blocked || Boolean(pending) || !dirty}>{pending === 'save' ? __('Saving…') : __('Save Fields')}</Button>}
      onValuesChange={(values) => {
        if (!live() || current.current.disabled || blocked || latest.current?.owner !== owner) return;
        const next = { ...latest.current, values }; latest.current = next; setDraft(next);
        if (!operation.current) setNotice(undefined);
      }} onSubmit={save}
    />}
  </div>;
}

function ownedValues(value: unknown, postType: string): PostFieldValues | undefined {
  try {
    validatePostFieldValuesResponse(value);
    validateFieldSchemaDefinition(value.schema, { contextKey: 'post', schemaKey: postType });
    const known = new Set(flattenFields(value.schema.groups).map((field) => field.key));
    if (value.answers.some((answer) => !known.has(answer.field_key))) return undefined;
    const identities = value.answers.map(answer => encodeFieldValueKey(answer.field_key, answer.occurrence_path));
    if (new Set(identities).size !== identities.length) return undefined;
    return value;
  } catch { return undefined; }
}

function answerValues(value: PostFieldValues): FieldValueMap {
  return Object.fromEntries(value.answers.map(answer => [encodeFieldValueKey(answer.field_key, answer.occurrence_path), answer.value]));
}

function sameValues(left: FieldValueMap, right: FieldValueMap): boolean {
  return JSON.stringify(fieldValueAnswers(left).sort((a, b) => encodeFieldValueKey(a.field_key, a.occurrence_path).localeCompare(encodeFieldValueKey(b.field_key, b.occurrence_path))))
    === JSON.stringify(fieldValueAnswers(right).sort((a, b) => encodeFieldValueKey(a.field_key, a.occurrence_path).localeCompare(encodeFieldValueKey(b.field_key, b.occurrence_path))));
}

function normalizedAnswers(value: PostFieldValues, answers: PostFieldValues['answers']): string {
  const fields = new Map(flattenFields(value.schema.groups).map((field) => [field.key, field]));
  const persisted = value.answers.map((answer): NormalizedFieldSubmissionAnswer => {
    const field = fields.get(answer.field_key)!;
    return { field_id: field.id, field_key: answer.field_key, occurrence_path: answer.occurrence_path, value_kind: field.value_kind, value: answer.value as NormalizedFieldSubmissionAnswer['value'] };
  });
  return JSON.stringify(processFieldSubmission(value.schema, answers, { capabilities: { edit_locks: true }, persisted: { now: 0, first_saved: {}, answers: persisted } }).map(({ field_key, occurrence_path, value }) => ({ field_key, occurrence_path, value }))
    .sort((a, b) => encodeFieldValueKey(a.field_key, a.occurrence_path).localeCompare(encodeFieldValueKey(b.field_key, b.occurrence_path))));
}
