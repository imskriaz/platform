import { applicationReady, jsonResponse } from '@platform/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const ready = await applicationReady();
  return ready
    ? jsonResponse({ status: 'ready' })
    : jsonResponse({ status: 'not_ready' }, 503);
}
