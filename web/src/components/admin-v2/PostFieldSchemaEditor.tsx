'use client';

import { ApiError, type PostFieldSchema, useSitePostFields, useUpdateSitePostFields } from '@platform/api-client';
import { createFieldGroupDefinition, type FieldSchemaDefinition } from '@platform/field';
import { Button, ErrorState } from '@platform/ui';
import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FieldSchemaBuilder } from '@platform/ui';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useAdminTranslations } from './adminLocalization';

export function PostFieldSchemaEditor({ postType, schemaLabel }: { postType: string; schemaLabel: string }) {
  const translate = useAdminTranslations();
  const fields = useSitePostFields(postType, { retry: false, enabled: Boolean(postType) });
  const update = useUpdateSitePostFields();
  const [draft, setDraft] = useState<PostFieldSchema>();

  useEffect(() => {
    if (fields.data?.schema_key === postType) setDraft(fields.data);
  }, [fields.data, postType]);

  const dirty = Boolean(draft && fields.data && JSON.stringify(draft.groups) !== JSON.stringify(fields.data.groups));
  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved Post Field changes?');

  if (!postType) {
    return <p className="p-3 text-[13px] text-[var(--text-secondary)]">Save this Post Type before adding custom field sections.</p>;
  }
  if (fields.error) return <div className="p-3"><ErrorState title="Post Fields unavailable" onRetry={() => fields.refetch()} /></div>;
  if (!draft) return <div className="grid min-h-40 place-items-center p-3 text-[13px] text-[var(--text-secondary)]" aria-live="polite">Loading Post Fields…</div>;

  return <div>
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
      <div>
        {update.error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{update.error instanceof ApiError && update.error.status === 409 ? 'These fields changed elsewhere. Reload and compare before publishing.' : 'Post Fields could not be published.'}</p>}
        {update.isSuccess && !dirty && <p role="status" className="text-[13px] text-[var(--success)]">Post Fields published.</p>}
      </div>
      <Button type="button" size="sm" variant="outline" className="rounded-[2px]" disabled={!dirty || update.isPending} onClick={() => update.mutate({ postType, input: { revision: draft.revision, groups: draft.groups } }, { onSuccess: setDraft })}>
        <Save className="size-4" aria-hidden="true" />{update.isPending ? 'Publishing…' : 'Publish Fields'}
      </Button>
    </div>
    <FieldSchemaBuilder translate={translate} definition={builderDefinition(draft)} onChange={(next) => { update.reset(); setDraft(next as PostFieldSchema); }} mode="definition" schemaLabel={schemaLabel} />
  </div>;
}

function builderDefinition(schema: PostFieldSchema): FieldSchemaDefinition {
  if (schema.groups.length) return schema as FieldSchemaDefinition;
  return { ...schema, groups: [createFieldGroupDefinition({ key: 'details', label: 'Details', fields: [] })] } as FieldSchemaDefinition;
}
