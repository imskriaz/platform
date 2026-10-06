'use client';

import { apiDownload } from '@platform/api-client';
import { Button } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';
import type { FormAttachment } from './types';

/** Authenticated private download; no private bytes are persisted in browser storage. */
export function AttachmentDownload({ attachment, className }: { attachment: FormAttachment; className?: string }) {
  const { translate: __ } = usePublicLocalization();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);

  async function download() {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true); setMessage('');
    try {
      const path = attachment.content_url;
      const suffix = `${encodeURIComponent(attachment.form_id)}/attachments/${encodeURIComponent(attachment.id)}/content`;
      const expectedPaths = [`/api/v1/forms/${suffix}`, `/api/v1/admin/forms/${suffix}`];
      if (!expectedPaths.includes(path) || path.includes('://') || path.includes('..')) throw new Error('invalid path');
      const blob = await apiDownload(path, {
        maximumBytes: formAttachmentPolicy.maximumFileBytes,
        expectedBytes: attachment.size_bytes,
        mimeType: attachment.mime_type,
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = attachment.file_name; anchor.rel = 'noopener';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) {
      if (abort.signal.aborted) return;
      setMessage(error instanceof Error && error.message !== 'invalid path' ? error.message : __('The file could not be downloaded.'));
    } finally {
      if (controller.current === abort) { controller.current = undefined; setBusy(false); }
    }
  }

  return <span className={className}>
    <Button type="button" variant="outline" disabled={busy} onClick={() => void download()}>
      {busy ? __('Downloading…') : attachment.file_name}
    </Button>
    {message && <span className="ml-2 inline-flex flex-wrap items-center gap-2" role="alert">
      <span className="text-sm text-[var(--text-secondary)]">{message}</span>
      <Button type="button" variant="outline" onClick={() => void download()}>{__('Retry')}</Button>
    </span>}
  </span>;
}

