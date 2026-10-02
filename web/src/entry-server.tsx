import { PassThrough } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router';
import { dehydrate } from '@tanstack/react-query';
import { queryKeys } from '@platform/api-client';
import { createApplicationRoutes } from './router';
import { createApplicationQueryClient, type ApplicationBootstrap } from './lib/applicationBootstrap';
import type { ApiDispatcher } from './lib/routeData';

export type RenderOptions = { dispatch: ApiDispatcher; maxHtmlBytes: number; timeoutMs: number };

export async function render(request: Request, input: ApplicationBootstrap, options: RenderOptions) {
  const bootstrap = { ...input };
  const client = createApplicationQueryClient();
  if (bootstrap.initialSite) client.setQueryData(queryKeys.info, bootstrap.initialSite);
  if (bootstrap.initialAdminEnvironment) client.setQueryData(queryKeys.adminEnvironment, bootstrap.initialAdminEnvironment);
  try {
    const handler = createStaticHandler(createApplicationRoutes(bootstrap, client, options.dispatch));
    const context = await handler.query(request);
    if (context instanceof Response) return { html: '', status: context.status, headers: context.headers, bootstrap };
    const router = createStaticRouter(handler.dataRoutes, context);
    const html = await new Promise<string>((resolve, reject) => {
      const destination = new PassThrough();
      const chunks: Buffer[] = [];
      let bytes = 0;
      let settled = false;
      const finish = (error?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        request.signal.removeEventListener('abort', abort);
        if (error) { stream.abort(); destination.destroy(); reject(error); }
        else resolve(Buffer.concat(chunks).toString('utf8'));
      };
      const abort = () => finish(request.signal.reason ?? new Error('Rendering cancelled.'));
      const timeout = setTimeout(() => finish(new Error('Rendering deadline exceeded.')), options.timeoutMs);
      const stream = renderToPipeableStream(<StaticRouterProvider router={router} context={context} hydrate={false} />, {
        onAllReady() { stream.pipe(destination); },
        onShellError(error) { finish(error); },
        onError(error) { finish(error); },
      });
      destination.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > options.maxHtmlBytes) finish(new Error('Rendered HTML limit exceeded.'));
        else chunks.push(chunk);
      });
      destination.once('end', () => finish());
      destination.once('error', finish);
      request.signal.addEventListener('abort', abort, { once: true });
      if (request.signal.aborted) abort();
    });
    bootstrap.queryState = dehydrate(client);
    // Only public HTTP status/data errors cross the hydration boundary; stacks stay server-side.
    bootstrap.routerState = { loaderData: context.loaderData, actionData: context.actionData,
      errors: context.errors ? Object.fromEntries(Object.entries(context.errors).map(([key, error]) => [key,
        error && typeof error === 'object' && 'status' in error ? error : { status: 503, statusText: 'Unavailable', data: null, internal: false },
      ])) : null };
    return { html, status: context.statusCode, headers: new Headers(), bootstrap };
  } finally {
    await client.cancelQueries();
    client.clear();
  }
}
