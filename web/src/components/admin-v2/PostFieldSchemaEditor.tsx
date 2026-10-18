'use client';

import { ApiError, type PostFieldSchema, useSitePostFields, useUpdateSitePostFields } from '@platform/api-client';
import { createFieldGroupDefinition, validateFieldSchemaDefinition, type FieldSchemaDefinition } from '@platform/field';
import { Button, ErrorState } from '@platform/ui';
import { FieldSchemaBuilder } from '@platform/ui/field-schema-builder';
import { Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSiteBasePath } from '@/components/SitePathProvider';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useAdminTranslations } from './adminLocalization';

export type PostFieldEditingState = { pending: boolean; canLeave: () => boolean };
type Draft = { owner: string; base: PostFieldSchema; value: PostFieldSchema; previousRevision?: string };

export function PostFieldSchemaEditor({ postType, schemaLabel, onEditingStateChange }: {
  postType: string; schemaLabel: string; onEditingStateChange?: (state?: PostFieldEditingState) => void;
}) {
  const translate = useAdminTranslations();
  const sitePath = useSiteBasePath();
  const owner = `${sitePath}:${postType}`;
  const fields = useSitePostFields(postType, { retry: false, enabled: Boolean(postType), networkMode: 'always' });
  const update = useUpdateSitePostFields({ retry: false });
  const [draft, setDraft] = useState<Draft>();
  const latest = useRef(draft); latest.current = draft;
  const currentOwner = useRef(owner);
  const scopeVersion = useRef(0);
  if (currentOwner.current !== owner) { currentOwner.current = owner; scopeVersion.current++; }
  const renderVersion = scopeVersion.current;
  const alive = useRef(false);
  const operation = useRef<object | undefined>(undefined);
  const [pending, setPending] = useState<'publish' | 'reload'>();
  const [notice, setNotice] = useState<{ owner: string; error?: string; saved?: boolean; conflict?: boolean }>();
  const received = useMemo(() => ownedSchema(fields.data, postType), [fields.data, postType]);
  const dirty = Boolean(draft && JSON.stringify(draft.value.groups) !== JSON.stringify(draft.base.groups));
  const ownDraft = draft?.owner === owner ? draft : undefined;
  const stale = Boolean(ownDraft && received && received.revision !== ownDraft.base.revision || notice?.owner === owner && notice.conflict);
  const canLeave = useCallback(() => {
    if (operation.current) return false;
    const retained = latest.current;
    if (!retained || JSON.stringify(retained.value.groups) === JSON.stringify(retained.base.groups)) return true;
    if (!window.confirm(translate('Discard your unsaved Post Field changes?'))) return false;
    const clean = { ...retained, value: retained.base }; latest.current = clean; setDraft(clean);
    return true;
  }, [translate]);
  useUnsavedChanges(() => Boolean(operation.current || latest.current && JSON.stringify(latest.current.value.groups) !== JSON.stringify(latest.current.base.groups)), translate('Discard your unsaved Post Field changes?'));

  useEffect(() => { alive.current = true; return () => { alive.current = false; operation.current = undefined; }; }, []);
  useEffect(() => {
    onEditingStateChange?.({ pending: Boolean(pending), canLeave });
    return () => onEditingStateChange?.();
  }, [canLeave, onEditingStateChange, pending]);
  const accept = useCallback((value: PostFieldSchema, previousRevision?: string) => {
    const next = { owner, base: value, value, previousRevision };
    latest.current = next; setDraft(next);
  }, [owner]);
  useEffect(() => {
    if (operation.current) return;
    // Opaque revisions cannot order passive receipts against a saved baseline.
    if (latest.current?.owner === owner) return;
    if (latest.current && JSON.stringify(latest.current.value.groups) !== JSON.stringify(latest.current.base.groups)) return;
    if (received && !fields.error) {
      if (latest.current?.owner !== owner || latest.current.base.revision !== received.revision) setNotice(undefined);
      accept(received);
    }
  }, [accept, owner, received, fields.error, pending]);

  async function reload() {
    if (!alive.current || currentOwner.current !== owner || scopeVersion.current !== renderVersion || operation.current) return;
    if (latest.current && JSON.stringify(latest.current.value.groups) !== JSON.stringify(latest.current.base.groups) && !window.confirm(translate('Discard your unsaved Post Field changes?'))) return;
    const version = scopeVersion.current;
    const conflict = notice?.owner === owner && notice.conflict;
    const token = {}; operation.current = token; setPending('reload'); setNotice(undefined);
    try {
      if (!navigator.onLine) throw new Error('offline');
      const result = await fields.refetch();
      if (!alive.current || currentOwner.current !== owner || scopeVersion.current !== version || operation.current !== token) return;
      const value = ownedSchema(result.data, postType);
      if (result.error || !value || latest.current?.owner === owner && (value.revision === latest.current.previousRevision
        || conflict && value.revision === latest.current.base.revision)) throw new Error('unavailable');
      accept(value, latest.current?.owner === owner && value.revision === latest.current.base.revision ? latest.current.previousRevision : latest.current?.base.revision); update.reset();
    } catch {
      if (alive.current && currentOwner.current === owner && scopeVersion.current === version && operation.current === token) setNotice({ owner, conflict, error: translate('Post Fields unavailable') });
    } finally {
      if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(undefined); }
    }
  }

  function publish() {
    const submitted = latest.current;
    if (operation.current || scopeVersion.current !== renderVersion || !submitted || submitted.owner !== currentOwner.current || submitted.owner !== owner || JSON.stringify(submitted.value.groups) === JSON.stringify(submitted.base.groups) || stale || fields.error || !received) return;
    const value = ownedSchema(submitted.value, postType);
    if (!value) { setNotice({ owner, error: translate('Post Fields could not be published.') }); return; }
    const version = scopeVersion.current;
    const token = {}; operation.current = token; setPending('publish'); setNotice(undefined);
    update.mutate({ postType, input: { revision: submitted.base.revision, groups: value.groups } }, {
      onSuccess(saved) {
        if (!alive.current || currentOwner.current !== owner || scopeVersion.current !== version || operation.current !== token) return;
        const receipt = ownedSchema(saved, postType);
        if (!receipt || receipt.revision === submitted.base.revision || JSON.stringify(receipt.groups) !== JSON.stringify(value.groups)) {
          setNotice({ owner, error: translate('Post Fields could not be published.') }); return;
        }
        accept(receipt, submitted.base.revision); setNotice({ owner, saved: true });
      },
      onError(error) {
        if (alive.current && currentOwner.current === owner && scopeVersion.current === version && operation.current === token) {
          const conflict = error instanceof ApiError && error.status === 409;
          setNotice({ owner, conflict, error: translate(conflict ? 'These fields changed elsewhere. Reload and compare before publishing.' : 'Post Fields could not be published.') });
        }
      },
      onSettled() { if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(undefined); } },
    });
  }

  const error = notice?.owner === owner ? notice.error : undefined;
  if (!postType) return <p className="p-3 text-[13px] text-[var(--text-secondary)]">{translate('Save this Post Type before adding custom field sections.')}</p>;
  if (!ownDraft && dirty) return <div className="grid gap-2 p-3">
    <p role="status">{translate('Return to the previous Post Type to keep editing, or discard its changes to load these fields.')}</p>
    {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
    <Button type="button" variant="outline" className="min-h-11" disabled={Boolean(pending)} onClick={reload}>{pending ? translate('Reloading…') : translate('Discard changes and load fields')}</Button>
  </div>;
  if (!ownDraft && (fields.error || !fields.isLoading && !received)) return <div className="p-3"><ErrorState title={translate('Post Fields unavailable')} onRetry={reload} /></div>;
  if (!ownDraft) return <div className="grid min-h-40 place-items-center p-3 text-[13px] text-[var(--text-secondary)]" aria-live="polite">{translate('Loading Post Fields…')}</div>;
  const blocked = Boolean(pending || fields.error || !received);
  return <div aria-busy={Boolean(pending)}>
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
      <div>
        {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
        {stale && <p role="status" className="text-[13px] text-[var(--text-secondary)]">{translate('These fields changed elsewhere. Reload and compare before publishing.')}</p>}
        {notice?.owner === owner && notice.saved && !dirty && !stale && !fields.error && <p role="status" className="text-[13px] text-[var(--success)]">{translate('Post Fields published.')}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {(stale || fields.error || !received || error) && <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={Boolean(pending)} onClick={reload}>{pending === 'reload' ? translate('Reloading…') : translate('Reload fields')}</Button>}
        <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[2px]" disabled={!dirty || blocked || stale} onClick={publish}>
          <Save className="size-4" aria-hidden="true" />{pending === 'publish' ? translate('Publishing…') : translate('Publish Fields')}
        </Button>
      </div>
    </div>
    {(fields.error || !received) && <div className="p-3"><ErrorState title={translate('Post Fields unavailable')} onRetry={reload} /></div>}
    <fieldset disabled={blocked} inert={blocked} className="min-w-0">
      <FieldSchemaBuilder key={owner} translate={translate} definition={builderDefinition(ownDraft.value, translate)} onChange={(next) => {
        if (operation.current || scopeVersion.current !== renderVersion || currentOwner.current !== owner || latest.current?.owner !== owner || fields.error || !received) return;
        const value = ownedSchema(next, postType);
        if (!value || value.revision !== latest.current.base.revision) return;
        const changed = { ...latest.current, value }; latest.current = changed; setDraft(changed);
        setNotice((current) => current?.owner === owner && current.conflict ? current : undefined); update.reset();
      }} mode="definition" schemaLabel={schemaLabel} />
    </fieldset>
  </div>;
}

function ownedSchema(value: unknown, postType: string): PostFieldSchema | undefined {
  try { return validateFieldSchemaDefinition(value, { contextKey: 'post', schemaKey: postType }) as PostFieldSchema; }
  catch { return undefined; }
}

function builderDefinition(schema: PostFieldSchema, translate: (message: string) => string): FieldSchemaDefinition {
  if (schema.groups.length) return schema as FieldSchemaDefinition;
  return { ...schema, groups: [createFieldGroupDefinition({ key: 'details', label: translate('Details'), fields: [] })] } as FieldSchemaDefinition;
}
