'use client';

import { useSitePostTypes } from '@platform/api-client';
import { ErrorState } from '@platform/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminHelpAction } from './AdminScreenMeta';
import { PostFieldSchemaEditor, type PostFieldEditingState } from './PostFieldSchemaEditor';
import { useAdminTranslations } from './adminLocalization';

export function PostFieldsWorkspace() {
  const translate = useAdminTranslations();
  const types = useSitePostTypes({ retry: false });
  const [postType, setPostType] = useState('');
  const editorState = useRef<PostFieldEditingState | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const editingStateChanged = useCallback((state?: PostFieldEditingState) => {
    editorState.current = state; setPending(state?.pending ?? false);
  }, []);
  const activeTypes = useMemo(() => types.data?.items.filter((item) => item.active) ?? [], [types.data]);

  useEffect(() => {
    if (!types.data || types.error) return;
    if (activeTypes.some((item) => item.definition.key === postType)) return;
    if (postType && editorState.current && !editorState.current.canLeave()) return;
    setPostType(activeTypes[0]?.definition.key ?? '');
  }, [activeTypes, postType, types.data, types.error]);

  const selected = activeTypes.find((item) => item.definition.key === postType);
  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
    <AdminPageHeader title={translate('Post Fields')} action={<div className="flex flex-wrap items-center gap-2"><AdminHelpAction help={translate('Build reusable fields for each Post Type with the shared Core field controls, validation, conditions, and layout.')} /></div>} />
    {types.error && <ErrorState title={translate('Post Types unavailable')} onRetry={() => types.refetch()} />}
    {types.isLoading && !postType ? (
      <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">{translate('Loading Post Types…')}</p>
    ) : activeTypes.length === 0 && !postType ? (
      <p className="border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--text-secondary)]">{translate('No active Post Types are available.')}</p>
    ) : <>
      <label className="mb-3 grid max-w-sm gap-1 text-[13px] font-medium">{translate('Post Type')}<select className="min-h-11 border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal" value={postType} disabled={pending || Boolean(types.error)} onChange={(event) => {
        if (event.target.value !== postType && (!editorState.current || editorState.current.canLeave())) setPostType(event.target.value);
      }}>{!selected && postType && <option value={postType} disabled>{postType}</option>}{activeTypes.map((item) => <option key={item.definition.key} value={item.definition.key}>{item.definition.labels.name}</option>)}</select></label>
      {postType && <div className="border border-[var(--border-strong)] bg-[var(--surface)]"><PostFieldSchemaEditor postType={postType} schemaLabel={selected ? `${selected.definition.labels.singular_name} ${translate('Fields')}` : translate('Post Fields')} onEditingStateChange={editingStateChanged} /></div>}
    </>}
  </main>;
}
