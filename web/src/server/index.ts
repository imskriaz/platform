import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFile, unlink } from 'node:fs/promises';
import { routeApiRequest, applicationReady, closeDatabasePool, closeExtensionStorage, startResourceMonitoring, stopResourceMonitoring, registerRuntimeFailureHandler, stopMarketplacePluginProcesses, terminateIsolatedPluginChildren, validatePhysicalStorageRoots } from '@platform/api';
import { createApplication, type Renderer } from './application.ts';
import { webConfiguration } from './configuration.ts';
import { pluginUiImportMap, productionBrowserAssets } from './browser-assets.ts';
import { attachLive } from './live.ts';
import { developmentAllowedHosts } from './development-hosts.ts';

export async function startWeb() {
  await validatePhysicalStorageRoots(process.env);
  const configuration = webConfiguration();
  const development = process.env.NODE_ENV !== 'production';
  const webRoot = development ? path.resolve(fileURLToPath(new URL('../../', import.meta.url))) : path.resolve(process.cwd());
  const buildRoot = path.resolve(webRoot, process.env.WEB_BUILD_DIR ?? 'dist');
  if (!buildRoot.startsWith(`${webRoot}${path.sep}`)) throw new Error('WEB_BUILD_DIR must remain inside web/.');
  startResourceMonitoring();
  const unregisterFailure = registerRuntimeFailureHandler(() => {
    console.error('Web runtime requires process replacement after an unresponsive provider.');
    fatalExit();
  });
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
  let vite: import('vite').ViteDevServer | undefined;
  let closing = false;
  let closingPromise: Promise<void> | undefined;
  let watcher: NodeJS.Timeout | undefined;
  const signalStop = () => { void shutdown().catch(() => fatalExit()); };
  const shutdown = (): Promise<void> => {
    if (closingPromise) return closingPromise;
    closing = true;
    if (watcher) clearInterval(watcher);
    const timeout = setTimeout(() => { app?.server.closeAllConnections(); fatalExit(); }, configuration.shutdownTimeoutMs);
    closingPromise = (async () => {
      let failed = false;
      try {
        try { await app?.close(); } catch { failed = true; }
        try { await vite?.close(); } catch { failed = true; }
        try { await stopMarketplacePluginProcesses(); } catch { failed = true; }
        try { await closeExtensionStorage(); } catch { failed = true; }
        stopResourceMonitoring();
        try { await closeDatabasePool(); } catch { failed = true; }
        if (failed) throw new Error('Runtime cleanup failed.');
      } finally {
        unregisterFailure(); clearTimeout(timeout);
        process.removeListener('SIGINT', signalStop); process.removeListener('SIGTERM', signalStop);
      }
    })();
    return closingPromise;
  };
  try {
  let assetTags = '';
  let render: Renderer;
  if (development) {
    const { createServer } = await import('vite');
    vite = await createServer({ root: webRoot, server: { middlewareMode: true, allowedHosts: developmentAllowedHosts() }, appType: 'custom' });
    // The client entry imports these styles for hydration, but waiting for that
    // module leaves the SSR document unstyled for the first paint in dev. Keep
    // the server-rendered shell visually coherent while Vite loads the client.
    assetTags = [
      '<link rel="stylesheet" href="/src/app/globals.css">',
      '<link rel="stylesheet" href="/src/app/appearance.css">',
      pluginUiImportMap('/src/extensions/trusted-ui/host-sdk.ts'),
    ].join('');
    render = async (...args) => (await vite!.ssrLoadModule('/src/entry-server.tsx')).render(...args);
  } else {
    render = (await import('../entry-server.tsx')).render;
    const manifest = JSON.parse(await readFile(path.join(buildRoot, 'client', '.vite', 'manifest.json'), 'utf8'));
    assetTags = productionBrowserAssets(manifest);
  }
  const dispatch = (request: Request) => {
    const parts = new URL(request.url).pathname.slice('/api/v1/'.length).split('/').filter(Boolean).map(decodeURIComponent);
    return routeApiRequest(request, parts);
  };
  app = await createApplication({ configuration, dispatch, ready: applicationReady, render, assetTags,
    ...(vite ? { transformHtml: (url: string, html: string) => vite!.transformIndexHtml(url, html + '<script type="module" src="/src/entry-client.tsx"></script>') } : {}),
  });
  attachLive(app, app.getDecorator<typeof dispatch>('platformApiDispatch'), { trustedProxies: configuration.trustedProxies });
  if (vite) {
    const { default: middie } = await import('@fastify/middie');
    await app.register(middie);
    app.use(vite.middlewares);
    app.addHook('onClose', async () => { await vite!.close(); });
  } else {
    const { default: staticPlugin } = await import('@fastify/static');
    await app.register(staticPlugin, { root: path.join(buildRoot, 'client'), wildcard: false, index: false,
      setHeaders(response, file) {
        response.header('X-Content-Type-Options', 'nosniff');
        response.header('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
      },
    });
  }
  const shutdownPath = process.env.WEB_SHUTDOWN_PATH;
  const identity = process.env.WEB_RUNTIME_IDENTITY;
  if (shutdownPath && identity) {
    let reading = false;
    watcher = setInterval(() => {
      if (reading || closing) return;
      reading = true;
      void readFile(shutdownPath, 'utf8').then(async (value) => {
        if (value.trim() !== identity) return;
        await unlink(shutdownPath).catch(() => {});
        await shutdown().catch(() => fatalExit());
      }).catch(() => {}).finally(() => { reading = false; });
    }, 250);
    watcher.unref();
  }
  process.once('SIGINT', signalStop);
  process.once('SIGTERM', signalStop);
  await app.listen({ host: configuration.host, port: configuration.port });
  return app;
  } catch (error) {
    await shutdown();
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startWeb().catch(() => { console.error('Web runtime failed to start.'); fatalExit(); });
}

function fatalExit(): never {
  terminateIsolatedPluginChildren();
  process.exit(1);
}
