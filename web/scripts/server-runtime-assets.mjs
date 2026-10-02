import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const commandReference = "'../../../../core/extensions/src/plugin-command-identity.mjs'";

export function colocatePluginCommand(source) {
  if (source.split(commandReference).length !== 2) throw new Error('The isolated worker command dependency must have one declared source reference.');
  return source.replace(commandReference, "'./plugin-command-identity.mjs'");
}

export function serverRuntimeAssetSources() {
  const assets = [
    ['isolated-plugin-worker.mjs', '../../api/src/core/plugins/isolated-plugin-worker.mjs'],
    ['plugin-sql-policy.mjs', '../../api/src/core/plugins/plugin-sql-policy.mjs'],
    ['plugin-command-identity.mjs', '../../core/extensions/src/plugin-command-identity.mjs'],
  ];
  return assets.map(([fileName, sourcePath]) => {
    const source = readFileSync(new URL(sourcePath, import.meta.url), 'utf8');
    return { fileName, source: fileName === 'isolated-plugin-worker.mjs' ? colocatePluginCommand(source) : source };
  });
}

export function writeServerRuntimeAssets(serverDirectory) {
  // Validate/read the complete trusted source closure before creating output.
  const assets = serverRuntimeAssetSources();
  for (const { fileName, source } of assets) writeFileSync(path.join(serverDirectory, fileName), source, 'utf8');
}
