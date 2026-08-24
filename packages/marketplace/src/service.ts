import {
  inspectMarketplaceArchive,
  type MarketplaceArtifactStore,
} from '@alumnicommons/marketplace-client';
import {
  InvalidMarketplaceInputError,
  MarketplaceForbiddenError,
  MarketplaceNotFoundError,
} from './errors.ts';
import type {
  MarketplaceActor,
  MarketplaceAuthorizer,
  MarketplacePackage,
  MarketplaceQuery,
  MarketplaceRepository,
} from './types.ts';

const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const ID = /^[1-9][0-9]{0,18}$/u;

export class MarketplaceService {
  readonly #repository: MarketplaceRepository;
  readonly #artifacts: MarketplaceArtifactStore;
  readonly #authorizer: MarketplaceAuthorizer;

  constructor(
    repository: MarketplaceRepository,
    artifacts: MarketplaceArtifactStore,
    authorizer: MarketplaceAuthorizer,
  ) {
    this.#repository = repository;
    this.#artifacts = artifacts;
    this.#authorizer = authorizer;
  }

  public_list(rawQuery: unknown) {
    return this.#repository.public_list(query(rawQuery, false));
  }

  async public_get(rawSlug: string) {
    const item = await this.#repository.public_get(key(rawSlug));
    if (!item) throw new MarketplaceNotFoundError();
    return item;
  }

  async publicDownload(rawSlug: string): Promise<{ filename: string; content: Buffer }> {
    const release = await this.#repository.public_release(key(rawSlug));
    if (!release) throw new MarketplaceNotFoundError();
    const content = await this.#artifacts.read(release.artifact_object_key);
    return { filename: `${release.package_key}-${release.version}.zip`, content };
  }

  async publicRelease(rawSlug: string, rawReleaseId: string) {
    const release = await this.#repository.public_release(key(rawSlug), id(rawReleaseId));
    if (!release) throw new MarketplaceNotFoundError();
    const { artifact_object_key: _objectKey, ...published } = release;
    return published;
  }

  async publicReleaseDownload(rawSlug: string, rawReleaseId: string): Promise<{ filename: string; content: Buffer }> {
    const release = await this.#repository.public_release(key(rawSlug), id(rawReleaseId));
    if (!release) throw new MarketplaceNotFoundError();
    return {
      filename: `${release.package_key}-${release.version}.zip`,
      content: await this.#artifacts.read(release.artifact_object_key),
    };
  }

  async submissions(actor: MarketplaceActor, rawQuery: unknown) {
    await this.requireSubmit(actor);
    return this.#repository.admin_list(
      { ...query(rawQuery, true), owner_user_id: actor.user_id },
      context(actor),
    );
  }

  async submissionAccess(actor: MarketplaceActor): Promise<{ eligible: boolean }> {
    return { eligible: await this.#authorizer.can_submit(actor) };
  }

  async create(actor: MarketplaceActor, rawInput: unknown) {
    await this.requireSubmit(actor);
    return this.#repository.create_package(actor, packageInput(rawInput), context(actor));
  }

  async submitRelease(actor: MarketplaceActor, rawSlug: string, content: Buffer) {
    await this.requireSubmit(actor);
    const manifest = await inspectMarketplaceArchive(content);
    const artifact = await this.#artifacts.put(content);
    try {
      return await this.#repository.create_release(actor, key(rawSlug), manifest, artifact, context(actor));
    } catch (error) {
      // Content-addressed objects may already be referenced by another release
      // or by a concurrent upload. Deferred, reference-aware maintenance owns
      // orphan cleanup; request failure must never delete shared content.
      throw error;
    }
  }

  async review(actor: MarketplaceActor, rawReleaseId: string, rawInput: unknown) {
    if (!await this.#authorizer.can_manage(actor, 'review')) throw new MarketplaceForbiddenError();
    const input = reviewInput(rawInput);
    return this.#repository.review(actor, id(rawReleaseId), input.decision, input.note, context(actor));
  }

  async admin_list(actor: MarketplaceActor, rawQuery: unknown) {
    if (!await this.#authorizer.can_manage(actor, 'view')) throw new MarketplaceForbiddenError();
    return this.#repository.admin_list(query(rawQuery, true), context(actor));
  }

  private async requireSubmit(actor: MarketplaceActor) {
    if (!await this.#authorizer.can_submit(actor)) throw new MarketplaceForbiddenError();
  }
}

function query(value: unknown, allowStatus: boolean): MarketplaceQuery {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const raw = value as Record<string, unknown>;
  const type = raw.type === undefined ? undefined : raw.type;
  if (type !== undefined && type !== 'module' && type !== 'theme') invalid();
  const status = raw.status === undefined ? undefined : raw.status;
  if (!allowStatus && status !== undefined) invalid();
  if (status !== undefined && !['draft', 'pending_review', 'published', 'rejected', 'suspended'].includes(status as string)) invalid();
  const search = raw.search === undefined ? '' : bounded(raw.search, 100, 0).trim();
  const limit = integer(raw.limit, 20, 1, 100);
  const offset = integer(raw.offset, 0, 0, 1_000_000);
  return { ...(type ? { type } : {}), ...(status ? { status: status as MarketplacePackage['status'] } : {}), ...(search ? { search } : {}), limit, offset };
}

function packageInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((field) => !['package_key', 'slug', 'package_type', 'name', 'summary', 'description'].includes(field))) invalid();
  if (raw.package_type !== 'module' && raw.package_type !== 'theme') invalid();
  return {
    package_key: key(raw.package_key), slug: key(raw.slug),
    package_type: raw.package_type as MarketplacePackage['package_type'],
    name: trimmed(raw.name, 160), summary: trimmed(raw.summary, 500),
    description: bounded(raw.description, 20_000, 0).trim(),
  };
}

function reviewInput(value: unknown): { decision: 'approved' | 'rejected'; note: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((field) => !['decision', 'note'].includes(field)) || (raw.decision !== 'approved' && raw.decision !== 'rejected')) invalid();
  return { decision: raw.decision, note: bounded(raw.note, 1000, 0).trim() };
}

function context(actor: MarketplaceActor) {
  return { userId: actor.user_id, networkId: actor.network_id, siteId: actor.site_id, platformAdmin: actor.platform_admin, networkAdmin: actor.network_admin };
}

function key(value: unknown): string {
  const result = bounded(value, 160, 1);
  if (!KEY.test(result)) invalid();
  return result;
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !ID.test(value)) invalid();
  return value;
}

function trimmed(value: unknown, maximum: number): string {
  const result = bounded(value, maximum, 1);
  if (result.trim() !== result) invalid();
  return result;
}

function bounded(value: unknown, maximum: number, minimum: number): string {
  if (typeof value !== 'string' || [...value].length < minimum || [...value].length > maximum) invalid();
  return value;
}

function integer(value: unknown, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) invalid();
  return value as number;
}

function invalid(): never {
  throw new InvalidMarketplaceInputError('Marketplace input is invalid.');
}
