import {
  validateDeclarativeThemeAssets,
  type DeclarativeThemeAssetSnapshot,
} from '@platform/extensions/declarative-theme';
import type { ThemeManifest } from '@platform/extensions';
import {
  createTemplateRegistry,
  type TemplateHelper,
  type TemplateRegistry,
  type TemplateSlotMode,
} from './theme-template.ts';

export { DeclarativeThemeAssetError } from '@platform/extensions/declarative-theme';
export type DeclarativeThemeManifest = ThemeManifest;

export type DeclarativeThemeAssets = Omit<DeclarativeThemeAssetSnapshot, 'templates'> & Readonly<{
  templates: TemplateRegistry;
}>;

export function loadDeclarativeThemeAssets(input: Readonly<{
  manifest: ThemeManifest;
  themeConfig: string;
  stylesheet: string;
  templates: Readonly<Record<string, string>>;
  helpers?: Readonly<Record<string, TemplateHelper>>;
  slots?: Readonly<Record<string, TemplateSlotMode>>;
}>): DeclarativeThemeAssets {
  const snapshot = validateDeclarativeThemeAssets({
    manifest: input.manifest,
    themeConfig: input.themeConfig,
    stylesheet: input.stylesheet,
    templates: input.templates,
    helpers: Object.keys(input.helpers ?? {}),
    slots: Object.keys(input.slots ?? {}),
  });
  return Object.freeze({
    ...snapshot,
    templates: createTemplateRegistry({
      templates: snapshot.templates,
      helpers: input.helpers,
      slots: input.slots,
    }),
  });
}
