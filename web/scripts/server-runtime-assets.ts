import type { Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { colocatePluginCommand } from './server-runtime-assets.mjs';

export function serverRuntimeAssets(): Plugin {
  const supervisor = fileURLToPath(new URL('../../api/src/core/plugins/supervisor.ts', import.meta.url)).replaceAll('\\', '/');
  return {
    name: 'platform-server-runtime-assets',
    enforce: 'pre',
    transform(source, id) {
      if (id.replaceAll('\\', '/') !== supervisor) return;
      return { code: colocatePluginCommand(source), map: null };
    },
  };
}
