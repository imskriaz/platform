import { inspectLanguageArchive, inspectPluginArchive, inspectThemeArchive, type LanguageArtifactStore, type LanguageManifest, type MarketplaceReleaseAuthority, type MarketplaceReleaseSigner, type PluginArtifactStore, type PluginManifest, type StoredMarketplaceArtifact, type ThemeArtifactStore, type ThemeManifest } from '@platform/marketplace-client';
import { InvalidMarketplaceInputError, MarketplaceConflictError, MarketplaceForbiddenError, MarketplaceNotFoundError } from './errors.ts';
import { validExtensionKey, validExtensionVersion, validLanguageFlagEmoji, validLanguageLocale } from '@platform/extensions';
import type {
  LanguageMarketplaceEntry,
  LanguageMarketplaceQuery,
  LanguageMarketplaceRepository,
  MarketplaceActor,
  MarketplaceAuthorizer,
  PluginMarketplaceEntry,
  PluginMarketplaceQuery,
  PluginMarketplaceRepository,
  ThemeMarketplaceEntry,
  ThemeMarketplaceQuery,
  ThemeMarketplaceRepository,
} from './types.ts';

const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const ID = /^[1-9][0-9]{0,18}$/u;

export class PluginMarketplaceService {
  readonly repository: PluginMarketplaceRepository;
  readonly artifacts: PluginArtifactStore;
  readonly authorizer: MarketplaceAuthorizer;
  readonly signer: MarketplaceReleaseSigner;
  constructor(repository: PluginMarketplaceRepository, artifacts: PluginArtifactStore, authorizer: MarketplaceAuthorizer, signer: MarketplaceReleaseSigner) {
    this.repository = repository; this.artifacts = artifacts; this.authorizer = authorizer; this.signer = signer;
  }
  public_list(raw: unknown) { return this.repository.public_list(query(raw, false)); }
  async submissionAccess(actor: MarketplaceActor) { return { eligible: await this.authorizer.can_submit(actor) }; }
  async public_get(slug: string) { const item = await this.repository.public_get(key(slug)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicRelease(slug: string, releaseId: string) { const item = await this.repository.public_release(key(slug), id(releaseId)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicDependency(pluginKey: string, releaseVersion: string) { const item = await this.repository.public_dependency(key(pluginKey), version(releaseVersion)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicDownload(slug: string) { const item = await this.repository.public_release(key(slug)); if (!item) throw new MarketplaceNotFoundError(); return { filename: `${item.plugin_key}-${item.version}.zip`, object_key: item.artifact_object_key }; }
  async publicReleaseDownload(slug: string, releaseId: string) { const item = await this.repository.public_release(key(slug), id(releaseId)); if (!item) throw new MarketplaceNotFoundError(); return { filename: `${item.plugin_key}-${item.version}.zip`, object_key: item.artifact_object_key }; }
  async submissions(actor: MarketplaceActor, raw: unknown) { await this.requireSubmit(actor); return this.repository.admin_list({ ...query(raw, true), owner_user_id: actor.user_id }, context(actor)); }
  async admin_list(actor: MarketplaceActor, raw: unknown) { if (!await this.authorizer.can_manage(actor, 'view')) throw new MarketplaceForbiddenError(); return this.repository.admin_list(query(raw, true), context(actor)); }
  async create(actor: MarketplaceActor, raw: unknown) { await this.requireSubmit(actor); return this.repository.create(actor, pluginInput(raw), context(actor)); }
  async submitRelease(actor: MarketplaceActor, slug: string, content: Buffer) {
    await this.requireSubmit(actor);
    const targetSlug = key(slug);
    const scope = context(actor);
    const target = await this.repository.release_target(actor, targetSlug, scope);
    const manifest = await inspectPluginArchive(content);
    if (target.key !== manifest.key) throw new MarketplaceConflictError('The release manifest does not match this Marketplace entry.');
    // Content-addressed objects may already be shared. Failed commits require reference-safe recovery, not deletion here.
    const artifact = await this.artifacts.put(content);
    return this.repository.create_release(actor, targetSlug, manifest, artifact, this.signer.sign(attestationInput('plugin', manifest, artifact)), scope);
  }
  async review(actor: MarketplaceActor, releaseId: string, raw: unknown) { if (!await this.authorizer.can_manage(actor, 'review')) throw new MarketplaceForbiddenError(); const input = reviewInput(raw); return this.repository.review(actor, id(releaseId), input.decision, input.note, context(actor)); }
  private async requireSubmit(actor: MarketplaceActor) { if (!await this.authorizer.can_submit(actor)) throw new MarketplaceForbiddenError(); }
}
export class ThemeMarketplaceService {
  readonly repository: ThemeMarketplaceRepository;
  readonly artifacts: ThemeArtifactStore;
  readonly authorizer: MarketplaceAuthorizer;
  readonly signer: MarketplaceReleaseSigner;
  constructor(repository: ThemeMarketplaceRepository, artifacts: ThemeArtifactStore, authorizer: MarketplaceAuthorizer, signer: MarketplaceReleaseSigner) {
    this.repository = repository; this.artifacts = artifacts; this.authorizer = authorizer; this.signer = signer;
  }
  public_list(raw: unknown) { return this.repository.public_list(query(raw, false)); }
  async submissionAccess(actor: MarketplaceActor) { return { eligible: await this.authorizer.can_submit(actor) }; }
  async public_get(slug: string) { const item = await this.repository.public_get(key(slug)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicRelease(slug: string, releaseId: string) { const item = await this.repository.public_release(key(slug), id(releaseId)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicDependency(themeKey: string, releaseVersion: string) { const item = await this.repository.public_dependency(key(themeKey), version(releaseVersion)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicDownload(slug: string) { const item = await this.repository.public_release(key(slug)); if (!item) throw new MarketplaceNotFoundError(); return { filename: `${item.theme_key}-${item.version}.zip`, object_key: item.artifact_object_key }; }
  async publicReleaseDownload(slug: string, releaseId: string) { const item = await this.repository.public_release(key(slug), id(releaseId)); if (!item) throw new MarketplaceNotFoundError(); return { filename: `${item.theme_key}-${item.version}.zip`, object_key: item.artifact_object_key }; }
  async submissions(actor: MarketplaceActor, raw: unknown) { await this.requireSubmit(actor); return this.repository.admin_list({ ...query(raw, true), owner_user_id: actor.user_id }, context(actor)); }
  async admin_list(actor: MarketplaceActor, raw: unknown) { if (!await this.authorizer.can_manage(actor, 'view')) throw new MarketplaceForbiddenError(); return this.repository.admin_list(query(raw, true), context(actor)); }
  async create(actor: MarketplaceActor, raw: unknown) { await this.requireSubmit(actor); return this.repository.create(actor, themeInput(raw), context(actor)); }
  async submitRelease(actor: MarketplaceActor, slug: string, content: Buffer) {
    await this.requireSubmit(actor);
    const targetSlug = key(slug);
    const scope = context(actor);
    const target = await this.repository.release_target(actor, targetSlug, scope);
    const manifest = await inspectThemeArchive(content);
    if (target.key !== manifest.key) throw new MarketplaceConflictError('The release manifest does not match this Marketplace entry.');
    // Content-addressed objects may already be shared. Failed commits require reference-safe recovery, not deletion here.
    const artifact = await this.artifacts.put(content);
    return this.repository.create_release(actor, targetSlug, manifest, artifact, this.signer.sign(attestationInput('theme', manifest, artifact)), scope);
  }
  async review(actor: MarketplaceActor, releaseId: string, raw: unknown) { if (!await this.authorizer.can_manage(actor, 'review')) throw new MarketplaceForbiddenError(); const input = reviewInput(raw); return this.repository.review(actor, id(releaseId), input.decision, input.note, context(actor)); }
  private async requireSubmit(actor: MarketplaceActor) { if (!await this.authorizer.can_submit(actor)) throw new MarketplaceForbiddenError(); }
}
export class LanguageMarketplaceService {
  readonly repository: LanguageMarketplaceRepository;
  readonly artifacts: LanguageArtifactStore;
  readonly authorizer: MarketplaceAuthorizer;
  readonly signer: MarketplaceReleaseSigner;
  constructor(repository: LanguageMarketplaceRepository, artifacts: LanguageArtifactStore, authorizer: MarketplaceAuthorizer, signer: MarketplaceReleaseSigner) {
    this.repository = repository; this.artifacts = artifacts; this.authorizer = authorizer; this.signer = signer;
  }
  public_list(raw: unknown) { return this.repository.public_list(query(raw, false)); }
  async submissionAccess(actor: MarketplaceActor) { return { eligible: await this.authorizer.can_submit(actor) }; }
  async public_get(slug: string) { const item = await this.repository.public_get(key(slug)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicRelease(slug: string, releaseId: string) { const item = await this.repository.public_release(key(slug), id(releaseId)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicDependency(languageKey: string, releaseVersion: string) { const item = await this.repository.public_dependency(key(languageKey), version(releaseVersion)); if (!item) throw new MarketplaceNotFoundError(); return item; }
  async publicDownload(slug: string) { const item = await this.repository.public_release(key(slug)); if (!item) throw new MarketplaceNotFoundError(); return { filename: `${item.language_key}-${item.version}.zip`, object_key: item.artifact_object_key }; }
  async publicReleaseDownload(slug: string, releaseId: string) { const item = await this.repository.public_release(key(slug), id(releaseId)); if (!item) throw new MarketplaceNotFoundError(); return { filename: `${item.language_key}-${item.version}.zip`, object_key: item.artifact_object_key }; }
  async submissions(actor: MarketplaceActor, raw: unknown) { await this.requireSubmit(actor); return this.repository.admin_list({ ...query(raw, true), owner_user_id: actor.user_id }, context(actor)); }
  async admin_list(actor: MarketplaceActor, raw: unknown) { if (!await this.authorizer.can_manage(actor, 'view')) throw new MarketplaceForbiddenError(); return this.repository.admin_list(query(raw, true), context(actor)); }
  async create(actor: MarketplaceActor, raw: unknown) { await this.requireSubmit(actor); return this.repository.create(actor, languageInput(raw), context(actor)); }
  async submitRelease(actor: MarketplaceActor, slug: string, content: Buffer) {
    await this.requireSubmit(actor);
    const targetSlug = key(slug);
    const scope = context(actor);
    const target = await this.repository.release_target(actor, targetSlug, scope);
    const manifest = await inspectLanguageArchive(content);
    if (target.key !== manifest.key) throw new MarketplaceConflictError('The release manifest does not match this Marketplace entry.');
    if (target.locale !== manifest.locale || target.flag_emoji !== manifest.flagEmoji) {
      throw new MarketplaceConflictError('The release Language metadata does not match this Marketplace entry.');
    }
    // Content-addressed objects may already be shared. Failed commits require reference-safe recovery, not deletion here.
    const artifact = await this.artifacts.put(content);
    return this.repository.create_release(actor, targetSlug, manifest, artifact, this.signer.sign(attestationInput('language', manifest, artifact)), scope);
  }
  async review(actor: MarketplaceActor, releaseId: string, raw: unknown) { if (!await this.authorizer.can_manage(actor, 'review')) throw new MarketplaceForbiddenError(); const input = reviewInput(raw); return this.repository.review(actor, id(releaseId), input.decision, input.note, context(actor)); }
  private async requireSubmit(actor: MarketplaceActor) { if (!await this.authorizer.can_submit(actor)) throw new MarketplaceForbiddenError(); }
}

function attestationInput(
  authority: MarketplaceReleaseAuthority,
  manifest: PluginManifest | ThemeManifest | LanguageManifest,
  artifact: StoredMarketplaceArtifact,
) {
  return {
    authority,
    extension_key: manifest.key,
    version: manifest.version,
    artifact_sha256: artifact.sha256,
    artifact_size: artifact.size,
    manifest,
  } as const;
}

function version(value: unknown): string {
  if (!validExtensionVersion(value)) invalid();
  return value;
}

function query(value: unknown, allowStatus: boolean): PluginMarketplaceQuery & ThemeMarketplaceQuery & LanguageMarketplaceQuery {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const raw = value as Record<string, unknown>;
  const allowed = allowStatus ? ['search', 'status', 'limit', 'offset'] : ['search', 'limit', 'offset'];
  if (Object.keys(raw).some((key) => !allowed.includes(key))) invalid();
  const status = raw.status;
  if (status !== undefined && !['draft', 'pending_review', 'published', 'rejected', 'suspended'].includes(status as string)) invalid();
  const search = raw.search;
  if (search !== undefined && (typeof search !== 'string' || search.length > 200)) invalid();
  const limit = bounded(raw.limit, 1, 100, 20);
  const offset = bounded(raw.offset, 0, 1_000_000, 0);
  return { ...(search?.trim() ? { search: search.trim() } : {}), ...(status ? { status: status as never } : {}), limit, offset };
}
function pluginInput(value: unknown): Pick<PluginMarketplaceEntry, 'plugin_key' | 'slug' | 'name' | 'summary' | 'description'> {
  return { plugin_key: extensionInput(value, 'plugin_key').key, ...commonInput(value, 'plugin_key') };
}
function themeInput(value: unknown): Pick<ThemeMarketplaceEntry, 'theme_key' | 'slug' | 'name' | 'summary' | 'description'> {
  return { theme_key: extensionInput(value, 'theme_key').key, ...commonInput(value, 'theme_key') };
}
function languageInput(value: unknown): Pick<LanguageMarketplaceEntry, 'language_key' | 'slug' | 'name' | 'summary' | 'description' | 'locale' | 'flag_emoji'> {
  const raw = inputObject(value, 'language_key', ['locale', 'flag_emoji']);
  if (!validLanguageLocale(raw.locale) || !validLanguageFlagEmoji(raw.flag_emoji)) invalid();
  return { language_key: extensionInput(value, 'language_key', ['locale', 'flag_emoji']).key, ...commonInput(value, 'language_key', ['locale', 'flag_emoji']), locale: raw.locale, flag_emoji: raw.flag_emoji };
}
function extensionInput(value: unknown, keyName: 'plugin_key' | 'theme_key' | 'language_key', extras: readonly string[] = []): { key: string } {
  const raw = inputObject(value, keyName, extras);
  if (!validExtensionKey(raw[keyName])) invalid();
  return { key: raw[keyName] };
}
function commonInput(value: unknown, keyName: 'plugin_key' | 'theme_key' | 'language_key', extras: readonly string[] = []) {
  const raw = inputObject(value, keyName, extras);
  if (typeof raw.name !== 'string' || typeof raw.summary !== 'string' || typeof raw.description !== 'string' || raw.name.trim() !== raw.name || !raw.name || raw.name.length > 160 || raw.summary.trim() !== raw.summary || !raw.summary || raw.summary.length > 500 || raw.description.trim() !== raw.description || raw.description.length > 100_000) invalid();
  const slug = key(raw.slug);
  if (slug === 'submissions' || slug === 'submission-access') invalid();
  return { slug, name: raw.name, summary: raw.summary, description: raw.description };
}
function inputObject(value: unknown, keyName: 'plugin_key' | 'theme_key' | 'language_key', extras: readonly string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const raw = value as Record<string, unknown>;
  const allowed = [keyName, 'slug', 'name', 'summary', 'description', ...extras];
  if (Object.keys(raw).some((key) => !allowed.includes(key))) invalid();
  return raw;
}
function reviewInput(value: unknown): { decision: 'approved' | 'rejected'; note: string } { if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(); const raw = value as Record<string, unknown>; if ((raw.decision !== 'approved' && raw.decision !== 'rejected') || typeof raw.note !== 'string' || raw.note.length > 1000) invalid(); return { decision: raw.decision, note: raw.note }; }
function key(value: unknown): string { if (typeof value !== 'string' || value.length > 160 || !KEY.test(value)) invalid(); return value; }
function id(value: unknown): string { if (typeof value !== 'string' || !ID.test(value) || BigInt(value) > 9_223_372_036_854_775_807n) invalid(); return value; }
function bounded(value: unknown, minimum: number, maximum: number, fallback: number): number { if (value === undefined) return fallback; const number = typeof value === 'number' ? value : Number(value); if (!Number.isSafeInteger(number) || number < minimum || number > maximum) invalid(); return number; }
function context(actor: MarketplaceActor) { return { userId: actor.user_id, networkId: actor.network_id, siteId: actor.site_id, platformAdmin: actor.platform_admin, networkAdmin: actor.network_admin }; }
function invalid(): never { throw new InvalidMarketplaceInputError('The Marketplace request is invalid.'); }
