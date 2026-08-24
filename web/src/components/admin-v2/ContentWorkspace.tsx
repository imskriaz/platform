'use client';

import {
  ApiError,
  type Post,
  type PostEditorOptions,
  useAdminEnvironment,
  useAdminPost,
  useAdminPostEditorOptions,
  useAdminPosts,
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
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { AdminEditor } from './AdminEditor';
import {
  AdminListBottomControls,
  AdminListEmpty,
  AdminListFilters,
  AdminListPagination,
  AdminListSearch,
  AdminListTable,
  AdminListTableFoot,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from './AdminList';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { AdminWorkspace } from './AdminWorkspace';
import { RichContentEditor } from './RichContentEditor';
import { PostCategoriesPanel, PostTagsPanel } from './PostTaxonomyPanels';
import { ContentPublishPanel } from './ContentPublishPanel';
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
  status: 'draft' as ContentStatus,
  category_term_ids: [] as string[],
  tag_term_ids: [] as string[],
};

export function ContentListWorkspace({ contentType }: { contentType: ContentType }) {
  const router = useRouter();
  const siteHref = useSiteHref();
  const label = contentType === 'page' ? 'Pages' : 'Posts';
  const singular = contentType === 'page' ? 'Page' : 'Post';
  const listPath = contentCollectionPath(contentType);
  const listQuery = contentType === 'post' || contentType === 'page' ? '' : `?post_type=${encodeURIComponent(contentType)}`;
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const list = useAdminPosts({ post_type: contentType, status: status || undefined, search: search || undefined, limit: pageSize, offset });
  const update = useUpdateAdminPost();
  const remove = useDeleteAdminPost();
  const pageIDs = list.data?.items.map((item) => item.id) ?? [];
  const selectedItems = list.data?.items.filter((item) => selected.includes(item.id)) ?? [];
  const allSelected = pageIDs.length > 0 && pageIDs.every((id) => selected.includes(id));
  const pending = update.isPending || remove.isPending;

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

  return (
    <AdminWorkspace
      title={label}
      description={`Create and manage ${contentType === 'page' ? 'permanent Site pages' : 'dated Site content'}.`}
      help={`Use filters and search to find ${label.toLowerCase()}. Trash is reversible until an item is permanently deleted.`}
      action={<Button asChild size="sm" variant="outline" className="rounded-none border-[var(--teal-600)] text-[var(--teal-700)]"><Link href={`${listPath}/new${listQuery}`}>Add New</Link></Button>}
      screenOptions={
        <label className="grid gap-1 text-xs font-semibold text-slate-700">
          Items per page
          <select className="h-11 border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); setSelected([]); }}>
            <option value={25}>25</option><option value={50}>50</option>
          </select>
        </label>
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
      {list.isLoading && <p className="py-6 text-center text-sm text-[var(--text-secondary)]">Loading {label}…</p>}
      {list.error && <ErrorState title={`${label} unavailable`} onRetry={() => list.refetch()} />}
      {list.data?.items.length === 0 && <AdminListEmpty title={`No ${label.toLowerCase()} found`} description={status === 'archived' ? 'Trash is empty.' : `Add the first ${singular.toLowerCase()} or change the current filters.`} action={!search && !status ? { label: 'Add New', onClick: () => router.push(siteHref(`${listPath}/new${listQuery}`)) } : undefined} />}
      {list.data && list.data.items.length > 0 && (
        <>
          <AdminListTable className="min-w-[760px]">
            <caption className="sr-only">{label}</caption>
            <AdminListTableHead><ContentTableHeader contentType={contentType} checked={allSelected} onChecked={(checked) => setSelected(checked ? [...new Set([...selected, ...pageIDs])] : selected.filter((id) => !pageIDs.includes(id)))} /></AdminListTableHead>
            <tbody>{list.data.items.map((item) => (
              <AdminListTableRow key={item.id}>
                <td className="w-10 px-3 py-2 align-top"><input aria-label={`Select ${item.title}`} type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...new Set([...current, item.id])] : current.filter((id) => id !== item.id))} /></td>
                <td className="px-3 py-2 align-top">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link className="font-semibold text-[var(--teal-700)] hover:underline" href={`${listPath}/${item.id}${listQuery}`}>{item.title}</Link>
                    {item.inherited && <span className="border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-800">Inherited</span>}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]"><Link className="text-[var(--teal-700)] hover:underline" href={`${listPath}/${item.id}${listQuery}`}>Edit</Link>{item.status !== 'archived' && <> <span aria-hidden="true">|</span> <button className="text-red-700 hover:underline" type="button" onClick={() => update.mutate({ postId: item.id, input: postUpdate(item, 'archived') })}>Trash</button></>}</div>
                </td>
                <td className="px-3 py-2 align-top">{item.status[0].toUpperCase() + item.status.slice(1)}</td>
                <td className="px-3 py-2 align-top font-mono text-xs">{item.permalink_path}</td>
                <td className="px-3 py-2 align-top">{formatDate(item.updated_at)}</td>
              </AdminListTableRow>
            ))}</tbody>
            <AdminListTableFoot><ContentTableHeader contentType={contentType} checked={allSelected} onChecked={(checked) => setSelected(checked ? [...new Set([...selected, ...pageIDs])] : selected.filter((id) => !pageIDs.includes(id)))} /></AdminListTableFoot>
          </AdminListTable>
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

function ContentTableHeader({ contentType, checked, onChecked }: { contentType: ContentType; checked: boolean; onChecked: (checked: boolean) => void }) {
  return <tr><th className="h-9 w-10 px-3" scope="col"><input aria-label={`Select all ${contentType}s on this page`} type="checkbox" checked={checked} onChange={(event) => onChecked(event.target.checked)} /></th><th className="h-9 px-3" scope="col">Title</th><th className="h-9 w-28 px-3" scope="col">Status</th><th className="h-9 w-52 px-3" scope="col">Address</th><th className="h-9 w-40 px-3" scope="col">Updated</th></tr>;
}

export function ContentEditorWorkspace({ contentType, postId }: { contentType: ContentType; postId?: string }) {
  const router = useRouter();
  const siteHref = useSiteHref();
  const environment = useAdminEnvironment();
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
  const label = resolvedContentType === 'page' ? 'Page' : resolvedContentType === 'post' ? 'Post' : resolvedContentType;
  const editorOptions = useAdminPostEditorOptions({
    post_type: resolvedContentType,
    locale: draft.locale || undefined,
    exclude_post_id: postId,
    limit: 50,
  });
  const pending = create.isPending || update.isPending || remove.isPending;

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
      setDraft((current) => ({ ...current, locale: editorOptions.data!.primary_locale }));
    }
  }, [draft.locale, editorOptions.data, item]);

  function change<Key extends keyof typeof draft>(key: Key, value: (typeof draft)[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setNotice('');
  }

  async function save(status: ContentStatus) {
    try {
      if (!item) {
        const created = await create.mutateAsync({ post_type: resolvedContentType, locale: draft.locale, translation_post_id: draft.translation_post_id, visibility: draft.visibility, distribution_site_ids: draft.distribution_site_ids, title: draft.title, slug: draft.slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown, category_term_ids: resolvedContentType === 'post' ? draft.category_term_ids : [], tag_term_ids: resolvedContentType === 'post' ? draft.tag_term_ids : [] });
        if (status !== 'draft') {
          await update.mutateAsync({ postId: created.id, input: postUpdate({ ...created, ...draft }, status) });
        }
        router.replace(siteHref(`/admin/${resolvedContentType === 'page' ? 'pages' : 'posts'}/${created.id}${resolvedContentType === 'post' ? '' : `?post_type=${encodeURIComponent(resolvedContentType)}`}`));
        return;
      }
      const saved = await update.mutateAsync({ postId: item.id, input: { revision: item.revision, locale: draft.locale, translation_post_id: draft.translation_post_id, visibility: draft.visibility, published_at: draft.published_at, distribution_site_ids: draft.distribution_site_ids, title: draft.title, slug: draft.slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown, status, expected_category_term_ids: item.category_term_ids, expected_tag_term_ids: item.tag_term_ids, category_term_ids: resolvedContentType === 'post' ? draft.category_term_ids : [], tag_term_ids: resolvedContentType === 'post' ? draft.tag_term_ids : [] } });
      setDraft({ locale: saved.locale, translation_post_id: null, visibility: saved.visibility, published_at: saved.published_at ?? null, distribution_site_ids: saved.distribution_site_ids, title: saved.title, slug: saved.slug, excerpt: saved.excerpt ?? '', body_markdown: saved.body_markdown, status: saved.status as ContentStatus, category_term_ids: saved.category_term_ids, tag_term_ids: saved.tag_term_ids });
      setDirty(false);
      setNotice(`${label} updated.`);
    } catch {
      // The mutation error below carries a safe, actionable message.
    }
  }

  if (postId && detail.isLoading) return <main className="p-5 text-sm text-[var(--text-secondary)]">Loading {label}…</main>;
  if (postId && detail.error) return <main className="p-5"><ErrorState title={`${label} unavailable`} onRetry={() => detail.refetch()} /></main>;

  const error = create.error ?? update.error ?? remove.error;
  const listPath = contentCollectionPath(resolvedContentType);
  const listQuery = resolvedContentType === 'post' || resolvedContentType === 'page'
    ? ''
    : `?post_type=${encodeURIComponent(resolvedContentType)}`;
  const panels = [
    {
      id: 'content', title: `${label} content`, immovable: true,
      content: <div className="p-3"><RichContentEditor value={draft.body_markdown} onChange={(value) => change('body_markdown', value)} /></div>,
    },
    {
      id: 'excerpt', title: 'Excerpt', description: 'A short summary used in lists and search results.',
      content: <div className="p-3"><textarea id="post-excerpt" name="excerpt" aria-label="Excerpt" className="min-h-24 w-full resize-y border border-[var(--border-strong)] p-2 text-sm outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={1000} value={draft.excerpt} onChange={(event) => change('excerpt', event.target.value)} /></div>,
    },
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
    ...(resolvedContentType === 'post' ? [
      {
        id: 'categories', title: 'Categories', region: 'sidebar' as const,
        content: <PostCategoriesPanel value={draft.category_term_ids} onChange={(value) => change('category_term_ids', value)} />,
      },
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
            <label className="sr-only" htmlFor="content-title">Title</label>
            <Input
              id="content-title"
              className="h-11 rounded-none border-[var(--border-strong)] bg-white px-3 text-xl"
              placeholder="Add title"
              required
              maxLength={300}
              value={draft.title}
              onChange={(event) => change('title', event.target.value)}
              onBlur={() => {
                if (!draft.slug) change('slug', contentSlug(draft.title));
              }}
            />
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
  return (
    <div className="space-y-3 border-t border-[var(--border)] px-3 py-3 text-[13px]">
      <label className="grid gap-1 font-semibold" htmlFor="post-language">
        Language
        <select
          id="post-language"
          className="h-9 w-full border border-[var(--border-strong)] bg-white px-2 font-normal"
          value={draft.locale}
          onChange={(event) => {
            onChange('locale', event.target.value);
            onChange('translation_post_id', null);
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

function postUpdate(item: Pick<Post, 'revision' | 'locale' | 'visibility' | 'distribution_site_ids' | 'title' | 'slug' | 'excerpt' | 'body_markdown' | 'category_term_ids' | 'tag_term_ids'> & { published_at?: string | null }, status: ContentStatus) {
  return { revision: item.revision, locale: item.locale, translation_post_id: null, visibility: item.visibility, published_at: item.published_at ?? null, distribution_site_ids: item.distribution_site_ids, title: item.title, slug: item.slug, excerpt: item.excerpt || undefined, body_markdown: item.body_markdown, status, expected_category_term_ids: item.category_term_ids, expected_tag_term_ids: item.tag_term_ids, category_term_ids: item.category_term_ids, tag_term_ids: item.tag_term_ids };
}

function contentError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'post_changed') return 'This item changed after you opened it. Reload it before saving again.';
    return error.message;
  }
  return 'The content action could not be completed. Try again.';
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
