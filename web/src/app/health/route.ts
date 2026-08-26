import { jsonResponse } from '@platform/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return jsonResponse({ status: 'ok', service: 'platform-api' });
}
