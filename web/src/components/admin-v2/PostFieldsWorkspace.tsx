'use client';

import { useSitePostTypes } from '@platform/api-client';
import { ErrorState } from '@platform/ui';
import { useEffect, useMemo, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { PostFieldSchemaEditor } from './PostFieldSchemaEditor';

export function PostFieldsWorkspace() {
  const types = useSitePostTypes({ retry: false });
  const [postType, setPostType] = useState('');
  const activeTypes = useMemo(() => types.data?.items.filter((item) => item.active) ?? [], [types.data]);

  useEffect(() => {
    if (activeTypes.some((item) => item.definition.key === postType)) return;
    setPostType(activeTypes[0]?.definition.key ?? '');
  }, [activeTypes, postType]);

  const selected = activeTypes.find((item) => item.definition.key === postType);
  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
    <AdminScreenMeta help="Build reusable fields for each Post Type with the shared Core field controls, validation, conditions, and layout." />
    <AdminPageHeader title="Post Fields" />
    {types.error ? <ErrorState title="Post Types unavailable" onRetry={() => types.refetch()} /> : types.isLoading ? (
      <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">Loading Post Types…</p>
    ) : activeTypes.length === 0 ? (
      <p className="border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--text-secondary)]">No active Post Types are available.</p>
    ) : <>
      <label className="mb-3 grid max-w-sm gap-1 text-[13px] font-medium">Post Type<select className="min-h-10 border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal" value={postType} onChange={(event) => setPostType(event.target.value)}>{activeTypes.map((item) => <option key={item.definition.key} value={item.definition.key}>{item.definition.labels.name}</option>)}</select></label>
      {selected && <div className="border border-[var(--border-strong)] bg-[var(--surface)]"><PostFieldSchemaEditor postType={postType} schemaLabel={`${selected.definition.labels.singular_name} Fields`} /></div>}
    </>}
  </main>;
}
