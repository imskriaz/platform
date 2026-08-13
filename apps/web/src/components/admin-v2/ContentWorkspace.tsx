'use client';

import {
  ApiError,
  type Post,
  useAdminPost,
  useAdminPosts,
  useCreatePost,
  useDeleteAdminPost,
  useUpdateAdminPost,
} from '@alumnicommons/api-client';
import { Button, ErrorState, Input } from '@alumnicommons/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AdminEditor } from './AdminEditor';
import {
  AdminListBottomControls,
  AdminListEmpty,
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
import {
  contentCollectionPath,
  contentSlug,
  type AdminContentStatus as ContentStatus,
  type AdminContentType as ContentType,
} from './contentModel';

const emptyDraft = { title: '', slug: '', excerpt: '', body_markdown: '', status: 'draft' as ContentStatus };

export function ContentListWorkspace({ contentType }: { contentType: ContentType }) {
  const router = useRouter();
  const label = contentType === 'page' ? 'Pages' : 'Posts';
  const singular = contentType === 'page' ? 'Page' : 'Post';
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState('');
  const list = useAdminPosts({ post_type: contentType, status: status || undefined, search: search || undefined, limit: pageSize, offset });
  const update = useUpdateAdminPost();
  const remove = useDeleteAdminPost();
  const pageIDs = list.data?.items.map((item) => item.id) ?? [];
  const selectedItems = list.data?.items.filter((item) => selected.includes(item.id)) ?? [];
  const allSelected = pageIDs.length > 0 && pageIDs.every((id) => selected.includes(id));
  const pending = update.isPending || remove.isPending;

  async function applyBulkAction() {
    if (!bulkAction || selectedItems.length === 0) return;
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
      action={<Button asChild size="sm" variant="outline" className="rounded-none border-[var(--teal-600)] text-[var(--teal-700)]"><Link href={`/admin/${label.toLowerCase()}/new`}>Add New</Link></Button>}
      screenOptions={
        <label className="grid gap-1 text-xs font-semibold text-slate-700">
          Items per page
          <select className="h-11 border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); setSelected([]); }}>
            <option value={25}>25</option><option value={50}>50</option>
          </select>
        </label>
      }
      searchControls={<AdminListSearch label={label} value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); setSelected([]); }} />}
      listControls={<AdminListToolbar actions={actions} label={label} total={list.data?.page.total} />}
    >
      <div className="mb-2 flex flex-wrap gap-x-4 border-b border-[var(--border)] pb-2 text-sm">
        {([['', 'All'], ['published', 'Published'], ['draft', 'Drafts'], ['archived', 'Trash']] as const).map(([value, text]) => (
          <button key={text} type="button" className={status === value ? 'font-semibold text-[var(--text-primary)]' : value === 'archived' ? 'text-red-700 hover:underline' : 'text-[var(--teal-700)] hover:underline'} onClick={() => { setStatus(value); setOffset(0); setSelected([]); }}>
            {text}
          </button>
        ))}
      </div>
      {notice && <p className="mb-2 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm" role="status">{notice}</p>}
      {(update.error || remove.error) && <p className="mb-2 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{contentError(update.error ?? remove.error)}</p>}
      {list.isLoading && <p className="py-6 text-center text-sm text-[var(--text-secondary)]">Loading {label}…</p>}
      {list.error && <ErrorState title={`${label} unavailable`} onRetry={() => list.refetch()} />}
      {list.data?.items.length === 0 && <AdminListEmpty title={`No ${label.toLowerCase()} found`} description={status === 'archived' ? 'Trash is empty.' : `Add the first ${singular.toLowerCase()} or change the current filters.`} action={!search && !status ? { label: 'Add New', onClick: () => router.push(`/admin/${label.toLowerCase()}/new`) } : undefined} />}
      {list.data && list.data.items.length > 0 && (
        <>
          <AdminListTable className="min-w-[760px]">
            <caption className="sr-only">{label}</caption>
            <AdminListTableHead><ContentTableHeader contentType={contentType} checked={allSelected} onChecked={(checked) => setSelected(checked ? [...new Set([...selected, ...pageIDs])] : selected.filter((id) => !pageIDs.includes(id)))} /></AdminListTableHead>
            <tbody>{list.data.items.map((item) => (
              <AdminListTableRow key={item.id}>
                <td className="w-10 px-3 py-2 align-top"><input aria-label={`Select ${item.title}`} type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...new Set([...current, item.id])] : current.filter((id) => id !== item.id))} /></td>
                <td className="px-3 py-2 align-top">
                  <Link className="font-semibold text-[var(--teal-700)] hover:underline" href={`/admin/${label.toLowerCase()}/${item.id}`}>{item.title}</Link>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]"><Link className="text-[var(--teal-700)] hover:underline" href={`/admin/${label.toLowerCase()}/${item.id}`}>Edit</Link>{item.status !== 'archived' && <> <span aria-hidden="true">|</span> <button className="text-red-700 hover:underline" type="button" onClick={() => update.mutate({ postId: item.id, input: postUpdate(item, 'archived') })}>Trash</button></>}</div>
                </td>
                <td className="px-3 py-2 align-top">{item.status[0].toUpperCase() + item.status.slice(1)}</td>
                <td className="px-3 py-2 align-top font-mono text-xs">/{item.slug}</td>
                <td className="px-3 py-2 align-top">{formatDate(item.updated_at)}</td>
              </AdminListTableRow>
            ))}</tbody>
            <AdminListTableFoot><ContentTableHeader contentType={contentType} checked={allSelected} onChecked={(checked) => setSelected(checked ? [...new Set([...selected, ...pageIDs])] : selected.filter((id) => !pageIDs.includes(id)))} /></AdminListTableFoot>
          </AdminListTable>
          <AdminListBottomControls actions={actions}><AdminListPagination label={label} limit={pageSize} offset={offset} total={list.data.page.total} onOffsetChange={(next) => { setOffset(next); setSelected([]); }} embedded /></AdminListBottomControls>
        </>
      )}
    </AdminWorkspace>
  );
}

function ContentTableHeader({ contentType, checked, onChecked }: { contentType: ContentType; checked: boolean; onChecked: (checked: boolean) => void }) {
  return <tr><th className="h-9 w-10 px-3" scope="col"><input aria-label={`Select all ${contentType}s on this page`} type="checkbox" checked={checked} onChange={(event) => onChecked(event.target.checked)} /></th><th className="h-9 px-3" scope="col">Title</th><th className="h-9 w-28 px-3" scope="col">Status</th><th className="h-9 w-52 px-3" scope="col">Address</th><th className="h-9 w-40 px-3" scope="col">Updated</th></tr>;
}

export function ContentEditorWorkspace({ contentType, postId }: { contentType: ContentType; postId?: string }) {
  const router = useRouter();
  const label = contentType === 'page' ? 'Page' : 'Post';
  const detail = useAdminPost(postId ?? '', { enabled: Boolean(postId) });
  const create = useCreatePost();
  const update = useUpdateAdminPost();
  const remove = useDeleteAdminPost();
  const [draft, setDraft] = useState(emptyDraft);
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  const item = detail.data;

  useEffect(() => {
    if (!item) return;
    if (item.post_type !== contentType) {
      router.replace(`/admin/${contentType === 'page' ? 'pages' : 'posts'}`);
      return;
    }
    setDraft({ title: item.title, slug: item.slug, excerpt: item.excerpt ?? '', body_markdown: item.body_markdown, status: item.status as ContentStatus });
    setDirty(false);
  }, [contentType, item, router]);

  function change<Key extends keyof typeof draft>(key: Key, value: (typeof draft)[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setNotice('');
  }

  async function save(status: ContentStatus) {
    try {
      if (!item) {
        const created = await create.mutateAsync({ post_type: contentType, title: draft.title, slug: draft.slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown });
        if (status !== 'draft') {
          await update.mutateAsync({ postId: created.id, input: postUpdate({ ...created, ...draft }, status) });
        }
        router.replace(`/admin/${contentType === 'page' ? 'pages' : 'posts'}/${created.id}`);
        return;
      }
      const saved = await update.mutateAsync({ postId: item.id, input: { revision: item.revision, title: draft.title, slug: draft.slug, excerpt: draft.excerpt || undefined, body_markdown: draft.body_markdown, status } });
      setDraft({ title: saved.title, slug: saved.slug, excerpt: saved.excerpt ?? '', body_markdown: saved.body_markdown, status: saved.status as ContentStatus });
      setDirty(false);
      setNotice(`${label} updated.`);
    } catch {
      // The mutation error below carries a safe, actionable message.
    }
  }

  if (postId && detail.isLoading) return <main className="p-5 text-sm text-[var(--text-secondary)]">Loading {label}…</main>;
  if (postId && detail.error) return <main className="p-5"><ErrorState title={`${label} unavailable`} onRetry={() => detail.refetch()} /></main>;

  const pending = create.isPending || update.isPending || remove.isPending;
  const error = create.error ?? update.error ?? remove.error;
  const listPath = contentCollectionPath(contentType);
  const panels = [
    {
      id: 'content', title: `${label} content`, immovable: true,
      content: <div className="p-3"><label className="sr-only" htmlFor="content-body">Content</label><textarea id="content-body" className="min-h-[420px] w-full resize-y border-0 p-2 text-sm leading-6 outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={32768} value={draft.body_markdown} onChange={(event) => change('body_markdown', event.target.value)} /></div>,
    },
    {
      id: 'excerpt', title: 'Excerpt', description: 'A short summary used in lists and search results.',
      content: <div className="p-3"><textarea aria-label="Excerpt" className="min-h-24 w-full resize-y border border-[var(--border-strong)] p-2 text-sm outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={1000} value={draft.excerpt} onChange={(event) => change('excerpt', event.target.value)} /></div>,
    },
    {
      id: 'publish', title: 'Publish', region: 'sidebar' as const,
      content: <div><div className="space-y-2 px-3 py-3 text-sm"><p><span className="font-semibold">Status:</span> {draft.status[0].toUpperCase() + draft.status.slice(1)}</p>{dirty && <p className="text-amber-700">Unsaved changes</p>}</div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-slate-50 p-3">{item?.status === 'archived' ? <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={pending} onClick={() => save('draft')}>Restore</Button> : <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={pending} onClick={() => save('draft')}>Save Draft</Button>}<Button type="button" size="sm" className="rounded-none" disabled={pending} onClick={() => save('published')}>{item?.status === 'published' ? 'Update' : 'Publish'}</Button></div>{item && <div className="border-t border-[var(--border)] p-3">{item.status === 'archived' ? <button type="button" className="text-sm text-red-700 underline" disabled={pending} onClick={() => remove.mutate({ postId: item.id, revision: item.revision }, { onSuccess: () => router.replace(listPath) })}>Delete permanently</button> : <button type="button" className="text-sm text-red-700 underline" disabled={pending} onClick={() => save('archived')}>Move to Trash</button>}</div>}</div>,
    },
    {
      id: 'address', title: 'Address', region: 'sidebar' as const,
      content: <div className="p-3"><label className="grid gap-1 text-xs font-semibold" htmlFor="content-slug">Slug<Input id="content-slug" className="rounded-none font-mono font-normal" required maxLength={180} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={draft.slug} onChange={(event) => change('slug', contentSlug(event.target.value))} /></label></div>,
    },
  ];

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={`Enter the ${label.toLowerCase()} title and content, then save a draft or publish it.`} />
      <AdminEditor ariaLabel={`${label} editor`} heading={<><AdminPageHeader title={`${item ? 'Edit' : 'Add New'} ${label}`} description={item ? `Editing /${item.slug}` : `Create a new Site ${label.toLowerCase()}.`} action={<Button asChild size="sm" variant="outline" className="rounded-none"><Link href={listPath}>← {label}s</Link></Button>} /><label className="sr-only" htmlFor="content-title">Title</label><Input id="content-title" className="h-11 rounded-none border-[var(--border-strong)] bg-white px-3 text-xl" placeholder="Add title" required maxLength={300} value={draft.title} onChange={(event) => change('title', event.target.value)} onBlur={() => { if (!draft.slug) change('slug', contentSlug(draft.title)); }} />{notice && <p className="mt-2 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm" role="status">{notice}</p>}{error && <p className="mt-2 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{contentError(error)}</p>}</>} panels={panels} />
    </main>
  );
}

function postUpdate(item: Pick<Post, 'revision' | 'title' | 'slug' | 'excerpt' | 'body_markdown'>, status: ContentStatus) {
  return { revision: item.revision, title: item.title, slug: item.slug, excerpt: item.excerpt || undefined, body_markdown: item.body_markdown, status };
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
