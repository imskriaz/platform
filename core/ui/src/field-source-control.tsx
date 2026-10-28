import * as React from 'react';
import { fieldSourceLimits, type FieldDefinition, type FieldSchemaDefinition, type FieldSourcePurpose, type FieldSourceQueryInput, type FieldSourceQueryResult, type FieldValueMap } from '@platform/field';
import { decodeFieldValueKey, fieldValueAnswers } from './form-occurrences.ts';
import { useFieldTranslation } from './field-translation.tsx';
import { checkedFieldSourceResult, dynamicFieldSource, sourceChoices } from './field-source-model.ts';
import type { FormControlRendererProps, FormOption } from './form-controls.tsx';

export type ResolveFieldSource = (input: FieldSourceQueryInput, signal: AbortSignal) => Promise<FieldSourceQueryResult>;
export type FieldSourceContextValue = {
  schema: FieldSchemaDefinition; revision: string; values: FieldValueMap; resolve: ResolveFieldSource;
  apply: (field: FieldDefinition, name: string, result: FieldSourceQueryResult, purpose: FieldSourcePurpose) => boolean;
};
export const FieldSourceContext = React.createContext<FieldSourceContextValue | undefined>(undefined);

export function FieldSourceControl({ field, name, resolved, disabled, adapter, controlId, labelledBy, options, render }: FormControlRendererProps & { render: (options: readonly FormOption[]) => React.ReactNode }) {
  const context = React.useContext(FieldSourceContext);
  const translate = useFieldTranslation();
  const [search, setSearch] = React.useState('');
  const [selection, setSelection] = React.useState<{ pending?: boolean; error?: boolean }>({});
  const selectedRequest = React.useRef<AbortController | undefined>(undefined);
  const enabled = Boolean(context && !disabled && !resolved.readOnly && !resolved.redacted && field.field_type !== 'hidden');
  const suggestion = Boolean(field.suggestions?.enabled && field.suggestions.source.enabled !== false);
  const optionsQuery = useSourceQuery(context, field, name, 'options', suggestion ? '' : search, enabled && dynamicFieldSource(field.options));
  const suggestionsQuery = useSourceQuery(context, field, name, 'suggestions', search, enabled && suggestion);
  const choices = suggestion ? suggestionsQuery : optionsQuery;
  const defaults = useSourceQuery(context, field, name, 'default', '', enabled && dynamicFieldSource(field.default) && resolved.value === undefined);
  const identity = JSON.stringify([context?.revision, context?.schema, name, context?.values, enabled]);
  const current = React.useRef(identity); current.current = identity;
  React.useEffect(() => {
    setSelection({});
    return () => { selectedRequest.current?.abort(); selectedRequest.current = undefined; };
  }, [identity]);

  async function select(value: string) {
    if (!context || !enabled || !value || selectedRequest.current) return;
    const controller = new AbortController(); selectedRequest.current = controller;
    const snapshot = current.current;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(fieldSourceLimits.timeout)]);
    setSelection({ pending: true });
    try {
      const result = checkedFieldSourceResult(await context.resolve({ revision: context.revision, field_key: field.key,
        purpose: 'suggestions', selected: value, occurrence_path: decodeFieldValueKey(name).occurrencePath, answers: fieldValueAnswers(context.values) }, signal), context.revision, field, 'suggestions');
      signal.throwIfAborted();
      if (current.current !== snapshot || selectedRequest.current !== controller) return;
      if (result.values[field.key] !== value || !context.apply(field, name, result, 'suggestions')) throw new Error('The selected value cannot be applied.');
      setSelection({});
    } catch {
      if (!controller.signal.aborted && current.current === snapshot) setSelection({ error: true });
    } finally { if (selectedRequest.current === controller) selectedRequest.current = undefined; }
  }

  const dynamicOptions = dynamicFieldSource(field.options);
  const merged = dynamicOptions ? sourceChoices(optionsQuery.data?.choices ?? [], resolved.value) : options;
  const configured = suggestion || dynamicOptions;
  const inputClassName = adapter.controlClassName + ' min-h-11 min-w-0 w-full';
  return <>
    {render(merged)}
    {enabled && <>
      {configured && <div className="mt-1 grid min-w-0 gap-1">
        <label className="text-sm" htmlFor={`${controlId}-source-search`}>{translate(suggestion ? 'Search suggestions' : 'Search options')}</label>
        <input id={`${controlId}-source-search`} type="search" className={inputClassName} value={search} maxLength={fieldSourceLimits.search}
          aria-labelledby={`${labelledBy} ${controlId}-source-label`} aria-describedby={`${controlId}-source-status`}
          onChange={(event) => setSearch(event.currentTarget.value)} />
        <span id={`${controlId}-source-label`} className="sr-only">{translate(suggestion ? 'Search suggestions' : 'Search options')}</span>
        {suggestion && choices.data && <select className={inputClassName} value="" disabled={selection.pending} aria-label={translate('Choose a suggestion')}
          onChange={(event) => void select(event.currentTarget.value)}>
          <option value="">{translate('Choose a suggestion')}</option>
          {choices.data.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>}
        <p id={`${controlId}-source-status`} className="text-sm" role="status" aria-live="polite">{choices.pending || selection.pending ? translate('Loading choices…') : choices.error || selection.error ? translate('Choices are unavailable. Your values are kept.') : choices.data?.choices.length === 0 ? translate('No matching options') : ''}</p>
        {(choices.error || selection.error) && <button type="button" className={inputClassName} onClick={() => { setSelection({}); choices.retry(); }}>{translate('Retry')}</button>}
      </div>}
      {defaults.data && Object.hasOwn(defaults.data.values, field.key) && <button type="button" className={inputClassName}
        onClick={() => context?.apply(field, name, defaults.data!, 'default')}>{translate('Use default')}</button>}
      {defaults.error && <p role="status" className="text-sm">{translate('The default is unavailable.')} <button type="button" className="min-h-11 underline" onClick={defaults.retry}>{translate('Retry')}</button></p>}
    </>}
  </>;
}

function useSourceQuery(context: FieldSourceContextValue | undefined, field: FieldDefinition, name: string, purpose: FieldSourcePurpose, search: string, enabled: boolean) {
  const [attempt, retry] = React.useReducer((count) => count + 1, 0);
  const [state, setState] = React.useState<{ key: string; data?: FieldSourceQueryResult; pending?: boolean; error?: boolean }>({ key: '' });
  const source = purpose === 'suggestions' ? field.suggestions?.source : field[purpose];
  const key = JSON.stringify([context?.revision, context?.schema, field.key, source, name, context?.values, purpose, search, attempt, enabled]);
  const latest = React.useRef(key); latest.current = key;
  const resolve = React.useRef(context?.resolve); resolve.current = context?.resolve;
  const request = React.useRef({ enabled, context, field, name, purpose, search, key }); request.current = { enabled, context, field, name, purpose, search, key };
  React.useEffect(() => {
    const { enabled, context, field, name, purpose, search, key } = request.current;
    if (!enabled || !context || !resolve.current) return;
    const controller = new AbortController();
    setState({ key, pending: true });
    const timer = setTimeout(() => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(fieldSourceLimits.timeout)]);
      void resolve.current!({ revision: context.revision, field_key: field.key, purpose, search,
        occurrence_path: decodeFieldValueKey(name).occurrencePath, answers: fieldValueAnswers(context.values) }, signal)
        .then((value) => {
          signal.throwIfAborted();
          const data = checkedFieldSourceResult(value, context.revision, field, purpose);
          if (latest.current === key && !controller.signal.aborted) setState({ key, data });
        }).catch(() => { if (latest.current === key && !controller.signal.aborted) setState({ key, error: true }); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key]);
  return { ...(state.key === key ? state : {}), retry };
}
