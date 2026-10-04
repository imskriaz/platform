'use client';

import {
  ApiError,
  type AdminComment,
  type ModerateCommentInput,
  useAdminComments,
  useDeleteAdminComment,
  useEditAdminComment,
  useModerateAdminComment,
} from '@platform/api-client';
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
  PermissionState,
} from '@platform/ui';
import { UserRound } from 'lucide-react';
import { useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { formatMediumDateTime } from '@/lib/dateFormat';
import {
  AdminListBottomControls,
  AdminListEmpty,
  AdminListFilters,
  AdminListImage,
  AdminListPagination,
  AdminListPrimaryLine,
  AdminListRowActions,
  AdminListSearch,
  AdminListStatus,
  AdminListTable,
  AdminListToolbar,
  type AdminListColumn,
} from '@/components/admin-v2/AdminList';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { useAdminLocale, useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { orderCommentsByThreadDepth } from './threadOrder';

type CommentStatus = ModerateCommentInput['status'];
type StatusFilter = CommentStatus | '';
type BulkAction = '' | 'approve' | 'unapprove' | 'spam' | 'trash' | 'restore' | 'delete';

const PAGE_SIZE = 20;

export function CommentsWorkspace() {
  const __ = useAdminTranslations();
  const locale = useAdminLocale();
  const [status, setStatus] = useState<StatusFilter>('');
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<BulkAction>('');
  const [notice, setNotice] = useState('');
  const [editComment, setEditComment] = useState<AdminComment | null>(null);
  const [deleteSelection, setDeleteSelection] = useState<AdminComment[]>([]);
  const list = useAdminComments({ status: status || undefined, search: search || undefined, limit: PAGE_SIZE, offset });
  const allCount = useAdminComments({ limit: 1, offset: 0 });
  const pendingCount = useAdminComments({ status: 'pending', limit: 1, offset: 0 });
  const approvedCount = useAdminComments({ status: 'approved', limit: 1, offset: 0 });
  const spamCount = useAdminComments({ status: 'spam', limit: 1, offset: 0 });
  const trashCount = useAdminComments({ status: 'trash', limit: 1, offset: 0 });
  const moderate = useModerateAdminComment();
  const remove = useDeleteAdminComment();
  const selectedItems = list.data?.items.filter((item) => selected.includes(item.id)) ?? [];
  const pending = moderate.isPending || remove.isPending;
  const statusCounts: Record<StatusFilter, number | undefined> = {
    '': allCount.data?.page.total,
    pending: pendingCount.data?.page.total,
    approved: approvedCount.data?.page.total,
    spam: spamCount.data?.page.total,
    trash: trashCount.data?.page.total,
  };

  const changeStatus = (next: StatusFilter) => {
    setStatus(next);
    setOffset(0);
    setSelected([]);
    setBulkAction('');
    setNotice('');
  };

  const moderateComment = async (comment: AdminComment, nextStatus: CommentStatus, successMessage: string) => {
    setNotice('');
    try {
      await moderate.mutateAsync({ commentId: comment.id, input: { status: nextStatus, revision: comment.revision } });
      setSelected((current) => current.filter((id) => id !== comment.id));
      setNotice(__(successMessage));
    } catch {
      // Mutation state renders safe guidance and retains the current selection.
    }
  };

  const applyBulkAction = async () => {
    if (!bulkAction || selectedItems.length === 0 || pending) return;
    if (bulkAction === 'delete') {
      remove.reset();
      setDeleteSelection(selectedItems);
      return;
    }
    setNotice('');
    const completedIds = new Set<string>();
    const targets = commentsInModerationOrder(selectedItems);
    try {
      for (const comment of targets) {
        await moderate.mutateAsync({
          commentId: comment.id,
          input: {
            status: bulkTargetStatus(bulkAction, comment),
            revision: comment.revision,
          },
        });
        completedIds.add(comment.id);
      }
      setNotice(selectedItems.length === 1
        ? __('1 comment updated.')
        : __('{count} comments updated.', { count: selectedItems.length }));
      setSelected([]);
      setBulkAction('');
    } catch {
      setSelected((current) => current.filter((id) => !completedIds.has(id)));
      if (completedIds.size > 0) {
        setNotice(completedIds.size === 1
          ? __('1 comment updated.')
          : __('{count} comments updated.', { count: completedIds.size }));
      }
      await list.refetch();
    }
  };

  const permanentlyDelete = async () => {
    if (deleteSelection.length === 0 || remove.isPending) return;
    const targets = commentsInDeleteOrder(deleteSelection);
    const completedIds = new Set<string>();
    try {
      for (const comment of targets) {
        await remove.mutateAsync({ commentId: comment.id, revision: comment.revision });
        completedIds.add(comment.id);
      }
      setNotice(targets.length === 1
        ? __('1 comment permanently deleted.')
        : __('{count} comments permanently deleted.', { count: targets.length }));
      setSelected([]);
      setBulkAction('');
      setDeleteSelection([]);
    } catch {
      setSelected((current) => current.filter((id) => !completedIds.has(id)));
      setDeleteSelection(targets.filter((comment) => !completedIds.has(comment.id)));
      if (completedIds.size > 0) {
        setNotice(completedIds.size === 1
          ? __('1 comment permanently deleted.')
          : __('{count} comments permanently deleted.', { count: completedIds.size }));
      }
    }
  };

  const bulkControls = (id: string) => (
    <div className="flex min-w-0 items-center gap-2">
      <label className="sr-only" htmlFor={id}>{__('Bulk actions')}</label>
      <select
        id={id}
        className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm sm:h-9"
        value={bulkAction}
        disabled={pending}
        onChange={(event) => setBulkAction(event.target.value as BulkAction)}
      >
        <option value="">{__('Bulk actions')}</option>
        {status === 'trash' ? (
          <>
            <option value="restore">{__('Restore')}</option>
            <option value="delete">{__('Delete permanently')}</option>
          </>
        ) : (
          <>
            {status !== 'approved' && <option value="approve">{__('Approve')}</option>}
            {status !== 'pending' && <option value="unapprove">{__('Unapprove')}</option>}
            {status !== 'spam' && <option value="spam">{__('Mark as spam')}</option>}
            <option value="trash">{__('Move to Trash')}</option>
          </>
        )}
      </select>
      <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={!bulkAction || selectedItems.length === 0 || pending} onClick={applyBulkAction}>
        {__('Apply')}
      </Button>
    </div>
  );

  const renderComment = (comment: AdminComment, extended = false) => (
    <>
      <p className={`${extended ? '' : 'line-clamp-3'} whitespace-pre-wrap break-words leading-5`}>{comment.body_markdown}</p>
      <div className="mt-1 flex items-center gap-2">
        <AdminListStatus tone={commentStatusTone(comment.status)}>{__(commentStatusLabel(comment.status))}</AdminListStatus>
        {comment.reply_count > 0 && <span className="text-xs text-[var(--text-secondary)]">{comment.reply_count} {__(comment.reply_count === 1 ? 'reply' : 'replies')}</span>}
        {comment.attachment_content_url && (
          <Link className="text-xs text-[var(--link)] hover:underline" href={comment.attachment_content_url} target="_blank" rel="noreferrer">
            {__('View attachment')}
          </Link>
        )}
      </div>
      <AdminListRowActions>
        {comment.status !== 'trash' && <button type="button" disabled={pending} onClick={() => setEditComment(comment)}>{__('Edit')}</button>}
        {comment.status !== 'approved' && comment.status !== 'trash' && <button type="button" disabled={pending} onClick={() => moderateComment(comment, 'approved', 'Comment approved.')}>{__('Approve')}</button>}
        {comment.status === 'approved' && <button type="button" disabled={pending} onClick={() => moderateComment(comment, 'pending', 'Comment moved to pending review.')}>{__('Unapprove')}</button>}
        {comment.status !== 'spam' && comment.status !== 'trash' && <button type="button" disabled={pending} onClick={() => moderateComment(comment, 'spam', 'Comment marked as spam.')}>{__('Spam')}</button>}
        {comment.status !== 'trash' && <button type="button" disabled={pending} className="text-[var(--danger)]" onClick={() => moderateComment(comment, 'trash', 'Comment moved to Trash.')}>{__('Trash')}</button>}
        {comment.status === 'trash' && (
          <>
            <button type="button" disabled={pending} onClick={() => moderateComment(comment, comment.status_before_trash ?? 'pending', 'Comment restored.')}>{__('Restore')}</button>
            <button type="button" disabled={pending} className="text-[var(--danger)]" onClick={() => { remove.reset(); setDeleteSelection([comment]); }}>{__('Delete permanently')}</button>
          </>
        )}
      </AdminListRowActions>
    </>
  );

  const columns: Array<AdminListColumn<AdminComment>> = [
    {
      key: 'author',
      header: 'Author',
      primary: true,
      headerClassName: 'w-56',
      render: (comment) => (
        <div className="flex min-w-0 gap-2.5">
          <AdminListImage alt="" shape="circle" size="sm" fallback={<UserRound aria-hidden="true" className="size-4 text-[var(--text-secondary)]" />} />
          <div className="min-w-0">
            <AdminListPrimaryLine>{comment.author_display_name}</AdminListPrimaryLine>
          </div>
        </div>
      ),
    },
    {
      key: 'comment',
      header: 'Comment',
      mobileLabel: 'Comment',
      render: (comment) => renderComment(comment),
      renderList: (comment) => renderComment(comment, true),
    },
    {
      key: 'response',
      header: 'In response to',
      mobileLabel: 'In response to',
      headerClassName: 'w-44',
      render: (comment) => (
        <>
          <Link className="font-medium text-[var(--link)] hover:underline" href={commentAdminPostPath(comment)}>
            {__('View content')}
          </Link>
          {comment.parent_comment_id && <span className="mt-1 block text-xs text-[var(--text-secondary)]">{__('Reply')}</span>}
        </>
      ),
    },
    {
      key: 'submitted',
      header: 'Submitted on',
      mobileLabel: 'Submitted on',
      headerClassName: 'w-44',
      render: (comment) => <time dateTime={comment.created_at}>{formatAdminCommentDate(comment.created_at, locale)}</time>,
    },
  ];

  const permissionDenied = list.error instanceof ApiError && [401, 403].includes(list.error.status);
  const mutationError = moderate.error ?? remove.error;

  return (
    <AdminWorkspace
      title="Comments"
      description="Review conversations from content on this Site."
      help="Approve helpful comments, hold uncertain comments for review, move unwanted comments to spam, or use Trash for reversible removal."
      searchControls={<AdminListSearch label="Comments" value={searchInput} onChange={setSearchInput} onSearch={() => { setSearch(searchInput.trim()); setOffset(0); setSelected([]); }} />}
      filterControls={
        <AdminListFilters label="Comment status">
          {([
            ['', 'All'],
            ['pending', 'Pending'],
            ['approved', 'Approved'],
            ['spam', 'Spam'],
            ['trash', 'Trash'],
          ] as const).map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-current={status === value ? 'page' : undefined}
              className={status === value ? 'font-semibold text-[var(--text-primary)]' : value === 'trash' ? 'text-[var(--danger)] hover:underline' : 'text-[var(--link)] hover:underline'}
              onClick={() => changeStatus(value)}
            >
              {__(label)}{statusCounts[value] === undefined ? '' : ` (${statusCounts[value]})`}
            </button>
          ))}
        </AdminListFilters>
      }
      listControls={<AdminListToolbar actions={bulkControls('comment-bulk-action')} label="Comments" total={list.data?.page.total} />}
    >
      {notice && <p className="mb-2 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm text-[var(--success)]" role="status">{notice}</p>}
      {mutationError && <p className="mb-2 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__('The comment changed or the action could not be completed. Refresh the list and try again.')}</p>}
      {permissionDenied && <PermissionState className="my-0" title={__('Comments are not available to your role')} description={__('Ask a Site administrator for comment moderation access.')} />}
      {!permissionDenied && list.error && <ErrorState title={__('Comments unavailable')} onRetry={() => list.refetch()} />}
      {!list.error && list.data?.items.length === 0 && (
        <AdminListEmpty
          title="No comments found"
          description={search || status ? 'No comments match the current filters.' : 'Comments submitted on Site content will appear here.'}
          action={search || status ? { label: 'Clear filters', onClick: () => { setSearchInput(''); setSearch(''); changeStatus(''); } } : undefined}
        />
      )}
      {!list.error && (list.isLoading || (list.data && list.data.items.length > 0)) && (
        <>
          <AdminListTable
            listId="comments"
            caption="Comments"
            items={list.data?.items ?? []}
            getRowKey={(comment) => comment.id}
            columns={columns}
            selection={{ selectedKeys: selected, onSelectionChange: (keys) => setSelected(keys.map(String)), getLabel: (comment) => `${__('Comment by')} ${comment.author_display_name}` }}
            loading={list.isLoading}
            rowClassName={(comment) => comment.status === 'pending' ? 'border-l-4 border-l-amber-400 bg-[color-mix(in_srgb,var(--warning-surface)_30%,transparent)]' : comment.status === 'spam' ? 'border-l-4 border-l-red-400 bg-[color-mix(in_srgb,var(--danger-surface)_30%,transparent)]' : undefined}
            className="min-w-[900px]"
          />
          {list.data && (
            <AdminListBottomControls actions={bulkControls('comment-bulk-action-bottom')}>
              <AdminListPagination label="Comments" limit={PAGE_SIZE} offset={offset} total={list.data.page.total} onOffsetChange={(next) => { setOffset(next); setSelected([]); }} embedded />
            </AdminListBottomControls>
          )}
        </>
      )}
      <EditCommentDialog comment={editComment} onClose={() => setEditComment(null)} />
      <Dialog open={deleteSelection.length > 0} onOpenChange={(open) => {
        if (!remove.isPending && !open) {
          remove.reset();
          setDeleteSelection([]);
        }
      }}>
        <DialogContent closeDisabled={remove.isPending}>
          <DialogHeader>
            <DialogTitle>{__('Delete permanently')}?</DialogTitle>
            <DialogDescription>
              {deleteSelection.length === 1
                ? __('This permanently removes the selected comment and cannot be undone. Comments with replies must be handled before their parent can be deleted.')
                : __('This permanently removes {count} selected comments and cannot be undone. Comments with replies must be handled before their parent can be deleted.', { count: deleteSelection.length })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => { remove.reset(); setDeleteSelection([]); }}>{__('Cancel')}</Button>
            <Button type="button" variant="destructive" disabled={remove.isPending} onClick={permanentlyDelete}>{__(remove.isPending ? 'Deleting…' : 'Delete permanently')}</Button>
          </DialogFooter>
          {remove.error && <p className="px-6 pb-5 text-sm text-[var(--danger)]" role="alert">{__('These comments could not all be deleted. A comment with replies must be kept or restored.')}</p>}
        </DialogContent>
      </Dialog>
    </AdminWorkspace>
  );
}

function EditCommentDialog({ comment, onClose }: { comment: AdminComment | null; onClose: () => void }) {
  const __ = useAdminTranslations();
  const edit = useEditAdminComment();
  const [draft, setDraft] = useState<string | null>(null);
  const open = comment !== null;
  const value = draft ?? comment?.body_markdown ?? '';

  const save = async () => {
    const body = value.trim();
    if (!comment || !body || edit.isPending) return;
    try {
      await edit.mutateAsync({
        commentId: comment.id,
        input: { attachment_asset_id: comment.attachment_asset_id, body_markdown: body, revision: comment.revision },
      });
      setDraft(null);
      onClose();
    } catch {
      // The dialog retains the draft and renders conflict-safe guidance.
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!next && !edit.isPending) {
        setDraft(null);
        edit.reset();
        onClose();
      }
    }}>
      <DialogContent closeDisabled={edit.isPending}>
        <DialogHeader>
          <DialogTitle>{__('Edit comment')}</DialogTitle>
          <DialogDescription>{comment ? `${__('Comment by')} ${comment.author_display_name}` : ''}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <label className="grid gap-2 text-sm font-semibold text-[var(--text-primary)]">
            {__('Comment')}
            <textarea
              className="min-h-40 w-full resize-y rounded-md border border-[var(--border)] px-3 py-2 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              maxLength={32_768}
              value={value}
              onChange={(event) => {
                setDraft(event.target.value);
                edit.reset();
              }}
            />
          </label>
          {edit.error && <p className="mt-2 text-sm text-[var(--danger)]" role="alert">{__('This comment changed elsewhere or could not be saved. Copy your draft, refresh, and try again.')}</p>}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={edit.isPending} onClick={() => { setDraft(null); edit.reset(); onClose(); }}>{__('Cancel')}</Button>
          <Button type="button" disabled={!value.trim() || edit.isPending} onClick={save}>{__(edit.isPending ? 'Saving…' : 'Save comment')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function bulkTargetStatus(action: Exclude<BulkAction, '' | 'delete'>, comment: AdminComment): CommentStatus {
  if (action === 'approve') return 'approved';
  if (action === 'unapprove') return 'pending';
  if (action === 'spam') return 'spam';
  if (action === 'trash') return 'trash';
  return comment.status_before_trash ?? 'pending';
}

function commentsInDeleteOrder(comments: readonly AdminComment[]): AdminComment[] {
  return orderCommentsByThreadDepth(comments, 'children-first');
}

function commentsInModerationOrder(comments: readonly AdminComment[]): AdminComment[] {
  return orderCommentsByThreadDepth(comments, 'parents-first');
}

function commentStatusLabel(status: CommentStatus): string {
  return { pending: 'Pending', approved: 'Approved', spam: 'Spam', trash: 'Trash' }[status];
}

function commentStatusTone(status: CommentStatus): 'success' | 'warning' | 'danger' | 'neutral' {
  return { pending: 'warning', approved: 'success', spam: 'danger', trash: 'neutral' }[status] as 'success' | 'warning' | 'danger' | 'neutral';
}

function commentAdminPostPath(comment: AdminComment): string {
  if (comment.post_type === 'page') return `/admin/pages/${comment.post_id}`;
  const query = comment.post_type === 'post' ? '' : `?post_type=${encodeURIComponent(comment.post_type)}`;
  return `/admin/posts/${comment.post_id}${query}`;
}

function formatAdminCommentDate(value: string, locale: string): string {
  return formatMediumDateTime(value, '—', locale);
}
