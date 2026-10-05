'use client';

import {
  ApiError,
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
import { useEffect, useMemo, useState } from 'react';
import { FieldSchemaBuilder } from '@platform/ui';
import { flattenFields, flattenGroups } from '@platform/field';
import { profileFieldOverrides } from '@/components/fields/profileFieldOverrides';
import { AdminPageHeader } from '@/components/admin-v2/AdminPageHeader';
import { AdminScreenMeta } from '@/components/admin-v2/AdminScreenMeta';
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

  useEffect(() => {
    if (query.data && !draft) setDraft(query.data);
  }, [draft, query.data]);

  const dirty = Boolean(draft && query.data && !sameSchema(draft, query.data));
  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved field changes?');

  const publish = () => {
    if (!draft) return;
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
      queryError={query.error}
      loading={!draft}
      onRetry={() => query.refetch()}
      action={<Button size="sm" className="rounded-[2px]" disabled={!dirty || update.isPending} onClick={() => setReviewOpen(true)}>{update.isPending ? 'Publishing…' : 'Review changes'}</Button>}
    >
      {draft && <>
        <StatusNotice mutation={update} dirty={dirty} />
        <FieldSchemaBuilder translate={translate} definition={draft as FieldSchemaDefinition} onChange={(next) => { update.reset(); setDraft(next as ProfileFieldSchema); }} mode="definition" schemaLabel="Profile" />
        <ReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} definition={draft} pending={update.isPending} onPublish={publish} />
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
  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved Network field overrides?');

  const publish = () => {
    if (!overrideDraft || !ownedDraft || !source) return;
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
      queryError={query.error}
      loading={!overrideDraft || !ownedDraft}
      onRetry={() => query.refetch()}
      action={<Button size="sm" className="rounded-[2px]" disabled={!dirty || update.isPending} onClick={() => setReviewOpen(true)}>{update.isPending ? 'Publishing…' : 'Review changes'}</Button>}
    >
      {overrideDraft && ownedDraft && source && <>
        <div className="mb-2 flex min-h-10 flex-wrap items-center justify-between gap-2 border-l-4 border-[var(--accent)] bg-[var(--surface-2)] px-3 py-2 text-[13px]">
          <span>{inherited ? 'Inherited fields currently use their parent settings.' : 'This Network has local overrides for inherited Profile fields.'}</span>
          <Button type="button" size="sm" variant="ghost" className="h-9 rounded-[2px]" disabled={inherited && !dirty} onClick={() => {
            update.reset();
            setOverrideDraft({
              ...source.effective,
              groups: [...source.inherited.groups, ...ownedDraft.groups],
            });
          }}>Reset inherited settings</Button>
        </div>
        <Tabs value={view} onValueChange={(next) => setView(next as 'inherited' | 'owned')}>
          <TabsList aria-label="Field source">
            <TabsTrigger value="inherited">Inherited fields</TabsTrigger>
            <TabsTrigger value="owned">This Network’s fields</TabsTrigger>
          </TabsList>
        <StatusNotice mutation={update} dirty={dirty} />
          <TabsContent value="inherited"><FieldSchemaBuilder translate={translate} definition={overrideDraft as FieldSchemaDefinition} onChange={(next) => { update.reset(); setOverrideDraft(next as ProfileFieldSchema); }} mode="override" schemaLabel="Inherited Profile" /></TabsContent>
          <TabsContent value="owned"><FieldSchemaBuilder translate={translate} definition={ownedDraft as FieldSchemaDefinition} onChange={(next) => { update.reset(); setOwnedDraft(next as ProfileFieldSchema); }} mode="definition" schemaLabel="Network Profile" /></TabsContent>
        </Tabs>
        <ReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} definition={overrideDraft} pending={update.isPending} onPublish={publish} network />
      </>}
    </ProfileWorkspaceFrame>
  );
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
  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
    <AdminScreenMeta help={`${description} Field identity and stored value types remain Platform-owned so one user value is safe to reuse across Networks.`} />
    <AdminPageHeader title={title} action={action} />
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
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent closeDisabled={pending}><DialogHeader><DialogTitle>Review field changes</DialogTitle><DialogDescription>{network ? 'These overrides affect the current Network. Global field identity and existing user values stay unchanged.' : 'Publishing changes the Profile form shared by every Network.'}</DialogDescription></DialogHeader><DialogBody><dl className="grid grid-cols-3 gap-3 text-center"><Summary label="Sections" value={summary.groups} /><Summary label="Fields" value={summary.fields} /><Summary label="Conditions" value={summary.conditions} /></dl><p className="mt-4 text-sm leading-6 text-[var(--text-primary)]">Required, visibility, read-only, redaction, moderation, and conditional changes are enforced by the shared field processor after publication.</p></DialogBody><DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Keep editing</Button><Button type="button" disabled={pending} onClick={onPublish}>{pending ? 'Publishing…' : 'Publish changes'}</Button></DialogFooter></DialogContent></Dialog>;
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="border border-[var(--border)] bg-[var(--surface-2)] p-3"><dt className="text-xs text-[var(--text-secondary)]">{label}</dt><dd className="mt-1 text-xl font-semibold text-[var(--text-primary)]">{value}</dd></div>;
}

function sameSchema(left: ProfileFieldSchema, right: ProfileFieldSchema): boolean {
  return JSON.stringify(left.groups) === JSON.stringify(right.groups);
}
