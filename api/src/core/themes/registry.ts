import { communityThemeManifest, DEFAULT_THEME_KEY, type ThemeManifest } from '@alumnicommons/theme-community/manifest';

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
    validateDependencies(manifests);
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
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(manifest.key)
    || !safeText(manifest.name, 160) || !safeText(manifest.summary, 500)
    || !validVersion(manifest.version) || manifest.hostApi !== 1
    || !Number.isSafeInteger(manifest.theme.slotApiVersion) || manifest.theme.slotApiVersion < 1
    || !validScopes(manifest.allowedScopes)
    || !Array.isArray(manifest.dependencies) || manifest.dependencies.length > 50
    || manifest.dependencies.some((dependency) => !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(dependency.key) || !validVersion(dependency.version))) {
    throw new Error(`Compiled Theme ${JSON.stringify(manifest.key)} is invalid.`);
  }
}

function validateDependencies(manifests: readonly ThemeManifest[]): void {
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (manifest: ThemeManifest): void => {
    if (visiting.has(manifest.key)) throw new Error(`Compiled Theme dependency cycle includes ${manifest.key}.`);
    if (visited.has(manifest.key)) return;
    visiting.add(manifest.key);
    for (const dependency of manifest.dependencies) {
      const installed = byKey.get(dependency.key);
      if (!installed || installed.version !== dependency.version) throw new Error(`Theme ${manifest.key} requires unavailable dependency ${dependency.key}.`);
      visit(installed);
    }
    visiting.delete(manifest.key);
    visited.add(manifest.key);
  };
  manifests.forEach(visit);
}

function validVersion(value: string): boolean { return /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u.test(value); }
function validScopes(value: readonly unknown[]): boolean { return value.length >= 1 && value.length <= 3 && new Set(value).size === value.length && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site'); }
function safeText(value: string, maximum: number): boolean { return value.length >= 1 && value.length <= maximum && value.trim() === value && !/[\u0000-\u001F\u007F]/u.test(value); }
