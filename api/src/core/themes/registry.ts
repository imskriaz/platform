import communityThemeManifestJSON from '@platform/theme-community/manifest' with { type: 'json' };
import defaultThemeManifestJSON from '@platform/theme-twentytwentyfive/manifest' with { type: 'json' };
import { parseThemeManifest, validateExtensionDependencyGraph, type ThemeManifest } from '@platform/extensions';

export class CompiledThemeRegistry {
  readonly #manifests: readonly ThemeManifest[];

  constructor(manifests: readonly ThemeManifest[]) {
    const keys = new Set<string>();
    for (const manifest of manifests) {
      if (keys.has(manifest.key)) throw new Error(`Compiled Theme key ${JSON.stringify(manifest.key)} is duplicated.`);
      keys.add(manifest.key);
      parseThemeManifest(manifest);
    }
    validateExtensionDependencyGraph(manifests, 'Theme');
    const frozen = manifests.map((manifest) => Object.freeze({
      ...manifest,
      allowedScopes: Object.freeze([...manifest.allowedScopes]),
      dependencies: Object.freeze(manifest.dependencies.map((dependency) => Object.freeze({ ...dependency }))),
    }));
    this.#manifests = Object.freeze(frozen);
  }

  manifests(): readonly ThemeManifest[] { return this.#manifests; }
  defaultTheme(): ThemeManifest {
    const manifest = this.#manifests.find((candidate) => candidate.key === DEFAULT_THEME_KEY);
    if (!manifest) throw new Error(`The compiled default Theme ${JSON.stringify(DEFAULT_THEME_KEY)} is unavailable.`);
    return manifest;
  }
}

export const DEFAULT_THEME_KEY = 'twentytwentyfive';
export const builtInThemeManifests = Object.freeze([parseThemeManifest(defaultThemeManifestJSON), parseThemeManifest(communityThemeManifestJSON)]);

let registry: CompiledThemeRegistry | undefined;
export function compiledThemeRegistry(): CompiledThemeRegistry {
  registry ??= new CompiledThemeRegistry(builtInThemeManifests);
  return registry;
}
