import type { PoolClient } from 'pg';
import { DefaultAdminTermService } from '../core/admin-content/service.ts';
import { PostgresAdminTermRepository } from '../core/admin-content/repository.ts';
import type { AdminTransactionRunner, RoleAuthorization } from '../core/admin-content/types.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import type { TransactionContext } from '../database/pool.ts';

/** A query double exercising the real repository, never a PostgreSQL/RLS substitute. */
export function createTermFixture({ networkId = '41', siteId = '42', userId = '43' } = {}) {
  const options = { allowed: true, authenticated: true, storageFailure: false, requesterActive: true, sessionExpiresAt: undefined as string | undefined };
  let rows = new Map<string, Record<string, unknown>>();
  let sequence = 0;
  let transactionActive = false;
  const contexts: TransactionContext[] = [];
  const tenant: TenantContext = { network_id: networkId, network_name: 'Fixture Network', site_id: siteId, site_name: 'Fixture Site',
    site_icon_url: null, url: 'https://fixture.invalid', origin: 'https://fixture.invalid', path_prefix: '/', scope: 'site', status: 'public' };
  const roles: RoleAuthorization = { allowed: async (actor, scope, capability) => {
    if (capability !== 'core.taxonomy') throw new Error('The fixture received an undeclared capability.');
    return options.allowed && actor.userId === userId && scope.networkId === networkId && scope.siteId === siteId;
  } };
  const query = async (sql: string, values: readonly unknown[] = []) => {
    if (options.storageFailure) throw new Error('fixture storage unavailable');
    if (sql.includes('set_config')) return { rows: [] };
    if (sql.includes('lock_current_requester')) return { rows: options.requesterActive ? [{ platform_admin: false, network_admin: false }] : [] };
    if (sql.includes("nextval('term_translation_group_id_seq')")) return { rows: [{ id: String(++sequence) }] };
    if (/insert into "term"\s*\(/u.test(sql)) {
      if ([...rows.values()].some((row) => row.network_id === String(values[0]) && row.locale === values[3] && row.slug === values[6])) {
        throw Object.assign(new Error('duplicate fixture term'), { code: '23505' });
      }
      const id = String(++sequence);
      const row = { id, network_id: String(values[0]), parent_term_id: values[1], taxonomy: values[2], locale: values[3],
        translation_group_id: values[4], origin_term_id: id, name: values[5], slug: values[6], description: values[7] ?? '',
        sort_order: values[8], status: 'active', post_count: '0', created_at: new Date('2026-01-01T00:00:00Z'), updated_at: new Date('2026-01-01T00:00:00Z') };
      rows.set(`${row.network_id}:${id}`, row);
      return { rows: [{ id }] };
    }
    if (/update "term"\s/u.test(sql)) {
      const key = `${values[6]}:${values[7]}`;
      const row = rows.get(key);
      if (!row) throw new Error('The fixture update escaped its scope.');
      rows.set(key, { ...row, parent_term_id: values[0], name: values[1], slug: values[2], description: values[3] ?? '',
        sort_order: values[4], status: values[5], updated_at: new Date(Number(row.updated_at) + 1) });
      return { rows: [], rowCount: 1 };
    }
    if (/delete from "term" where/u.test(sql)) { rows.delete(`${values[0]}:${values[1]}`); return { rows: [], rowCount: 1 }; }
    if (sql.includes('COUNT(*)::TEXT AS count')) return { rows: [{ count: '0' }] };
    if (sql.includes('FROM term') && sql.includes('WHERE network_id = $1::BIGINT AND id = $2::BIGINT')) {
      const row = rows.get(`${values[0]}:${values[1]}`);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes('effective_network_terms') && sql.includes('term.taxonomy=$2')) {
      const items = [...rows.values()].filter((row) => row.network_id === String(values[0]) && row.taxonomy === values[1] && row.locale === values[2]);
      return sql.includes('COUNT(*)::TEXT AS total') ? { rows: [{ total: String(items.length) }] }
        : { rows: items.slice(Number(values[7]), Number(values[7]) + Number(values[6])) };
    }
    if (sql.includes('FROM term') && sql.includes('WHERE id = $1::BIGINT')) {
      const row = rows.get(`${values[1]}:${values[0]}`);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes('FROM term') && sql.includes('WHERE id=$1::BIGINT')) {
      const row = rows.get(`${values[1]}:${values[0]}`);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes('effective_network_terms') && sql.includes('term.id=$2::BIGINT')) {
      const row = rows.get(`${values[0]}:${values[1]}`);
      return { rows: row ? [row] : [] };
    }
    throw new Error('The fixture encountered an unsupported repository statement.');
  };
  const runTransaction: AdminTransactionRunner = async (context, operation) => {
    if (transactionActive) throw new Error('This isolated query fixture does not simulate concurrent database transactions.');
    contexts.push(context);
    const active = () => {
      context.signal?.throwIfAborted();
      context.assertActive?.();
    };
    active();
    transactionActive = true;
    const before = structuredClone(rows);
    try { const result = await operation({ query } as unknown as PoolClient); active(); return result; }
    catch (error) { rows = before; throw error; }
    finally { transactionActive = false; }
  };
  const service = new DefaultAdminTermService(new PostgresAdminTermRepository(runTransaction), roles,
    { list: async () => [{ locale: 'en', name: 'English', language_key: 'english', flag_emoji: '🇬🇧', path_segment: 'en' }] });
  const runtime = { adminTerms: service, authorization: roles, authentication: {
    session: async () => options.authenticated ? { authenticated: true, expires_at: options.sessionExpiresAt,
      user: { id: userId, email: 'fixture@example.invalid', display_name: 'Fixture', network_member: true, platform_admin: false, network_role: 'user' } }
      : { authenticated: false, user: null },
  } };
  return { options, tenant, runtime, contexts, size: () => rows.size };
}
