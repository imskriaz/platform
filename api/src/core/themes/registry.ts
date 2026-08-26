import { communityThemeManifest } from '@alumnicommons/theme-community/manifest';
import { validateExtensionDependencyGraph, validateThemeManifest, type ThemeManifest } from '@alumnicommons/extensions';

export class CompiledThemeRegistry {
  readonly #manifests: readonly ThemeManifest[];

  constructor(manifests: readonly ThemeManifest[]) {
    const keys = new Set<string>();
    for (const manifest of manifests) {
      if (keys.has(manifest.key)) throw new Error(`Compiled Theme key ${JSON.stringify(manifest.key)} is duplicated.`);
      keys.add(manifest.key);
      validateThemeManifest(manifest);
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
