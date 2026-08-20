import { databaseReady, jsonResponse } from '@alumnicommons/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const ready = await databaseReady();
  return ready
    ? jsonResponse({ status: 'ready' })
    : jsonResponse({ status: 'not_ready' }, 503);
}
