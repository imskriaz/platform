'use client';

import { Button } from '@platform/ui';
import { CalendarDays, Eye, KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatMediumDateTime } from '@platform/ui/date-format';
import type { AdminContentStatus as ContentStatus } from './contentModel';
import { useAdminTranslations } from './adminLocalization';

type SavedStatus = ContentStatus | undefined;

export function ContentPublishPanel({
  status,
  savedStatus,
  visibility,
  publishedAt,
  previewURL,
  pending,
  onStatusChange,
  onVisibilityChange,
  onPublishedAtChange,
  onSave,
  onTrash,
  onDelete,
  details,
  showActions = true,
}: {
  status: ContentStatus;
  savedStatus: SavedStatus;
  visibility: 'public' | 'private';
  publishedAt: string | null;
  previewURL?: string;
  pending: boolean;
  onStatusChange: (status: ContentStatus) => void;
  onVisibilityChange: (visibility: 'public' | 'private') => void;
  onPublishedAtChange: (publishedAt: string | null) => void;
  onSave: (status: ContentStatus) => void;
  onTrash: () => void;
  onDelete: () => void;
  details?: React.ReactNode;
  showActions?: boolean;
}) {
  const __ = useAdminTranslations();
  const [editingStatus, setEditingStatus] = useState(false);
  const [editingVisibility, setEditingVisibility] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const archived = savedStatus === 'archived';
  const published = savedStatus === 'published';
  const primaryStatus: ContentStatus = published ? status : 'published';
  const primaryLabel = published ? 'Update' : 'Publish';

  useEffect(() => {
    if (!publishedAt) {
      setNow(null);
      return;
    }
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [publishedAt]);

  if (archived) {
    return (
      <div>
        <PublishFact icon={<KeyRound aria-hidden="true" />} label={__('Status')}>
          {__('Archived')}
        </PublishFact>
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-2)] p-3">
          <Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 whitespace-normal px-0 text-[var(--danger)] underline" disabled={pending} onClick={onDelete}>
            {__('Delete permanently')}
          </Button>
          {showActions && <Button type="button" size="sm" className="min-h-11 min-w-11" disabled={pending} onClick={() => onSave('draft')}>
            {__('Restore')}
          </Button>}
        </div>
      </div>
    );
  }

  return (
    <div>
      {showActions && <div className="flex min-h-14 items-center justify-end gap-2 border-b border-[var(--border)] px-3 py-2">
        {!published && (
          <Button type="button" size="sm" variant="outline" className="min-h-11 min-w-11" disabled={pending} onClick={() => onSave('draft')}>
            {__('Save Draft')}
          </Button>
        )}
        {previewURL ? (
          <Button asChild size="sm" variant="outline" className="min-h-11 min-w-11">
            <a href={previewURL} target="_blank" rel="noopener noreferrer">{__(published ? 'Preview Changes' : 'Preview')}</a>
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="min-h-11 min-w-11" disabled title={__('Preview is available after publishing')}>
            {__('Preview')}
          </Button>
        )}
      </div>}

      <div className="space-y-2.5 px-3 py-3 text-[13px]">
        <PublishFact icon={<KeyRound aria-hidden="true" />} label={__('Status')}>
          {editingStatus ? (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 flex-1">
              <label className="sr-only" htmlFor="content-publish-status">{__('Status')}</label>
              <select
                id="content-publish-status"
                className="min-h-11 min-w-0 rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px]"
                value={status}
                disabled={pending}
                onChange={(event) => onStatusChange(event.target.value as ContentStatus)}
              >
                <option value="draft">{__('Draft')}</option>
                <option value="published">{__('Published')}</option>
              </select>
              <Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 shrink-0 px-1 underline" onClick={() => setEditingStatus(false)}>{__('OK')}</Button>
            </span>
          ) : (
            <>
              <span className="min-w-0 flex-1 break-words font-semibold">{__(statusLabel(status))}</span>{' '}
              <Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 shrink-0 px-1 underline" aria-expanded={editingStatus} onClick={() => setEditingStatus(true)}>{__('Edit')}</Button>
            </>
          )}
        </PublishFact>
        <PublishFact icon={<Eye aria-hidden="true" />} label={__('Visibility')}>
          {editingVisibility ? (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 flex-1">
              <label className="sr-only" htmlFor="content-visibility">{__('Visibility')}</label>
              <select id="content-visibility" className="min-h-11 min-w-0 rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px]" value={visibility} disabled={pending} onChange={(event) => onVisibilityChange(event.target.value as 'public' | 'private')}>
                <option value="public">{__('Public')}</option>
                <option value="private">{__('Private')}</option>
              </select>
              <Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 shrink-0 px-1 underline" onClick={() => setEditingVisibility(false)}>{__('OK')}</Button>
            </span>
          ) : (
            <><span className="min-w-0 flex-1 break-words font-semibold">{__(visibility === 'private' ? 'Private' : 'Public')}</span>{' '}<Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 shrink-0 px-1 underline" onClick={() => setEditingVisibility(true)}>{__('Edit')}</Button></>
          )}
        </PublishFact>
        <PublishFact icon={<CalendarDays aria-hidden="true" />} label={__(publishedAt ? (isFuture(publishedAt, now) ? 'Schedule for' : 'Published on') : 'Publish')}>
          {editingDate ? (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 flex-1">
              <label className="sr-only" htmlFor="content-published-at">{__('Publication date')}</label>
              <input id="content-published-at" type="datetime-local" className="min-h-11 min-w-0 w-full rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface)] px-1 text-[12px]" value={toLocalDateTime(publishedAt)} onChange={(event) => onPublishedAtChange(event.target.value ? new Date(event.target.value).toISOString() : null)} />
              <Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 shrink-0 px-1 underline" onClick={() => setEditingDate(false)}>{__('OK')}</Button>
            </span>
          ) : (
            <><span className="min-w-0 flex-1 break-words font-semibold">{publishedAt ? formatPublishDate(publishedAt) : __('Immediately')}</span>{' '}<Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 shrink-0 px-1 underline" onClick={() => setEditingDate(true)}>{__('Edit')}</Button></>
          )}
        </PublishFact>
      </div>

      {details}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-2)] p-3">
        {savedStatus ? (
          <Button type="button" size="sm" variant="link" className="min-h-11 min-w-11 whitespace-normal px-0 text-[var(--danger)] underline" disabled={pending} onClick={onTrash}>
            {__('Move to Trash')}
          </Button>
        ) : <span />}
        {showActions && <Button type="button" size="sm" className="min-h-11 min-w-11" disabled={pending} onClick={() => onSave(primaryStatus)}>
          {__(primaryLabel)}
        </Button>}
      </div>
    </div>
  );
}

function PublishFact({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[16px_auto_minmax(0,1fr)] items-center gap-x-1.5">
      <span className="[&>svg]:size-4 [&>svg]:stroke-[1.8]">{icon}</span>
      <span>{label}:</span>
      <span className="flex min-w-0 items-center gap-1.5">{children}</span>
    </div>
  );
}

function statusLabel(status: ContentStatus) {
  return status === 'published' ? 'Published' : status === 'archived' ? 'Archived' : 'Draft';
}

function formatPublishDate(value: string) {
  return formatMediumDateTime(value);
}

function isFuture(value: string, now: number | null) {
  return now !== null && new Date(value).getTime() > now;
}

function toLocalDateTime(value: string | null) {
  const date = value ? new Date(value) : new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
