'use client';

import {
  ApiError,
  type Post,
  type PostEditorOptions,
  useAdminEnvironment,
  useAdminPost,
  useAdminPostEditorOptions,
  useAdminPosts,
  useAdminPostTypes,
  useCreatePost,
  useDeleteAdminPost,
  useUpdateAdminPost,
} from '@alumnicommons/api-client';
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
} from '@alumnicommons/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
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
import { PostCategoriesPanel, PostTagsPanel } from './PostTaxonomyPanels';
import { ContentPublishPanel } from './ContentPublishPanel';
import { FeaturedMediaPanel } from './FeaturedMediaPanel';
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
  status: 'draft' as ContentStatus,
  category_term_ids: [] as string[],
  tag_term_ids: [] as string[],
};

export function ContentListWorkspace({ contentType }: { contentType: ContentType }) {
  const router = useRouter();
  const searchParameters = useSearchParams();
  const siteHref = useSiteHref();
  const postTypes = useAdminPostTypes();
  const definition = findPostTypeDefinition(postTypes.data?.items, contentType);
  const features = contentListFeatures(definition);
  const { plural: label, singular } = contentTypeLabels(definition, contentType);
  const listPath = contentCollectionPath(contentType);
  const requestedLanguage = searchParameters.get('language') ?? '';
  const listParameters = new URLSearchParams();
  if (contentType !== 'post' && contentType !== 'page') listParameters.set('post_type', contentType);
  if (requestedLanguage) listParameters.set('language', requestedLanguage);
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
  const list = useAdminPosts({ post_type: contentType, locale: requestedLanguage || undefined, status: status || undefined, search: search || undefined, limit: pageSize, offset });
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
    try {
      for (const item of selectedItems) {
        if (bulkAction === 'delete') {
          await remove.mutateAsync({ postId: item.id, revision: item.revision });
        } else {
          await update.mutateAsync({
            postId: item.id,
            input: postUpdate(item, bulkAction === 'archive' ? 'archived' : 'draft'),
          });
        }
      }
      setNotice(`${selectedItems.length} ${selectedItems.length === 1 ? singular : label} updated.`);
      setSelected([]);
      setBulkAction('');
      setConfirmBulkDelete(false);
    } catch {
      // The mutation error is rendered below and keeps the selection retryable.
    }
  }

  const actions = (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={`${contentType}-bulk-action`}>Bulk actions</label>
      <select
        id={`${contentType}-bulk-action`}
        className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9"
        value={bulkAction}
        disabled={pending}
        onChange={(event) => setBulkAction(event.target.value)}
      >
        <option value="">Bulk actions</option>
        {status === 'archived' ? (
          <>
            <option value="restore">Restore</option>
            <option value="delete">Delete permanently</option>
          </>
        ) : <option value="archive">Move to Trash</option>}
      </select>
      <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={!bulkAction || selectedItems.length === 0 || pending} onClick={applyBulkAction}>
        Apply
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
              <Link href={`${listPath}/${item.id}${listQuery}`}>
                <span
                  className="inline-block"
                  style={depth > 0 ? { paddingInlineStart: `${Math.min(depth - 1, 7) * 16}px` } : undefined}
                >
                  {depth > 0 && <span aria-hidden="true">— </span>}
                  {item.title || `(no ${singular.toLowerCase()} title)`}
                </span>
              </Link>
            </AdminListPrimaryAction>
            {item.status !== 'published' && <span className="text-xs font-normal text-[var(--text-secondary)]">— {contentStatusLabel(item.status)}</span>}
            {item.inherited && <span className="border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-800">Inherited</span>}
          </div>
          <AdminListRowActions>
            <Link href={`${listPath}/${item.id}${listQuery}`}>Edit</Link>
            {item.status !== 'archived' && (
              <button
                className="text-red-700"
                type="button"
                onClick={() => update.mutate({
                  postId: item.id,
                  input: postUpdate(item, 'archived'),
                })}
              >
                Trash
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
      render: ({ item }) => <span aria-label={`${item.comment_count} ${item.comment_count === 1 ? 'comment' : 'comments'}`}>{item.comment_count}</span>,
    } satisfies AdminListColumn<ContentHierarchyRow<Post>>] : []),
    {
      key: 'date',
      header: 'Date',
      headerClassName: 'w-44',
      render: ({ item }) => (
        <>
          <span className="block">{item.status === 'published' ? 'Published' : 'Last modified'}</span>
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
      description={definition?.description || `Create and manage ${label.toLowerCase()}.`}
      help={`Use filters and search to find ${label.toLowerCase()}. Trash is reversible until an item is permanently deleted.`}
      action={<Button asChild size="sm" variant="outline" className="rounded-none border-[var(--teal-600)] text-[var(--teal-700)]"><Link href={`${listPath}/new${listQuery}`}>Add New</Link></Button>}
      screenOptions={
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <fieldset>
            <legend className="mb-1 text-xs font-semibold text-slate-700">Columns</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {screenColumns.map((column) => (
                <label key={column.key} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={column.primary || !hiddenColumns.has(column.key)}
                    disabled={column.primary}
                    onChange={(event) => setColumnVisible(column.key, event.target.checked)}
                  />
                  {column.header}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-1 text-xs font-semibold text-slate-700">
            Items per page
            <select className="h-11 border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); setSelected([]); }}>
              <option value={25}>25</option><option value={50}>50</option><option value={100}>100</option><option value={200}>200</option>
            </select>
          </label>
        </div>
      }
      searchControls={<AdminListSearch label={label} value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); setSelected([]); }} />}
      filterControls={
        <AdminListFilters label={`${label} status`}>
          {([['', 'All'], ['published', 'Published'], ['draft', 'Drafts'], ['archived', 'Trash']] as const).map(([value, text]) => (
            <button key={text} type="button" className={status === value ? 'font-semibold text-[var(--text-primary)]' : value === 'archived' ? 'text-red-700 hover:underline' : 'text-[var(--teal-700)] hover:underline'} onClick={() => { setStatus(value); setOffset(0); setSelected([]); }}>
              {text}
            </button>
          ))}
        </AdminListFilters>
      }
      listControls={<AdminListToolbar actions={actions} label={label} total={list.data?.page.total} />}
    >
      {notice && <p className="mb-2 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm" role="status">{notice}</p>}
      {(update.error || remove.error) && <p className="mb-2 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{contentError(update.error ?? remove.error)}</p>}
      {(list.isLoading || postTypes.isLoading) && <p className="py-6 text-center text-sm text-[var(--text-secondary)]">Loading {label}…</p>}
      {(list.error || postTypes.error) && <ErrorState title={`${label} unavailable`} onRetry={() => { void list.refetch(); void postTypes.refetch(); }} />}
      {postTypes.data && !definition && <ErrorState title="Content type unavailable" onRetry={() => postTypes.refetch()} />}
      {definition && list.data?.items.length === 0 && <AdminListEmpty title={`No ${label.toLowerCase()} found`} description={status === 'archived' ? 'Trash is empty.' : `Add the first ${singular.toLowerCase()} or change the current filters.`} action={!search && !status ? { label: 'Add New', onClick: () => router.push(siteHref(`${listPath}/new${listQuery}`)) } : undefined} />}
      {definition && list.data && list.data.items.length > 0 && (
        <>
          <AdminListTable listId={`${contentType}-content`} caption={label} items={rows} getRowKey={({ item }) => item.id} columns={visibleColumns} selection={{ selectedKeys: selected, onSelectionChange: (keys) => setSelected(keys.map(String)), getLabel: ({ item }) => item.title }} className="min-w-[760px]" />
          <AdminListBottomControls actions={actions}><AdminListPagination label={label} limit={pageSize} offset={offset} total={list.data.page.total} onOffsetChange={(next) => { setOffset(next); setSelected([]); }} embedded /></AdminListBottomControls>
        </>
      )}
      <Dialog open={confirmBulkDelete} onOpenChange={(open) => !pending && setConfirmBulkDelete(open)}>
        <DialogContent closeDisabled={pending}>
          <DialogHeader>
            <DialogTitle>Delete {selectedItems.length === 1 ? `this ${singular.toLowerCase()}` : `${selectedItems.length} ${label.toLowerCase()}`} permanently?</DialogTitle>
            <DialogDescription>This removes the selected content and cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmBulkDelete(false)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={applyBulkAction}>
              {pending ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

export function ContentEditorWorkspace({ contentType, postId }: { contentType: ContentType; postId?: string }) {
  const router = useRouter();
  const searchParameters = useSearchParams();
  const siteHref = useSiteHref();
  const environment = useAdminEnvironment();
  const postTypes = useAdminPostTypes();
  const detail = useAdminPost(postId ?? '', { enabled: Boolean(postId) });
  const create = useCreatePost();
  const update = useUpdateAdminPost();
  const remove = useDeleteAdminPost();
  const [draft, setDraft] = useState(emptyDraft);
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState(false);
  const [slugInput, setSlugInput] = useState('');
  const item = detail.data;
  const resolvedContentType = item?.post_type ?? contentType;
  const definition = findPostTypeDefinition(postTypes.data?.items, resolvedContentType);
  const editorFeatures = contentListFeatures(definition);
  const { singular: label } = contentTypeLabels(definition, resolvedContentType);
  const editorOptions = useAdminPostEditorOptions({
    post_type: resolvedContentType,
    locale: draft.locale || undefined,
    exclude_post_id: postId,
    limit: 50,
  });
  const pending = create.isPending || update.isPending || remove.isPending;
  const requestedLanguage = searchParameters.get('language');

  useUnsavedChanges(dirty && !pending, `Discard your unsaved ${label.toLowerCase()} changes?`);

  useEffect(() => {
    if (!item) return;
    setDraft({
      locale: item.locale,
      translation_post_id: null,
      visibility: item.visibility,
      published_at: item.published_at ?? null,
      distribution_site_ids: item.distribution_site_ids,
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt ?? '',
      body_markdown: item.body_markdown,
      parent_post_id: item.parent_post_id,
      menu_order: item.menu_order,
      status: item.status as ContentStatus,
      category_term_ids: item.category_term_ids,
      tag_term_ids: item.tag_term_ids,
    });
    setEditingSlug(false);
    setSlugInput(item.slug);
    setDirty(false);
  }, [item, resolvedContentType, router]);

  useEffect(() => {
    if (!item && !draft.locale && editorOptions.data?.primary_locale) {
      const initialLanguage = editorOptions.data.languages.some((language) => language.locale === requestedLanguage)
        ? requestedLanguage!
        : editorOptions.data.primary_locale;
      setDraft((current) => ({ ...current, locale: initialLanguage }));
    }
  }, [draft.locale, editorOptions.data, item, requestedLanguage]);

  function change<Key extends keyof typeof draft>(key: Key, value: (typeof draft)[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setNotice('');
  }

  async function save(status: ContentStatus) {
    try {
      if (!item) {
        const created = await create.mutateAsync({ post_type: resolvedContentType, parent_post_id: draft.parent_post_id, menu_order: draft.menu_order, locale: draft.locale, translation_post_id: draft.translation_post_id, visibility: draft.visibility, distribution_site_ids: draft.distribution_site_ids, title: draft.title, slug: draft.slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown, category_term_ids: editorFeatures.categories ? draft.category_term_ids : [], tag_term_ids: editorFeatures.tags ? draft.tag_term_ids : [] });
        if (status !== 'draft') {
          await update.mutateAsync({ postId: created.id, input: postUpdate({ ...created, ...draft }, status) });
        }
        router.replace(siteHref(`/admin/${resolvedContentType === 'page' ? 'pages' : 'posts'}/${created.id}${resolvedContentType === 'post' ? '' : `?post_type=${encodeURIComponent(resolvedContentType)}`}`));
        return;
      }
      const saved = await update.mutateAsync({ postId: item.id, input: { revision: item.revision, parent_post_id: draft.parent_post_id, menu_order: draft.menu_order, locale: draft.locale, translation_post_id: draft.translation_post_id, visibility: draft.visibility, published_at: draft.published_at, distribution_site_ids: draft.distribution_site_ids, title: draft.title, slug: draft.slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown, status, expected_category_term_ids: item.category_term_ids, expected_tag_term_ids: item.tag_term_ids, category_term_ids: editorFeatures.categories ? draft.category_term_ids : [], tag_term_ids: editorFeatures.tags ? draft.tag_term_ids : [] } });
      setDraft({ locale: saved.locale, translation_post_id: null, visibility: saved.visibility, published_at: saved.published_at ?? null, distribution_site_ids: saved.distribution_site_ids, title: saved.title, slug: saved.slug, excerpt: saved.excerpt ?? '', body_markdown: saved.body_markdown, parent_post_id: saved.parent_post_id, menu_order: saved.menu_order, status: saved.status as ContentStatus, category_term_ids: saved.category_term_ids, tag_term_ids: saved.tag_term_ids });
      setDirty(false);
      setNotice(`${label} updated.`);
    } catch {
      // The mutation error below carries a safe, actionable message.
    }
  }

  if ((postId && detail.isLoading) || postTypes.isLoading) return <main className="p-5 text-sm text-[var(--text-secondary)]">Loading {label}…</main>;
  if ((postId && detail.error) || postTypes.error) return <main className="p-5"><ErrorState title={`${label} unavailable`} onRetry={() => { void detail.refetch(); void postTypes.refetch(); }} /></main>;
  if (postTypes.data && !definition) return <main className="p-5"><ErrorState title="Content type unavailable" onRetry={() => postTypes.refetch()} /></main>;

  const error = create.error ?? update.error ?? remove.error;
  const listPath = contentCollectionPath(resolvedContentType);
  const listQuery = resolvedContentType === 'post' || resolvedContentType === 'page'
    ? ''
    : `?post_type=${encodeURIComponent(resolvedContentType)}`;
  const panels = [
    ...(editorFeatures.editor ? [{
      id: 'content', title: `${label} content`, immovable: true,
      content: <div className="p-3"><RichContentEditor value={draft.body_markdown} onChange={(value) => change('body_markdown', value)} /></div>,
    }] : []),
    ...(editorFeatures.excerpt ? [{
      id: 'excerpt', title: 'Excerpt', description: 'A short summary used in lists and search results.',
      content: <div className="p-3"><textarea id="post-excerpt" name="excerpt" aria-label="Excerpt" className="min-h-24 w-full resize-y border border-[var(--border-strong)] p-2 text-sm outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={1000} value={draft.excerpt} onChange={(event) => change('excerpt', event.target.value)} /></div>,
    }] : []),
    {
      id: 'publish', title: 'Publish', region: 'sidebar' as const,
      content: (
        <ContentPublishPanel
          status={draft.status}
          savedStatus={item?.status as ContentStatus | undefined}
          visibility={draft.visibility}
          publishedAt={draft.published_at}
          previewURL={item?.status === 'published' && environment.data?.site_url ? `${environment.data.site_url.replace(/\/$/, '')}${item.permalink_path}` : undefined}
          dirty={dirty}
          pending={pending}
          onStatusChange={(nextStatus) => change('status', nextStatus)}
          onVisibilityChange={(visibility) => change('visibility', visibility)}
          onPublishedAtChange={(publishedAt) => change('published_at', publishedAt)}
          onSave={save}
          onTrash={() => save('archived')}
          onDelete={() => {
            if (!item) return;
            setDeleteOpen(true);
          }}
          details={<PublishLanguageAndSites draft={draft} options={editorOptions.data} onChange={change} />}
        />
      ),
    },
    ...(editorFeatures.hierarchical && editorFeatures.pageAttributes ? [
      {
        id: 'attributes', title: `${label} Attributes`, region: 'sidebar' as const,
        content: (
          <ContentParentPanel
            label={label}
            parentPostId={draft.parent_post_id}
            menuOrder={draft.menu_order}
            candidates={editorOptions.data?.parent_candidates ?? []}
            onChange={(parentPostId) => change('parent_post_id', parentPostId)}
            onMenuOrderChange={(menuOrder) => change('menu_order', menuOrder)}
          />
        ),
      },
    ] : []),
    ...(editorFeatures.featuredMedia ? [{
      id: 'featured-media', title: 'Featured media', region: 'sidebar' as const,
      content: <FeaturedMediaPanel postId={item?.id} />,
    }] : []),
    ...(editorFeatures.categories ? [
      {
        id: 'categories', title: 'Categories', region: 'sidebar' as const,
        content: <PostCategoriesPanel value={draft.category_term_ids} onChange={(value) => change('category_term_ids', value)} />,
      },
    ] : []),
    ...(editorFeatures.tags ? [
      {
        id: 'tags', title: 'Tags', region: 'sidebar' as const,
        content: <PostTagsPanel value={draft.tag_term_ids} onChange={(value) => change('tag_term_ids', value)} />,
      },
    ] : []),
  ];

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={`Enter the ${label.toLowerCase()} title and content, then save a draft or publish it.`} />
      <AdminEditor
        ariaLabel={`${label} editor`}
        heading={(
          <>
            <AdminPageHeader
              title={`${item ? 'Edit' : 'Add New'} ${label}`}
              action={item ? <Button asChild size="sm" variant="outline" className="rounded-none"><Link href={`${listPath}/new${listQuery}`}>Add New</Link></Button> : undefined}
            />
            {editorFeatures.title ? <>
              <label className="sr-only" htmlFor="content-title">Title</label>
              <Input
                id="content-title"
                className="h-11 rounded-none border-[var(--border-strong)] bg-white px-3 text-xl"
                placeholder="Add title"
                maxLength={300}
                value={draft.title}
                onChange={(event) => change('title', event.target.value)}
                onBlur={() => {
                  if (!draft.slug) change('slug', contentSlug(draft.title));
                }}
              />
            </> : <label className="grid gap-1 text-sm font-semibold" htmlFor="content-slug">
              Address slug
              <Input id="content-slug" required maxLength={180} value={draft.slug} onChange={(event) => change('slug', contentSlug(event.target.value))} />
            </label>}
            {draft.slug && environment.data?.site_url && (
              <ContentPermalinkEditor
                editing={editingSlug}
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
            {item?.inherited && <p className="mt-2 border-l-4 border-sky-500 bg-sky-50 px-3 py-2 text-sm text-sky-950">Inherited from a parent Network. Saving creates an override for this Network and keeps the original identity mapping.</p>}
            {notice && <p className="mt-2 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm" role="status">{notice}</p>}
            {error && <p className="mt-2 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{contentError(error)}</p>}
          </>
        )}
        panels={panels}
      />
      <Dialog open={deleteOpen} onOpenChange={(open) => !pending && setDeleteOpen(open)}>
        <DialogContent closeDisabled={pending}>
          <DialogHeader>
            <DialogTitle>Delete this {label.toLowerCase()} permanently?</DialogTitle>
            <DialogDescription>“{draft.title || `Untitled ${label}`}” will be removed and cannot be restored.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending || !item}
              onClick={() => item && remove.mutate(
                { postId: item.id, revision: item.revision },
                { onSuccess: () => router.replace(siteHref(`${listPath}${listQuery}`)) },
              )}
            >
              {pending ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function PublishLanguageAndSites({
  draft,
  options,
  onChange,
}: {
  draft: typeof emptyDraft;
  options?: PostEditorOptions;
  onChange: <Key extends keyof typeof emptyDraft>(key: Key, value: (typeof emptyDraft)[Key]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const languageName = (
    options?.languages.find((language) => language.locale === draft.locale)?.name
    ?? draft.locale
  ) || 'Not selected';

  return (
    <div className="border-t border-[var(--border)] text-[13px]">
      <div className="grid min-h-11 grid-cols-[16px_auto_minmax(0,1fr)] items-center gap-x-1.5 px-3">
        <Languages className="size-4 stroke-[1.8]" aria-hidden="true" />
        <span>Language:</span>
        <span className="min-w-0">
          <span className="font-semibold">{languageName}</span>{' '}
          <button
            type="button"
            className="text-[var(--teal-700)] underline"
            aria-expanded={editing}
            aria-controls="publish-language-settings"
            onClick={() => setEditing((current) => !current)}
          >
            {editing ? 'OK' : 'Edit'}
          </button>
        </span>
      </div>

      {editing && (
        <div id="publish-language-settings" className="max-h-64 space-y-3 overflow-y-auto border-t border-[var(--border)] bg-slate-50 px-3 py-3">
          <label className="grid gap-1 font-semibold" htmlFor="post-language">
            Language
            <select
              id="post-language"
              className="h-9 w-full border border-[var(--border-strong)] bg-white px-2 font-normal"
              value={draft.locale}
              onChange={(event) => {
                onChange('locale', event.target.value);
                onChange('translation_post_id', null);
                onChange('parent_post_id', null);
              }}
            >
              {!options?.languages.some((language) => language.locale === draft.locale) && draft.locale && <option value={draft.locale}>{draft.locale}</option>}
              {options?.languages.map((language) => <option key={language.package_key} value={language.locale}>{language.name}</option>)}
            </select>
          </label>

          <label className="grid gap-1 font-semibold" htmlFor="post-translation">
            Link to another language
            <select
              id="post-translation"
              className="h-9 w-full border border-[var(--border-strong)] bg-white px-2 font-normal"
              value={draft.translation_post_id ?? ''}
              onChange={(event) => onChange('translation_post_id', event.target.value || null)}
            >
              <option value="">Not linked</option>
              {options?.translation_candidates.map((candidate) => (
                <option key={candidate.post_id} value={candidate.post_id}>{candidate.title} ({candidate.locale})</option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend className="font-semibold">Share to Sites in {options?.network_name ?? 'this Network'}</legend>
            <div className="mt-1 max-h-32 space-y-1 overflow-y-auto border border-[var(--border)] bg-white p-2">
              {options?.distribution_sites.length ? options.distribution_sites.map((site) => (
                <label key={site.id} className="flex min-h-7 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.distribution_site_ids.includes(site.id)}
                    onChange={(event) => onChange('distribution_site_ids', event.target.checked
                      ? [...draft.distribution_site_ids, site.id]
                      : draft.distribution_site_ids.filter((id) => id !== site.id))}
                  />
                  <span>{site.name}</span>
                </label>
              )) : <p className="text-[var(--text-secondary)]">No other Sites are available.</p>}
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}

function ContentParentPanel({
  label,
  parentPostId,
  menuOrder,
  candidates,
  onChange,
  onMenuOrderChange,
}: {
  label: string;
  parentPostId: string | null;
  menuOrder: number;
  candidates: PostEditorOptions['parent_candidates'];
  onChange: (parentPostId: string | null) => void;
  onMenuOrderChange: (menuOrder: number) => void;
}) {
  const rows = arrangeContentHierarchy(candidates, true);
  return (
    <div className="p-3 text-[13px]">
      <label className="grid gap-1 font-semibold" htmlFor="content-parent">
        Parent
        <select
          id="content-parent"
          className="h-9 w-full border border-[var(--border-strong)] bg-white px-2 font-normal"
          value={parentPostId ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">(no parent)</option>
          {rows.map(({ item, depth }) => (
            <option key={item.id} value={item.id}>
              {`${'— '.repeat(Math.min(depth, 8))}${item.title}`}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-xs leading-4 text-[var(--text-secondary)]">
        Choose a parent to nest this {label.toLowerCase()} beneath it.
      </p>
      <label className="mt-3 grid gap-1 font-semibold" htmlFor="content-menu-order">
        Order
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

function ContentPermalinkEditor({
  editing,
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
  siteURL: string;
  pathPrefix: string;
  slug: string;
  slugInput: string;
  onCancel: () => void;
  onEdit: () => void;
  onInputChange: (value: string) => void;
  onSave: () => void;
}) {
  const baseURL = `${siteURL.replace(/\/$/, '')}/${pathPrefix}`;
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1 px-2 text-xs text-[var(--text-secondary)]">
      <span>Permalink:</span>
      <span className="break-all">{baseURL}</span>
      {editing ? (
        <>
          <label className="sr-only" htmlFor="content-slug">Slug</label>
          <Input
            id="content-slug"
            className="h-8 min-w-48 flex-1 rounded-none px-2 font-mono text-xs sm:max-w-sm"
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
          <Button type="button" size="sm" variant="outline" className="h-8 rounded-none px-2" onClick={onSave}>Save</Button>
          <button type="button" className="px-1 text-[var(--teal-700)] hover:underline" onClick={onCancel}>Cancel</button>
        </>
      ) : (
        <>
          <span className="break-all text-[var(--teal-700)]">{slug}/</span>
          <Button type="button" size="sm" variant="outline" className="h-8 rounded-none px-2" onClick={onEdit}>Edit</Button>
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

function postUpdate(item: Pick<Post, 'revision' | 'parent_post_id' | 'menu_order' | 'locale' | 'visibility' | 'distribution_site_ids' | 'title' | 'slug' | 'excerpt' | 'body_markdown' | 'category_term_ids' | 'tag_term_ids'> & { published_at?: string | null }, status: ContentStatus) {
  return { revision: item.revision, parent_post_id: item.parent_post_id, menu_order: item.menu_order, locale: item.locale, translation_post_id: null, visibility: item.visibility, published_at: item.published_at ?? null, distribution_site_ids: item.distribution_site_ids, title: item.title, slug: item.slug, excerpt: item.excerpt || undefined, body_markdown: item.body_markdown, status, expected_category_term_ids: item.category_term_ids, expected_tag_term_ids: item.tag_term_ids, category_term_ids: item.category_term_ids, tag_term_ids: item.tag_term_ids };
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
