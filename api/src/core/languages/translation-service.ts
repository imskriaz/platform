import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type TranslationState = 'override' | 'fallback';
export type TranslationOverride = { object_type: string; object_id: string; locale: string; fields: Record<string, unknown>; revision: string; state: 'override' };
export type TranslationView = TranslationOverride | { object_type: string; object_id: string; locale: string; fields: Record<string, unknown>; state: 'fallback' };
export type TranslationTransaction = <T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

export class TranslationService {
  private readonly run: TranslationTransaction;
  constructor(run: TranslationTransaction = withTransaction) { this.run = run; }

  async get(tenant: TenantContext, objectType: string, objectId: string, locale: string, fallback: Record<string, unknown>): Promise<TranslationView> {
    validate(objectType, objectId, locale);
    return this.run({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ fields: Record<string, unknown>; revision: string }>(`SELECT fields, revision::TEXT AS revision FROM translation_override WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND object_type=$3 AND object_id=$4 AND locale=$5`, [tenant.network_id, tenant.site_id, objectType, objectId, locale]);
      const row = result.rows[0];
      return row ? { object_type: objectType, object_id: objectId, locale, fields: row.fields, revision: row.revision, state: 'override' } : { object_type: objectType, object_id: objectId, locale, fields: fallback, state: 'fallback' };
    });
  }

  save(tenant: TenantContext, objectType: string, objectId: string, locale: string, fields: Record<string, unknown>, revision?: string): Promise<TranslationOverride> {
    validate(objectType, objectId, locale);
    if (!fields || Array.isArray(fields) || typeof fields !== 'object') throw new Error('Translation fields must be an object.');
    return this.run({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ revision: string; fields: Record<string, unknown> }>(`INSERT INTO translation_override (network_id,site_id,object_type,object_id,locale,fields) VALUES ($1::BIGINT,$2::BIGINT,$3,$4,$5,$6::JSONB) ON CONFLICT (network_id,site_id,object_type,object_id,locale) DO UPDATE SET fields=EXCLUDED.fields WHERE ($7::BIGINT IS NULL OR translation_override.revision=$7::BIGINT) RETURNING revision::TEXT AS revision, fields`, [tenant.network_id, tenant.site_id, objectType, objectId, locale, JSON.stringify(fields), revision ?? null]);
      if (!result.rows[0]) throw new Error('Translation revision conflict.');
      return { object_type: objectType, object_id: objectId, locale, fields: result.rows[0].fields, revision: result.rows[0].revision, state: 'override' };
    });
  }

  reset(tenant: TenantContext, objectType: string, objectId: string, locale: string, revision: string): Promise<void> {
    validate(objectType, objectId, locale);
    return this.run({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => { const result = await client.query(`DELETE FROM translation_override WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND object_type=$3 AND object_id=$4 AND locale=$5 AND revision=$6::BIGINT`, [tenant.network_id, tenant.site_id, objectType, objectId, locale, revision]); if (result.rowCount !== 1) throw new Error('Translation revision conflict.'); });
  }
}

function validate(type: string, id: string, locale: string): void { if (!/^[a-z][a-z0-9_.-]{0,79}$/.test(type) || !id || id.length > 200 || !/^[A-Za-z]{2,8}(?:[-_][A-Za-z0-9]{1,8})*$/.test(locale)) throw new Error('Invalid translation target.'); }
