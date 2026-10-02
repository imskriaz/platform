import { LIVE_CONTENT_BOUNDS, LIVE_CONTENT_DEFAULTS } from '@platform/extensions/live-events';
import { withReadOnlyTransaction } from '../../database/pool.ts';
import { liveContentScopes, liveContentSources, liveContentTimeout, liveScopeKey } from './content-validation.ts';
import type { LiveContentScope, LiveContentSource } from './content-types.ts';

/** Internal transport projection only. Sources arrive from PostgreSQL; candidate
 * scopes come from authenticated connections, never a browser subscription.
 * No data or identity is published. Canonical HTTP/RLS owns every reload. */
export class LiveContentTargets {
  private readonly timeoutMs: number;
  private readonly read: typeof withReadOnlyTransaction;

  constructor(timeoutMs: number = LIVE_CONTENT_DEFAULTS.timeoutMs,
    read: typeof withReadOnlyTransaction = withReadOnlyTransaction) {
    liveContentTimeout(timeoutMs);
    this.timeoutMs = timeoutMs;
    this.read = read;
  }

  async resolve(sources: readonly LiveContentSource[], scopes: readonly LiveContentScope[], signal: AbortSignal): Promise<readonly LiveContentScope[]> {
    signal.throwIfAborted();
    const source = liveContentSources(sources);
    const candidate = liveContentScopes(scopes, LIVE_CONTENT_BOUNDS.scopes);
    if (!source.length || !candidate.length) return [];
    const allowed = new Set(candidate.map(liveScopeKey));
    // An internal read-only context permits one batch across already authorized
    // connections. It cannot be supplied by an HTTP caller or Plugin operation.
    return this.read({ platformAdmin: true }, async (client) => {
      signal.throwIfAborted();
      await client.query("SELECT set_config('statement_timeout', $1, TRUE)", [`${this.timeoutMs}ms`]);
      signal.throwIfAborted();
      const result = await client.query<{ networkId: string; siteId: string }>(`
        WITH candidates AS MATERIALIZED (
          SELECT network_id, site_id, scope_position FROM unnest($1::BIGINT[], $2::BIGINT[]) WITH ORDINALITY AS scope(network_id, site_id, scope_position)
        ), source AS MATERIALIZED (
          SELECT network_id, site_id, post_id FROM unnest($3::BIGINT[], $4::BIGINT[], $5::BIGINT[]) AS scope(network_id, site_id, post_id)
        ), ancestors AS MATERIALIZED (
          SELECT target.network_id AS target_network_id, ancestor.network_id AS source_network_id
          FROM (SELECT DISTINCT network_id FROM candidates) target
          CROSS JOIN LATERAL network_ancestor_chain(target.network_id) ancestor
          WHERE ancestor.network_id <> target.network_id
        )
        SELECT candidate.network_id::TEXT AS "networkId", candidate.site_id::TEXT AS "siteId"
        FROM candidates candidate
        WHERE EXISTS (
          SELECT 1 FROM source
          WHERE (source.network_id = candidate.network_id AND source.site_id = candidate.site_id)
            OR EXISTS (SELECT 1 FROM ancestors
              WHERE ancestors.target_network_id = candidate.network_id AND ancestors.source_network_id = source.network_id)
            OR (source.post_id IS NOT NULL AND EXISTS (SELECT 1 FROM post_distribution distribution
              WHERE distribution.network_id = candidate.network_id AND distribution.target_site_id = candidate.site_id
                AND distribution.network_id = source.network_id AND distribution.site_id = source.site_id AND distribution.post_id = source.post_id))
            OR (source.post_id IS NULL AND EXISTS (SELECT 1 FROM post_distribution distribution
              WHERE distribution.network_id = candidate.network_id AND distribution.target_site_id = candidate.site_id
                AND distribution.network_id = source.network_id AND distribution.site_id = source.site_id))
        ) ORDER BY candidate.scope_position`, [candidate.map(({ networkId }) => networkId), candidate.map(({ siteId }) => siteId),
        source.map(({ networkId }) => networkId), source.map(({ siteId }) => siteId), source.map(({ postId }) => postId)]);
      signal.throwIfAborted();
      const targets = liveContentScopes(result.rows, candidate.length);
      if (targets.some((scope) => !allowed.has(liveScopeKey(scope)))) throw new Error('Live content targets escaped the connected scope.');
      return targets;
    });
  }
}
