import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { serverRuntimeAssets } from './scripts/server-runtime-assets.ts';

export default defineConfig(() => ({
  // Rewrite the supervisor's trusted dependency path during SSR bundling.
  // The atomic build seals its required runtime files before promotion.
  plugins: [react(), serverRuntimeAssets()],
  appType: 'custom' as const,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }, dedupe: ['react', 'react-dom', '@tanstack/react-query'] },
  // Workspace entrypoints are TypeScript sources; bundle them for Node deployment.
  ssr: { noExternal: [/^@platform\//u] },
  build: { target: 'es2022', manifest: true, rolldownOptions: {
    // Keep editor engines behind their existing lazy entry. Entry-aware groups
    // preserve separately requested CodeMirror languages and separate shared
    // host dependencies by their actual entry consumers. Retain Rolldown's
    // recursive dependency safety without global strict execution ordering,
    // which can eagerly connect otherwise lazy application chunks.
    ...({
      output: {
        codeSplitting: {
          groups: [
            { name: 'editor-lexical', test: /node_modules[\\/](?:@lexical[\\/]|lexical[\\/])/u },
            { name: 'editor-codemirror', test: /node_modules[\\/]@codemirror[\\/]/u },
            { name: 'editor-markdown', test: /node_modules[\\/]@mdxeditor[\\/]editor[\\/]/u },
          ].map((group) => ({ ...group, entriesAware: true, maxSize: 300 * 1024 })),
        },
      },
    }),
    input: {
    application: fileURLToPath(new URL('./index.html', import.meta.url)),
    'plugin-ui-sdk': fileURLToPath(new URL('./src/extensions/trusted-ui/host-sdk.ts', import.meta.url)),
  } } },
}));
