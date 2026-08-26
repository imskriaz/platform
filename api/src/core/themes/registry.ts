import { communityThemeManifest, DEFAULT_THEME_KEY, type ThemeManifest } from '@alumnicommons/theme-community/manifest';
import { validateExtensionDependencyGraph, validateExtensionIdentity } from '@alumnicommons/extensions';

export { DEFAULT_THEME_KEY } from '@alumnicommons/theme-community/manifest';

export class CompiledThemeRegistry {
  readonly #manifests: readonly ThemeManifest[];

  constructor(manifests: readonly ThemeManifest[]) {
    const keys = new Set<string>();
    for (const manifest of manifests) {
      if (keys.has(manifest.key)) throw new Error(`Compiled Theme key ${JSON.stringify(manifest.key)} is duplicated.`);
      keys.add(manifest.key);
      validateTheme(manifest);
    }
    validateExtensionDependencyGraph(manifests, 'Theme');
    const frozen = manifests.map((manifest) => Object.freeze({
      ...manifest,
      allowedScopes: Object.freeze([...manifest.allowedScopes]),
      dependencies: Object.freeze(manifest.dependencies.map((dependency) => Object.freeze({ ...dependency }))),
      theme: Object.freeze({ ...manifest.theme }),
    }));
    if (frozen.filter((manifest) => manifest.theme.isDefault).length !== 1) {
      throw new Error('The compiled Theme registry must declare exactly one default Theme.');
    }
    this.#manifests = Object.freeze(frozen);
  }

  manifests(): readonly ThemeManifest[] { return this.#manifests; }
  defaultTheme(): ThemeManifest { return this.#manifests.find((manifest) => manifest.theme.isDefault)!; }
}

export const builtInThemeManifests = Object.freeze([communityThemeManifest] satisfies readonly ThemeManifest[]);

let registry: CompiledThemeRegistry | undefined;
export function compiledThemeRegistry(): CompiledThemeRegistry {
  registry ??= new CompiledThemeRegistry(builtInThemeManifests);
  return registry;
}

function validateTheme(manifest: ThemeManifest): void {
  validateExtensionIdentity(manifest, 'Theme');
  const theme = (manifest as unknown as { theme?: unknown }).theme;
  if (!theme || typeof theme !== 'object' || Array.isArray(theme)
    || !Number.isSafeInteger((theme as { slotApiVersion?: unknown }).slotApiVersion)
    || ((theme as { slotApiVersion: number }).slotApiVersion < 1)
    || ((theme as { isDefault?: unknown }).isDefault !== true && (theme as { isDefault?: unknown }).isDefault !== false)) {
    throw new Error(`Compiled Theme ${JSON.stringify(manifest.key)} is invalid.`);
  }
}
