'use client';

import { beginPostCreation, completePostCreation, pendingPostCreation, samePostCreation, discardPostCreation, PostCreationRecoveryError } from './postCreationRecovery';

import {
  ApiError,
  type Post,
  type PostRevision,
  type PostEditorOptions,
  type UpdatePostInput,
  useAdminEnvironment,
  useActiveLanguages,
  useAdminPost,
  useAdminPostRevisions,
  useAdminPostEditorOptions,
  useAdminPosts,
  useAdminPostTypes,
  useAdminTerm,
  useCreatePost,
  useDeleteAdminPost,
  useSiteSettings,
  useUpdateAdminPost,
  useAdminPostAutosave,
  useReplaceAdminPostAutosave,
  useDeleteAdminPostAutosave,
} from '@platform/api-client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
  Input,
} from '@platform/ui';
import { useNavigate, useSearchParams } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { Languages } from 'lucide-react';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { formatMediumDateTime } from '@/lib/dateFormat';
import { AdminEditor } from './AdminEditor';
import {
  AdminListBottomControls,
  type AdminListColumn,
  AdminListEmpty,
  AdminListFilters,
  AdminListPagination,
  AdminListPrimaryAction,
  AdminListRowActions,
  AdminListSearch,
  AdminListTable,
  AdminListToolbar,
} from './AdminList';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { AdminWorkspace } from './AdminWorkspace';
import { RichContentEditor } from './RichContentEditor';
import { BlockEditorPanel, type BlockEditorHandle } from './BlockEditorPanel';
import { PostCategoriesPanel, PostTagsPanel } from './PostTaxonomyPanels';
import { ContentPublishPanel } from './ContentPublishPanel';
import { FeaturedMediaPanel } from './FeaturedMediaPanel';
import { PostFieldsPanel } from './PostFieldsPanel';
import {
  arrangeContentHierarchy,
  contentListPreferenceKey,
  contentListFeatures,
  contentTypeLabels,
  findPostTypeDefinition,
  parseContentListPreferences,
  serializeContentListPreferences,
  type ContentHierarchyRow,
} from './contentListModel';
import {
  contentCollectionPath,
  contentSlug,
  type AdminContentStatus as ContentStatus,
  type AdminContentType as ContentType,
} from './contentModel';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useAdminLanguageSelection } from './adminLanguageContext';
import { useAdminTranslations } from './adminLocalization';
import { usePostTypeTranslations } from './postTypeLocalization';
import { confirmedPost, newPostTranslation, primaryPostFallback } from './contentTranslation';

const emptyDraft = {
  locale: '',
  translation_post_id: null as string | null,
  visibility: 'public' as 'public' | 'private',
  published_at: null as string | null,
  distribution_site_ids: [] as string[],
  title: '',
  slug: '',
  excerpt: '',
  body_markdown: '',
  parent_post_id: null as string | null,
  menu_order: 0,
  template_key: 'default',
  post_format: 'standard' as Post['post_format'],
  status: 'draft' as ContentStatus,
  category_term_ids: [] as string[],
  tag_term_ids: [] as string[],
};

export function ContentListWorkspace({ contentType }: { contentType: ContentType }) {
  const __ = useAdminTranslations();
  const navigate = useNavigate();
  const siteHref = useSiteHref();
  const environment = useAdminEnvironment();
  const activeLanguages = useActiveLanguages({ retry: false });
  const siteSettings = useSiteSettings({ retry: false });
  const postTypes = useAdminPostTypes();
  const definition = findPostTypeDefinition(postTypes.data?.items, contentType);
  const typeText = usePostTypeTranslations(definition);
  const features = contentListFeatures(definition);
  const { plural: label, singular } = contentTypeLabels(definition, contentType);
  const listPath = contentCollectionPath(contentType);
  const { language: selectedLanguage } = useAdminLanguageSelection({
    languages: activeLanguages.data ?? [],
    primaryLocale: siteSettings.data?.primary_locale ?? null,
    siteID: environment.data?.site_id ?? null,
  });
  const requestedLanguage = selectedLanguage?.locale ?? '';
  const listParameters = new URLSearchParams();
  if (contentType !== 'post' && contentType !== 'page') listParameters.set('post_type', contentType);
  if (requestedLanguage) listParameters.set('locale', requestedLanguage);
  const serializedListParameters = listParameters.toString();
  const listQuery = serializedListParameters ? `?${serializedListParameters}` : '';
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() => new Set());
  const [preferencesFor, setPreferencesFor] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const list = useAdminPosts(
    { post_type: contentType, locale: requestedLanguage || undefined, status: status || undefined, search: search || undefined, limit: pageSize, offset },
    // { enabled: Boolean(requestedLanguage) } is intentionally omitted: lists load with the primary locale fallback.
  );
  const update = useUpdateAdminPost();
  const remove = useDeleteAdminPost();
  const selectedItems = list.data?.items.filter((item) => selected.includes(item.id)) ?? [];
  const pending = update.isPending || remove.isPending;
  const rows = arrangeContentHierarchy(list.data?.items ?? [], features.hierarchical);

  useEffect(() => {
    const preferenceKey = contentListPreferenceKey(contentType);
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(preferenceKey);
    } catch {
      // The default remains usable in privacy-restricted browser contexts.
    }
    const preferences = parseContentListPreferences(stored);
    setPageSize(preferences.pageSize);
    setHiddenColumns(new Set(preferences.hiddenColumns));
    setOffset(0);
    setSelected([]);
    setPreferencesFor(contentType);
  }, [contentType]);

  useEffect(() => {
    if (preferencesFor !== contentType) return;
    try {
      window.localStorage.setItem(
        contentListPreferenceKey(contentType),
        serializeContentListPreferences(pageSize, hiddenColumns),
      );
    } catch {
      // The in-memory preference remains usable when persistence is unavailable.
    }
  }, [contentType, hiddenColumns, pageSize, preferencesFor]);

  function setColumnVisible(key: string, visible: boolean) {
    setHiddenColumns((current) => {
      const next = new Set(current);
      if (visible) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function applyBulkAction() {
    if (!bulkAction || selectedItems.length === 0) return;
    if (bulkAction === 'delete' && !confirmBulkDelete) {
      setConfirmBulkDelete(true);
      return;
    }
    const failedIds: string[] = [];
    for (const item of selectedItems) {
      try {
        if (bulkAction === 'delete') await remove.mutateAsync({ postId: item.id, revision: item.revision });
        else await update.mutateAsync({
          postId: item.id,
          input: postUpdate(item, bulkAction === 'archive' ? 'archived' : 'draft'),
        });
      } catch {
        failedIds.push(item.id);
      }
    }
    const succeeded = selectedItems.length - failedIds.length;
    if (failedIds.length > 0) {
      setSelected(failedIds);
      setNotice(__('{succeeded} updated; {failed} failed. Review the error and retry.', { succeeded, failed: failedIds.length }));
    } else {
      setNotice(`${selectedItems.length} ${selectedItems.length === 1 ? singular : label} updated.`);
      setSelected([]);
    }
    setBulkAction('');
    setConfirmBulkDelete(false);
  }

  const actions = (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={`${contentType}-bulk-action`}>{__('Bulk actions')}</label>
      <select
        id={`${contentType}-bulk-action`}
        className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm sm:h-9"
        value={bulkAction}
        disabled={pending}
        onChange={(event) => setBulkAction(event.target.value)}
      >
        <option value="">{__('Bulk actions')}</option>
        {status === 'archived' ? (
          <>
            <option value="restore">{__('Restore')}</option>
            <option value="delete">{__('Delete permanently')}</option>
          </>
        ) : <option value="archive">{__('Move to Trash')}</option>}
      </select>
      <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={!bulkAction || selectedItems.length === 0 || pending} onClick={applyBulkAction}>
        {__('Apply')}
      </Button>
    </div>
  );
  const columns: Array<AdminListColumn<ContentHierarchyRow<Post>>> = [
    {
      key: 'title',
      header: 'Title',
      primary: true,
      render: ({ item, depth }) => (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <AdminListPrimaryAction>
              <Link
                href={`${listPath}/${item.id}${listQuery}`}
                className={item.translation_missing ? 'text-[var(--text-secondary)] opacity-70' : undefined}
                aria-label={item.translation_missing ? `${item.title || __('Untitled')} (${__('primary language fallback')})` : undefined}
              >
                <span
                  className="inline-block"
                  style={depth > 0 ? { paddingInlineStart: `${Math.min(depth - 1, 7) * 16}px` } : undefined}
                >
                  {depth > 0 && <span aria-hidden="true">— </span>}
                  {item.title || `(${__('no')} ${typeText(singular).toLowerCase()} ${__('title')})`}
                </span>
              </Link>
            </AdminListPrimaryAction>
            {item.status !== 'published' && <span className="text-xs font-normal text-[var(--text-secondary)]">— {__(contentStatusLabel(item.status))}</span>}
            {item.translation_missing && <span className="border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{__('Primary fallback')}</span>}
            {item.inherited && <span className="border border-[var(--accent)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">{__('Inherited')}</span>}
          </div>
          <AdminListRowActions>
            <Link href={`${listPath}/${item.id}${listQuery}`}>{__(item.translation_missing ? 'Translate' : 'Edit')}</Link>
            {!item.translation_missing && item.status !== 'archived' && (
              <button
                className="text-[var(--danger)]"
                type="button"
                onClick={() => update.mutate({
                  postId: item.id,
                  input: postUpdate(item, 'archived'),
                })}
              >
                {__('Trash')}
              </button>
            )}
          </AdminListRowActions>
        </>
      ),
    },
    ...(features.author ? [{
      key: 'author',
      header: 'Author',
      headerClassName: 'w-40',
      render: ({ item }) => item.author_display_name || '—',
    } satisfies AdminListColumn<ContentHierarchyRow<Post>>] : []),
    ...(features.categories ? [{
      key: 'categories',
      header: 'Categories',
      headerClassName: 'w-44',
      render: ({ item }) => termNames(item.category_terms),
    } satisfies AdminListColumn<ContentHierarchyRow<Post>>] : []),
    ...(features.tags ? [{
      key: 'tags',
      header: 'Tags',
      headerClassName: 'w-40',
      render: ({ item }) => termNames(item.tag_terms),
    } satisfies AdminListColumn<ContentHierarchyRow<Post>>] : []),
    ...(features.comments ? [{
      key: 'comments',
      header: 'Comments',
      mobileLabel: 'Comments',
      kind: 'number' as const,
      align: 'center' as const,
      headerClassName: 'w-20',
      render: ({ item }) => <span aria-label={`${item.comment_count} ${__(item.comment_count === 1 ? 'comment' : 'comments')}`}>{item.comment_count}</span>,
    } satisfies AdminListColumn<ContentHierarchyRow<Post>>] : []),
    {
      key: 'date',
      header: 'Date',
      headerClassName: 'w-44',
      render: ({ item }) => (
        <>
          <span className="block">{__(item.status === 'published' ? 'Published' : 'Last modified')}</span>
          <span className="block text-xs text-[var(--text-secondary)]">{formatMediumDateTime(item.published_at ?? item.updated_at)}</span>
        </>
      ),
    },
  ];
  const visibleColumns = columns.filter((column) => column.primary || !hiddenColumns.has(column.key));
  const screenColumns = columns.filter((column) => typeof column.header === 'string');

  return (
    <AdminWorkspace
      title={label}
      description={definition?.description || __(`Create and manage ${label.toLowerCase()}.`)}
      help={__(`Use filters and search to find ${label.toLowerCase()}. Trash is reversible until an item is permanently deleted.`)}
      action={<Button asChild size="sm" variant="outline" className="rounded-none border-[var(--teal-600)] text-[var(--link)]"><Link href={`${listPath}/new${listQuery}`}>{__('Add New')}</Link></Button>}
      screenOptions={
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <fieldset>
            <legend className="mb-1 text-xs font-semibold text-[var(--text-primary)]">{__('Columns')}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {screenColumns.map((column) => (
                <label key={column.key} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={column.primary || !hiddenColumns.has(column.key)}
                    disabled={column.primary}
                    onChange={(event) => setColumnVisible(column.key, event.target.checked)}
                  />
                  {typeof column.header === 'string' ? __(column.header) : column.header}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-1 text-xs font-semibold text-[var(--text-primary)]">
            {__('Items per page')}
            <select className="h-11 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm sm:h-9" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); setSelected([]); }}>
              <option value={25}>25</option><option value={50}>50</option><option value={100}>100</option><option value={200}>200</option>
            </select>
          </label>
        </div>
      }
      searchControls={<AdminListSearch label={label} value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); setSelected([]); }} />}
      filterControls={
        <AdminListFilters label={`${label} status`}>
          {([['', 'All'], ['published', 'Published'], ['draft', 'Drafts'], ['archived', 'Trash']] as const).map(([value, text]) => (
            <button key={text} type="button" className={status === value ? 'font-semibold text-[var(--text-primary)]' : value === 'archived' ? 'text-[var(--danger)] hover:underline' : 'text-[var(--link)] hover:underline'} onClick={() => { setStatus(value); setOffset(0); setSelected([]); }}>
              {__(text)}
            </button>
          ))}
        </AdminListFilters>
      }
      listControls={<AdminListToolbar actions={actions} label={label} total={list.data?.page.total} />}
    >
      {notice && <p className="mb-2 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm" role="status">{notice}</p>}
      {(update.error || remove.error) && <p className="mb-2 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__(contentError(update.error ?? remove.error))}</p>}
      {(list.isLoading || postTypes.isLoading) && <p className="py-6 text-center text-sm text-[var(--text-secondary)]">{__('Loading')} {typeText(label)}…</p>}
      {(list.error || postTypes.error) && <ErrorState title={`${typeText(label)} ${__('unavailable')}`} onRetry={() => { void list.refetch(); void postTypes.refetch(); }} />}
      {postTypes.data && !definition && <ErrorState title={__('Content type unavailable')} onRetry={() => postTypes.refetch()} />}
      {definition && list.data?.items.length === 0 && <AdminListEmpty title={__('No {items} found', { items: typeText(label).toLowerCase() })} description={status === 'archived' ? __('Trash is empty.') : __('Add the first {item} or change the current filters.', { item: typeText(singular).toLowerCase() })} action={!search && !status ? { label: __('Add New'), onClick: () => navigate(siteHref(`${listPath}/new${listQuery}`)) } : undefined} />}
      {definition && list.data && list.data.items.length > 0 && (
        <>
          <AdminListTable listId={`${contentType}-content`} caption={label} items={rows} getRowKey={({ item }) => item.id} columns={visibleColumns} selection={{ selectedKeys: selected, onSelectionChange: (keys) => setSelected(keys.map(String)), getLabel: ({ item }) => item.title, isDisabled: ({ item }) => item.translation_missing === true }} className="min-w-[760px]" />
          <AdminListBottomControls actions={actions}><AdminListPagination label={label} limit={pageSize} offset={offset} total={list.data.page.total} onOffsetChange={(next) => { setOffset(next); setSelected([]); }} embedded /></AdminListBottomControls>
        </>
      )}
      <Dialog open={confirmBulkDelete} onOpenChange={(open) => !pending && setConfirmBulkDelete(open)}>
        <DialogContent closeDisabled={pending}>
          <DialogHeader>
            <DialogTitle>{__('Delete permanently')}?</DialogTitle>
            <DialogDescription>{__('This removes the selected content and cannot be undone.')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmBulkDelete(false)}>{__('Cancel')}</Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={applyBulkAction}>
              {__(pending ? 'Deleting…' : 'Delete permanently')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

export function ContentEditorWorkspace({ contentType, postId }: { contentType: ContentType; postId?: string }) {
  const __ = useAdminTranslations();
  const navigate = useNavigate();
  const [searchParameters] = useSearchParams();
  const siteHref = useSiteHref();
  const environment = useAdminEnvironment();
  const siteSettings = useSiteSettings({ retry: false });
  const postTypes = useAdminPostTypes();
  const detail = useAdminPost(postId ?? '', { enabled: Boolean(postId) });
  const create = useCreatePost();
  const update = useUpdateAdminPost();
  const remove = useDeleteAdminPost();
  const autosaveQuery = useAdminPostAutosave(postId ?? '', { enabled: Boolean(postId) });
  const revisionsQuery = useAdminPostRevisions(postId ?? '', { enabled: Boolean(postId) });
  const replaceAutosave = useReplaceAdminPostAutosave();
  const deleteAutosave = useDeleteAdminPostAutosave();
  const [draft, setDraft] = useState(emptyDraft);
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [creationRecoveryBlocked, setCreationRecoveryBlocked] = useState(false);
  const [newCreationOpen, setNewCreationOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState(false);
  const [slugInput, setSlugInput] = useState('');
  const [provisionalItem, setProvisionalItem] = useState<{ scope: string; post: Post; baselineRevision?: string }>();
  const [blockDirty, setBlockDirty] = useState(false);
  const [savingBlocks, setSavingBlocks] = useState(false);
  const [savingTerms, setSavingTerms] = useState(false);
  const [translationStarted, setTranslationStarted] = useState(false);
  const [baseRevision, setBaseRevision] = useState('');
  const [baseCategoryIds, setBaseCategoryIds] = useState<string[]>([]);
  const [baseTagIds, setBaseTagIds] = useState<string[]>([]);
  const draftIdentity = useRef('');
  const blockEditorRef = useRef<BlockEditorHandle>(null);
  const requestedLocale = searchParameters.get('locale') ?? '';
  const scope = `${environment.data?.user.id ?? ''}:${environment.data?.site_id ?? ''}:${contentType}:${postId ?? 'new'}:${requestedLocale}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const mutationAdmission = useRef(false);
  const creationRecoveryScope = useRef('');
  const navigationDirty = useRef(false);
  const previousScope = useRef(scope);
  const receipt = provisionalItem?.scope === scope ? provisionalItem.post : undefined;
  const item = confirmedPost(detail.data, receipt, provisionalItem?.scope === scope ? provisionalItem.baselineRevision : undefined);
  const existingTranslation = item?.translations.find((translation) => translation.locale === requestedLocale);
  const creatingTranslation = Boolean(item
    && requestedLocale
    && requestedLocale !== item.locale
    && !existingTranslation);
  const resolvedContentType = item?.post_type ?? contentType;
  const definition = findPostTypeDefinition(postTypes.data?.items, resolvedContentType);
  const typeText = usePostTypeTranslations(definition);
  const editorFeatures = contentListFeatures(definition);
  const defaultCategoryID = siteSettings.data?.behavior.default_post_category_term_id ?? '';
  const defaultCategory = useAdminTerm(defaultCategoryID, {
    enabled: !item && editorFeatures.categories && Boolean(defaultCategoryID),
    retry: false,
  });
  const { singular: label } = contentTypeLabels(definition, resolvedContentType);
  const editorOptions = useAdminPostEditorOptions({
    post_type: resolvedContentType,
    locale: draft.locale || undefined,
    exclude_post_id: postId,
    limit: 50,
  });
  const pending = create.isPending || update.isPending || remove.isPending || savingBlocks || savingTerms;
  const fallbackTranslation = item && item.locale !== editorOptions.data?.primary_locale
    ? item.translations.find((translation) => translation.locale === editorOptions.data?.primary_locale) : undefined;
  const primaryFallback = useAdminPost(fallbackTranslation?.post_id ?? '', {
    enabled: creatingTranslation && Boolean(fallbackTranslation), retry: false,
  });
  const fallbackSource = primaryPostFallback(item, editorOptions.data?.primary_locale, primaryFallback.data);
  const { language: selectedLanguage } = useAdminLanguageSelection({
    languages: editorOptions.data?.languages ?? [],
    primaryLocale: editorOptions.data?.primary_locale ?? null,
    siteID: environment.data?.site_id ?? null,
  });

  navigationDirty.current = dirty || blockDirty || pending;
  useUnsavedChanges(() => navigationDirty.current, __(`Discard your unsaved ${label.toLowerCase()} changes?`));

  useEffect(() => {
    scopeRef.current = scope;
    return () => { scopeRef.current = ''; };
  }, [scope]);

  useEffect(() => {
    if (previousScope.current === scope) return;
    previousScope.current = scope;
    draftIdentity.current = '';
    setDraft(emptyDraft); setDirty(false); setBlockDirty(false);
    setTranslationStarted(false); setSavingBlocks(false); setDeleteOpen(false);
    setCreationRecoveryBlocked(false); setNewCreationOpen(false);
    setNotice(''); setProvisionalItem(undefined);
    setBaseRevision(''); setBaseCategoryIds([]); setBaseTagIds([]);
  }, [scope]);

  useEffect(() => {
    if (!item || !dirty || pending || creatingTranslation) return;
    const timer = window.setTimeout(() => {
      replaceAutosave.mutate({
        postId: item.id,
        input: { base_revision: baseRevision || item.revision, snapshot: {
          revision: baseRevision || item.revision, locale: draft.locale, parent_post_id: draft.parent_post_id, menu_order: draft.menu_order,
          template_key: draft.template_key, post_format: draft.post_format, translation_post_id: draft.translation_post_id,
          title: draft.title, slug: contentSlug(draft.slug || draft.title), excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown,
          expected_category_term_ids: baseCategoryIds, expected_tag_term_ids: baseTagIds,
          category_term_ids: draft.category_term_ids, tag_term_ids: draft.tag_term_ids, distribution_site_ids: draft.distribution_site_ids,
          status: draft.status, visibility: draft.visibility, published_at: draft.published_at,
        } },
      });
    }, 8_000);
    return () => window.clearTimeout(timer);
  }, [draft, dirty, item, pending, creatingTranslation, replaceAutosave, baseRevision, baseCategoryIds, baseTagIds]);

  useEffect(() => {
    if (!item || !existingTranslation || existingTranslation.post_id === item.id) return;
    const collection = item.post_type === 'page' ? 'pages' : 'posts';
    const typeQuery = item.post_type === 'post' || item.post_type === 'page'
      ? ''
      : `?post_type=${encodeURIComponent(item.post_type)}`;
    navigate(siteHref(`/admin/${collection}/${existingTranslation.post_id}${typeQuery}`), { replace: true });
  }, [existingTranslation, item, navigate, siteHref]);

  useEffect(() => {
    if (!item || (existingTranslation && existingTranslation.post_id !== item.id)) return;
    const identity = `${item.id}:${requestedLocale}`;
    if (draftIdentity.current === identity && (dirty || blockDirty || translationStarted)) return;
    if (draftIdentity.current !== identity) {
      setTranslationStarted(false);
      setBlockDirty(false);
    }
    draftIdentity.current = identity;
    setBaseRevision(item.revision);
    setBaseCategoryIds(item.category_term_ids);
    setBaseTagIds(item.tag_term_ids);
    const startsTranslation = requestedLocale !== ''
      && requestedLocale !== item.locale
      && !item.translations.some((translation) => translation.locale === requestedLocale);
    setDraft({
      locale: startsTranslation ? requestedLocale : item.locale,
      translation_post_id: startsTranslation ? item.id : null,
      visibility: item.visibility,
      published_at: item.published_at ?? null,
      distribution_site_ids: item.distribution_site_ids,
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt ?? '',
      body_markdown: item.body_markdown,
      parent_post_id: item.parent_post_id,
      menu_order: item.menu_order,
      template_key: item.template_key ?? 'default',
      post_format: item.post_format ?? 'standard',
      status: item.status as ContentStatus,
      category_term_ids: item.category_term_ids,
      tag_term_ids: item.tag_term_ids,
    });
    setEditingSlug(false);
    setSlugInput(item.slug);
    setDirty(false);
  }, [existingTranslation, item, requestedLocale, dirty, blockDirty, translationStarted]);

  useEffect(() => {
    if (!item && !draft.locale && editorOptions.data?.primary_locale) {
      const initialLanguage = selectedLanguage?.locale ?? editorOptions.data.primary_locale;
      setDraft((current) => ({ ...current, locale: initialLanguage }));
    }
  }, [draft.locale, editorOptions.data, item, selectedLanguage]);

  useEffect(() => {
    if (item || !editorFeatures.categories || !defaultCategory.data || draft.category_term_ids.length > 0) return;
    if (defaultCategory.data.taxonomy !== 'category' || defaultCategory.data.status !== 'active'
      || (draft.locale && defaultCategory.data.locale !== draft.locale)) return;
    setDraft((current) => current.category_term_ids.length > 0
      ? current
      : { ...current, category_term_ids: [defaultCategory.data.id] });
  }, [defaultCategory.data, draft.category_term_ids.length, draft.locale, editorFeatures.categories, item]);

  useEffect(() => {
    if (!environment.data || (postId && !item) || (item && !creatingTranslation) || creationRecoveryScope.current === scope) return;
    creationRecoveryScope.current = scope;
    try {
      const command = pendingPostCreation(scope, window.sessionStorage);
      if (!command) return;
      setDraft((current) => ({ ...current, ...command, excerpt: command.excerpt ?? '', status: 'draft', published_at: null }));
      setDirty(true);
      if (command.translation_post_id) setTranslationStarted(true);
    } catch (error) {
      setCreationRecoveryBlocked(error instanceof PostCreationRecoveryError
        || (error instanceof ApiError && [404, 409].includes(error.status) && (!item || creatingTranslation)));
      setNotice(error instanceof PostCreationRecoveryError ? 'Review your drafts before starting another.' : contentError(error));
    }
  }, [scope, environment.data, item, postId, creatingTranslation]);

  function change<Key extends keyof typeof draft>(key: Key, value: (typeof draft)[Key]) {
    if (key === 'locale' && item && typeof value === 'string' && value !== draft.locale) {
      const query = new URLSearchParams({ locale: value });
      if (resolvedContentType !== 'post' && resolvedContentType !== 'page') query.set('post_type', resolvedContentType);
      navigate(siteHref(`/admin/${resolvedContentType === 'page' ? 'pages' : 'posts'}/${item.id}?${query}`));
      return;
    }
    setDraft((current) => ({ ...current, [key]: value, ...(key === 'locale' ? {
      translation_post_id: null, parent_post_id: null, category_term_ids: [], tag_term_ids: [],
    } : {}) }));
    setDirty(true);
    setNotice('');
  }

  function beginTermMutation() {
    if (scopeRef.current !== scope || mutationAdmission.current) return false;
    mutationAdmission.current = true;
    setSavingTerms(true);
    return true;
  }

  function endTermMutation() {
    mutationAdmission.current = false;
    setSavingTerms(false);
  }

  async function save(status: ContentStatus) {
    if (creatingTranslation && !translationStarted) return;
    if (mutationAdmission.current) return;
    mutationAdmission.current = true;
    navigationDirty.current = true;
    const mutationScope = scope;
    let confirmedDraft: Post | undefined;
    try {
      if (resolvedContentType === 'page' && item && !creatingTranslation && blockDirty) {
        setSavingBlocks(true);
        const blocksSaved = await blockEditorRef.current?.save();
        if (scopeRef.current !== mutationScope) return;
        setSavingBlocks(false);
        if (blocksSaved === false) return;
      }
      const slug = contentSlug(draft.slug || draft.title) || `draft-${Date.now().toString(36)}`;
      const normalizedDraft = { ...draft, slug };
      if (!item || creatingTranslation) {
        // Preserve the user-facing slug; the durable command owns replay identity.
        setDraft(normalizedDraft);
        const desiredCreation = { post_type: resolvedContentType, parent_post_id: normalizedDraft.parent_post_id, menu_order: normalizedDraft.menu_order, template_key: normalizedDraft.template_key, post_format: normalizedDraft.post_format, locale: normalizedDraft.locale, translation_post_id: normalizedDraft.translation_post_id, visibility: normalizedDraft.visibility, distribution_site_ids: normalizedDraft.distribution_site_ids, title: normalizedDraft.title, slug, excerpt: normalizedDraft.excerpt || undefined, body_markdown: normalizedDraft.body_markdown, category_term_ids: editorFeatures.categories ? normalizedDraft.category_term_ids : [], tag_term_ids: editorFeatures.tags ? normalizedDraft.tag_term_ids : [] };
        const command = beginPostCreation(mutationScope, desiredCreation, window.sessionStorage);
        const created = await create.mutateAsync(command);
        confirmedDraft = created;
        if (scopeRef.current !== mutationScope) return;
        if (status !== 'draft' || !samePostCreation(command, desiredCreation)) {
          confirmedDraft = await update.mutateAsync({ postId: created.id, input: postUpdate({ ...created, ...normalizedDraft }, status, created) });
        }
        if (scopeRef.current !== mutationScope) return;
        completePostCreation(mutationScope, command.command_key, window.sessionStorage);
        navigationDirty.current = false;
        setDirty(false); setBlockDirty(false);
        navigate(siteHref(`/admin/${resolvedContentType === 'page' ? 'pages' : 'posts'}/${created.id}${resolvedContentType === 'post' || resolvedContentType === 'page' ? '' : `?post_type=${encodeURIComponent(resolvedContentType)}`}`), { replace: true });
        return;
      }
      const saved = await update.mutateAsync({ postId: item.id, input: { revision: baseRevision || item.revision, parent_post_id: normalizedDraft.parent_post_id, menu_order: normalizedDraft.menu_order, template_key: normalizedDraft.template_key, post_format: normalizedDraft.post_format, locale: normalizedDraft.locale, translation_post_id: normalizedDraft.translation_post_id, visibility: normalizedDraft.visibility, published_at: normalizedDraft.published_at, distribution_site_ids: normalizedDraft.distribution_site_ids, title: normalizedDraft.title, slug, excerpt: normalizedDraft.excerpt || undefined, body_markdown: normalizedDraft.body_markdown, status, expected_category_term_ids: baseCategoryIds, expected_tag_term_ids: baseTagIds, category_term_ids: editorFeatures.categories ? normalizedDraft.category_term_ids : [], tag_term_ids: editorFeatures.tags ? normalizedDraft.tag_term_ids : [] } });
      if (scopeRef.current !== mutationScope) return;
      setProvisionalItem({ scope: mutationScope, post: saved, baselineRevision: detail.data?.revision });
      setBaseRevision(saved.revision);
      setBaseCategoryIds(saved.category_term_ids);
      setBaseTagIds(saved.tag_term_ids);
      setDraft({ locale: saved.locale, translation_post_id: null, visibility: saved.visibility, published_at: saved.published_at ?? null, distribution_site_ids: saved.distribution_site_ids, title: saved.title, slug: saved.slug, excerpt: saved.excerpt ?? '', body_markdown: saved.body_markdown, parent_post_id: saved.parent_post_id, menu_order: saved.menu_order, template_key: saved.template_key ?? 'default', post_format: saved.post_format ?? 'standard', status: saved.status as ContentStatus, category_term_ids: saved.category_term_ids, tag_term_ids: saved.tag_term_ids });
      setDirty(false);
      deleteAutosave.mutate({ postId: saved.id });
      setNotice(`${label} updated.`);
      if (!postId) {
        const command = pendingPostCreation(mutationScope, window.sessionStorage);
        if (command) completePostCreation(mutationScope, command.command_key, window.sessionStorage);
        navigationDirty.current = false;
        const query = resolvedContentType === 'post' || resolvedContentType === 'page' ? '' : `?post_type=${encodeURIComponent(resolvedContentType)}`;
        navigate(siteHref(`/admin/${resolvedContentType === 'page' ? 'pages' : 'posts'}/${saved.id}${query}`), { replace: true });
      }
    } catch (error) {
      setCreationRecoveryBlocked(error instanceof PostCreationRecoveryError
        || (error instanceof ApiError && [404, 409].includes(error.status) && (!item || creatingTranslation)));
      setNotice(error instanceof PostCreationRecoveryError ? 'Review your drafts before starting another.' : contentError(error));
      if (confirmedDraft && scopeRef.current === mutationScope) {
        // Keep later edits in context when creation committed but publication
        // or reconciliation failed. Subsequent save updates the confirmed Post.
        draftIdentity.current = `${confirmedDraft.id}:${requestedLocale}`;
        setProvisionalItem({ scope: mutationScope, post: confirmedDraft, baselineRevision: detail.data?.revision });
        setBaseRevision(confirmedDraft.revision);
        setBaseCategoryIds(confirmedDraft.category_term_ids); setBaseTagIds(confirmedDraft.tag_term_ids);
        setDirty(true); setTranslationStarted(false);
      }
    } finally {
      mutationAdmission.current = false;
      if (scopeRef.current === mutationScope) setSavingBlocks(false);
    }
  }

  async function createEditorDraft(openFeaturedMedia: boolean) {
    if (creatingTranslation && !translationStarted) throw new Error('Start this translation before creating its draft.');
    if (item && !creatingTranslation) return item.id;
    if (mutationAdmission.current) throw new Error('A draft save is already in progress.');
    mutationAdmission.current = true;
    navigationDirty.current = true;
    const mutationScope = scope;
    let confirmedDraft: Post | undefined;
    try {
      const slug = contentSlug(draft.slug || draft.title) || `draft-${Date.now().toString(36)}`;
      setDraft((current) => ({ ...current, slug }));
      const desiredCreation = { post_type: resolvedContentType, parent_post_id: draft.parent_post_id, menu_order: draft.menu_order, template_key: draft.template_key, post_format: draft.post_format, locale: draft.locale, translation_post_id: draft.translation_post_id, visibility: draft.visibility, distribution_site_ids: draft.distribution_site_ids, title: draft.title, slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown, category_term_ids: editorFeatures.categories ? draft.category_term_ids : [], tag_term_ids: editorFeatures.tags ? draft.tag_term_ids : [] };
      const command = beginPostCreation(mutationScope, desiredCreation, window.sessionStorage);
      let created = await create.mutateAsync(command);
      confirmedDraft = created;
      if (scopeRef.current !== mutationScope) throw new Error('The editor changed while saving its draft.');
      if (!samePostCreation(command, desiredCreation)) {
        created = await update.mutateAsync({ postId: created.id, input: postUpdate({ ...created, ...draft, slug }, 'draft', created) });
        confirmedDraft = created;
      }
      if (scopeRef.current !== mutationScope) throw new Error('The editor changed while saving its draft.');
      completePostCreation(mutationScope, command.command_key, window.sessionStorage);
      setProvisionalItem({ scope: mutationScope, post: created, baselineRevision: detail.data?.revision });
      setDraft((current) => ({ ...current, slug: created.slug }));
      setDirty(false);
      setBlockDirty(false);
      navigationDirty.current = false;
      setNotice(`${label} draft saved.`);
      if (openFeaturedMedia) {
        try { window.sessionStorage.setItem(`platform.openFeaturedMedia.${created.id}`, '1'); } catch { /* The editor still navigates to the saved draft. */ }
      }
      const typeQuery = resolvedContentType === 'post' || resolvedContentType === 'page' ? '' : `?post_type=${encodeURIComponent(resolvedContentType)}`;
      navigate(siteHref(`/admin/${resolvedContentType === 'page' ? 'pages' : 'posts'}/${created.id}${typeQuery}`), { replace: true });
      return created.id;
    } catch (error) {
      setCreationRecoveryBlocked(error instanceof PostCreationRecoveryError
        || (error instanceof ApiError && [404, 409].includes(error.status) && (!item || creatingTranslation)));
      setNotice(error instanceof PostCreationRecoveryError ? 'Review your drafts before starting another.' : contentError(error));
      if (confirmedDraft && scopeRef.current === mutationScope) {
        draftIdentity.current = `${confirmedDraft.id}:${requestedLocale}`;
        setProvisionalItem({ scope: mutationScope, post: confirmedDraft, baselineRevision: detail.data?.revision });
        setBaseRevision(confirmedDraft.revision);
        setBaseCategoryIds(confirmedDraft.category_term_ids); setBaseTagIds(confirmedDraft.tag_term_ids);
        setDirty(true); setTranslationStarted(false);
      }
      throw error;
    } finally { mutationAdmission.current = false; }
  }

  function createDraftForFeaturedMedia() {
    return createEditorDraft(true);
  }

  function loadSnapshot(snapshot: UpdatePostInput, message: string) {
    setDraft((current) => ({
      ...current,
      locale: snapshot.locale,
      parent_post_id: snapshot.parent_post_id,
      menu_order: snapshot.menu_order,
      template_key: snapshot.template_key ?? 'default',
      post_format: snapshot.post_format ?? 'standard',
      translation_post_id: snapshot.translation_post_id,
      title: snapshot.title,
      slug: snapshot.slug,
      excerpt: snapshot.excerpt ?? '',
      body_markdown: snapshot.body_markdown,
      status: snapshot.status,
      visibility: snapshot.visibility,
      published_at: snapshot.published_at,
      category_term_ids: snapshot.category_term_ids,
      tag_term_ids: snapshot.tag_term_ids,
      distribution_site_ids: snapshot.distribution_site_ids,
    }));
    setDirty(true);
    setNotice(message);
  }

  function restoreAutosave() {
    if (!autosaveQuery.data) return;
    loadSnapshot(autosaveQuery.data.snapshot, __('Autosave loaded. Review your changes, then save.'));
  }

  if ((postId && detail.isLoading) || postTypes.isLoading) return <main className="p-5 text-sm text-[var(--text-secondary)]">{__('Loading')} {typeText(label)}…</main>;
  if ((postId && detail.error) || postTypes.error) return <main className="p-5"><ErrorState title={`${typeText(label)} ${__('unavailable')}`} onRetry={() => { void detail.refetch(); void postTypes.refetch(); }} /></main>;
  if (postTypes.data && !definition) return <main className="p-5"><ErrorState title={__('Content type unavailable')} onRetry={() => postTypes.refetch()} /></main>;

  if (creatingTranslation && !translationStarted && item && (editorOptions.isLoading || primaryFallback.isLoading)) return <AdminWorkspace title={__('Translate')} description={__('This translation is missing. The primary-language content is read-only.')}>
    <p role="status">{__('Loading')}…</p>
  </AdminWorkspace>;
  if (creatingTranslation && !translationStarted && item && (!fallbackSource || editorOptions.error || primaryFallback.error)) return <AdminWorkspace title={__('Translate')} description={__('This translation is missing. The primary-language content is read-only.')}>
    <ErrorState title={__('Content unavailable')} onRetry={() => { void editorOptions.refetch(); if (fallbackTranslation) void primaryFallback.refetch(); }} />
  </AdminWorkspace>;
  if (creatingTranslation && !translationStarted && fallbackSource) return <AdminWorkspace title={__('Translate {title}', { title: fallbackSource.title || __('Untitled') })} description={__('This translation is missing. The primary-language content is read-only.')}>
    <p role="status">{__('This translation is missing. The primary-language content is read-only.')}</p>
    <Button type="button" disabled={editorOptions.isFetching || Boolean(editorOptions.error) || !editorOptions.data?.languages.some((language) => language.locale === requestedLocale)} onClick={() => {
      setTranslationStarted(true);
      setDraft((current) => ({ ...current, ...newPostTranslation(fallbackSource, requestedLocale) }));
      setDirty(true);
    }}>{__('Add translation')}</Button>
    <h2>{fallbackSource.title}</h2>
    {fallbackSource.excerpt && <p>{fallbackSource.excerpt}</p>}
    {resolvedContentType === 'page' ? <BlockEditorPanel key={fallbackSource.id} postId={fallbackSource.id} markdown={fallbackSource.body_markdown} disabled
      onCreateDraft={() => Promise.reject(new Error('The primary-language fallback is read-only.'))} /> : <p className="whitespace-pre-wrap">{fallbackSource.body_markdown}</p>}
  </AdminWorkspace>;

  const error = create.error ?? update.error ?? remove.error;
  const listPath = contentCollectionPath(resolvedContentType);
  const listQuery = resolvedContentType === 'post' || resolvedContentType === 'page'
    ? ''
    : `?post_type=${encodeURIComponent(resolvedContentType)}`;
  const panels = [
    ...(editorFeatures.editor ? [{
      id: 'content', title: `${typeText(label)} ${__('content')}`, immovable: true,
      content: <div className="p-3">{resolvedContentType === 'page' ? <BlockEditorPanel ref={blockEditorRef} postId={item && !creatingTranslation ? item.id : undefined} markdown={draft.body_markdown} disabled={pending} onCreateDraft={() => createEditorDraft(false)} onDirtyChange={setBlockDirty} /> : <RichContentEditor value={draft.body_markdown} onChange={(value) => change('body_markdown', value)} />}</div>,
    }] : []),
    ...(editorFeatures.excerpt ? [{
      id: 'excerpt', title: __('Excerpt'), description: __('A short summary used in lists and search results.'),
      content: <div className="p-3"><textarea id="post-excerpt" name="excerpt" aria-label={__('Excerpt')} className="min-h-24 w-full resize-y border border-[var(--border-strong)] p-2 text-sm outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={1000} value={draft.excerpt} onChange={(event) => change('excerpt', event.target.value)} /></div>,
    }] : []),
    ...(item && !creatingTranslation ? [{
      id: 'post-fields', title: __('Post Fields'),
      content: <PostFieldsPanel postId={item.id} />,
    }] : []),
    {
      id: 'publish', title: __('Publish'), region: 'sidebar' as const,
      content: (
        <ContentPublishPanel
          status={draft.status}
          savedStatus={creatingTranslation ? undefined : item?.status as ContentStatus | undefined}
          visibility={draft.visibility}
          publishedAt={draft.published_at}
          previewURL={!creatingTranslation && item?.status === 'published' && environment.data?.site_url ? `${environment.data.site_url.replace(/\/$/, '')}${item.permalink_path}` : undefined}
          pending={pending}
          onStatusChange={(nextStatus) => change('status', nextStatus)}
          onVisibilityChange={(visibility) => change('visibility', visibility)}
          onPublishedAtChange={(publishedAt) => change('published_at', publishedAt)}
          onSave={save}
          onTrash={() => save('archived')}
          onDelete={() => {
            if (!item || creatingTranslation) return;
            setDeleteOpen(true);
          }}
          details={<PublishLanguage draft={draft} options={editorOptions.data} onChange={change} />}
        />
      ),
    },
    ...(editorOptions.data?.distribution_sites.length ? [{
      id: 'sites', title: __('Sites'), region: 'sidebar' as const,
      content: (
        <DistributionSitesPanel
          draft={draft}
          options={editorOptions.data}
          onChange={change}
        />
      ),
    }] : []),
    ...(editorFeatures.hierarchical && editorFeatures.pageAttributes ? [
      {
        id: 'attributes', title: `${typeText(label)} ${__('Attributes')}`, region: 'sidebar' as const,
        content: (
          <ContentParentPanel
            parentPostId={draft.parent_post_id}
            menuOrder={draft.menu_order}
            templateKey={draft.template_key}
            postFormat={draft.post_format}
            showTemplate={resolvedContentType === 'page'}
            showFormat={resolvedContentType === 'post'}
            candidates={editorOptions.data?.parent_candidates ?? []}
            onChange={(parentPostId) => change('parent_post_id', parentPostId)}
            onMenuOrderChange={(menuOrder) => change('menu_order', menuOrder)}
            onTemplateChange={(value) => change('template_key', value)}
            onFormatChange={(value) => change('post_format', value)}
          />
        ),
      },
    ] : []),
    ...(resolvedContentType === 'post' && !(editorFeatures.hierarchical && editorFeatures.pageAttributes) ? [{
      id: 'format', title: __('Format'), region: 'sidebar' as const,
      content: <ContentFormatPanel value={draft.post_format} onChange={(value) => change('post_format', value)} />,
    }] : []),
    ...(editorFeatures.featuredMedia ? [{
      id: 'featured-media', title: __('Featured media'), region: 'sidebar' as const,
      content: <FeaturedMediaPanel postId={creatingTranslation ? undefined : item?.id} onCreateDraft={createDraftForFeaturedMedia} />,
    }] : []),
    ...(item && !creatingTranslation ? [{
      id: 'revisions', title: __('Revisions'), region: 'sidebar' as const,
      content: <ContentRevisionsPanel revisions={revisionsQuery.data?.items ?? []} loading={revisionsQuery.isLoading} onLoad={(snapshot) => loadSnapshot(snapshot, __('Revision loaded. Review your changes, then save.'))} />,
    }] : []),
    ...(editorFeatures.categories ? [
      {
        id: 'categories', title: __('Categories'), region: 'sidebar' as const,
        content: <PostCategoriesPanel locale={draft.locale} value={draft.category_term_ids} scope={scope} beginMutation={beginTermMutation} endMutation={endTermMutation} references={item?.locale === draft.locale ? item.category_terms : []} disabled={pending} onChange={(value) => { if (scopeRef.current === scope) change('category_term_ids', value); }} />,
      },
    ] : []),
    ...(editorFeatures.tags ? [
      {
        id: 'tags', title: __('Tags'), region: 'sidebar' as const,
        content: <PostTagsPanel locale={draft.locale} value={draft.tag_term_ids} scope={scope} beginMutation={beginTermMutation} endMutation={endTermMutation} references={item?.locale === draft.locale ? item.tag_terms : []} disabled={pending} onChange={(value) => { if (scopeRef.current === scope) change('tag_term_ids', value); }} />,
      },
    ] : []),
  ];

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={__(`Enter the ${label.toLowerCase()} title and content, then save a draft or publish it.`)} />
      <AdminEditor
        ariaLabel={`${typeText(label)} ${__('editor')}`}
        heading={(
          <>
            <AdminPageHeader
              title={`${__(item ? 'Edit' : 'Add New')} ${typeText(label)}`}
              action={item ? <div className="theme-row">
                {fallbackTranslation && !creatingTranslation && <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setDeleteOpen(true)}>{__('Reset translation')}</Button>}
                <Button asChild size="sm" variant="outline" className="rounded-none"><Link href={`${listPath}/new${listQuery}`}>{__('Add New')}</Link></Button>
              </div> : undefined}
            />
            {editorFeatures.title ? <>
              <label className="sr-only" htmlFor="content-title">{__('Title')}</label>
              <Input
                id="content-title"
                className="h-11 rounded-none border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xl"
                placeholder={__('Add title')}
                maxLength={300}
                value={draft.title}
                onChange={(event) => change('title', event.target.value)}
                onBlur={() => {
                  if (!draft.slug) change('slug', contentSlug(draft.title));
                }}
              />
            </> : <label className="grid gap-1 text-sm font-semibold" htmlFor="content-slug">
              {__('Address slug')}
              <Input id="content-slug" required maxLength={180} value={draft.slug} onChange={(event) => change('slug', contentSlug(event.target.value))} />
            </label>}
            {environment.data?.site_url && (
              <ContentPermalinkEditor
                editing={editingSlug}
                postId={item?.id}
                siteURL={environment.data.site_url}
                pathPrefix={languagePathPrefix(draft.locale, editorOptions.data)}
                slug={draft.slug}
                slugInput={slugInput}
                onCancel={() => {
                  setSlugInput(draft.slug);
                  setEditingSlug(false);
                }}
                onEdit={() => {
                  setSlugInput(draft.slug);
                  setEditingSlug(true);
                }}
                onInputChange={setSlugInput}
                onSave={() => {
                  const nextSlug = contentSlug(slugInput || draft.title);
                  if (!nextSlug) return;
                  change('slug', nextSlug);
                  setSlugInput(nextSlug);
                  setEditingSlug(false);
                }}
              />
            )}
            {creatingTranslation && <p role="status">{__('Saving creates this {locale} translation. Leaving without saving creates nothing.', { locale: draft.locale })}</p>}
            {item?.inherited && <p className="mt-2 border-l-4 border-[var(--accent)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]">{__('Inherited from a parent Network. Saving creates an override for this Network and keeps the original identity mapping.')}</p>}
            {notice && <p className="mt-2" role="status">{__(notice)}</p>}
            {creationRecoveryBlocked && <div className="flex flex-wrap items-center gap-2">
              <Link href={`${listPath}${listQuery}`}>{__('Review drafts')}</Link>
              <Button variant="secondary" disabled={pending} onClick={() => setNewCreationOpen(true)}>{__('Start another draft')}</Button>
            </div>}
            {autosaveQuery.data && !creatingTranslation && !dirty && <div className="mt-2 flex flex-wrap items-center gap-2 border-l-4 border-[var(--accent)] bg-[var(--surface-2)] px-3 py-2 text-sm" role="status"><span>{__('An autosave is available from {date}.', { date: formatMediumDateTime(autosaveQuery.data.updated_at) })}</span><Button type="button" size="sm" variant="outline" className="rounded-none" onClick={restoreAutosave}>{__('Review autosave')}</Button></div>}
            {error && <p className="mt-2 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__(contentError(error))}</p>}
          </>
        )}
        panels={panels}
      />
      <Dialog open={newCreationOpen} onOpenChange={(open) => !pending && setNewCreationOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{__('Start another draft?')}</DialogTitle>
            <DialogDescription>{__('A previous save may already exist. Review your drafts before starting another.')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setNewCreationOpen(false)}>{__('Cancel')}</Button>
            <Button disabled={pending} onClick={() => {
              try {
                discardPostCreation(scope, window.sessionStorage);
                setCreationRecoveryBlocked(false); setNewCreationOpen(false); setNotice('');
              } catch (error) { setNotice(error instanceof PostCreationRecoveryError ? 'Review your drafts before starting another.' : contentError(error)); }
            }}>{__('Start another draft')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={deleteOpen} onOpenChange={(open) => !pending && setDeleteOpen(open)}>
        <DialogContent closeDisabled={pending}>
          <DialogHeader>
            <DialogTitle>{__(fallbackTranslation ? 'Reset translation' : 'Delete permanently')}?</DialogTitle>
            <DialogDescription>{fallbackTranslation ? __('This translation and its blocks will be deleted. The primary-language fallback will be restored.')
              : <>“{draft.title || `${__('Untitled')} ${typeText(label)}`}” {__('will be removed and cannot be restored.')}</>}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setDeleteOpen(false)}>{__('Cancel')}</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending || !item}
              onClick={() => item && remove.mutate(
                { postId: item.id, revision: item.revision },
                { onSuccess: () => {
                  if (scopeRef.current !== scope) return;
                  navigationDirty.current = false;
                  setDirty(false); setBlockDirty(false);
                  if (fallbackTranslation) {
                    const query = new URLSearchParams({ locale: item.locale });
                    if (resolvedContentType !== 'post' && resolvedContentType !== 'page') query.set('post_type', resolvedContentType);
                    navigate(siteHref(`${listPath}/${fallbackTranslation.post_id}?${query}`), { replace: true });
                  } else navigate(siteHref(`${listPath}${listQuery}`), { replace: true });
                } },
              )}
            >
              {__(pending ? 'Deleting…' : 'Delete permanently')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function PublishLanguage({
  draft,
  options,
  onChange,
}: {
  draft: typeof emptyDraft;
  options?: PostEditorOptions;
  onChange: <Key extends keyof typeof emptyDraft>(key: Key, value: (typeof emptyDraft)[Key]) => void;
}) {
  const __ = useAdminTranslations();
  const [editing, setEditing] = useState(false);
  const languageName = (
    options?.languages.find((language) => language.locale === draft.locale)?.name
    ?? draft.locale
  ) || __('Not selected');

  return (
    <div className="border-t border-[var(--border)] text-[13px]">
      <div className="grid min-h-11 grid-cols-[16px_auto_minmax(0,1fr)] items-center gap-x-1.5 px-3">
        <Languages className="size-4 stroke-[1.8]" aria-hidden="true" />
        <span>{__('Language')}:</span>
        <span className="min-w-0">
          <span className="font-semibold">{__(languageName)}</span>{' '}
          <button
            type="button"
            className="text-[var(--link)] underline"
            aria-expanded={editing}
            aria-controls="publish-language-settings"
            onClick={() => setEditing((current) => !current)}
          >
            {__(editing ? 'OK' : 'Edit')}
          </button>
        </span>
      </div>

      {editing && (
        <div id="publish-language-settings" className="space-y-3 border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-3">
          <label className="grid gap-1 font-semibold" htmlFor="post-language">
            {__('Language')}
            <select
              id="post-language"
              className="h-9 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal"
              value={draft.locale}
            onChange={(event) => onChange('locale', event.target.value)}
            >
              {!options?.languages.some((language) => language.locale === draft.locale) && draft.locale && <option value={draft.locale}>{draft.locale}</option>}
              {options?.languages.map((language) => <option key={language.language_key} value={language.locale}>{__(language.name)}</option>)}
            </select>
          </label>

          <label className="grid gap-1 font-semibold" htmlFor="post-translation">
            {__('Link to another language')}
            <select
              id="post-translation"
              className="h-9 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal"
              value={draft.translation_post_id ?? ''}
              onChange={(event) => onChange('translation_post_id', event.target.value || null)}
            >
              <option value="">{__('Not linked')}</option>
              {options?.translation_candidates.map((candidate) => (
                <option key={candidate.post_id} value={candidate.post_id}>{candidate.title} ({candidate.locale})</option>
              ))}
            </select>
          </label>

        </div>
      )}
    </div>
  );
}

function DistributionSitesPanel({
  draft,
  options,
  onChange,
}: {
  draft: typeof emptyDraft;
  options: PostEditorOptions;
  onChange: <Key extends keyof typeof emptyDraft>(key: Key, value: (typeof emptyDraft)[Key]) => void;
}) {
  const __ = useAdminTranslations();

  return (
    <fieldset className="p-3 text-[13px]">
      <legend className="sr-only">{__('Share to Sites in')} {options.network_name}</legend>
      <div className="max-h-40 space-y-1 overflow-y-auto border border-[var(--border)] bg-[var(--surface)] p-2">
        {options.distribution_sites.map((site) => (
          <label key={site.id} className="flex min-h-8 items-center gap-2">
            <input
              type="checkbox"
              checked={draft.distribution_site_ids.includes(site.id)}
              onChange={(event) => onChange('distribution_site_ids', event.target.checked
                ? [...draft.distribution_site_ids, site.id]
                : draft.distribution_site_ids.filter((id) => id !== site.id))}
            />
            <span>{site.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ContentParentPanel({
  parentPostId,
  menuOrder,
  templateKey,
  postFormat,
  candidates,
  onChange,
  onMenuOrderChange,
  onTemplateChange,
  onFormatChange,
  showTemplate,
  showFormat,
}: {
  parentPostId: string | null;
  menuOrder: number;
  templateKey: string;
  postFormat: Post['post_format'];
  candidates: PostEditorOptions['parent_candidates'];
  onChange: (parentPostId: string | null) => void;
  onMenuOrderChange: (menuOrder: number) => void;
  onTemplateChange: (value: string) => void;
  onFormatChange: (value: Post['post_format']) => void;
  showTemplate: boolean;
  showFormat: boolean;
}) {
  const __ = useAdminTranslations();
  const rows = arrangeContentHierarchy(candidates, true);
  return (
    <div className="p-3 text-[13px]">
      {showTemplate && <label className="grid gap-1 font-semibold" htmlFor="content-template">{__('Template')}<select id="content-template" className="h-9 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal" value={templateKey} onChange={(event) => onTemplateChange(event.target.value)}><option value="default">{__('Default template')}</option><option value="page">{__('Page')}</option></select></label>}
      {showFormat && <ContentFormatPanel value={postFormat} onChange={onFormatChange} />}
      <label className="grid gap-1 font-semibold" htmlFor="content-parent">
        {__('Parent')}
        <select
          id="content-parent"
          className="h-9 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal"
          value={parentPostId ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">({__('no parent')})</option>
          {rows.map(({ item, depth }) => (
            <option key={item.id} value={item.id}>
              {`${'— '.repeat(Math.min(depth, 8))}${item.title}`}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-xs leading-4 text-[var(--text-secondary)]">
        {__('Choose a parent to nest this item beneath it.')}
      </p>
      <label className="mt-3 grid gap-1 font-semibold" htmlFor="content-menu-order">
        {__('Order')}
        <Input
          id="content-menu-order"
          className="h-9 rounded-none px-2 font-normal"
          type="number"
          min={0}
          max={1_000_000}
          step={1}
          value={menuOrder}
          onChange={(event) => onMenuOrderChange(Math.min(1_000_000, Math.max(0, Number.parseInt(event.target.value, 10) || 0)))}
        />
      </label>
    </div>
  );
}

function ContentFormatPanel({ value, onChange }: { value: Post['post_format']; onChange: (value: Post['post_format']) => void }) {
  const __ = useAdminTranslations();
  return <label className="grid gap-1 p-3 text-[13px] font-semibold" htmlFor="content-format">{__('Format')}<select id="content-format" className="h-9 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal" value={value} onChange={(event) => onChange(event.target.value as Post['post_format'])}>{(['standard', 'aside', 'gallery', 'link', 'image', 'quote', 'status', 'video', 'audio', 'chat'] as const).map((format) => <option key={format} value={format}>{__(format === 'standard' ? 'Standard' : format[0]!.toUpperCase() + format.slice(1))}</option>)}</select></label>;
}

function ContentRevisionsPanel({ revisions, loading, onLoad }: { revisions: PostRevision[]; loading: boolean; onLoad: (snapshot: UpdatePostInput) => void }) {
  const __ = useAdminTranslations();
  if (loading) return <p className="p-3 text-sm text-[var(--text-secondary)]">{__('Loading')}…</p>;
  if (revisions.length === 0) return <p className="p-3 text-sm text-[var(--text-secondary)]">{__('No revisions yet.')}</p>;
  return <ul className="divide-y divide-[var(--border)] text-[13px]">{revisions.map((revision) => <li key={revision.id} className="flex items-center justify-between gap-2 px-3 py-2"><span><span className="block font-semibold">{formatMediumDateTime(revision.created_at)}</span><span className="text-xs text-[var(--text-secondary)]">{revision.author_display_name || __('Unknown author')}</span></span><button type="button" className="shrink-0 text-[var(--link)] hover:underline" onClick={() => onLoad(revision.snapshot)}>{__('Load')}</button></li>)}</ul>;
}

function ContentPermalinkEditor({
  editing,
  postId,
  siteURL,
  pathPrefix,
  slug,
  slugInput,
  onCancel,
  onEdit,
  onInputChange,
  onSave,
}: {
  editing: boolean;
  postId?: string;
  siteURL: string;
  pathPrefix: string;
  slug: string;
  slugInput: string;
  onCancel: () => void;
  onEdit: () => void;
  onInputChange: (value: string) => void;
  onSave: () => void;
}) {
  const __ = useAdminTranslations();
  const baseURL = `${siteURL.replace(/\/$/, '')}/${pathPrefix}`;
  if (!postId || !slug) return <div className="min-h-8" aria-hidden="true" />;
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1 px-2 text-xs text-[var(--text-secondary)]">
      <span>{__('Permalink')}:</span>
      <span className="break-all">{baseURL}</span>
      {editing ? (
        <>
          <label className="sr-only" htmlFor="content-slug">{__('Slug')}</label>
          <Input
            id="content-slug"
            className="h-7 min-w-48 flex-1 rounded-none px-2 font-mono text-xs sm:max-w-sm"
            required
            maxLength={180}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            value={slugInput}
            onChange={(event) => onInputChange(contentSlug(event.target.value))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onSave();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onCancel();
              }
            }}
          />
          <Button type="button" size="sm" variant="outline" className="h-7 rounded-none px-2" onClick={onSave}>{__('Save')}</Button>
          <button type="button" className="px-1 text-[var(--link)] hover:underline" onClick={onCancel}>{__('Cancel')}</button>
        </>
      ) : (
        <>
          <span className="break-all text-[var(--link)]">{slug}/</span>
          <Button type="button" size="sm" variant="outline" className="h-7 rounded-none px-2" onClick={onEdit}>{__('Edit')}</Button>
        </>
      )}
    </div>
  );
}

function languagePathPrefix(locale: string, options?: PostEditorOptions) {
  if (!locale || locale === options?.primary_locale) return '';
  const segment = options?.languages.find((language) => language.locale === locale)?.path_segment;
  return segment ? `${segment}/` : '';
}

function postUpdate(item: Pick<Post, 'revision' | 'parent_post_id' | 'menu_order' | 'locale' | 'visibility' | 'distribution_site_ids' | 'title' | 'slug' | 'excerpt' | 'body_markdown' | 'category_term_ids' | 'tag_term_ids'> & { published_at?: string | null }, status: ContentStatus, baseline: Pick<Post, 'category_term_ids' | 'tag_term_ids'> = item): UpdatePostInput {
  return { revision: item.revision, parent_post_id: item.parent_post_id, menu_order: item.menu_order, locale: item.locale, translation_post_id: null, visibility: item.visibility, published_at: item.published_at ?? null, distribution_site_ids: item.distribution_site_ids, title: item.title, slug: item.slug, excerpt: item.excerpt || undefined, body_markdown: item.body_markdown, status, expected_category_term_ids: baseline.category_term_ids, expected_tag_term_ids: baseline.tag_term_ids, category_term_ids: item.category_term_ids, tag_term_ids: item.tag_term_ids };
}

function termNames(terms: Post['category_terms']) {
  return terms.length > 0 ? terms.map((term) => term.name).join(', ') : '—';
}

function contentStatusLabel(status: string) {
  if (status === 'draft') return 'Draft';
  if (status === 'archived') return 'Trash';
  return status;
}

function contentError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'post_changed') return 'This item changed after you opened it. Reload it before saving again.';
    return error.message;
  }
  return 'The content action could not be completed. Try again.';
}
