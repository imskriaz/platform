import { React, Button, Textarea, Stack, CardTitle, FieldLabel, ResultList, useEffect, useState,
  type PluginRecordSnapshot, type PluginUiScreenProps } from '@platform/plugin-ui-sdk/v1';
import manifest from '../manifest.json' with { type: 'json' };

const noteColumn = manifest.persistence.migrations[0]!.changes[0]!.table.columns.find((column) => column.key === 'note');
if (!noteColumn || !('maxLength' in noteColumn) || typeof noteColumn.maxLength !== 'number') throw new Error('The note declaration is unavailable.');
const noteLength = noteColumn.maxLength;

/** Notes and their language overrides remain in the host-owned record contract. */
export function SavedAnalyses({ records, locale, selectedRecordId, selectRecord, setDirty, translate: __, refreshKey }:
  PluginUiScreenProps & { refreshKey: number }) {
  const [items, setItems] = useState<readonly PluginRecordSnapshot[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [record, setRecord] = useState<PluginRecordSnapshot>();
  const [draft, setDraft] = useState('');
  const [overriding, setOverriding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [retry, setRetry] = useState(0);
  const missing = record?.translation_state.note === 'missing';
  const dirty = Boolean(record && (overriding || (!missing && draft !== String(record.values.note))));
  useEffect(() => { setDirty(dirty || pending); return () => setDirty(false); }, [dirty, pending, setDirty]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setFailed(false); setRecord(undefined); setItems([]); setNext(null); setOverriding(false); setConfirmDelete(false);
    const load = selectedRecordId ? records.get('analyses', selectedRecordId, locale, controller.signal)
      : records.list('analyses', { locale, limit: 20, ...(cursor ? { afterId: cursor } : {}) }, controller.signal);
    void load.then((result) => {
      if (controller.signal.aborted) return;
      if ('items' in result) { setItems(result.items); setNext(result.next_after_id); }
      else { setRecord(result); setDraft(String(result.values.note)); }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [records, selectedRecordId, locale, cursor, refreshKey, retry]);
  const [mutation, setMutation] = useState<AbortController>();
  useEffect(() => () => mutation?.abort(), [mutation]);
  const write = async (kind: 'save' | 'reset' | 'delete') => {
    if (!record || pending) return;
    mutation?.abort(); const controller = new AbortController(); setMutation(controller);
    setPending(true); setFailed(false);
    try {
      if (kind === 'delete') {
        await records.delete('analyses', record.id, record.revision, controller.signal);
        if (!controller.signal.aborted) { setDirty(false); setRecord(undefined); selectRecord(null); }
      } else {
        const result = kind === 'reset' ? await records.reset('analyses', record.id, locale, 'note', record.revision, controller.signal)
          : locale !== record.primary_locale ? await records.translate('analyses', record.id, locale, 'note', { revision: record.revision, value: draft }, controller.signal)
            : await records.replace('analyses', record.id, { revision: record.revision, values: { ...record.values, note: draft } }, controller.signal);
        if (!controller.signal.aborted) { setRecord(result); setDraft(String(result.values.note)); setOverriding(false); setDirty(false); }
      }
    } catch { if (!controller.signal.aborted) setFailed(true); }
    finally { if (!controller.signal.aborted) setPending(false); }
  };
  const refresh = () => {
    if (dirty && !window.confirm(__('Discard your unsaved changes?'))) return;
    mutation?.abort(); setPending(false); setDirty(false); setRetry((value) => value + 1);
  };
  return <Stack><CardTitle>{__('Saved analyses')}</CardTitle>
    {failed && <div role="alert"><p>{__('The saved analysis could not be loaded or changed.')}</p><Button type="button" variant="outline" onClick={refresh} disabled={pending}>{__('Refresh')}</Button></div>}
    {loading ? <p role="status">{__('Loading saved analyses…')}</p>
      : selectedRecordId && !record ? <p>{__('This saved analysis is unavailable.')}</p>
        : record ? <Stack><Button type="button" variant="outline" disabled={pending} onClick={() => selectRecord(null)}>{__('Back to saved analyses')}</Button>
          <ResultList items={[
            { key: 'words', label: __('Words'), value: Number(record.values.words) },
            { key: 'characters', label: __('Characters'), value: Number(record.values.characters) },
            { key: 'within_limit', label: __('Within limit'), value: record.values.within_limit ? __('Yes') : __('No') },
          ]} />
          <form aria-busy={pending} onSubmit={(event) => { event.preventDefault(); void write('save'); }}><Stack>
            <FieldLabel controlId="text-analysis-note" label={__('Note')}><Textarea id="text-analysis-note" value={draft} maxLength={noteLength}
              readOnly={missing && !overriding} disabled={pending} onChange={(event) => setDraft(event.target.value)} /></FieldLabel>
            {missing && !overriding ? <div><p>{__('Original language shown. Add a translation to edit this language.')}</p>
              <Button type="button" disabled={pending} onClick={() => { setOverriding(true); setDraft(''); }}>{__('Add translation')}</Button></div>
              : <Button type="submit" disabled={pending || !dirty}>{__('Save note')}</Button>}
            {record.translation_state.note === 'saved' && <Button type="button" variant="outline" disabled={pending} onClick={() => { void write('reset'); }}>{__('Reset translation')}</Button>}
          </Stack></form>
          {confirmDelete ? <div><p>{__('This removes the saved analysis and its translations.')}</p>
            <Button type="button" disabled={pending} onClick={() => { void write('delete'); }}>{__('Delete analysis')}</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmDelete(false)}>{__('Cancel')}</Button></div>
            : <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmDelete(true)}>{__('Delete')}</Button>}
        </Stack> : <Stack>{items.length ? items.map((item) => <Button key={item.id} type="button" variant="outline" onClick={() => selectRecord(item.id)}>
          {__('Words')}: {String(item.values.words)} · {__('Characters')}: {String(item.values.characters)}
        </Button>) : <p>{cursor ? __('No saved analyses on this page.') : __('Analyze text to save your first result.')}</p>}
          {next && <Button type="button" variant="outline" onClick={() => setCursor(next)}>{__('Next page')}</Button>}
          {cursor && <Button type="button" variant="outline" onClick={() => setCursor(undefined)}>{__('First page')}</Button>}
        </Stack>}
  </Stack>;
}
