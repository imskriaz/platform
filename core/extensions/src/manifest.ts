export type ExtensionScope = 'platform' | 'network' | 'site';
export type ExtensionDependency = Readonly<{ key: string; version: string }>;
export type ExtensionIdentity = Readonly<{ key: string; name: string; summary: string; version: string; hostApi: number; allowedScopes: readonly ExtensionScope[]; dependencies: readonly ExtensionDependency[] }>;
export type ThemeManifest = ExtensionIdentity & Readonly<{
  theme: Readonly<{ isDefault: boolean; slotApiVersion: number }>;
}>;
const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;
export function validateExtensionIdentity(identity: ExtensionIdentity, family: string): ExtensionIdentity {
  const input = identity && typeof identity === 'object' && !Array.isArray(identity)
    ? identity as unknown as Record<string, unknown>
    : undefined;
  const key = input?.key;
  const dependencies = input?.dependencies;
  const allowedScopes = input?.allowedScopes;
  if (!KEY.test(typeof key === 'string' ? key : '') || (key as string).length > 160
    || !safeText(input?.name, 160) || !safeText(input?.summary, 500)
    || typeof input?.version !== 'string' || !VERSION.test(input.version)
    || input?.hostApi !== 1 || !Array.isArray(allowedScopes) || !validScopes(allowedScopes)
    || !Array.isArray(dependencies) || dependencies.length > 50
    || dependencies.some((dependency) => !dependency || typeof dependency !== 'object' || Array.isArray(dependency)
      || typeof (dependency as Record<string, unknown>).key !== 'string'
      || !KEY.test((dependency as Record<string, unknown>).key as string)
      || typeof (dependency as Record<string, unknown>).version !== 'string'
      || !VERSION.test((dependency as Record<string, unknown>).version as string))) {
    throw new Error(`${family} manifest ${JSON.stringify(key)} is invalid.`);
  }
  if (new Set((dependencies as readonly ExtensionDependency[]).map((dependency) => dependency.key)).size !== dependencies.length) {
    throw new Error(`${family} manifest ${JSON.stringify(key)} has duplicate dependencies.`);
  }
  return identity;
}
export function validateExtensionDependencyGraph<T extends ExtensionIdentity>(manifests: readonly T[], family: string): void {
  manifests.forEach((manifest) => validateExtensionIdentity(manifest, family));
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  if (byKey.size !== manifests.length) throw new Error(`${family} keys must be unique.`);
  const visiting = new Set<string>(); const visited = new Set<string>();
  const visit = (manifest: T): void => { if (visiting.has(manifest.key)) throw new Error(`${family} dependency cycle includes ${manifest.key}.`); if (visited.has(manifest.key)) return; visiting.add(manifest.key); for (const dependency of manifest.dependencies) { const target = byKey.get(dependency.key); if (!target || target.version !== dependency.version) throw new Error(`${family} ${manifest.key} requires unavailable dependency ${dependency.key}.`); visit(target); } visiting.delete(manifest.key); visited.add(manifest.key); };
  manifests.forEach(visit);
}
export function validateThemeManifest(manifest: ThemeManifest): ThemeManifest {
  validateExtensionIdentity(manifest, 'Theme');
  const theme = (manifest as unknown as { theme?: unknown }).theme;
  if (!theme || typeof theme !== 'object' || Array.isArray(theme)
    || !Number.isSafeInteger((theme as { slotApiVersion?: unknown }).slotApiVersion)
    || (theme as { slotApiVersion: number }).slotApiVersion < 1
    || ((theme as { isDefault?: unknown }).isDefault !== true && (theme as { isDefault?: unknown }).isDefault !== false)) {
    throw new Error(`Theme manifest ${JSON.stringify(manifest?.key)} is invalid.`);
  }
  return manifest;
}
export function validExtensionKey(value: unknown): value is string { return typeof value === 'string' && KEY.test(value); }
export function validExtensionVersion(value: unknown): value is string { return typeof value === 'string' && VERSION.test(value); }
function safeText(value: unknown, maximum: number): value is string { return typeof value === 'string' && value.length >= 1 && value.length <= maximum && value.trim() === value && !/[\u0000-\u001F\u007F]/u.test(value); }
function validScopes(value: readonly unknown[]): boolean { return value.length >= 1 && value.length <= 3 && new Set(value).size === value.length && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site'); }
