import type { FormAttachment } from '@platform/forms/server/types';
import { contentDisposition } from '../core/admin-assets-network/index.ts';

export function formAttachmentResponse(value: { attachment: FormAttachment; body: Buffer }): Response {
  return new Response(new Uint8Array(value.body), { headers: {
    'Content-Type': value.attachment.mime_type,
    'Content-Length': String(value.body.length),
    'Content-Disposition': contentDisposition({ file_name: value.attachment.file_name, kind: 'file' }),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
