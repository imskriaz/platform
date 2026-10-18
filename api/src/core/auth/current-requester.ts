import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor } from '../roles/types.ts';

/** Refresh and fence current identity inside the transaction before row effects. */
export async function currentSiteRequester(client: PoolClient, tenant: Pick<TenantContext, 'network_id' | 'site_id'>, actor: RoleActor,
  forbidden: () => Error) {
  const rows = (await client.query<{ platform_admin: boolean; network_admin: boolean }>(
    'SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',
    [actor.userId, tenant.network_id, tenant.site_id],
  )).rows;
  const flags = rows[0];
  if (rows.length !== 1 || typeof flags?.platform_admin !== 'boolean' || typeof flags.network_admin !== 'boolean') throw forbidden();
  const current: RoleActor = { userId: actor.userId, networkId: tenant.network_id,
    platformAdmin: flags.platform_admin, networkAdmin: flags.network_admin };
  const context = { networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId,
    platformAdmin: current.platformAdmin, networkAdmin: current.networkAdmin, siteAdmin: false };
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin','false',true)",
    [String(current.platformAdmin), String(current.networkAdmin)]);
  return { current, context };
}
