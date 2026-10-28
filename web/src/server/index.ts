import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFile, unlink } from 'node:fs/promises';
import { routeApiRequest, applicationReady, closeApiDiagnostics, closeDatabasePool, closeExtensionStorage, startResourceMonitoring, stopResourceMonitoring, registerRuntimeFailureHandler, stopMarketplacePluginProcesses, terminateIsolatedPluginChildren, validatePhysicalStorageRoots, createDiagnosticLogger, createNodeDiagnosticSink, readRuntimeCommand, type DiagnosticLogger } from '@platform/api';
import { createApplication, type Renderer } from './application.ts';
import { webConfiguration } from './configuration.ts';
import { pluginUiImportMap, productionBrowserAssets } from './browser-assets.ts';
import { attachLive } from './live.ts';
import { developmentHostAdmission, developmentMiddleware, developmentUpgrades } from './development-hosts.ts';
import { createRuntimeLifecycle, installRuntimeShutdownSignals } from './lifecycle.ts';

export async function startWeb() {
  const configuration = webConfiguration();
  const development = process.env.NODE_ENV !== 'production';
  const webRoot = development ? path.resolve(fileURLToPath(new URL('../../', import.meta.url))) : path.resolve(process.cwd());
  const buildRoot = path.resolve(webRoot, process.env.WEB_BUILD_DIR ?? 'dist');
  if (!buildRoot.startsWith(`${webRoot}${path.sep}`)) throw new Error('WEB_BUILD_DIR must remain inside web/.');
  const output = createNodeDiagnosticSink(process.stdout, configuration.diagnostics);
  const diagnostics = createDiagnosticLogger(output.write, configuration.diagnostics);
  let unregisterFailure = () => {};
  let removeSignals = () => {};
  let ownsRuntime = false;
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
  let vite: import('vite').ViteDevServer | undefined;
  let upgrades: ReturnType<typeof developmentUpgrades> | undefined;
  let watcher: NodeJS.Timeout | undefined;
  let commandRead: Promise<boolean> | undefined;
  const lifecycle = createRuntimeLifecycle({ timeoutMs: configuration.shutdownTimeoutMs,
    onTimeout: () => { diagnostics.record('error', 'runtime_stop_timeout'); app?.server.closeAllConnections(); fatalExit(); },
    // Ordered acquisition: process resources, storage/Plugins, Vite, listener.
    dispose: [() => { unregisterFailure(); removeSignals(); if (ownsRuntime) closeApiDiagnostics(); }, () => ownsRuntime ? closeDatabasePool() : undefined,
      () => { if (ownsRuntime) stopResourceMonitoring(); }, () => ownsRuntime ? closeExtensionStorage() : undefined,
      () => ownsRuntime ? stopMarketplacePluginProcesses() : undefined, () => { upgrades?.close(); return vite?.close(); },
      () => app?.close(), async () => { if (watcher) clearInterval(watcher); await commandRead; }],
    initialize: async (signal) => {
  await validatePhysicalStorageRoots(process.env);
  signal.throwIfAborted();
  unregisterFailure = registerRuntimeFailureHandler((failureCode) => {
    diagnostics.record('error', 'provider_unresponsive', { failureCode });
    fatalExit();
  });
  ownsRuntime = true;
  startResourceMonitoring();
  let assetTags: string;
  let render: Renderer;
  if (development) {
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
    return routeApiRequest(request, parts, { diagnostics: app?.getDecorator<DiagnosticLogger>('platformDiagnostics') ?? diagnostics });
  };
  app = await createApplication({ configuration, dispatch, ready: applicationReady, render, assetTags,
    ...(development ? { transformHtml: (url: string, html: string) => vite!.transformIndexHtml(url, html + '<script type="module" src="/src/entry-client.tsx"></script>') } : {}),
  });
  signal.throwIfAborted();
  attachLive(app, app.getDecorator<typeof dispatch>('platformApiDispatch'), { trustedProxies: configuration.trustedProxies });
  if (development) {
    const allowHost = developmentHostAdmission(configuration.maxApiOperations);
    upgrades = developmentUpgrades(allowHost, configuration.maxRequests, configuration.requestTimeoutMs);
    app.server.on('upgrade', upgrades.handle);
    app.addHook('preClose', async () => { upgrades!.close(); app!.server.removeListener('upgrade', upgrades!.handle); });
    const { createServer } = await import('vite');
    // Fresh database admission wraps HTTP and websocket entrypoints instead of Vite's frozen list.
    vite = await createServer({ root: webRoot, server: { middlewareMode: true, allowedHosts: true,
      ws: { server: upgrades.server } }, appType: 'custom' });
    signal.throwIfAborted();
    const { default: middie } = await import('@fastify/middie');
    await app.register(middie);
    app.use(developmentMiddleware(vite.middlewares, allowHost, configuration.requestTimeoutMs));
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
      if (reading || signal.aborted) return;
      reading = true;
      commandRead = readRuntimeCommand(shutdownPath, identity);
      void commandRead.then(async (requested) => {
        if (!requested) return;
        await unlink(shutdownPath).catch(() => {});
        await shutdown().catch(() => fatalExit());
      }).catch(() => {}).finally(() => { reading = false; });
    }, 250);
    watcher.unref();
  }
  signal.throwIfAborted();
  await app.listen({ host: configuration.host, port: configuration.port, signal });
  diagnostics.record('info', 'runtime_started');
  return app;
    },
  });
  let shuttingDown: Promise<void> | undefined;
  const shutdown = () => shuttingDown ??= (async () => {
    try { await lifecycle.close(); diagnostics.record('info', 'runtime_stopped'); }
    catch (error) { diagnostics.record('error', 'runtime_stop_failed'); throw error; }
    finally { output.close(); }
  })();
  removeSignals = installRuntimeShutdownSignals(shutdown, fatalExit);
  try {
    return await lifecycle.start();
  } catch (error) {
    diagnostics.record('error', 'runtime_start_failed');
    output.close();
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
