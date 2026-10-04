import type { CreateNetworkInput, CreateNetworkSiteInput, CreateSiteInput, UpdateNetworkInput, UpdateNetworkSiteInput, UpdateSiteInput } from '@platform/api-client';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { normalizeSiteURL } from '../tenancy/site-url.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PoolClient } from 'pg';
import type { LanguageManifest } from '@platform/extensions';
import { ensurePrimaryLocaleActiveForNewSite, lockPrimaryLocaleAvailability, lockPrimaryLocaleSite, primaryLocaleIsActive } from '../languages/primary-locale.ts';

type Actor = { userId: string; networkId?: string; platformAdmin?: boolean; networkAdmin?: boolean };
type Resource = { id: string };
type Runner = <T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>) => Promise<T>;
export class NetworkManagementForbiddenError extends Error {}
export class NetworkManagementInputError extends Error {}
export class NetworkManagementNotFoundError extends Error {}
export class NetworkManagementRevisionConflictError extends Error {}
export class NetworkHierarchyConflictError extends NetworkManagementInputError {}
export class NetworkReparentBlockedError extends NetworkManagementInputError {}

export class NetworkManagementService {
  private readonly runTransaction: Runner;
  private readonly platformURLOverride: string | undefined;
  private readonly languageManifests: readonly LanguageManifest[];

  constructor(
    runTransaction: Runner = withTransaction,
    platformURL?: string,
    languageManifests: readonly LanguageManifest[] = [],
  ) {
    this.runTransaction = runTransaction;
    this.platformURLOverride = platformURL;
    this.languageManifests = languageManifests;
  }

  private get platformURL(): string {
    return this.platformURLOverride ?? process.env.PLATFORM_URL ?? '';
  }

  async createNetwork(tenant: TenantContext, actor: Actor, input: CreateNetworkInput): Promise<Resource> {
    requirePlatform(actor);
    const root = normalizeSite(input.root_site, true);
    const network = normalizeNetwork(input);
    return this.runTransaction(context(tenant, actor), async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('plugin-task-policy',0))");
      await lockNetworkHierarchy(client);
      await validateParentNetwork(client, null, network.parent_network_id);
      const created = await client.query<{ id: string }>(`
        INSERT INTO networks(name, phone, default_locale, default_timezone, parent_network_id)
        VALUES($1, $2, $3, $4, $5::BIGINT)
        RETURNING id::TEXT AS id
      `, [network.name, network.phone, network.default_locale, network.default_timezone, network.parent_network_id]);
      const id = created.rows[0]?.id;
      if (!id) throw new Error('Network creation failed.');
      await createSite(client, id, root, root.status, true, this.languageManifests);
      return { id };
    });
  }

  async updateNetwork(
    tenant: TenantContext,
    actor: Actor,
    networkId: string,
    input: UpdateNetworkInput,
  ): Promise<Resource> {
    requirePlatform(actor);
    requireId(networkId);
    const network = { ...normalizeNetwork(input), revision: requireRevision(input.revision) };
    requireNetworkStatus(input.status);
    return this.runTransaction(context(tenant, actor), async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('plugin-task-policy',0))");
      await lockNetworkHierarchy(client);
      const current = await client.query<{ id: string; parent_network_id: string | null; revision: string }>(`
        SELECT id::TEXT AS id, parent_network_id::TEXT AS parent_network_id, revision::TEXT AS revision
        FROM networks
        WHERE id = $1::BIGINT
        FOR UPDATE
      `, [networkId]);
      const currentNetwork = current.rows[0];
      if (!currentNetwork) throw new NetworkManagementNotFoundError('Network was not found.');
      if (currentNetwork.revision !== network.revision) throw new NetworkManagementRevisionConflictError();
      await validateParentNetwork(client, networkId, network.parent_network_id);
      if (currentNetwork.parent_network_id !== network.parent_network_id) {
        await validateNetworkReparent(client, networkId, network.parent_network_id);
      }
      if (input.status !== 'active') {
        const children = await client.query<{ exists: boolean }>(`
          SELECT EXISTS(
            SELECT 1 FROM networks WHERE parent_network_id = $1::BIGINT
          ) AS exists
        `, [networkId]);
        if (children.rows[0]?.exists) {
          throw new NetworkManagementInputError('A Network with child Networks must remain active.');
        }
      }
      const updated = await client.query(`
        UPDATE networks
        SET name = $2, phone = $3, status = $4, default_locale = $5,
            default_timezone = $6, parent_network_id = $7::BIGINT
        WHERE id = $1::BIGINT AND revision = $8::BIGINT
      `, [networkId, network.name, network.phone, input.status, network.default_locale,
        network.default_timezone, network.parent_network_id, network.revision]);
      if (updated.rowCount !== 1) throw new NetworkManagementRevisionConflictError();
      return { id: networkId };
    });
  }

  async createPlatformSite(tenant: TenantContext, actor: Actor, input: CreateSiteInput): Promise<Resource> {
    requirePlatform(actor);
    requireId(input.network_id);
    const { network_id: networkId, ...configuration } = input;
    const config = normalizeSite(configuration, false);
    return this.runTransaction(context(tenant, actor), (client) =>
      createSite(client, networkId, config, input.status, false, this.languageManifests),
    );
  }

  async updatePlatformSite(tenant: TenantContext, actor: Actor, siteId: string, input: UpdateSiteInput): Promise<Resource> {
    requirePlatform(actor);
    return this.update(tenant, actor, siteId, '', input);
  }

  async deletePlatformSite(tenant: TenantContext, actor: Actor, siteId: string): Promise<void> {
    requirePlatform(actor);
    return this.remove(tenant, actor, siteId, '');
  }

  async createNetworkSite(tenant: TenantContext, actor: Actor, input: CreateNetworkSiteInput): Promise<Resource> {
    requireNetwork(actor, tenant);
    const config = normalizeSite(input, false);
    return this.runTransaction(context(tenant, actor), (client) =>
      createSite(client, tenant.network_id, config, input.status, false, this.languageManifests),
    );
  }

  async updateNetworkSite(
    tenant: TenantContext,
    actor: Actor,
    siteId: string,
    input: UpdateNetworkSiteInput,
  ): Promise<Resource> {
    requireNetwork(actor, tenant);
    return this.update(tenant, actor, siteId, tenant.network_id, input);
  }

  async deleteNetworkSite(tenant: TenantContext, actor: Actor, siteId: string): Promise<void> {
    requireNetwork(actor, tenant);
    return this.remove(tenant, actor, siteId, tenant.network_id);
  }

  private async update(tenant: TenantContext, actor: Actor, siteId: string, networkId: string, input: UpdateSiteInput | UpdateNetworkSiteInput): Promise<Resource> {
    requireId(siteId);
    requireSiteStatus(input.status);
    const config = normalizeSite(input, false);
    return this.runTransaction(context(tenant, actor), async (client) => {
      let resolvedNetworkId = networkId;
      if (this.languageManifests.length) {
        if (!resolvedNetworkId) {
          const identity = await client.query<{ network_id: string }>(`
            SELECT network_id::TEXT AS network_id
            FROM sites
            WHERE id = $1::BIGINT
          `, [siteId]);
          resolvedNetworkId = identity.rows[0]?.network_id ?? '';
          if (!resolvedNetworkId) throw new Error('Site was not found.');
        }
        await lockPrimaryLocaleAvailability(client, resolvedNetworkId);
        await lockPrimaryLocaleSite(client, { network_id: resolvedNetworkId, site_id: siteId });
      }
      const row = await client.query<{ is_primary: boolean; url: string; network_id: string }>(`
        SELECT is_primary, url, network_id::TEXT AS network_id
        FROM sites
        WHERE id = $1::BIGINT
          AND ($2 = '' OR network_id = $2::BIGINT)
        FOR UPDATE
      `, [siteId, networkId]);
      const current = row.rows[0];
      if (!current) throw new Error('Site was not found.');
      if (siteId === tenant.site_id && tenant.origin && tenant.path_prefix) {
        const activeURL = normalizeSiteURL(`${tenant.origin}${tenant.path_prefix}`).url;
        const active = await client.query<{ exists: boolean }>(`
          SELECT EXISTS(SELECT 1 FROM site_meta
            WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT
              AND LEFT(meta_key,10)='url_alias.' AND value_text=$3) AS exists
        `, [current.network_id, siteId, activeURL]);
        if ((current.url === activeURL || active.rows[0]?.exists)
          && config.url !== activeURL && !config.url_aliases.includes(activeURL)) {
          throw new NetworkManagementInputError('The address currently in use must remain available.');
        }
      }
      if (current.is_primary && !siteIsAvailable(input.status)) throw new NetworkManagementInputError('The root Site must remain available.');
      if (this.platformURL && current.url === this.platformURL && (config.url !== current.url || !siteIsAvailable(input.status))) throw new NetworkManagementInputError('The configured Platform Site must remain available.');
      if (this.languageManifests.length && !await primaryLocaleIsActive(
        client,
        { network_id: current.network_id, site_id: siteId },
        config.locale,
        this.languageManifests,
      )) {
        throw new NetworkManagementInputError('The primary Site language must be installed and active.');
      }
      await updateSite(client, siteId, current.network_id, config, input.status, networkId);
      return { id: siteId };
    });
  }

  private async remove(tenant: TenantContext, actor: Actor, siteId: string, networkId: string): Promise<void> {
    requireId(siteId);
    return this.runTransaction(context(tenant, actor), async (client) => {
      const row = await client.query<{ is_primary: boolean; url: string }>(`
        SELECT is_primary, url
        FROM sites
        WHERE id = $1::BIGINT
          AND ($2 = '' OR network_id = $2::BIGINT)
        FOR UPDATE
      `, [siteId, networkId]);
      const current = row.rows[0];
      if (!current) throw new Error('Site was not found.');
      if (current.is_primary || (this.platformURL && current.url === this.platformURL)) throw new NetworkManagementInputError('The protected Site cannot be deleted.');
      await client.query('DELETE FROM sites WHERE id=$1::BIGINT AND ($2=\'\' OR network_id=$2::BIGINT)', [siteId, networkId]);
    });
  }
}

function context(tenant: TenantContext, actor: Actor): TransactionContext {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor.userId,
    platformAdmin: Boolean(actor.platformAdmin),
    networkAdmin: Boolean(actor.networkAdmin),
  };
}

function requirePlatform(actor: Actor): void {
  if (!actor.userId || !actor.platformAdmin) throw new NetworkManagementForbiddenError();
}

function requireNetwork(actor: Actor, tenant: TenantContext): void {
  const ownsNetwork = actor.networkAdmin && actor.networkId === tenant.network_id;
  if (!actor.userId || (!actor.platformAdmin && !ownsNetwork)) throw new NetworkManagementForbiddenError();
}

function requireId(value: string): void {
  if (!/^[1-9][0-9]*$/u.test(value)) throw new NetworkManagementInputError('The identifier is invalid.');
}

function requireText(value: string, max: number): void {
  if (!value || value.trim() !== value || [...value].length > max) {
    throw new NetworkManagementInputError('The text value is invalid.');
  }
}

function requireNetworkStatus(value: string): void {
  if (!['active', 'inactive', 'archived'].includes(value)) {
    throw new NetworkManagementInputError('The Network status is invalid.');
  }
}

function requireSiteStatus(value: string): void {
  if (!['public', 'private', 'inactive', 'archived'].includes(value)) {
    throw new NetworkManagementInputError('The Site status is invalid.');
  }
}

function siteIsAvailable(status: string): boolean {
  return status === 'public' || status === 'private';
}

function requireLocale(value: string): void {
  if (!value || value.length > 20 || /\s/u.test(value)) {
    throw new NetworkManagementInputError('The locale is invalid.');
  }
}
function requireTimezone(value: string): void {
  const timezone = value.trim();
  if (!timezone || timezone.length > 64) throw new NetworkManagementInputError('The timezone is invalid.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch {
    throw new NetworkManagementInputError('The timezone is invalid.');
  }
}

function normalizePhone(value: string): string {
  const phone = value.trim();
  if (phone && !/^\+[1-9][0-9]{1,14}$/u.test(phone)) {
    throw new NetworkManagementInputError('The phone number is invalid.');
  }
  return phone;
}

function normalizeNetwork(input: CreateNetworkInput | UpdateNetworkInput) {
  const name = input.name.trim();
  const defaultLocale = input.default_locale.trim();
  const defaultTimezone = input.default_timezone.trim();
  requireText(name, 160);
  requireLocale(defaultLocale);
  requireTimezone(defaultTimezone);
  if (input.parent_network_id !== null) requireId(input.parent_network_id);
  return {
    name,
    phone: normalizePhone(input.phone),
    default_locale: defaultLocale,
    default_timezone: defaultTimezone,
    parent_network_id: input.parent_network_id,
  };
}

function requireRevision(value: string): string {
  if (!/^[1-9][0-9]*$/u.test(value)) throw new NetworkManagementInputError('Network revision is invalid.');
  return value;
}

async function lockNetworkHierarchy(client: PoolClient): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(1095649614, 1)');
}

async function validateParentNetwork(
  client: PoolClient,
  networkId: string | null,
  parentNetworkId: string | null,
): Promise<void> {
  if (parentNetworkId === null) return;
  if (networkId === parentNetworkId) {
    throw new NetworkHierarchyConflictError('A Network cannot be its own parent.');
  }
  const parent = await client.query<{ status: string }>(`
    SELECT status
    FROM networks
    WHERE id = $1::BIGINT
    FOR SHARE
  `, [parentNetworkId]);
  if (!parent.rows[0]) throw new NetworkHierarchyConflictError('The parent Network was not found.');
  if (parent.rows[0].status !== 'active') {
    throw new NetworkHierarchyConflictError('The parent Network must be active.');
  }
  const hierarchy = await client.query<{ cycle: boolean }>(`
    SELECT COALESCE(BOOL_OR(network_id = $1::BIGINT), FALSE) AS cycle
    FROM network_ancestor_chain($2::BIGINT)
  `, [networkId, parentNetworkId]);
  if (networkId !== null && hierarchy.rows[0]?.cycle) {
    throw new NetworkHierarchyConflictError('The parent Network would create a hierarchy cycle.');
  }
}

async function validateNetworkReparent(
  client: PoolClient,
  networkId: string,
  parentNetworkId: string | null,
): Promise<void> {
  const result = await client.query<{ blocker: string | null }>(`
    SELECT network_reparent_blocker($1::BIGINT, $2::BIGINT) AS blocker
  `, [networkId, parentNetworkId]);
  const blocker = result.rows[0]?.blocker;
  if (!blocker) return;
  const messages: Readonly<Record<string, string>> = {
    member_type_assignment: 'Existing Member Type assignments depend on the current parent hierarchy.',
    role_assignment: 'Existing role assignments depend on the current parent hierarchy.',
    role_assignment_membership: 'Users with role assignments depend on memberships in the current parent hierarchy.',
    membership_plan_role: 'Existing membership plans depend on roles in the current parent hierarchy.',
    profile_override: 'Existing Profile overrides depend on the current parent hierarchy.',
    post_origin: 'Existing post overrides depend on the current parent hierarchy.',
  };
  throw new NetworkReparentBlockedError(
    messages[blocker] ?? 'Existing data depends on the current parent hierarchy.',
  );
}

function normalizeSite(input: CreateNetworkInput['root_site'] | CreateSiteInput | CreateNetworkSiteInput | UpdateSiteInput | UpdateNetworkSiteInput, creation: boolean) {
  const value = input as CreateNetworkInput['root_site'];
  const allowedKeys = new Set([
    'name', 'url', 'url_aliases', 'url_redirects', 'tagline', 'administration_email', 'phone',
    'status', 'locale', 'timezone', 'date_format', 'icon_asset_id',
  ]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new NetworkManagementInputError('The Site configuration contains an unknown field.');
  }
  let url: string;
  let aliases: string[];
  let redirects: string[];
  if (!Array.isArray(value.url_aliases) || !Array.isArray(value.url_redirects)
    || value.url_aliases.length + value.url_redirects.length > 20
    || [...value.url_aliases, ...value.url_redirects].some((address) => typeof address !== 'string')) {
    throw new NetworkManagementInputError('Provide up to 20 alternate addresses.');
  }
  try {
    url = normalizeSiteURL(value.url).url;
    aliases = value.url_aliases.map((alias: string) => normalizeSiteURL(alias).url);
    redirects = value.url_redirects.map((redirect: string) => normalizeSiteURL(redirect).url);
  } catch {
    throw new NetworkManagementInputError('The Site URL is invalid.');
  }
  requireText(value.name.trim(), 160);
  requireLocale(value.locale);
  requireTimezone(value.timezone);
  if (!creation && value.icon_asset_id !== null && value.icon_asset_id !== undefined) requireId(value.icon_asset_id);
  if (new Set([url, ...aliases, ...redirects]).size !== aliases.length + redirects.length + 1) throw new NetworkManagementInputError('Addresses must be unique.');
  const tagline = value.tagline.trim();
  const administrationEmail = value.administration_email.trim();
  const phone = normalizePhone(value.phone);
  const dateFormat = value.date_format.trim();
  if ([...tagline].length > 240) throw new NetworkManagementInputError('The tagline is invalid.');
  if (administrationEmail.length > 320 || (administrationEmail && !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/u.test(administrationEmail))) throw new NetworkManagementInputError('The administration email is invalid.');
  if (!dateFormat || [...dateFormat].length > 40 || /[\u0000-\u001F\u007F]/u.test(dateFormat)) throw new NetworkManagementInputError('The date format is invalid.');
  return {
    ...value,
    name: value.name.trim(),
    url,
    url_aliases: aliases,
    url_redirects: redirects,
    tagline,
    administration_email: administrationEmail,
    phone,
    date_format: dateFormat,
    timezone: value.timezone.trim(),
    locale: value.locale.trim(),
  };
}
async function createSite(
  client: PoolClient,
  networkId: string,
  config: ReturnType<typeof normalizeSite>,
  status: string,
  primary: boolean,
  languageManifests: readonly LanguageManifest[],
): Promise<Resource> {
  requireSiteStatus(status);
  if (primary && !siteIsAvailable(status)) {
    throw new NetworkManagementInputError('The root Site must be public or private.');
  }
  if (config.icon_asset_id !== null && config.icon_asset_id !== undefined) {
    throw new NetworkManagementInputError('A new Site cannot select an icon asset.');
  }
  const result = await client.query<{ id: string }>(`
    INSERT INTO sites(network_id, name, url, is_primary, status, default_locale)
    VALUES($1::BIGINT, $2, $3, $4, $5, $6)
    RETURNING id::TEXT AS id
  `, [networkId, config.name, config.url, primary, status, config.locale]);
  const id = result.rows[0]?.id;
  if (!id) throw new Error('Site creation failed.');
  if (languageManifests.length && !await ensurePrimaryLocaleActiveForNewSite(
    client,
    { network_id: networkId, site_id: id },
    config.locale,
    languageManifests,
  )) {
    throw new NetworkManagementInputError('The primary Site language must be installed and active.');
  }
  await replaceConfiguration(client, networkId, id, config);
  return { id };
}

async function updateSite(
  client: PoolClient,
  siteId: string,
  networkId: string,
  config: ReturnType<typeof normalizeSite>,
  status: string,
  filterNetwork: string,
): Promise<void> {
  if (config.icon_asset_id !== null && config.icon_asset_id !== undefined) {
    const asset = await client.query<{ valid: boolean }>(`
      SELECT EXISTS(
        SELECT 1 FROM assets
        WHERE id = $1::BIGINT
          AND site_id = $2::BIGINT
          AND status = 'active'
          AND mime_type LIKE 'image/%'
      ) AS valid
    `, [config.icon_asset_id, siteId]);
    if (!asset.rows[0]?.valid) throw new NetworkManagementInputError('The icon asset is invalid.');
  }
  // Remove alternate rows before promoting an alias to the primary URL; the
  // database collision trigger otherwise correctly rejects the old row.
  await client.query(`DELETE FROM site_meta WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND LEFT(meta_key,10)='url_alias.'`, [networkId, siteId]);
  const updated = await client.query(`
    UPDATE sites
    SET name = $2, url = $3, status = $4, default_locale = $5,
        icon_asset_id = $6::BIGINT
    WHERE id = $1::BIGINT AND ($7 = '' OR network_id = $7::BIGINT)
  `, [siteId, config.name, config.url, status, config.locale, config.icon_asset_id ?? null, filterNetwork]);
  if (updated.rowCount !== 1) throw new Error('Site was not found.');
  await replaceConfiguration(client, networkId, siteId, config);
}

async function replaceConfiguration(
  client: PoolClient,
  networkId: string,
  siteId: string,
  config: ReturnType<typeof normalizeSite>,
): Promise<void> {
  await client.query(`DELETE FROM site_meta WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND LEFT(meta_key,10)='url_alias.'`, [networkId, siteId]);
  const addresses = [...config.url_aliases.map((url) => ({ url, type: 'alias' })), ...config.url_redirects.map((url) => ({ url, type: 'redirect' }))];
  for (const [index, address] of addresses.entries()) {
    await client.query(`
      INSERT INTO site_meta(network_id, site_id, meta_key, value_kind, value_text, address_type)
      VALUES($1::BIGINT, $2::BIGINT, $3, 'text', $4, $5)
    `, [networkId, siteId, `url_alias.${String(index + 1).padStart(3, '0')}`, address.url, address.type]);
  }
  const settings = {
    tagline: config.tagline,
    administration_email: config.administration_email,
    phone: config.phone,
    timezone: config.timezone,
    date_format: config.date_format,
  };
  for (const [key, value] of Object.entries(settings)) {
    await client.query(`
      INSERT INTO setting(network_id, site_id, setting_key, value_kind, value_text)
      VALUES($1::BIGINT, $2::BIGINT, $3, 'text', $4)
      ON CONFLICT(network_id, site_id, setting_key)
      DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
        value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
        value_timestamp = NULL, value_json = NULL
    `, [networkId, siteId, key, value]);
  }
}
