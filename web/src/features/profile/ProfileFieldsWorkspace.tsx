'use client';

import {
  ApiError,
  apiRequest,
  queryKeys,
  type NetworkProfileFieldSchema,
  type ProfileFieldSchema,
  useNetworkProfileFields,
  usePlatformProfileFields,
  useUpdateNetworkProfileFields,
  useUpdatePlatformProfileFields,
} from '@platform/api-client';
import type { FieldSchemaDefinition } from '@platform/field';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@platform/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FieldSchemaBuilder } from '@platform/ui/field-schema-builder';
import { flattenFields, flattenGroups, validateFieldSchemaDefinition, validateFieldSchemaOverrides } from '@platform/field';
import { useSiteBasePath } from '@/components/SitePathProvider';
import { inheritedProfileDraft, mergeInheritedProfileDraft, profileFieldOverrides } from '@/components/fields/profileFieldOverrides';
import { AdminPageHeader } from '@/components/admin-v2/AdminPageHeader';
import { AdminHelpAction } from '@/components/admin-v2/AdminScreenMeta';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';

export function ProfileFieldsWorkspace({ area }: { area: 'platform' | 'network' }) {
  return area === 'platform' ? <PlatformProfileFields /> : <NetworkProfileFields />;
}

function PlatformProfileFields() {
  const translate = useAdminTranslations();
  const query = usePlatformProfileFields();
  const update = useUpdatePlatformProfileFields();
  const [draft, setDraft] = useState<ProfileFieldSchema>();
  const [reviewOpen, setReviewOpen] = useState(false);
  const conflict = update.error instanceof ApiError && update.error.status === 409;

  useEffect(() => {
    if (query.data && !draft) setDraft(query.data);
  }, [draft, query.data]);

  const dirty = Boolean(draft && query.data && !sameSchema(draft, query.data));
  const recovery = useProfileFieldReload('platform', draft, dirty, conflict, update.isPending, translate('Discard your unsaved field changes?'), (saved) => {
    setDraft(saved); update.reset(); setReviewOpen(false);
  });
  useUnsavedChanges(dirty || update.isPending || recovery.pending, translate('Discard your unsaved field changes?'));

  const publish = () => {
    if (!draft || conflict || query.error || recovery.busy.current || update.isPending) return;
    update.mutate({ revision: draft.revision, groups: draft.groups }, {
      onSuccess: (saved) => {
        setDraft(saved);
        setReviewOpen(false);
      },
    });
  };

  return (
    <ProfileWorkspaceFrame
      title="Fields"
      description="Define the shared Profile fields once for every Network."
      queryError={!draft ? query.error : null}
      loading={!draft}
      onRetry={recovery.reload}
      action={<Button size="sm" className="min-h-11 rounded-[2px]" disabled={!dirty || update.isPending || recovery.pending || conflict || Boolean(query.error)} onClick={() => setReviewOpen(true)}>{update.isPending ? 'Publishing…' : 'Review changes'}</Button>}
    >
      {draft && <>
        <StatusNotice mutation={update} dirty={dirty} />
        <ProfileFieldRecovery recovery={recovery} needed={conflict || Boolean(query.error)} disabled={update.isPending} />
        <fieldset disabled={recovery.pending || update.isPending} inert={recovery.pending || update.isPending} className="min-w-0">
        <FieldSchemaBuilder translate={translate} definition={draft as FieldSchemaDefinition} onChange={(next) => { if (recovery.busy.current || update.isPending) return; if (!conflict) update.reset(); setDraft(next as ProfileFieldSchema); }} mode="definition" schemaLabel="Profile" />
        </fieldset>
        <ReviewDialog open={reviewOpen && !conflict} onOpenChange={setReviewOpen} definition={draft} pending={update.isPending || recovery.pending} onPublish={publish} />
      </>}
    </ProfileWorkspaceFrame>
  );
}

function NetworkProfileFields() {
  const translate = useAdminTranslations();
  const query = useNetworkProfileFields();
  const update = useUpdateNetworkProfileFields();
  const [source, setSource] = useState<NetworkProfileFieldSchema>();
  const [overrideDraft, setOverrideDraft] = useState<ProfileFieldSchema>();
  const [ownedDraft, setOwnedDraft] = useState<ProfileFieldSchema>();
  const [view, setView] = useState<'inherited' | 'owned'>('inherited');
  const [reviewOpen, setReviewOpen] = useState(false);
  const conflict = update.error instanceof ApiError && update.error.status === 409;

  useEffect(() => {
    if (query.data && !source) {
      setSource(query.data);
      setOverrideDraft(query.data.effective);
      setOwnedDraft(query.data.owned);
    }
  }, [query.data, source]);

  const dirty = Boolean(overrideDraft && ownedDraft && source && (
    !sameSchema(overrideDraft, source.effective) || !sameSchema(ownedDraft, source.owned)
  ));
  const inherited = source
    ? Object.keys(source.overrides.fields).length === 0 && Object.keys(source.overrides.groups).length === 0
    : true;
  const inheritedDraft = overrideDraft && source
    ? inheritedProfileDraft(overrideDraft as FieldSchemaDefinition, source.inherited as FieldSchemaDefinition)
    : undefined;
  const referenceFields = inheritedDraft && ownedDraft
    ? flattenFields([...inheritedDraft.groups, ...(ownedDraft as FieldSchemaDefinition).groups])
    : undefined;
  const recovery = useProfileFieldReload('network', source, dirty, conflict, update.isPending, translate('Discard your unsaved Network field overrides?'), (saved) => {
    setSource(saved); setOverrideDraft(saved.effective); setOwnedDraft(saved.owned); update.reset(); setReviewOpen(false);
  });
  useUnsavedChanges(dirty || update.isPending || recovery.pending, translate('Discard your unsaved Network field overrides?'));

  const publish = () => {
    if (!overrideDraft || !ownedDraft || !source || conflict || query.error || recovery.busy.current || update.isPending) return;
    update.mutate({
      revision: source.revision,
      groups: ownedDraft.groups,
      overrides: profileFieldOverrides(
        source.inherited as FieldSchemaDefinition,
        overrideDraft as FieldSchemaDefinition,
      ),
    }, {
      onSuccess: (saved) => {
        setSource(saved);
        setOverrideDraft(saved.effective);
        setOwnedDraft(saved.owned);
        setReviewOpen(false);
      },
    });
  };

  return (
    <ProfileWorkspaceFrame
      title="Fields"
      description="Inherit Profile fields from parent Networks, override them by identity, and add fields owned by this Network."
      queryError={!source ? query.error : null}
      loading={!overrideDraft || !ownedDraft}
      onRetry={recovery.reload}
      action={<Button size="sm" className="min-h-11 rounded-[2px]" disabled={!dirty || update.isPending || recovery.pending || conflict || Boolean(query.error)} onClick={() => setReviewOpen(true)}>{update.isPending ? 'Publishing…' : 'Review changes'}</Button>}
    >
      {overrideDraft && ownedDraft && source && <>
        <ProfileFieldRecovery recovery={recovery} needed={conflict || Boolean(query.error)} disabled={update.isPending} />
        <fieldset disabled={recovery.pending || update.isPending} inert={recovery.pending || update.isPending} className="min-w-0">
        <div className="mb-2 flex min-h-10 flex-wrap items-center justify-between gap-2 border-l-4 border-[var(--accent)] bg-[var(--surface-2)] px-3 py-2 text-[13px]">
          <span>{inherited ? 'Inherited fields currently use their parent settings.' : 'This Network has local overrides for inherited Profile fields.'}</span>
          <Button type="button" size="sm" variant="ghost" className="min-h-11 rounded-[2px]" disabled={inherited && !dirty} onClick={() => {
            if (recovery.busy.current || update.isPending) return;
            if (!conflict) update.reset();
            setOverrideDraft({
              ...source.effective,
              groups: [...source.inherited.groups, ...ownedDraft.groups],
            });
          }}>Reset inherited settings</Button>
        </div>
        <Tabs value={view} onValueChange={(next) => setView(next as 'inherited' | 'owned')}>
          <TabsList aria-label="Field source">
            <TabsTrigger value="inherited" className="min-h-11 sm:min-h-11">Inherited fields</TabsTrigger>
            <TabsTrigger value="owned" className="min-h-11 sm:min-h-11">This Network’s fields</TabsTrigger>
          </TabsList>
        <StatusNotice mutation={update} dirty={dirty} />
          <TabsContent value="inherited"><FieldSchemaBuilder translate={translate} definition={inheritedDraft!} referenceFields={referenceFields} onChange={(next) => { if (recovery.busy.current || update.isPending) return; if (!conflict) update.reset(); setOverrideDraft(mergeInheritedProfileDraft(overrideDraft as FieldSchemaDefinition, source.inherited as FieldSchemaDefinition, next) as ProfileFieldSchema); }} mode="override" schemaLabel="Inherited Profile" /></TabsContent>
          <TabsContent value="owned"><FieldSchemaBuilder translate={translate} definition={ownedDraft as FieldSchemaDefinition} onChange={(next) => { if (recovery.busy.current || update.isPending) return; if (!conflict) update.reset(); setOwnedDraft(next as ProfileFieldSchema); }} mode="definition" schemaLabel="Network Profile" /></TabsContent>
        </Tabs>
        </fieldset>
        <ReviewDialog open={reviewOpen && !conflict} onOpenChange={setReviewOpen} definition={overrideDraft} pending={update.isPending || recovery.pending} onPublish={publish} network />
      </>}
    </ProfileWorkspaceFrame>
  );
}

type ProfileSources = { platform: ProfileFieldSchema; network: NetworkProfileFieldSchema };

function useProfileFieldReload<Area extends keyof ProfileSources>(
  area: Area,
  source: ProfileSources[Area] | undefined,
  dirty: boolean,
  conflict: boolean,
  publishing: boolean,
  message: string,
  accept: (saved: ProfileSources[Area]) => void,
) {
  const client = useQueryClient();
  const site = useSiteBasePath();
  const scope = useRef({ site, version: 0 });
  if (scope.current.site !== site) scope.current = { site, version: scope.current.version + 1 };
  const version = scope.current.version;
  const mounted = useRef(false);
  const busy = useRef<AbortController | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; busy.current?.abort(); busy.current = undefined; };
  }, []);
  const reload = async () => {
    if (!mounted.current || busy.current || publishing || scope.current.version !== version) return;
    if ((dirty || conflict) && !window.confirm(message)) return;
    const controller = new AbortController(); busy.current = controller; setPending(true); setError(false);
    const current = () => mounted.current && !controller.signal.aborted && busy.current === controller && scope.current.version === version;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const queryKey = area === 'platform' ? queryKeys.platformProfileFields : queryKeys.networkProfileFields;
      await client.cancelQueries({ queryKey, exact: true });
      if (!current()) return;
      const saved = await apiRequest<ProfileSources[Area]>(`/api/v1/admin/${area}/profile-fields`, { signal: controller.signal });
      if (!current()) return;
      if (!saved || conflict && saved.revision === source?.revision) throw new Error('stale');
      if (area === 'network') {
        if (!('effective' in saved) || !/^[A-Za-z0-9_-]{43}$/u.test(saved.revision)
          || !saved.overrides || !saved.overrides.fields || !saved.overrides.groups
          || Object.keys(saved.overrides).some(key => key !== 'fields' && key !== 'groups')
          || typeof saved.overrides.fields !== 'object' || typeof saved.overrides.groups !== 'object'
          || Array.isArray(saved.overrides.fields) || Array.isArray(saved.overrides.groups)) throw new Error('invalid');
        for (const definition of [saved.platform, saved.inherited, saved.owned, saved.effective]) {
          validateFieldSchemaDefinition(definition, { contextKey: 'profile', schemaKey: 'default' });
        }
        const fields = flattenFields(saved.effective.groups);
        validateFieldSchemaOverrides({ fields: saved.overrides.fields }, new Set(fields.flatMap(field => field.id ? [field.id] : [])), new Set(fields.map(field => field.key)));
        const groups = new Map(flattenGroups(saved.effective.groups).flatMap(group => group.id ? [[group.id, group] as const] : []));
        for (const [id, override] of Object.entries(saved.overrides.groups)) {
          const group = groups.get(id);
          if (!group || !override || typeof override !== 'object' || Array.isArray(override)
            || Object.keys(override).some(key => !['label', 'description', 'sort_order', 'step'].includes(key))) throw new Error('invalid');
          validateFieldSchemaDefinition({ ...saved.effective, groups: [{
            ...group, ...override, fields: [], groups: [], ...(override.step === null ? { step: undefined } : {}),
          }] }, { contextKey: 'profile', schemaKey: 'default' });
        }
      } else validateFieldSchemaDefinition(saved, { contextKey: 'profile', schemaKey: 'default' });
      client.setQueryData(queryKey, saved); accept(saved);
    } catch {
      if (current()) setError(true);
    } finally {
      controller.abort();
      if (busy.current === controller) { busy.current = undefined; if (mounted.current) setPending(false); }
    }
  };
  return { busy, pending, error, reload };
}

function ProfileFieldRecovery({ recovery, needed, disabled }: {
  recovery: { pending: boolean; error: boolean; reload: () => Promise<void> }; needed: boolean; disabled: boolean;
}) {
  const translate = useAdminTranslations();
  return (needed || recovery.error) && <div className="mb-2 flex flex-wrap items-center gap-2">
    {recovery.error && <p role="alert" className="text-[13px] text-[var(--danger)]">{translate('Fields unavailable')}</p>}
    <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled || recovery.pending} onClick={recovery.reload}>{translate(recovery.pending ? 'Reloading…' : 'Reload fields')}</Button>
  </div>;
}

function ProfileWorkspaceFrame({ title, description, queryError, loading, onRetry, action, children }: {
  title: string;
  description: string;
  queryError: Error | null;
  loading: boolean;
  onRetry: () => void;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  const translate = useAdminTranslations();
  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
    <AdminPageHeader title={title} action={<div className="flex flex-wrap items-center gap-2"><AdminHelpAction help={<>{translate(description)}{' '}{translate('Field identity and stored value types remain Platform-owned so one user value is safe to reuse across Networks.')}</>} />{action}</div>} />
    {queryError ? <ErrorState title="Fields unavailable" onRetry={onRetry} /> : loading ? <div className="grid min-h-64 place-items-center border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-secondary)]" aria-live="polite">Loading fields…</div> : children}
  </main>;
}

function StatusNotice({ mutation, dirty }: { mutation: { error: Error | null; isSuccess: boolean }; dirty: boolean }) {
  if (mutation.error) {
    const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
    return <p role="alert" className="mb-2 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-[13px] text-[var(--danger)]">{conflict ? 'These fields changed elsewhere. Your draft is preserved; reload and compare before publishing again.' : 'Profile field changes could not be published. Check the fields and try again.'}</p>;
  }
  if (mutation.isSuccess && !dirty) return <p role="status" className="mb-2 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-[13px] text-[var(--success)]">Fields published.</p>;
  if (dirty) return <p role="status" className="mb-2 border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-[13px] text-[var(--warning)]">Unsaved field changes.</p>;
  return null;
}

function ReviewDialog({ open, onOpenChange, definition, pending, onPublish, network = false }: { open: boolean; onOpenChange: (open: boolean) => void; definition: ProfileFieldSchema; pending: boolean; onPublish: () => void; network?: boolean }) {
  const summary = useMemo(() => {
    const fields = flattenFields((definition as FieldSchemaDefinition).groups);
    return {
      groups: flattenGroups((definition as FieldSchemaDefinition).groups).length,
      fields: fields.length,
      conditions: fields.reduce((total, field) => total + field.conditions.length, 0),
    };
  }, [definition]);
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent closeDisabled={pending}><DialogHeader><DialogTitle>Review field changes</DialogTitle><DialogDescription>{network ? 'These overrides affect the current Network. Global field identity and existing user values stay unchanged.' : 'Publishing changes the Profile form shared by every Network.'}</DialogDescription></DialogHeader><DialogBody><dl className="grid grid-cols-3 gap-3 text-center"><Summary label="Sections" value={summary.groups} /><Summary label="Fields" value={summary.fields} /><Summary label="Conditions" value={summary.conditions} /></dl><p className="mt-4 text-sm leading-6 text-[var(--text-primary)]">Required, visibility, read-only, redaction, moderation, and conditional changes are enforced by the shared field processor after publication.</p></DialogBody><DialogFooter><Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => onOpenChange(false)}>Keep editing</Button><Button type="button" className="min-h-11" disabled={pending} onClick={onPublish}>{pending ? 'Publishing…' : 'Publish changes'}</Button></DialogFooter></DialogContent></Dialog>;
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="border border-[var(--border)] bg-[var(--surface-2)] p-3"><dt className="text-xs text-[var(--text-secondary)]">{label}</dt><dd className="mt-1 text-xl font-semibold text-[var(--text-primary)]">{value}</dd></div>;
}

function sameSchema(left: ProfileFieldSchema, right: ProfileFieldSchema): boolean {
  return JSON.stringify(left.groups) === JSON.stringify(right.groups);
}
