import { NextRequest, NextResponse } from 'next/server';
import { request as httpRequest, type IncomingMessage } from 'node:http';

// Host-preserving proxy for the internal Go API. The API tenancy middleware
// resolves the tenant from the Host header, so this proxy forwards the original
// Host instead of the destination host. It uses node:http because undici fetch
// silently overrides the Host header with the request URL's host.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const apiInternalUrl =
  process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`;

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
): Promise<NextResponse> {
  const { path = [] } = await context.params;
  const url = new URL(request.url);
  const target = `${apiInternalUrl}/api/v1/${path.join('/')}${url.search}`;

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers[key] = value;
  });
  // The tenancy contract: tenant identity comes from the verified request Host.
  headers['host'] = request.headers.get('host') ?? 'localhost';

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const body = hasBody ? Buffer.from(await request.arrayBuffer()) : null;
  if (body) headers['content-length'] = String(body.length);

  const upstream = await new Promise<IncomingMessage>((resolve, reject) => {
    const req = httpRequest(target, { method: request.method, headers }, resolve);
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

  const responseHeaders = new Headers();
  for (const [key, value] of Object.entries(upstream.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (HOP_BY_HOP.has(lower)) continue;
    if (lower === 'set-cookie') {
      const cookies = Array.isArray(value) ? value : [value];
      for (const cookie of cookies) responseHeaders.append('set-cookie', cookie);
      continue;
    }
    responseHeaders.set(key, Array.isArray(value) ? value.join(', ') : value);
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      upstream.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
      upstream.on('end', () => controller.close());
      upstream.on('error', (err) => controller.error(err));
    },
  });

  return new NextResponse(stream, {
    status: upstream.statusCode ?? 502,
    statusText: upstream.statusMessage,
    headers: responseHeaders,
  });
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as OPTIONS,
};

