export type ExtensionScope = 'platform' | 'network' | 'site';
export type ExtensionDependency = Readonly<{ key: string; version: string }>;
export type ExtensionIdentity = Readonly<{ key: string; name: string; summary: string; version: string; hostApi: number; allowedScopes: readonly ExtensionScope[]; dependencies: readonly ExtensionDependency[] }>;
const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;
export function validateExtensionIdentity(identity: ExtensionIdentity, family: string): ExtensionIdentity {
  if (!KEY.test(identity.key) || identity.key.length > 160 || !safeText(identity.name, 160) || !safeText(identity.summary, 500) || !VERSION.test(identity.version) || identity.hostApi !== 1 || !validScopes(identity.allowedScopes) || identity.dependencies.length > 50 || identity.dependencies.some((dependency) => !KEY.test(dependency.key) || !VERSION.test(dependency.version))) throw new Error(`${family} manifest ${JSON.stringify(identity.key)} is invalid.`);
  if (new Set(identity.dependencies.map((dependency) => dependency.key)).size !== identity.dependencies.length) throw new Error(`${family} manifest ${JSON.stringify(identity.key)} has duplicate dependencies.`);
  return identity;
}
export function validateExtensionDependencyGraph<T extends ExtensionIdentity>(manifests: readonly T[], family: string): void {
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  if (byKey.size !== manifests.length) throw new Error(`${family} keys must be unique.`);
  const visiting = new Set<string>(); const visited = new Set<string>();
  const visit = (manifest: T): void => { if (visiting.has(manifest.key)) throw new Error(`${family} dependency cycle includes ${manifest.key}.`); if (visited.has(manifest.key)) return; visiting.add(manifest.key); for (const dependency of manifest.dependencies) { const target = byKey.get(dependency.key); if (!target || target.version !== dependency.version) throw new Error(`${family} ${manifest.key} requires unavailable dependency ${dependency.key}.`); visit(target); } visiting.delete(manifest.key); visited.add(manifest.key); };
  manifests.forEach(visit);
}
export function validExtensionKey(value: unknown): value is string { return typeof value === 'string' && KEY.test(value); }
export function validExtensionVersion(value: unknown): value is string { return typeof value === 'string' && VERSION.test(value); }
function safeText(value: unknown, maximum: number): value is string { return typeof value === 'string' && value.length >= 1 && value.length <= maximum && value.trim() === value && !/[\u0000-\u001F\u007F]/u.test(value); }
function validScopes(value: readonly ExtensionScope[]): boolean { return value.length >= 1 && value.length <= 3 && new Set(value).size === value.length && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site'); }
