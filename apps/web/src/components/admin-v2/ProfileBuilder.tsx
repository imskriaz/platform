'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Eye,
  Info,
  Lock,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, cn, LoadingState, ErrorState } from '@alumnicommons/ui';
import {
  ApiError,
  useProfileDraft,
  usePublishProfileDraft,
  useResolvedProfileSchema,
  useSaveProfileDraft,
} from '@alumnicommons/api-client';
import type {
  NetworkProfileDraftInput,
  ProfileSchemaField,
  ProfileSchemaSection,
  ResolvedProfileSchema,
} from '@alumnicommons/api-client';
import type { AdminScope } from './types';

type Visibility = 'public' | 'network' | 'private';

type PolicyState = {
  label_override?: string;
  hidden: boolean;
  required_override?: boolean;
  member_editable_override?: boolean;
  default_visibility?: Visibility;
};

// BuilderState is the editable Network draft. Platform sections and fields are
// rendered read-only from the resolved preview; only Network-owned sections,
// fields, and field policies are editable state.
type BuilderState = {
  schemaKey: string;
  name: string;
  description: string;
  bindingId?: string;
  expectedUpdatedAt?: string;
  status?: string;
  networkSections: ProfileSchemaSection[];
  networkFields: ProfileSchemaField[];
  policies: Record<string, PolicyState>;
};

const fieldTypes = [
  { value: 'text', label: 'Short text' },
  { value: 'long_text', label: 'Long text' },
  { value: 'integer', label: 'Number' },
  { value: 'boolean', label: 'Yes / no' },
  { value: 'date', label: 'Date' },
  { value: 'url', label: 'URL' },
] as const;

export function ProfileBuilder({ mode, networkId = '' }: { mode: AdminScope; networkId?: string }) {
  if (mode === 'network') {
    return <NetworkProfileBuilder networkId={networkId} />;
  }
  return <ReadOnlyProfileSchema mode={mode} />;
}

// ---------------------------------------------------------------------------
// Network mode: the editable draft with real save / publish.
// ---------------------------------------------------------------------------

function NetworkProfileBuilder({ networkId }: { networkId: string }) {
  const draft = useProfileDraft(networkId);
  const resolved = useResolvedProfileSchema();
  const saveDraft = useSaveProfileDraft(networkId);
  const publishDraft = usePublishProfileDraft(networkId);

  const [state, setState] = useState<BuilderState | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [expanded, setExpanded] = useState<string[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const noDraft = draft.error instanceof ApiError && draft.error.status === 404;
  const ready = (draft.data || noDraft) && resolved.data;

  useEffect(() => {
    if (!ready || state) return;
    const active = resolved.data as ResolvedProfileSchema;
    if (draft.data) {
      const schema = draft.data.schema;
      setState({
        schemaKey: schema.schema_key,
        name: schema.name,
        description: schema.description ?? '',
        bindingId: schema.binding_id,
        expectedUpdatedAt: schema.updated_at,
        status: schema.status,
        networkSections: schema.sections ?? [],
        networkFields: schema.fields ?? [],
        policies: Object.fromEntries(
          (draft.data.policies ?? []).map((policy) => [policy.field_key, {
            label_override: policy.label_override,
            hidden: policy.hidden,
            required_override: policy.required_override,
            member_editable_override: policy.member_editable_override,
            default_visibility: policy.default_visibility,
          }]),
        ),
      });
    } else {
      // No draft yet: edit the active Network extension as the baseline.
      setState({
        schemaKey: active.network_schema_key ?? 'member_profile_extension',
        name: active.network_schema_name ?? 'Network profile extension',
        description: '',
        networkSections: active.sections.filter((section) => section.origin === 'network'),
        networkFields: active.fields.filter((field) => field.origin === 'network'),
        policies: {},
      });
    }
  }, [ready, draft.data, resolved.data, state]);

  const platformSections = useMemo(
    () => (resolved.data?.sections ?? []).filter((section) => section.origin === 'platform'),
    [resolved.data],
  );
  const platformFields = useMemo(
    () => (resolved.data?.fields ?? []).filter((field) => field.origin === 'platform'),
    [resolved.data],
  );

  const allSections = useMemo(() => {
    if (!state) return [];
    return [...platformSections, ...state.networkSections];
  }, [platformSections, state]);

  const selection = useMemo(() => {
    if (!state || !selectedKey) return null;
    const networkField = state.networkFields.find((field) => field.key === selectedKey);
    if (networkField) return { kind: 'network' as const, field: networkField };
    const platformField = platformFields.find((field) => field.key === selectedKey);
    if (platformField) return { kind: 'platform' as const, field: platformField };
    return null;
  }, [state, selectedKey, platformFields]);

  if (draft.isLoading || resolved.isLoading || !state) {
    return <BuilderFrame><LoadingState message="Loading the Network profile draft…" /></BuilderFrame>;
  }
  if (draft.error && !noDraft) {
    return <BuilderFrame><ErrorState title="Draft unavailable" error={draft.error.message} onRetry={() => draft.refetch()} /></BuilderFrame>;
  }
  if (resolved.error) {
    return <BuilderFrame><ErrorState title="Resolved schema unavailable" error={resolved.error.message} onRetry={() => resolved.refetch()} /></BuilderFrame>;
  }

  function mutate(next: Partial<BuilderState>) {
    setState((current) => (current ? { ...current, ...next } : current));
    setDirty(true);
  }

  function updateNetworkField(key: string, patch: Partial<ProfileSchemaField>) {
    if (!state) return;
    mutate({ networkFields: state.networkFields.map((field) => (field.key === key ? { ...field, ...patch } : field)) });
  }

  function updatePolicy(key: string, patch: Partial<PolicyState>) {
    if (!state) return;
    const current = state.policies[key] ?? { hidden: false };
    mutate({ policies: { ...state.policies, [key]: { ...current, ...patch } } });
  }

  function addField() {
    if (!state) return;
    const key = `custom_field_${Date.now().toString(36)}`;
    const sectionKey = state.networkSections[0]?.key ?? 'alumni';
    const sections = state.networkSections.length
      ? state.networkSections
      : [{ key: 'alumni', label: 'Network details', sort_order: (platformSections.length ?? 0) + 1 } as ProfileSchemaSection];
    const field: ProfileSchemaField = {
      key,
      label: 'New network field',
      type: 'text',
      group_key: sectionKey,
      sort_order: state.networkFields.filter((candidate) => candidate.group_key === sectionKey).length + 1,
      is_required: false,
      is_unique: false,
      is_searchable: false,
      is_repeatable: false,
      is_filterable: false,
      is_sensitive: false,
      is_member_editable: true,
      default_visibility: 'network',
      origin: 'network',
      protected: false,
      hidden: false,
      completion_required: false,
    };
    setState({ ...state, networkSections: sections, networkFields: [...state.networkFields, field] });
    setSelectedKey(key);
    setExpanded((current) => Array.from(new Set([...current, sectionKey])));
    setDirty(true);
  }

  function removeNetworkField(key: string) {
    if (!state) return;
    mutate({ networkFields: state.networkFields.filter((field) => field.key !== key) });
    setSelectedKey('');
  }

  function buildInput(): NetworkProfileDraftInput & { binding_id?: string } {
    if (!state) throw new Error('builder not ready');
    return {
      binding_id: state.bindingId,
      schema_key: state.schemaKey,
      name: state.name,
      description: state.description,
      presentation: resolved.data?.presentation ?? {},
      sections: state.networkSections.map((section, index) => ({
        key: section.key,
        label: section.label,
        description: section.description,
        icon_key: section.icon_key,
        sort_order: index + 1,
      })),
      fields: state.networkFields.map((field) => ({
        key: field.key,
        label: field.label,
        type: field.type,
        group_key: field.group_key ?? 'alumni',
        help_text: field.help_text,
        sort_order: field.sort_order,
        is_required: field.is_required,
        is_unique: field.is_unique,
        is_searchable: field.is_searchable,
        is_repeatable: field.is_repeatable,
        is_filterable: field.is_filterable,
        is_sensitive: field.is_sensitive,
        is_member_editable: field.is_member_editable,
        default_visibility: field.default_visibility,
      })),
      policies: Object.entries(state.policies).map(([field_key, policy]) => ({
        field_key,
        label_override: policy.label_override,
        hidden: policy.hidden,
        required_override: policy.required_override,
        member_editable_override: policy.member_editable_override,
        allowed_visibility: ['public', 'network', 'private'] as Visibility[],
        default_visibility: policy.default_visibility,
        locked: false,
      })),
      completion_rules: [],
      expected_updated_at: state.expectedUpdatedAt,
    };
  }

  async function handleSave() {
    const input = buildInput();
    const result = await saveDraft.mutateAsync(input);
    setState((current) => current ? {
      ...current,
      bindingId: result.schema.binding_id,
      expectedUpdatedAt: result.schema.updated_at,
      status: result.schema.status,
    } : current);
    setDirty(false);
  }

  async function handlePublish() {
    if (dirty) {
      await handleSave();
    }
    const bindingId = state?.bindingId ?? saveDraft.data?.schema.binding_id;
    if (!bindingId) return;
    await publishDraft.mutateAsync({ binding_id: bindingId });
    setDirty(false);
    setPublishOpen(false);
  }

  const busy = saveDraft.isPending || publishDraft.isPending;
  const saveError = saveDraft.error ?? publishDraft.error;
  const published = publishDraft.isSuccess && !dirty;

  return (
    <BuilderFrame
      badge={state.status === 'active' ? 'Active extension' : 'Draft extension'}
      version={resolved.data?.version ?? ''}
      title="Profile builder"
      description="Extend the protected Platform schema and control presentation, completion, and visibility across every Site."
      actions={
        <>
          <span className={cn('mr-1 inline-flex items-center gap-1.5 text-xs font-medium', dirty ? 'text-amber-700' : 'text-emerald-700')}>
            <CircleDot size={12} /> {dirty ? 'Unsaved changes' : published ? 'Published' : 'Draft saved'}
          </span>
          <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}><Eye size={14} className="mr-1.5" />Preview</Button>
          <Button variant="outline" size="sm" onClick={handleSave} disabled={!dirty || busy}><Save size={14} className="mr-1.5" />{saveDraft.isPending ? 'Saving…' : 'Save draft'}</Button>
          <Button size="sm" onClick={() => setPublishOpen(true)} disabled={busy}><Sparkles size={14} className="mr-1.5" />{published ? 'Published' : 'Review & publish'}</Button>
        </>
      }
    >
      {saveError && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertTriangle size={14} className="shrink-0" />{saveError.message}
        </div>
      )}

      <div className="grid min-h-[590px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(300px,0.9fr)_minmax(280px,0.8fr)]">
        <div>
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
            <div>
              <p className="text-xs font-semibold text-slate-900">Profile structure</p>
              <p className="text-[11px] text-slate-400">
                {allSections.length} sections · {platformFields.length + state.networkFields.length} fields
              </p>
            </div>
            <Button size="sm" onClick={addField}><Plus size={13} className="mr-1" />Add field</Button>
          </div>
          <div className="max-h-[535px] space-y-2 overflow-y-auto p-3">
            {allSections.map((section) => {
              const isPlatform = section.origin === 'platform';
              const sectionFields = isPlatform
                ? platformFields.filter((field) => field.group_key === section.key)
                : state.networkFields.filter((field) => field.group_key === section.key);
              const isExpanded = expanded.includes(section.key);
              return (
                <div key={`${section.origin}-${section.key}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-2">
                    <button type="button" onClick={() => setExpanded((current) => isExpanded ? current.filter((id) => id !== section.key) : [...current, section.key])} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span className="truncate text-xs font-semibold text-slate-800">{section.label}</span>
                    </button>
                    {isPlatform ? <Lock size={12} className="text-indigo-500" /> : <span className="h-2 w-2 rounded-full bg-teal-500" />}
                  </div>
                  {isExpanded && (
                    <div className="space-y-1 p-1.5">
                      {sectionFields.map((field) => (
                        <button
                          type="button"
                          key={field.key}
                          onClick={() => setSelectedKey(field.key)}
                          className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors', selectedKey === field.key ? 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-teal-200' : 'text-slate-600 hover:bg-slate-50')}
                        >
                          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', isPlatform ? 'bg-indigo-400' : 'bg-teal-500')} />
                          <span className="min-w-0 flex-1 truncate">{fieldLabel(field, state.policies)}</span>
                          {field.is_required && <span className="text-rose-500">*</span>}
                          {isPlatform && <Lock size={11} className="text-slate-400" />}
                        </button>
                      ))}
                      {sectionFields.length === 0 && <p className="px-2.5 py-2 text-[11px] text-slate-400">No fields in this section yet.</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white lg:border-l lg:border-t-0">
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700"><Settings2 size={15} className="text-teal-600" />Field settings</div>
            {selection?.kind === 'network' && (
              <button type="button" onClick={() => removeNetworkField(selection.field.key)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete field"><Trash2 size={14} /></button>
            )}
          </div>
          {selection ? (
            <div className="max-h-[535px] space-y-5 overflow-y-auto p-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{fieldLabel(selection.field, state.policies)}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">{selection.field.key}</p>
                  </div>
                  <Badge className={cn('border-0', selection.kind === 'platform' ? 'bg-indigo-100 text-indigo-700' : 'bg-teal-100 text-teal-700')}>{selection.kind}</Badge>
                </div>
                {selection.kind === 'platform' && (
                  <div className="mt-3 flex gap-2 rounded-lg bg-slate-100 p-3 text-[11px] leading-4 text-slate-600"><Lock size={13} className="mt-0.5 shrink-0" />Protected Platform field. Networks may adjust presentation and policy only.</div>
                )}
              </div>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-600">Field label</span>
                <input
                  value={selection.kind === 'network' ? selection.field.label : (state.policies[selection.field.key]?.label_override ?? selection.field.label)}
                  onChange={(event) => selection.kind === 'network'
                    ? updateNetworkField(selection.field.key, { label: event.target.value })
                    : updatePolicy(selection.field.key, { label_override: event.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15"
                />
              </label>

              {selection.kind === 'network' && (
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-slate-600">Field type</span>
                  <select value={selection.field.type} onChange={(event) => updateNetworkField(selection.field.key, { type: event.target.value })} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-teal-500">
                    {fieldTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </label>
              )}

              <div>
                <p className="mb-2 text-[11px] font-semibold text-slate-600">Behavior</p>
                <div className="space-y-2">
                  <Toggle
                    label="Required for completion"
                    checked={selection.kind === 'network' ? selection.field.is_required : (state.policies[selection.field.key]?.required_override ?? selection.field.is_required)}
                    disabled={selection.kind === 'platform' && selection.field.is_required}
                    onChange={(checked) => selection.kind === 'network'
                      ? updateNetworkField(selection.field.key, { is_required: checked })
                      : updatePolicy(selection.field.key, { required_override: checked })}
                  />
                  <Toggle
                    label="Searchable in directory"
                    checked={selection.field.is_searchable}
                    disabled={selection.kind === 'platform'}
                    onChange={(checked) => selection.kind === 'network' && updateNetworkField(selection.field.key, { is_searchable: checked })}
                  />
                  <Toggle
                    label="Member can edit"
                    checked={selection.kind === 'network' ? selection.field.is_member_editable : (state.policies[selection.field.key]?.member_editable_override ?? selection.field.is_member_editable)}
                    disabled={selection.kind === 'platform' && !selection.field.is_member_editable}
                    onChange={(checked) => selection.kind === 'network'
                      ? updateNetworkField(selection.field.key, { is_member_editable: checked })
                      : updatePolicy(selection.field.key, { member_editable_override: checked })}
                  />
                </div>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-600">Default visibility</span>
                <select
                  value={selection.kind === 'network' ? selection.field.default_visibility : (state.policies[selection.field.key]?.default_visibility ?? selection.field.default_visibility)}
                  onChange={(event) => {
                    const value = event.target.value as Visibility;
                    if (selection.kind === 'network') {
                      updateNetworkField(selection.field.key, { default_visibility: value });
                    } else {
                      updatePolicy(selection.field.key, { default_visibility: value });
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-teal-500"
                >
                  <option value="public">Public</option>
                  <option value="network">Network members</option>
                  <option value="private">Private</option>
                </select>
                <p className="mt-2 flex gap-1.5 text-[10px] leading-4 text-slate-400"><Info size={12} className="mt-0.5 shrink-0" />Members may choose a more private option, but never a more public one.</p>
              </label>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700"><ShieldCheck size={13} className="text-teal-600" />Inheritance path</p>
                <div className="mt-3 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="rounded bg-indigo-100 px-1.5 py-1 text-indigo-700">Platform</span><ChevronRight size={10} /><span className="rounded bg-teal-100 px-1.5 py-1 text-teal-700">Network</span><ChevronRight size={10} /><span className="rounded bg-slate-200 px-1.5 py-1">Site render</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid h-[535px] place-items-center p-8 text-center text-xs text-slate-400">Select a field to inspect its policies.</div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Inherited sections" value={String(platformSections.length)} detail="Protected Platform source" />
        <Stat label="Network fields" value={String(state.networkFields.length)} detail="Isolated to this Network" />
        <Stat label="Policy overrides" value={String(Object.keys(state.policies).length)} detail="Platform fields adjusted" />
      </div>

      {previewOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Profile preview">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-slate-100 shadow-2xl">
            <div className="flex h-14 shrink-0 items-center border-b border-slate-200 bg-white px-4">
              <button type="button" onClick={() => setPreviewOpen(false)} className="flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft size={15} />Back to builder</button>
              <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">Draft preview</span>
            </div>
            <div className="overflow-y-auto p-6">
              <div className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                {allSections.map((section) => (
                  <div key={`${section.origin}-${section.key}-preview`}>
                    <h4 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">{section.label}</h4>
                    <div className="grid gap-2 pt-3 sm:grid-cols-2">
                      {(section.origin === 'platform' ? platformFields : state.networkFields)
                        .filter((field) => field.group_key === section.key)
                        .map((field) => (
                          <div key={field.key} className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{fieldLabel(field, state.policies)}{field.is_required && ' *'}</span>
                            <span className="mt-1 block text-[10px] capitalize text-slate-400">{field.type.replace('_', ' ')}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {publishOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="publish-title">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 p-5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-teal-700">Pre-publish review</p>
                <h3 id="publish-title" className="mt-1 text-lg font-bold text-slate-950">Publish {state.name}</h3>
              </div>
              <button type="button" onClick={() => setPublishOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X size={16} /></button>
            </div>
            <div className="space-y-3 p-5">
              <ReviewRow icon={Check} tone="green" title={`${state.networkFields.length} Network fields`} detail={`${Object.keys(state.policies).length} Platform field policy overrides.`} />
              <ReviewRow icon={AlertTriangle} tone="amber" title="Publishing replaces the active extension" detail="Sites render the resolved schema as soon as the new version is active." />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 p-4">
              <Button variant="outline" size="sm" onClick={() => setPublishOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handlePublish} disabled={busy}><Sparkles size={14} className="mr-1.5" />{publishDraft.isPending ? 'Publishing…' : 'Publish version'}</Button>
            </div>
          </div>
        </div>
      )}
    </BuilderFrame>
  );
}

// ---------------------------------------------------------------------------
// Platform and Site modes: read-only resolved schema rendering.
// ---------------------------------------------------------------------------

function ReadOnlyProfileSchema({ mode }: { mode: AdminScope }) {
  const resolved = useResolvedProfileSchema();
  const [expanded, setExpanded] = useState<string[]>([]);

  if (resolved.isLoading) return <BuilderFrame><LoadingState message="Loading the resolved profile schema…" /></BuilderFrame>;
  if (resolved.error || !resolved.data) {
    return <BuilderFrame><ErrorState title="Resolved schema unavailable" error={resolved.error?.message ?? 'The profile schema could not be loaded.'} onRetry={() => resolved.refetch()} /></BuilderFrame>;
  }

  const sections = mode === 'platform'
    ? resolved.data.sections.filter((section) => section.origin === 'platform')
    : resolved.data.sections;
  const fields = mode === 'platform'
    ? resolved.data.fields.filter((field) => field.origin === 'platform')
    : resolved.data.fields;

  return (
    <BuilderFrame
      badge={mode === 'platform' ? 'Platform base' : 'Inherited policy'}
      version={resolved.data.version}
      title={mode === 'platform' ? 'Protected profile foundation' : 'Resolved profile policy'}
      description={mode === 'platform'
        ? 'The reusable identity and professional fields every Network inherits.'
        : 'This Site consumes its Network profile configuration. Structure and privacy rules are read-only here.'}
    >
      {mode === 'site' && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <Lock size={17} className="mt-0.5 shrink-0 text-amber-700" />
          <div>Profile configuration is managed at Network scope. Site administrators cannot modify fields, completion rules, or privacy policy.</div>
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex h-14 items-center border-b border-slate-200 px-4">
          <p className="text-xs font-semibold text-slate-900">{sections.length} sections · {fields.length} fields</p>
        </div>
        <div className="max-h-[535px] space-y-2 overflow-y-auto p-3">
          {sections.map((section) => {
            const sectionFields = fields.filter((field) => field.group_key === section.key);
            const isExpanded = expanded.includes(section.key);
            return (
              <div key={`${section.origin}-${section.key}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <button type="button" onClick={() => setExpanded((current) => isExpanded ? current.filter((id) => id !== section.key) : [...current, section.key])} className="flex w-full items-center gap-2 bg-slate-50 px-3 py-2.5 text-left">
                  {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800">{section.label}</span>
                  <span className={cn('rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide', section.origin === 'platform' ? 'bg-indigo-50 text-indigo-600' : 'bg-teal-50 text-teal-700')}>{section.origin}</span>
                </button>
                {isExpanded && (
                  <div className="grid gap-2 p-3 sm:grid-cols-2">
                    {sectionFields.map((field) => (
                      <div key={field.key} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                        <span className="block text-xs font-semibold text-slate-700">{field.label}{field.is_required && <span className="text-rose-500"> *</span>}</span>
                        <span className="mt-1 block text-[10px] capitalize text-slate-400">{field.type.replace('_', ' ')} · default {field.default_visibility}</span>
                      </div>
                    ))}
                    {sectionFields.length === 0 && <p className="px-1 py-2 text-[11px] text-slate-400">No fields in this section.</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </BuilderFrame>
  );
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function BuilderFrame({ children, badge, version, title, description, actions }: {
  children: React.ReactNode;
  badge?: string;
  version?: string;
  title?: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section className="scroll-mt-6">
      {(title || actions) && (
        <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            {badge && (
              <div className="mb-2 flex items-center gap-2">
                <Badge className="border-0 bg-teal-100 text-teal-700">{badge}</Badge>
                {version && <span className="font-mono text-xs text-slate-400">{version}</span>}
              </div>
            )}
            {title && <h2 className="text-2xl font-bold tracking-tight text-slate-950">{title}</h2>}
            {description && <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

function fieldLabel(field: ProfileSchemaField, policies: Record<string, PolicyState>): string {
  return policies[field.key]?.label_override ?? field.label;
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className={cn('flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-[11px] font-medium text-slate-700', disabled && 'bg-slate-50 text-slate-400')}>
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cn('relative h-5 w-9 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-teal-600' : 'bg-slate-300')}>
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
      <div className="mt-1 flex items-end justify-between gap-3"><span className="text-xl font-bold text-slate-950">{value}</span><span className="text-right text-[10px] text-slate-400">{detail}</span></div>
    </div>
  );
}

function ReviewRow({ icon: Icon, tone, title, detail }: { icon: typeof Check; tone: 'green' | 'amber'; title: string; detail: string }) {
  const classes = tone === 'green' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700';
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
      <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', classes)}><Icon size={15} /></span>
      <div><p className="text-xs font-semibold text-slate-800">{title}</p><p className="mt-0.5 text-[11px] text-slate-500">{detail}</p></div>
    </div>
  );
}
