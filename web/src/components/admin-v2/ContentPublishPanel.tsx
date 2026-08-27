'use client';

import { Button } from '@platform/ui';
import { CalendarDays, Eye, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatMediumDateTime } from '@/lib/dateFormat';
import type { AdminContentStatus as ContentStatus } from './contentModel';
import { useAdminTranslations } from './adminLocalization';

type SavedStatus = ContentStatus | undefined;

export function ContentPublishPanel({
  status,
  savedStatus,
  visibility,
  publishedAt,
  previewURL,
  dirty,
  pending,
  onStatusChange,
  onVisibilityChange,
  onPublishedAtChange,
  onSave,
  onTrash,
  onDelete,
  details,
}: {
  status: ContentStatus;
  savedStatus: SavedStatus;
  visibility: 'public' | 'private';
  publishedAt: string | null;
  previewURL?: string;
  dirty: boolean;
  pending: boolean;
  onStatusChange: (status: ContentStatus) => void;
  onVisibilityChange: (visibility: 'public' | 'private') => void;
  onPublishedAtChange: (publishedAt: string | null) => void;
  onSave: (status: ContentStatus) => void;
  onTrash: () => void;
  onDelete: () => void;
  details?: React.ReactNode;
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
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-slate-50 p-3">
          <button type="button" className="text-sm text-red-700 underline disabled:opacity-50" disabled={pending} onClick={onDelete}>
            {__('Delete permanently')}
          </button>
          <Button type="button" size="sm" className="rounded-none" disabled={pending} onClick={() => onSave('draft')}>
            {__('Restore')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex min-h-14 items-center justify-end gap-2 border-b border-[var(--border)] px-3 py-2">
        {!published && (
          <Button type="button" size="sm" variant="outline" className="rounded-none" disabled={pending} onClick={() => onSave('draft')}>
            {__('Save Draft')}
          </Button>
        )}
        {previewURL ? (
          <Button asChild size="sm" variant="outline" className="rounded-none">
            <Link href={previewURL} target="_blank" rel="noopener noreferrer">{__(published ? 'Preview Changes' : 'Preview')}</Link>
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="rounded-none" disabled title={__('Preview is available after publishing')}>
            {__('Preview')}
          </Button>
        )}
      </div>

      <div className="space-y-2.5 px-3 py-3 text-[13px]">
        <PublishFact icon={<KeyRound aria-hidden="true" />} label={__('Status')}>
          {editingStatus ? (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
              <label className="sr-only" htmlFor="content-publish-status">{__('Status')}</label>
              <select
                id="content-publish-status"
                className="h-8 min-w-0 border border-[var(--border-strong)] bg-white px-2 text-[13px]"
                value={status}
                disabled={pending}
                onChange={(event) => onStatusChange(event.target.value as ContentStatus)}
              >
                <option value="draft">{__('Draft')}</option>
                <option value="published">{__('Published')}</option>
              </select>
              <button type="button" className="text-[var(--teal-700)] underline" onClick={() => setEditingStatus(false)}>{__('OK')}</button>
            </span>
          ) : (
            <>
              <span className="font-semibold">{__(statusLabel(status))}</span>{' '}
              <button type="button" className="text-[var(--teal-700)] underline" aria-expanded={editingStatus} onClick={() => setEditingStatus(true)}>{__('Edit')}</button>
            </>
          )}
        </PublishFact>
        <PublishFact icon={<Eye aria-hidden="true" />} label={__('Visibility')}>
          {editingVisibility ? (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
              <label className="sr-only" htmlFor="content-visibility">{__('Visibility')}</label>
              <select id="content-visibility" className="h-8 min-w-0 border border-[var(--border-strong)] bg-white px-2 text-[13px]" value={visibility} disabled={pending} onChange={(event) => onVisibilityChange(event.target.value as 'public' | 'private')}>
                <option value="public">{__('Public')}</option>
                <option value="private">{__('Private')}</option>
              </select>
              <button type="button" className="text-[var(--teal-700)] underline" onClick={() => setEditingVisibility(false)}>{__('OK')}</button>
            </span>
          ) : (
            <><span className="font-semibold">{__(visibility === 'private' ? 'Private' : 'Public')}</span>{' '}<button type="button" className="text-[var(--teal-700)] underline" onClick={() => setEditingVisibility(true)}>{__('Edit')}</button></>
          )}
        </PublishFact>
        <PublishFact icon={<CalendarDays aria-hidden="true" />} label={__(publishedAt ? (isFuture(publishedAt, now) ? 'Schedule for' : 'Published on') : 'Publish')}>
          {editingDate ? (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
              <label className="sr-only" htmlFor="content-published-at">{__('Publication date')}</label>
              <input id="content-published-at" type="datetime-local" className="h-8 min-w-0 w-full border border-[var(--border-strong)] bg-white px-1 text-[12px]" value={toLocalDateTime(publishedAt)} onChange={(event) => onPublishedAtChange(event.target.value ? new Date(event.target.value).toISOString() : null)} />
              <button type="button" className="text-[var(--teal-700)] underline" onClick={() => setEditingDate(false)}>{__('OK')}</button>
            </span>
          ) : (
            <><span className="font-semibold">{publishedAt ? formatPublishDate(publishedAt) : __('Immediately')}</span>{' '}<button type="button" className="text-[var(--teal-700)] underline" onClick={() => setEditingDate(true)}>{__('Edit')}</button></>
          )}
        </PublishFact>
        {dirty && <p className="pl-6 text-xs font-medium text-amber-700" role="status">{__('Unsaved changes')}</p>}
      </div>

      {details}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-slate-50 p-3">
        {savedStatus ? (
          <button type="button" className="text-sm text-red-700 underline disabled:opacity-50" disabled={pending} onClick={onTrash}>
            {__('Move to Trash')}
          </button>
        ) : <span />}
        <Button type="button" size="sm" className="rounded-none" disabled={pending} onClick={() => onSave(primaryStatus)}>
          {__(primaryLabel)}
        </Button>
      </div>
    </div>
  );
}

function PublishFact({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[16px_auto_minmax(0,1fr)] items-center gap-x-1.5">
      <span className="[&>svg]:size-4 [&>svg]:stroke-[1.8]">{icon}</span>
      <span>{label}:</span>
      <span className="min-w-0">{children}</span>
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
