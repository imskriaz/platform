'use client';

import {
  ApiError,
  type NetworkProfileFieldSchema,
  type ProfileFieldSchema,
  useNetworkProfileFields,
  usePlatformProfileFields,
  useUpdateNetworkProfileFields,
  useUpdatePlatformProfileFields,
} from '@alumnicommons/api-client';
import type { FieldSchemaDefinition } from '@alumnicommons/field';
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
} from '@alumnicommons/ui';
import { useEffect, useMemo, useState } from 'react';
import { FieldSchemaBuilder } from '../fields/FieldSchemaBuilder';
import { flattenFields, flattenGroups } from '../fields/fieldBuilderModel';
import { profileFieldOverrides } from '../fields/profileFieldOverrides';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useUnsavedChanges } from './useUnsavedChanges';

export function ProfileFieldsWorkspace({ area }: { area: 'platform' | 'network' }) {
  return area === 'platform' ? <PlatformProfileFields /> : <NetworkProfileFields />;
}

function PlatformProfileFields() {
  const query = usePlatformProfileFields();
  const update = useUpdatePlatformProfileFields();
  const [draft, setDraft] = useState<ProfileFieldSchema>();
  const [reviewOpen, setReviewOpen] = useState(false);

  useEffect(() => {
    if (query.data && !draft) setDraft(query.data);
  }, [draft, query.data]);

  const dirty = Boolean(draft && query.data && !sameSchema(draft, query.data));
  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved Profile field changes?');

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
      title="Profile fields"
      description="Define the shared Profile fields once for every Network."
      queryError={query.error}
      loading={!draft}
      onRetry={() => query.refetch()}
      action={<Button size="sm" className="rounded-[2px]" disabled={!dirty || update.isPending} onClick={() => setReviewOpen(true)}>{update.isPending ? 'Publishing…' : 'Review changes'}</Button>}
    >
      {draft && <>
        <StatusNotice mutation={update} dirty={dirty} />
        <FieldSchemaBuilder definition={draft as FieldSchemaDefinition} onChange={(next) => { update.reset(); setDraft(next as ProfileFieldSchema); }} mode="definition" schemaLabel="Profile" />
        <ReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} definition={draft} pending={update.isPending} onPublish={publish} />
      </>}
    </ProfileWorkspaceFrame>
  );
}

function NetworkProfileFields() {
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
  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved Network Profile field overrides?');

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
      title="Profile fields"
      description="Inherit Profile fields from parent Networks, override them by identity, and add fields owned by this Network."
      queryError={query.error}
      loading={!overrideDraft || !ownedDraft}
      onRetry={() => query.refetch()}
      action={<Button size="sm" className="rounded-[2px]" disabled={!dirty || update.isPending} onClick={() => setReviewOpen(true)}>{update.isPending ? 'Publishing…' : 'Review changes'}</Button>}
    >
      {overrideDraft && ownedDraft && source && <>
        <div className="mb-2 flex min-h-10 flex-wrap items-center justify-between gap-2 border-l-4 border-[#72aee6] bg-[#f0f6fc] px-3 py-2 text-[13px]">
          <span>{inherited ? 'Inherited fields currently use their parent settings.' : 'This Network has local overrides for inherited Profile fields.'}</span>
          <Button type="button" size="sm" variant="ghost" className="h-9 rounded-[2px]" disabled={inherited && !dirty} onClick={() => {
            update.reset();
            setOverrideDraft({
              ...source.effective,
              groups: [...source.inherited.groups, ...ownedDraft.groups],
            });
          }}>Reset inherited settings</Button>
        </div>
        <div className="mb-2 flex gap-1 border-b border-[var(--border)]" role="tablist" aria-label="Profile field source">
          <Button type="button" size="sm" variant={view === 'inherited' ? 'default' : 'ghost'} className="rounded-b-none rounded-t-[2px]" role="tab" aria-selected={view === 'inherited'} onClick={() => setView('inherited')}>Inherited fields</Button>
          <Button type="button" size="sm" variant={view === 'owned' ? 'default' : 'ghost'} className="rounded-b-none rounded-t-[2px]" role="tab" aria-selected={view === 'owned'} onClick={() => setView('owned')}>This Network’s fields</Button>
        </div>
        <StatusNotice mutation={update} dirty={dirty} />
        {view === 'inherited' ? (
          <FieldSchemaBuilder definition={overrideDraft as FieldSchemaDefinition} onChange={(next) => { update.reset(); setOverrideDraft(next as ProfileFieldSchema); }} mode="override" schemaLabel="Inherited Profile" />
        ) : (
          <FieldSchemaBuilder definition={ownedDraft as FieldSchemaDefinition} onChange={(next) => { update.reset(); setOwnedDraft(next as ProfileFieldSchema); }} mode="definition" schemaLabel="Network Profile" />
        )}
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
    {queryError ? <ErrorState title="Profile fields unavailable" onRetry={onRetry} /> : loading ? <div className="grid min-h-64 place-items-center border border-[var(--border)] bg-white text-[13px] text-[var(--text-secondary)]" aria-live="polite">Loading Profile fields…</div> : children}
  </main>;
}

function StatusNotice({ mutation, dirty }: { mutation: { error: Error | null; isSuccess: boolean }; dirty: boolean }) {
  if (mutation.error) {
    const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
    return <p role="alert" className="mb-2 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-900">{conflict ? 'These fields changed elsewhere. Your draft is preserved; reload and compare before publishing again.' : 'Profile field changes could not be published. Check the fields and try again.'}</p>;
  }
  if (mutation.isSuccess && !dirty) return <p role="status" className="mb-2 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900">Profile fields published.</p>;
  if (dirty) return <p role="status" className="mb-2 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-[13px] text-amber-950">Unsaved Profile field changes.</p>;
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
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent closeDisabled={pending}><DialogHeader><DialogTitle>Review Profile field changes</DialogTitle><DialogDescription>{network ? 'These overrides affect the current Network. Global field identity and existing user values stay unchanged.' : 'Publishing changes the Profile form shared by every Network.'}</DialogDescription></DialogHeader><DialogBody><dl className="grid grid-cols-3 gap-3 text-center"><Summary label="Sections" value={summary.groups} /><Summary label="Fields" value={summary.fields} /><Summary label="Conditions" value={summary.conditions} /></dl><p className="mt-4 text-sm leading-6 text-slate-700">Required, visibility, read-only, redaction, moderation, and conditional changes are enforced by the shared field processor after publication.</p></DialogBody><DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Keep editing</Button><Button type="button" disabled={pending} onClick={onPublish}>{pending ? 'Publishing…' : 'Publish changes'}</Button></DialogFooter></DialogContent></Dialog>;
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="border border-slate-200 bg-slate-50 p-3"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 text-xl font-semibold text-slate-950">{value}</dd></div>;
}

function sameSchema(left: ProfileFieldSchema, right: ProfileFieldSchema): boolean {
  return JSON.stringify(left.groups) === JSON.stringify(right.groups);
}
