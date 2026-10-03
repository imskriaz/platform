import { React, Button, Textarea, Card, CardContent, CardTitle, Stack, FieldLabel, ResultList, useEffect, useRef, useState, type PluginUiRegistration, type PluginUiScreenProps } from '@platform/plugin-ui-sdk/v1';
import { SavedAnalyses } from './records';

export const sdkVersion = 1;
export function register(scope: PluginUiRegistration): void { scope.registerScreen('text-analysis.analyzer', Analyzer); }

function Analyzer(props: PluginUiScreenProps) {
  const { descriptor, settings, translate: __, invoke } = props;
  const [refreshKey, setRefreshKey] = useState(0);
  const [text, setText] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof invoke>>>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => props.setDirty(false), [props.setDirty]);
  useEffect(() => { setResult(undefined); setFailed(false); setPending(false); return () => request.current?.abort(); }, [settings.revision]);
  const operation = descriptor.application.operations.find(({ key }) => key === 'text-analysis.analyze');
  const heading = props.localizedSettings.values.heading;
  if (!operation) throw new Error('The signed operation is unavailable.');
  const run = async () => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setPending(true); setFailed(false); setResult(undefined);
    try { const next = await invoke(operation.key, { text }, controller.signal); if (!controller.signal.aborted) { setResult(next); props.setDirty(false); } }
    catch { if (!controller.signal.aborted) setFailed(true); }
    finally { if (!controller.signal.aborted) { setPending(false); setRefreshKey((value) => value + 1); } }
  };
  return <Card><CardContent><Stack>{!props.selectedRecordId && typeof heading === 'string' && heading !== '' && <CardTitle id={`${descriptor.plugin_key}-heading`}>{heading}</CardTitle>}{!props.selectedRecordId && <form aria-busy={pending} onSubmit={(event) => { event.preventDefault(); if (!pending) void run(); }}><Stack>
    <FieldLabel controlId="text-analysis-text" label={__('Text')}><Textarea id="text-analysis-text" required disabled={pending} maxLength={operation.input.find(({ key }) => key === 'text')?.maxLength} value={text} onChange={(event) => { setText(event.target.value); props.setDirty(true); setResult(undefined); setFailed(false); }} /></FieldLabel>
    <div><Button disabled={pending} type="submit">{__('Analyze')}</Button></div>
  </Stack></form>}{!props.selectedRecordId && failed && <p role="alert">{__('The request could not be completed.')}</p>}
    {!props.selectedRecordId && result && <ResultList items={operation.output.map((field) => ({ key: field.key, label: __(field.label), value: typeof result.output[field.key] === 'boolean' ? __(result.output[field.key] ? 'Yes' : 'No') : String(result.output[field.key]) }))} />}
    <SavedAnalyses {...props} refreshKey={refreshKey} />
  </Stack></CardContent></Card>;
}
