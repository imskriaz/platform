import { PLUGIN_UI_SDK_IMPORT } from '@platform/extensions';
import { escapeHtml, serializedBootstrap } from './document.ts';

type BrowserAsset = Readonly<{ file: string; css?: readonly string[]; imports?: readonly string[]; isEntry?: boolean }>;
export function pluginUiImportMap(sdkUrl: string): string {
  return `<script type="importmap">${serializedBootstrap({ imports: { [PLUGIN_UI_SDK_IMPORT]: sdkUrl } })}</script>`;
}

/** Both entries share React chunks; the façade must map to this build's SDK. */
export function productionBrowserAssets(manifest: Readonly<Record<string, BrowserAsset>>): string {
  const application = manifest['index.html'];
  const sdk = manifest['src/extensions/trusted-ui/host-sdk.ts'];
  if (!application?.isEntry || !sdk?.isEntry) throw new Error('Browser entry manifest is unavailable.');
  const assetUrl = (file: string) => {
    if (!/^assets\/[A-Za-z0-9._/-]+$/u.test(file) || file.split('/').some((part) => part === '..' || part === '.')) throw new Error('Browser asset path is invalid.');
    return `/${file}`;
  };
  const visited = new Set<string>();
  const styles = new Set<string>();
  const visit = (key: string) => {
    if (visited.has(key)) return;
    if (visited.size >= 1024) throw new Error('Browser asset manifest is too large.');
    visited.add(key);
    const entry = manifest[key];
    if (!entry) throw new Error('Browser asset dependency is unavailable.');
    for (const css of entry.css ?? []) styles.add(assetUrl(css));
    for (const dependency of entry.imports ?? []) visit(dependency);
  };
  visit('index.html'); visit('src/extensions/trusted-ui/host-sdk.ts');
  return [...styles].map((url) => `<link rel="stylesheet" href="${escapeHtml(url)}">`).join('')
    + pluginUiImportMap(assetUrl(sdk.file))
    + `<script type="module" src="${escapeHtml(assetUrl(application.file))}"></script>`;
}
